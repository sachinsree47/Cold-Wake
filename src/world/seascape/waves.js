// Wave model shared by the CPU (Seascape.getHeightAt) and the GPU (the ocean shader). Safe to import in Node.
//
// The sea is a HEIGHT FIELD, a sum of directional waves:
//     y(x, z, t) = sum_i  amp_i * shape_i(th_i),      th_i = k_i . (x, z) - omega_i * t + phase_i
//     shape(th)  = (1 - q) * sin(th) + q * 2 * (u^1.5 - 4 / (3 pi)),      u = 0.5 + 0.5 * sin(th)
// The second term sharpens the crests and flattens the troughs (the trochoid look) without sliding vertices
// sideways, so the CPU and the GPU evaluate exactly the same surface and nothing has to be inverted.
// omega follows the deep-water dispersion relation, so long swells outrun the chop the way real ones do.

import { TAU, DEG } from '../../core/mathx.js';

const GRAVITY = 9.81;
/** Mean of u^1.5 over one period: subtracting it keeps the sharpened waves centred on y = 0. */
const SHARP_MEAN = 4 / (3 * Math.PI);

function wave(length, amp, dirDeg, sharp, phase) {
  const k = TAU / length;
  const a = dirDeg * DEG;
  return { length, amp, sharp, phase, k, kx: Math.cos(a) * k, kz: Math.sin(a) * k, omega: Math.sqrt(GRAVITY * k) };
}

/**
 * The wave set at wave scale 1: two swells, two mid waves, two chop waves (total height roughly +/- 1 m).
 * dirDeg is the travel direction in the xz plane measured from +X toward +Z; the sea runs from the port bow
 * toward the starboard quarter of a ship heading +X, so it slides past her instead of keeping pace.
 */
export const WAVES = [
  wave(104, 0.34, 112, 0.25, 0.0),
  wave(67, 0.22, 141, 0.35, 1.7),
  wave(29, 0.17, 96, 0.55, 4.1),
  wave(17.5, 0.1, 128, 0.6, 2.6),
  wave(8.3, 0.055, 71, 0.7, 5.3),
  wave(5.4, 0.035, 152, 0.7, 0.9),
];

/** Highest crest the sum can reach at wave scale 1 (metres). */
export const MAX_WAVE_HEIGHT = WAVES.reduce((sum, w) => sum + w.amp * (1 + w.sharp * (1 - 2 * SHARP_MEAN)), 0);

/** Wave height (metres, relative to mean sea level) at world (x, z) and wave-clock time, for wave scale 1. */
export function waveHeight(x, z, time) {
  let h = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    const s = Math.sin(w.kx * x + w.kz * z - w.omega * time + w.phase);
    const u = 0.5 + 0.5 * s;
    h += w.amp * ((1 - w.sharp) * s + w.sharp * 2 * (u * Math.sqrt(u) - SHARP_MEAN));
  }
  return h;
}

/**
 * Height and gradient of the surface for wave scale 1.
 * @param {{ height: number, dx: number, dz: number }} out   dx = dy/dx, dz = dy/dz
 */
export function waveSample(x, z, time, out) {
  let h = 0;
  let dx = 0;
  let dz = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    const th = w.kx * x + w.kz * z - w.omega * time + w.phase;
    const s = Math.sin(th);
    const u = 0.5 + 0.5 * s;
    const r = Math.sqrt(u);
    h += w.amp * ((1 - w.sharp) * s + w.sharp * 2 * (u * r - SHARP_MEAN));
    const d = w.amp * Math.cos(th) * (1 - w.sharp + 1.5 * w.sharp * r);
    dx += d * w.kx;
    dz += d * w.kz;
  }
  out.height = h;
  out.dx = dx;
  out.dz = dz;
  return out;
}

/**
 * Per-wave phase for the shaders: everything that does not depend on the vertex, wrapped to [0, 2 pi) in double
 * precision so the GPU never loses accuracy to a large world position or a long-running clock.
 * @param {Float32Array|number[]} target  one entry per wave
 */
export function wavePhases(originX, originZ, time, target) {
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    const th = (w.kx * originX + w.kz * originZ - w.omega * time + w.phase) % TAU;
    target[i] = th < 0 ? th + TAU : th;
  }
  return target;
}

/** GLSL float literal. */
export const glf = (n) => {
  const s = Number(n).toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
};

const shapeGLSL = (w) => `(${glf(1 - w.sharp)} * s + ${glf(2 * w.sharp)} * (u * r - ${glf(SHARP_MEAN)}))`;

/**
 * GLSL: `float seaHeight(vec2 p, float dist)` - the displaced height at `p` (metres from the ocean mesh origin).
 * Each wave fades out with distance from the camera where the mesh becomes too coarse to carry it.
 * Needs `uniform float uWavePhase[SEA_WAVES]; uniform float uWaveScale;`
 * @param {{ start: number, end: number }[]} fades one distance range per wave
 */
export function glslSeaHeight(fades) {
  const body = WAVES.map(
    (w, i) => `
    {
      float s = sin(dot(p, vec2(${glf(w.kx)}, ${glf(w.kz)})) + uWavePhase[${i}]);
      float u = 0.5 + 0.5 * s;
      float r = sqrt(u);
      h += (1.0 - smoothstep(${glf(fades[i].start)}, ${glf(fades[i].end)}, dist)) * ${glf(w.amp)} * ${shapeGLSL(w)};
    }`,
  ).join('');
  return /* glsl */ `
  float seaHeight(vec2 p, float dist) {
    float h = 0.0;${body}
    return h * uWaveScale;
  }
  `;
}

/**
 * GLSL: `vec3 seaSlope(vec2 p, vec2 dpx, vec2 dpy, out float lost)` - per-pixel analytic surface gradient (xy) and
 * height (z). dpx / dpy are the screen-space derivatives of p; a wave is filtered out once it advances more than a
 * fraction of a cycle per pixel (so the horizon never aliases) and the slope variance removed that way is returned
 * in `lost`, to be added back as roughness.
 */
export function glslSeaSlope() {
  const body = WAVES.map((w, i) => {
    const variance = ((w.amp * w.k) ** 2 / 4) * (1 + w.sharp);
    return `
    {
      vec2 k = vec2(${glf(w.kx)}, ${glf(w.kz)});
      float th = dot(p, k) + uWavePhase[${i}];
      float s = sin(th);
      float u = 0.5 + 0.5 * s;
      float r = sqrt(u);
      float f = 1.0 - smoothstep(0.45, 1.9, abs(dot(k, dpx)) + abs(dot(k, dpy)));
      g += k * (f * ${glf(w.amp)} * cos(th) * (${glf(1 - w.sharp)} + ${glf(1.5 * w.sharp)} * r));
      h += f * ${glf(w.amp)} * ${shapeGLSL(w)};
      lost += (1.0 - f * f) * ${glf(variance)};
    }`;
  }).join('');
  return /* glsl */ `
  vec3 seaSlope(vec2 p, vec2 dpx, vec2 dpy, out float lost) {
    vec2 g = vec2(0.0);
    float h = 0.0;
    lost = 0.0;${body}
    lost *= uWaveScale * uWaveScale;
    return vec3(g, h) * uWaveScale;
  }
  `;
}
