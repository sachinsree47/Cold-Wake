// Shared pieces of the staircase water (StairWater.js, StairPool.js):
//
//   GAP                  the torn-out middle of the second flight (STAIRCASE.gap): { x0, x1, lowY, topY, from, to }
//                        x0..x1 the missing treads, lowY the top of the tread below the hole, topY the upper edge's top
//   GAP_PASS             how much of a surge (and of the steady flow) still runs below the gap when it is open
//   THROW                how far (m) the water shoots past a nosing before it lands, at full flow
//   gapFall(poolLevel, out?)  the free fall off the gap's upper edge: { x0, y0, drop, throw, xl, yl } (drop to the pool
//                        surface in the cavity, or to the cavity floor y = 0 if the pool is lower)
//   treadMissing(t, gap) is this TREADS entry torn out when the gap is open
//   linkOf(parent)       { water, pool } built on the same parent find each other here (the pool follows water.setGap)
//   envUniforms()        uniforms for the fake reflection of the hall (view-space up, the two chandeliers' glows)
//   trackEnv(mesh, u)    keeps those uniforms in step with the camera and the chandelier lights at render time
//   STAIR_GLSL           stairH(x) (the floor under x: 0 in the cavity under flight 2 while the gap is open),
//                        stairSlope(x), toRiser(x), gapMul(x); expects `uniform float uGap;` declared before it
//   ENV_GLSL             stairEnv(R, P): what a water surface mirrors in view-space direction R from P

import * as THREE from 'three';
import { STAIRCASE } from '../../../config.js';
import { STAIR, HZ, SZ, NEWELS } from '../layout.js';

const f = (v) => v.toFixed(4);

export const GAP = Object.freeze({
  from: STAIRCASE.gap.from,
  to: STAIRCASE.gap.to,
  x0: STAIR.f2x0 + STAIRCASE.gap.from * STAIR.going,
  x1: STAIR.f2x0 + STAIRCASE.gap.to * STAIR.going,
  lowY: STAIR.landY + STAIRCASE.gap.from * STAIR.rise,
  topY: STAIR.landY + (STAIRCASE.gap.to + 1) * STAIR.rise,
});
export const GAP_PASS = 0.32;
export const GAP_V = 1.6; // m/s, the sheet's speed off the edge (it curls down steeply into the cavity)
export const THROW = 0.11;

export function gapFall(poolLevel, out = {}) {
  const floor = Number.isFinite(poolLevel) ? Math.max(poolLevel, 0) : 0;
  const drop = Math.max(0.3, GAP.topY - floor);
  const thr = GAP_V * Math.sqrt((2 * drop) / 9.81);
  out.x0 = GAP.x1;
  out.y0 = GAP.topY;
  out.drop = drop;
  out.throw = thr;
  out.xl = GAP.x1 - thr;
  out.yl = GAP.topY - drop;
  return out;
}

export function treadMissing(t, gap) {
  return !!gap && t.flight === 2 && t.index >= GAP.from && t.index < GAP.to;
}

const links = new WeakMap();
export function linkOf(parent) {
  let l = links.get(parent);
  if (!l) links.set(parent, (l = { water: null, pool: null }));
  return l;
}

export function envUniforms() {
  return {
    uUpV: { value: new THREE.Vector3(0, 1, 0) },
    uGlowP: { value: [new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, 50, 0)] },
    uGlowC: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  };
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const GLOW_K = 0.0055; // light intensity (cd) -> brightness of its mirrored glow

/** Hook mesh.onBeforeRender so the env uniforms follow the camera and the chandeliers (found once by name). */
export function trackEnv(mesh, u) {
  let scene = null;
  let lights = [];
  mesh.onBeforeRender = (renderer, sc, camera) => {
    if (sc !== scene) {
      scene = sc;
      lights = [];
      sc.traverse((o) => {
        if ((o.isPointLight || o.isSpotLight) && /chandelier/i.test(o.name) && lights.length < 2) lights.push(o);
      });
    }
    _m.copy(camera.matrixWorldInverse);
    u.uUpV.value.set(0, 1, 0).transformDirection(_m);
    for (let i = 0; i < 2; i++) {
      const L = lights[i];
      if (L) {
        _v.setFromMatrixPosition(L.matrixWorld).applyMatrix4(_m);
        u.uGlowP.value[i].copy(_v);
        const k = L.intensity * GLOW_K;
        u.uGlowC.value[i].set(L.color.r * k, L.color.g * k, L.color.b * k);
      } else u.uGlowC.value[i].set(0, 0, 0);
    }
  };
}

export const STAIR_GLSL = /* glsl */ `
  float stairH(float x) {
    if (x < ${f(STAIR.f1x0)}) return 0.0;
    if (x < ${f(STAIR.f1x1)}) return (floor((x - ${f(STAIR.f1x0)}) / ${f(STAIR.going)}) + 1.0) * ${f(STAIR.rise)};
    if (x < ${f(STAIR.f2x0)}) return ${f(STAIR.landY)};
    if (x < ${f(STAIR.f2x1)}) {
      if (uGap > 0.5) return 0.0;
      return ${f(STAIR.landY)} + (floor((x - ${f(STAIR.f2x0)}) / ${f(STAIR.going)}) + 1.0) * ${f(STAIR.rise)};
    }
    return ${f(STAIR.topY)};
  }
  float stairStep(float x) {
    if (x < ${f(STAIR.f1x0)}) return 0.0;
    if (x < ${f(STAIR.f1x1)}) return (floor((x - ${f(STAIR.f1x0)}) / ${f(STAIR.going)}) + 1.0) * ${f(STAIR.rise)};
    if (x < ${f(STAIR.f2x0)}) return ${f(STAIR.landY)};
    if (x < ${f(STAIR.f2x1)}) return ${f(STAIR.landY)} + (floor((x - ${f(STAIR.f2x0)}) / ${f(STAIR.going)}) + 1.0) * ${f(STAIR.rise)};
    return ${f(STAIR.topY)};
  }
  float stairSlope(float x) {
    if (x < ${f(STAIR.f1x0)}) return 0.0;
    if (x < ${f(STAIR.f1x1)}) return (x - ${f(STAIR.f1x0)}) / ${f(STAIR.going)} * ${f(STAIR.rise)};
    if (x < ${f(STAIR.f2x0)}) return ${f(STAIR.landY)};
    if (x < ${f(STAIR.f2x1)}) return ${f(STAIR.landY)} + (x - ${f(STAIR.f2x0)}) / ${f(STAIR.going)} * ${f(STAIR.rise)};
    return ${f(STAIR.topY)};
  }
  // distance up the stairs (+x) to the next riser face (large if none ahead in this flight)
  float toRiser(float x) {
    float g = ${f(STAIR.going)};
    if (x < ${f(STAIR.f1x0)}) return ${f(STAIR.f1x0)} - x;
    if (x < ${f(STAIR.f1x1)}) return (floor((x - ${f(STAIR.f1x0)}) / g) + 1.0) * g + ${f(STAIR.f1x0)} - x;
    if (x < ${f(STAIR.f2x0)}) return ${f(STAIR.f2x0)} - x;
    if (x < ${f(STAIR.f2x1)}) return (floor((x - ${f(STAIR.f2x0)}) / g) + 1.0) * g + ${f(STAIR.f2x0)} - x;
    return 9.0;
  }
  float gapMul(float x) {
    if (uGap < 0.5 || x >= ${f(GAP.x1)}) return 1.0;
    if (x >= ${f(GAP.x0)}) return 0.0;
    return ${f(GAP_PASS)};
  }
  // 1 at the banister posts and the newels (water piles up and foams round them), 0 away from them
  float postFoam(vec2 p, float r0, float r1) {
    float az = abs(p.y);
    float d = 9.0;
    ${NEWELS.map((x) => `d = min(d, length(vec2(p.x - ${f(x)}, az - ${f(SZ)})));`).join('\n    ')}
    return 1.0 - smoothstep(r0, r1, d);
  }
  float wallFoam(float z, float w) {
    return smoothstep(${f(HZ)} - w, ${f(HZ - 0.02)}, abs(z));
  }
`;

export const ENV_GLSL = /* glsl */ `
  uniform vec3 uUpV;
  uniform vec3 uGlowP[2];
  uniform vec3 uGlowC[2];
  // a soft shoulder on lit foam: white water under a chandelier stays just under the bloom threshold (no glowing
  // blobs); only the specular glints are let through brighter
  vec3 waterShoulder(vec3 c) {
    float L = max(max(c.r, c.g), c.b);
    if (L <= 0.4) return c;
    float Lc = 0.4 + 0.24 * (1.0 - exp(-(L - 0.4) / 0.24));
    return c * (Lc / L);
  }
  // bump mapping from a scalar height in screen space (three's perturbNormalArb): the relief of foam
  vec3 foamBump(vec3 pos, vec3 n, float h, float scale) {
    vec3 sx = dFdx(pos);
    vec3 sy = dFdy(pos);
    vec3 r1 = cross(sy, n);
    vec3 r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec2 dh = vec2(dFdx(h), dFdy(h)) * scale;
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    vec3 nn = abs(det) * n - grad;
    float l = length(nn);
    return l > 1e-8 ? nn / l : n;
  }
  vec3 stairEnv(vec3 R, vec3 P) {
    float up = dot(R, uUpV);
    // the hall mirrored: dark mahogany low down, the warm gilt-lit panelling and ceiling higher up
    vec3 c = mix(vec3(0.004, 0.0035, 0.003), vec3(0.055, 0.036, 0.02), smoothstep(-0.05, 0.75, up));
    for (int i = 0; i < 2; i++) {
      vec3 L = normalize(uGlowP[i] - P);
      float g = max(dot(R, L), 0.0);
      float g2 = g * g;
      float g8 = g2 * g2 * g2 * g2;
      float g64 = g8 * g8 * g8 * g8 * g8 * g8 * g8 * g8;
      c += uGlowC[i] * (g64 * g64 * 0.9 + g8 * g8 * 0.05);
    }
    return c;
  }
`;
