// The night sky: a gradient dome carrying the moon, its halo, the Milky Way and thin horizon clouds, plus a few
// thousand point stars. Everything is drawn as pure directions (the camera's translation is ignored in the vertex
// shaders and depth is pinned to the far plane), so the sky can never lag behind the camera or be clipped by it.

import * as THREE from 'three';
import { PALETTE } from '../../config.js';
import { RNG, TAU } from '../../core/mathx.js';
import { skyNoiseTexture, moonTexture, MOON_DISC } from './paint.js';

/** Angular radius of the moon's disc (radians). About five times the real thing, as films and games draw it. */
export const MOON_RADIUS = 0.023;

/**
 * GLSL shared by the dome and the ocean (which reflects the sky and fades into it at the horizon):
 *   vec3 skyGradient(vec3 dir)   the sky without stars or the moon's disc
 *   vec3 seaDither(vec3 col)     +/- half a display step of static noise; hides banding in the dark gradients
 */
export const SKY_GLSL = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGlowColor;
  uniform vec3 uMoonDir;
  uniform vec3 uSkyParams; // x: haze falloff with elevation, y: horizon glow under the moon, z: moon halo

  vec3 skyGradient(vec3 d) {
    float e = max(d.y, 0.0);
    vec3 col = mix(uZenith, uHorizon, exp(-e * uSkyParams.x));
    float cm = max(dot(d, uMoonDir), 0.0);
    float az = max(dot(normalize(d.xz + vec2(1e-5)), normalize(uMoonDir.xz)), 0.0);
    float glow = uSkyParams.y * pow(az, 5.0) * exp(-e * 4.5);
    float halo = uSkyParams.z * (0.5 * pow(cm, 14.0) + 1.5 * pow(cm, 180.0));
    return col + uGlowColor * (glow + halo);
  }

  vec3 seaDither(vec3 col) {
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    vec3 s = sqrt(max(col, 0.0)) + n / 255.0;
    return s * s;
  }
`;

/** Uniforms behind SKY_GLSL. One set is shared (by reference) between the dome and the ocean material. */
export function createSkyUniforms(moonDir) {
  return {
    uZenith: { value: new THREE.Color(PALETTE.nightSky) },
    uHorizon: { value: new THREE.Color(PALETTE.fogSea) },
    uGlowColor: { value: new THREE.Color(0x1d3558) },
    uMoonDir: { value: moonDir },
    uSkyParams: { value: new THREE.Vector3(7, 1, 1) },
  };
}

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position.z = gl_Position.w; // on the far plane
  }
`;

const DOME_FRAG = /* glsl */ `
  uniform sampler2D uSkyNoise;
  uniform sampler2D uMoonMap;
  uniform vec3 uMoonX;
  uniform vec3 uMoonY;
  uniform vec3 uMoonTint;
  uniform vec3 uMoon;     // x: 1 / tan(half-size of the moon texture), y: brightness, z: visibility through the haze
  uniform vec3 uBandN;    // Milky Way: normal of its great circle, then two axes in its plane
  uniform vec3 uBandU;
  uniform vec3 uBandV;
  uniform vec3 uMilkyColor;
  uniform vec3 uStarHaze; // x, y: elevation range over which starlight emerges from the haze, z: overall visibility
  uniform float uCloudDrift;
  varying vec3 vDir;
  ${SKY_GLSL}

  void main() {
    vec3 d = normalize(vDir);
    vec3 col = skyGradient(d);
    float vis = smoothstep(uStarHaze.x, uStarHaze.y, d.y) * uStarHaze.z;

    // Milky Way: a cloudy band of light along a great circle, split by a dark rift
    float b = dot(d, uBandN);
    float along = atan(dot(d, uBandV), dot(d, uBandU));
    vec3 n = textureLod(uSkyNoise, vec2(along * (3.0 / 6.2831853), b * 1.3 + 0.5), 0.0).rgb;
    float rift = smoothstep(0.42, 0.62, n.g) * exp(-b * b / 0.004);
    col += uMilkyColor * (exp(-b * b / 0.024) * (0.18 + 1.5 * n.r * n.r) * (1.0 - 0.75 * rift) * vis);

    // thin cloud streaks lying low on the horizon, silvered where they pass under the moon
    float az = atan(d.z, d.x);
    vec2 cuv = vec2(az * (4.0 / 6.2831853) + uCloudDrift, d.y * 6.5 + 0.31);
    float c = textureLod(uSkyNoise, cuv, 0.0).r * 0.62 + textureLod(uSkyNoise, cuv * vec2(2.0, 2.6) + 0.37, 0.0).b * 0.38;
    float cloud = smoothstep(0.5, 0.74, c) * smoothstep(0.012, 0.05, d.y) * (1.0 - smoothstep(0.08, 0.19, d.y));
    float cm = max(dot(d, uMoonDir), 0.0);
    vec3 cloudCol = uHorizon * 1.35 + uGlowColor * (0.25 + 2.2 * pow(cm, 6.0)) * uSkyParams.z;
    col = mix(col, cloudCol, cloud * 0.55 * uStarHaze.z);

    // the moon: corona, then the disc projected on the plane facing it
    col += uMoonTint * (uMoon.z * 0.07 * pow(cm, 2600.0));
    vec2 q = vec2(dot(d, uMoonX), dot(d, uMoonY)) * (uMoon.x / max(cm, 0.2));
    vec3 m = texture2D(uMoonMap, clamp(q * 0.5 + 0.5, 0.0, 1.0)).rgb;
    float disc = m.g * step(0.5, cm) * step(max(abs(q.x), abs(q.y)), 1.0);
    vec3 moonCol = mix(uMoonTint, uMoonTint * vec3(0.86, 0.93, 1.0), m.b) * (m.r * m.r * uMoon.y);
    // the unlit limb is as dark as the sky behind it, so the disc only ever adds light
    col += moonCol * (disc * uMoon.z);

    gl_FragColor = vec4(seaDither(col), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const STAR_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute vec2 aStar; // x: size in pixels at 720p, y: twinkle phase
  uniform float uTime;
  uniform float uPixelScale;
  uniform vec3 uStarHaze;
  varying vec3 vColor;
  void main() {
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position.z = gl_Position.w;
    float twinkle = 1.0 + 0.22 * sin(uTime * (1.3 + 2.9 * fract(aStar.y * 7.31)) + aStar.y * 6.2831853);
    vColor = aColor * (twinkle * smoothstep(uStarHaze.x, uStarHaze.y, position.y) * uStarHaze.z);
    gl_PointSize = aStar.x * uPixelScale;
  }
`;

const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float a = 1.0 - smoothstep(0.08, 0.25, dot(q, q));
    gl_FragColor = vec4(vColor * a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// star tints (linear-ish multipliers): mostly white, some blue-white, a few warm
const STAR_TINTS = [
  [1.0, 1.0, 1.0],
  [1.0, 1.0, 1.0],
  [0.78, 0.86, 1.0],
  [0.85, 0.92, 1.0],
  [1.0, 0.93, 0.8],
  [1.0, 0.82, 0.66],
];

function buildStars(seed, moonDir, band) {
  const rng = new RNG(seed * 7919 + 13);
  const positions = [];
  const colors = [];
  const stars = [];
  const dir = new THREE.Vector3();
  const moonCos = Math.cos(MOON_RADIUS * 2.2);
  const push = (brightness, size) => {
    if (dir.y < -0.03 || dir.dot(moonDir) > moonCos) return;
    const tint = rng.pick(STAR_TINTS);
    positions.push(dir.x, dir.y, dir.z);
    colors.push(tint[0] * brightness, tint[1] * brightness, tint[2] * brightness);
    stars.push(size, rng.next());
  };
  // the general field: many faint stars, few bright ones
  for (let i = 0; i < 2300; i++) {
    const y = rng.range(-0.03, 1);
    const a = rng.range(0, TAU);
    const r = Math.sqrt(1 - y * y);
    dir.set(Math.cos(a) * r, y, Math.sin(a) * r);
    const m = Math.pow(rng.next(), 3.4);
    push(0.1 + 0.75 * m, 1.5 + 1.5 * m);
  }
  // the Milky Way: a dense ribbon of faint stars scattered round its great circle
  for (let i = 0; i < 1900; i++) {
    const a = rng.range(0, TAU);
    const off = rng.gauss() * 0.085;
    dir
      .copy(band.u)
      .multiplyScalar(Math.cos(a))
      .addScaledVector(band.v, Math.sin(a))
      .addScaledVector(band.n, off)
      .normalize();
    const m = Math.pow(rng.next(), 4);
    push(0.07 + 0.45 * m, 1.4 + 1.1 * m);
  }
  // a handful of first-magnitude stars that carry a little bloom
  for (let i = 0; i < 14; i++) {
    const y = rng.range(0.12, 0.95);
    const a = rng.range(0, TAU);
    const r = Math.sqrt(1 - y * y);
    dir.set(Math.cos(a) * r, y, Math.sin(a) * r);
    push(rng.range(1.0, 1.5), rng.range(3.0, 3.8));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aStar', new THREE.Float32BufferAttribute(stars, 2));
  return geo;
}

export class Sky {
  /**
   * @param {{ seed?: number, moonDir: THREE.Vector3, uniforms: object }} opts  uniforms from createSkyUniforms()
   */
  constructor({ seed = 1, moonDir, uniforms }) {
    // Milky Way: a great circle rising over the bow, arching high across the starboard sky, well clear of the moon
    const n = new THREE.Vector3(0.25, 0.55, -0.8).normalize();
    const u = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize(); // highest point of the band
    const band = { n, u, v: new THREE.Vector3().crossVectors(n, u) };

    // tangent frame of the moon's disc
    const moonX = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), moonDir).normalize();
    const moonY = new THREE.Vector3().crossVectors(moonDir, moonX).normalize();

    this.starHaze = new THREE.Vector3(0.02, 0.16, 1);
    this.moon = new THREE.Vector3(MOON_DISC / Math.tan(MOON_RADIUS), 0.9, 1);

    this.domeMaterial = new THREE.ShaderMaterial({
      name: 'SeascapeSky',
      uniforms: {
        ...uniforms,
        uSkyNoise: { value: skyNoiseTexture() },
        uMoonMap: { value: moonTexture() },
        uMoonX: { value: moonX },
        uMoonY: { value: moonY },
        uMoonTint: { value: new THREE.Color(PALETTE.moon) },
        uMoon: { value: this.moon },
        uBandN: { value: band.n },
        uBandU: { value: band.u },
        uBandV: { value: band.v },
        uMilkyColor: { value: new THREE.Color(0x232c47) },
        uStarHaze: { value: this.starHaze },
        uCloudDrift: { value: 0 },
      },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    // from the zenith down to 15 degrees below the horizon: the sea covers the rest
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, (105 * Math.PI) / 180), this.domeMaterial);
    this.dome.name = 'SkyDome';
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;

    this.starMaterial = new THREE.ShaderMaterial({
      name: 'SeascapeStars',
      uniforms: {
        uTime: { value: 0 },
        uPixelScale: { value: 1 },
        uStarHaze: { value: this.starHaze },
      },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(buildStars(seed, moonDir, band), this.starMaterial);
    this.stars.name = 'Stars';
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -900;
  }

  /**
   * @param {number} time            wave clock (twinkle, cloud drift)
   * @param {number} bufferHeight    height of the drawing buffer in pixels (keeps stars the same apparent size)
   */
  update(time, bufferHeight) {
    // both clocks are wrapped in double precision so a long-running title screen never loses float accuracy
    this.domeMaterial.uniforms.uCloudDrift.value = (time * 0.0005) % 1;
    this.starMaterial.uniforms.uTime.value = time % 4096;
    this.starMaterial.uniforms.uPixelScale.value = Math.min(3, Math.max(0.8, bufferHeight / 720));
  }

  dispose() {
    this.dome.geometry.dispose();
    this.stars.geometry.dispose();
    this.domeMaterial.uniforms.uSkyNoise.value.dispose();
    this.domeMaterial.uniforms.uMoonMap.value.dispose();
    this.domeMaterial.dispose();
    this.starMaterial.dispose();
  }
}
