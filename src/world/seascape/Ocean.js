// The ocean surface: ONE static mesh of nested square grids - 0.6 m cells under the camera, doubling in size with
// every ring - plus a flat apron out past the horizon. The owner re-centres it on the camera in whole OCEAN_SNAP
// steps, which leaves every vertex of the four inner rings exactly on the world lattice it was on before (no
// swimming); the two outer rings only ever carry waves several cells long. Vertices are displaced by the shared
// wave model; all shading is per pixel and analytic, so it does not depend on the tessellation at all.

import * as THREE from 'three';
import { PALETTE } from '../../config.js';
import { WAVES, glslSeaHeight, glslSeaSlope, glf } from './waves.js';
import { SKY_GLSL } from './Sky.js';
import { rippleTexture, RIPPLE_RANGE } from './paint.js';

const HALF_CELLS = 40; // cells from the centre to the edge of every ring (must be even)
const SPACING = 0.6; // innermost cell size, metres
const LEVELS = 6; // rings: 0.6, 1.2, 2.4, 4.8, 9.6 and 19.2 m cells, reaching 768 m
const APRON = [1.6, 2.6, 4.2, 6.8, 11]; // flat rings beyond that, as multiples of the last ring's half-size

/** The mesh is re-centred in multiples of this (metres). */
export const OCEAN_SNAP = SPACING * 8;
/** Distance from the centre to the nearest edge of the apron (metres). */
export const OCEAN_RADIUS = HALF_CELLS * SPACING * 2 ** (LEVELS - 1) * APRON[APRON.length - 1];

/**
 * Ripple layers: the same slope texture laid over the sea at four scales and headings, each drifting its own way,
 * so glints are born and die as the layers slide over one another. strength = RMS slope added by the layer.
 */
export const RIPPLES = [
  { tile: 7.3, angle: 0.35, strength: 0.075, drift: [-0.22, 0.42] },
  { tile: 23, angle: -0.9, strength: 0.06, drift: [-0.55, 0.6] },
  { tile: 89, angle: 1.9, strength: 0.042, drift: [-0.5, 1.5] },
  { tile: 331, angle: -2.4, strength: 0.03, drift: [-1.3, 2.3] },
];

/** For each wave: the distance range over which its displacement fades out (where the mesh gets too coarse). */
function geometryFades() {
  return WAVES.map((w) => {
    let level = 0;
    while (level + 1 < LEVELS && SPACING * 2 ** (level + 1) <= w.length / 5.4) level++;
    // stop short of the ring's edge by more than the mesh can sit off-centre from the camera
    const end = HALF_CELLS * SPACING * 2 ** level - OCEAN_SNAP * 0.75;
    return { start: end * 0.45, end };
  });
}

/**
 * GLSL `float seaHeight(vec2 p, float dist)` with the ocean mesh's own distance fades, for any other surface that has
 * to ride exactly on the rendered water (the iceberg's waterline foam). Needs the uniforms named in waves.js.
 */
export const OCEAN_HEIGHT_GLSL = glslSeaHeight(geometryFades());

function buildGeometry() {
  const M = HALF_CELLS;
  const lookup = new Map();
  const positions = [];
  const indices = [];

  // vertices live on an integer lattice (units of SPACING) so neighbouring rings share them exactly
  const vert = (x, z) => {
    const key = (x + 32768) * 65536 + (z + 32768);
    let i = lookup.get(key);
    if (i === undefined) {
      i = positions.length / 3;
      positions.push(x * SPACING, 0, z * SPACING);
      lookup.set(key, i);
    }
    return i;
  };
  // always wind counter-clockwise seen from above
  const tri = (a, b, c) => {
    const ax = positions[a * 3];
    const az = positions[a * 3 + 2];
    const ny = (positions[b * 3 + 2] - az) * (positions[c * 3] - ax) - (positions[b * 3] - ax) * (positions[c * 3 + 2] - az);
    if (ny >= 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  };

  for (let level = 0; level < LEVELS; level++) {
    const c = 2 ** level;
    const hole = level === 0 ? 0 : M / 2; // the finer ring fills the middle
    for (let j = -M; j < M; j++) {
      for (let i = -M; i < M; i++) {
        const inI = i >= -hole && i < hole;
        const inJ = j >= -hole && j < hole;
        if (inI && inJ) continue;
        const corners = [vert(i * c, j * c), vert((i + 1) * c, j * c), vert((i + 1) * c, (j + 1) * c), vert(i * c, (j + 1) * c)];
        // a cell touching the finer ring has that ring's extra vertex in the middle of the shared edge:
        // fan round it so the two rings meet without a T-junction
        let edge = -1;
        let mid = 0;
        if (hole && inI && j === -hole - 1) {
          edge = 2; // far-z edge, between corners 2 and 3
          mid = vert(i * c + c / 2, (j + 1) * c);
        } else if (hole && inI && j === hole) {
          edge = 0;
          mid = vert(i * c + c / 2, j * c);
        } else if (hole && inJ && i === -hole - 1) {
          edge = 1;
          mid = vert((i + 1) * c, j * c + c / 2);
        } else if (hole && inJ && i === hole) {
          edge = 3;
          mid = vert(i * c, j * c + c / 2);
        }
        if (edge < 0) {
          tri(corners[0], corners[1], corners[2]);
          tri(corners[0], corners[2], corners[3]);
        } else {
          for (let k = 1; k <= 3; k++) tri(mid, corners[(edge + k) % 4], corners[(edge + k + 1) % 4]);
        }
      }
    }
  }

  // apron: square rings scaled out from the last ring's rim, flat, reaching well past the horizon
  const c = 2 ** (LEVELS - 1);
  const B = M * c;
  const rim = [];
  for (let i = -M; i < M; i++) rim.push([i * c, -B]);
  for (let j = -M; j < M; j++) rim.push([B, j * c]);
  for (let i = M; i > -M; i--) rim.push([i * c, B]);
  for (let j = M; j > -M; j--) rim.push([-B, j * c]);
  let inner = rim.map(([x, z]) => vert(x, z));
  for (const scale of APRON) {
    const outer = rim.map(([x, z]) => {
      positions.push(x * scale * SPACING, 0, z * scale * SPACING);
      return positions.length / 3 - 1;
    });
    for (let k = 0; k < rim.length; k++) {
      const k1 = (k + 1) % rim.length;
      tri(inner[k], inner[k1], outer[k1]);
      tri(inner[k], outer[k1], outer[k]);
    }
    inner = outer;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(positions.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));
  return geo;
}

const VERT = /* glsl */ `
  uniform float uWavePhase[${WAVES.length}];
  uniform float uWaveScale;
  varying vec3 vWorldPos;
  varying vec2 vLocal;
  #include <common>
  #include <fog_pars_vertex>
  ${OCEAN_HEIGHT_GLSL}

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.y += seaHeight(position.xz, distance(world.xz, cameraPosition.xz));
    vWorldPos = world.xyz;
    vLocal = position.xz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const rippleGLSL = RIPPLES.map((r, i) => {
  const c = Math.cos(r.angle);
  const s = Math.sin(r.angle);
  return `
    {
      mat2 m = mat2(${glf(c)}, ${glf(s)}, ${glf(-s)}, ${glf(c)});
      vec3 t = texture2D(uRipples, m * p * ${glf(1 / r.tile)} + uRippleOffset[${i}]).rgb;
      float keep = 1.0 - smoothstep(0.5, 4.5, log2(max(foot * ${glf(256 / r.tile)}, 1e-4)));
      g += ((t.rg - 0.5) * m) * (${glf(2 * RIPPLE_RANGE * r.strength)} * uRippleAmount);
      lost += (1.0 - keep * keep) * ${glf(r.strength * r.strength)} * uRippleAmount * uRippleAmount;
      chop += (t.b - 0.5) * ${glf(r.strength)};
    }`;
}).join('');

const FRAG = /* glsl */ `
  uniform float uWavePhase[${WAVES.length}];
  uniform float uWaveScale;
  uniform sampler2D uRipples;
  uniform vec2 uRippleOffset[${RIPPLES.length}];
  uniform float uRippleAmount;
  uniform vec3 uDeep;
  uniform vec3 uCrest;
  uniform vec3 uGlitter;
  uniform vec3 uSea; // x: distance at which the surface has dissolved into the horizon, y: smallest glint roughness
                     // (slope variance), z: brightness ceiling of the glitter
  varying vec3 vWorldPos;
  varying vec2 vLocal;
  #include <common>
  #include <fog_pars_fragment>
  ${SKY_GLSL}
  ${glslSeaSlope()}

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    vec2 p = vLocal;
    vec2 dpx = dFdx(p);
    vec2 dpy = dFdy(p);

    // the big waves, analytically; whatever a pixel is too large to resolve comes back as roughness in 'lost'
    float lost;
    vec3 wave = seaSlope(p, dpx, dpy, lost);
    vec2 g = wave.xy;

    // ripples: metres of sea per pixel along the short axis of the footprint (stretched ones are anisotropically
    // filtered) decides how much of each layer survives minification
    float fa = length(dpx);
    float fb = length(dpy);
    float foot = max(min(fa, fb), max(fa, fb) * 0.125);
    float chop = 0.0;${rippleGLSL}

    vec3 N = normalize(vec3(-g.x, 1.0, -g.y));

    // body colour, lifted at the crests, under a Fresnel reflection of the sky
    float NV = clamp(dot(N, V), 0.0, 1.0);
    float fres = 0.02 + 0.98 * pow(1.0 - NV, 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.03;
    // wave faces turned toward the moon scatter a little more light out of the body; swell crests run lighter
    vec3 L = normalize(vec3(uMoonDir.x, 0.35, uMoonDir.z));
    float scatter = clamp(dot(N, L) * 2.2 - 0.55, 0.0, 1.0);
    vec3 col = uDeep * (0.72 + 0.62 * scatter) + uCrest * smoothstep(0.05, 0.85, wave.z + chop * 0.6);
    col = mix(col, skyGradient(normalize(R)), fres);

    // moon glitter: the chance that a wave facet here mirrors the moon into the eye. Resolved slopes give separate
    // sparkles; unresolved roughness spreads them into the smooth road that runs to the horizon.
    vec3 H = normalize(V + uMoonDir);
    vec2 miss = -H.xz / max(H.y, 0.05) - g;
    float var = uSea.y + lost;
    float facets = exp(-0.5 * dot(miss, miss) / var) / (6.2831853 * var);
    float mirror = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
    float glint = mirror * facets / (4.0 * max(V.y, 0.07));

    if (!gl_FrontFacing) {
      // seen from below (a camera that dipped under a crest): just dark water
      col = uDeep * 0.5;
      glint = 0.0;
    }

    float fogF = 0.0;
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        fogF = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
    #endif
    fogF = max(fogF, smoothstep(uSea.x * 0.5, uSea.x * 0.94, dist));

    // far water takes the colour the sky has at the horizon in that direction, so the horizon line dissolves;
    // the glitter is far brighter than the screen can show, so it is fogged first and limited afterwards
    vec3 horizonCol = skyGradient(normalize(vec3(-V.x, 0.0, -V.z) + vec3(1e-4, 0.0, 0.0)));
    vec3 glitter = uGlitter * (glint * (1.0 - fogF));
    col = mix(col, horizonCol, fogF) + uSea.z * (1.0 - exp(-glitter / uSea.z));

    gl_FragColor = vec4(seaDither(col), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Ocean {
  /**
   * @param {{ skyUniforms: object }} opts  uniforms from Sky.createSkyUniforms(), shared with the dome
   */
  constructor({ skyUniforms }) {
    this.wavePhase = new Float32Array(WAVES.length);
    this.rippleOffset = RIPPLES.map(() => new THREE.Vector2());
    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...skyUniforms,
      uWavePhase: { value: this.wavePhase },
      uWaveScale: { value: 1 },
      uRipples: { value: rippleTexture() },
      uRippleOffset: { value: this.rippleOffset },
      uRippleAmount: { value: 1 },
      uDeep: { value: new THREE.Color(PALETTE.sea) },
      uCrest: { value: new THREE.Color(PALETTE.seaHighlight).multiplyScalar(0.045) },
      uGlitter: { value: new THREE.Color(PALETTE.moon).multiplyScalar(0.32) },
      uSea: { value: new THREE.Vector3(OCEAN_RADIUS, 0.0012, 1.35) },
    };
    this.material = new THREE.ShaderMaterial({
      name: 'SeascapeOcean',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(buildGeometry(), this.material);
    this.mesh.name = 'Ocean';
    this.mesh.frustumCulled = false; // it surrounds the camera and is displaced on the GPU
  }

  /**
   * Position the ripple layers for a mesh origin and wave-clock time (wrapped in double precision).
   */
  setRipples(originX, originZ, time) {
    for (let i = 0; i < RIPPLES.length; i++) {
      const r = RIPPLES[i];
      const c = Math.cos(r.angle);
      const s = Math.sin(r.angle);
      const x = originX - r.drift[0] * time;
      const z = originZ - r.drift[1] * time;
      const u = (c * x - s * z) / r.tile;
      const v = (s * x + c * z) / r.tile;
      this.rippleOffset[i].set(u - Math.floor(u), v - Math.floor(v));
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.uniforms.uRipples.value.dispose();
    this.material.dispose();
  }
}
