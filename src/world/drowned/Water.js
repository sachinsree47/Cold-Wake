// Water - the sea in the drowned passage (Part 5), drawn as ONE double-sided surface that is exactly the surface of
// waterModel.js: the sea plane under the flat deck heads (passage, cross lobby, galley, shop, the foot of the stair
// well), the trapped air of the lay-light well and the galley hood (each at its own lip-limited plane), the open stair
// well and the deck above it; and since WP30 the sea standing over the floor of the lobby on the deck above round the
// lay-light (a thin sheet round the opening once the sea is over that floor), and in the well itself once its glass is
// broken (setWellOpen: the well is then open, its surface the sea's, rising past the deck head). Where a plane would
// lie inside a deck head, a wall's foot or a step it is discarded.
//
// Stock MeshPhongMaterial with a shader injection, so every scene light (the passage lamps, the green emergency
// lamps, the cable's sparks, the level's torch) glints on it.
//   * FROM ABOVE (since WP30 the only way it is seen, from the boat): black, heavy water. A REAL MIRROR: the room is
//     rendered from below the sea plane into a half-size target each frame (the planar reflection, with an oblique
//     clip at the plane) and the surface shows it through its ripples by the Fresnel term - the deck head and the
//     walls lit by the torch, what floats, the boat, the lamps. Where the camera is below the plane, or for the well's
//     trapped air, an analytic box mirror stands in (the room it lies in traced in the shader). The torch's beam makes
//     a patch on it (a little diffuse light in the murk, specks afloat that catch it), its glint breaks on the
//     ripples; deep it is near opaque, at the edge thin and clear over the linoleum with a crisp meniscus line; a green
//     glow comes up through it over the emergency lamps under it.
//   * FROM BELOW: total internal reflection outside Snell's window, the air side through the window, and a rippling
//     silver sheen wherever there is AIR above (airAt in waterModel.js).
//
//   new Water(parent, opts = {})      opts.reflect (default true where there is a DOM): the planar mirror
//   setLine(x), line                  the waterline on the floor (NaN ignored; clamped -30 .. length + 2)
//   setWellOpen(open), wellOpen       the lay-light's glass is gone (Laylight.break)
//   levelAt(x)                        the sea's height over the floor at x (clamped at 0)
//   airAt(x, z) -> y | null           waterModel.airAt at the current line (and the well's state)
//   ripple(x, z, strength)            rings spreading on the surface from there (16 at once, oldest replaced)
//   setLights({ main, emergency, spark: [x, y, z, k], door })   what the stand-in mirror shows lit (DrownedDeck passes it)
//   isUnder(p)                        is the passage-local point p in water (below the surface, inside the set)
//   mesh, material, update(dt, time), dispose()

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { L, HZ, H, END, RISE, TAN, WELL, SHOP, GALLEY, STAIR, BULKHEADS, BOWLS, EMERGENCY, DOOR, WIRELESS_DOOR, UPPER, LAYLIGHT } from './layout.js';
import { POCKETS, AIR_GAP, airAt, pocketLine, seaLevel } from './waterModel.js';
import { noiseTexture, rippleTexture } from '../stair/water/textures.js';
import { DROWNED } from '../../config.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : v.toFixed(5));
const v3 = (x, y, z) => `vec3(${f(x)}, ${f(y)}, ${f(z)})`;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const KICKS = 16;
const WELLP = POCKETS[0];
const HOODP = POCKETS[1];
const CO = { x0: LAYLIGHT.x0 - LAYLIGHT.cw, x1: LAYLIGHT.x1 + LAYLIGHT.cw, z0: LAYLIGHT.z0 - LAYLIGHT.cw, z1: LAYLIGHT.z1 + LAYLIGHT.cw };

/** Region ids: 0 the sea under flat deck heads, 1 the lay-light well, 2 the galley hood, 3 the stair well and deck above,
 *  4 the lobby round the lay-light on the deck above. */
function surfaceGeometry() {
  const pos = [];
  const reg = [];
  const idx = [];
  const grid = (x0, x1, z0, z1, nx, nz, r) => {
    const base = pos.length / 3;
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        pos.push(x0 + ((x1 - x0) * i) / nx, 0, z0 + ((z1 - z0) * j) / nz);
        reg.push(r);
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        const c = a + nx + 1;
        // wound so the front face looks up (+y)
        idx.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
  };
  grid(0, END, -HZ, HZ, 170, 12, 0);
  grid(STAIR.top, END, STAIR.z0, -HZ, 20, 5, 0);
  grid(GALLEY.x0, GALLEY.x1, HZ, GALLEY.z1, 28, 14, 0);
  grid(SHOP.x0, SHOP.x1, SHOP.z0, -HZ, 18, 11, 0);
  grid(WELL.x0, WELL.x1, WELL.z0, WELL.z1, 8, 8, 1);
  grid(HOODP.x0, HOODP.x1, HOODP.z0, HOODP.z1, 8, 8, 2);
  grid(STAIR.landX0, END, STAIR.z0, STAIR.z1, 34, 6, 3);
  grid(UPPER.x0, UPPER.x1, UPPER.z0, UPPER.z1, 26, 13, 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setAttribute('aReg', new THREE.Float32BufferAttribute(reg, 1));
  g.setIndex(idx);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.5, -1, SHOP.z0 - 0.2), new THREE.Vector3(END + 0.5, STAIR.ceil + 0.5, GALLEY.z1 + 0.2));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

const GLSL_COMMON = /* glsl */ `
  #define TANT ${f(TAN)}
  uniform float uTime;
  uniform vec4 uLines;
  uniform vec3 uCamL;
  uniform float uMain;
  uniform float uEmer;
  uniform vec4 uSpark;
  uniform float uDoor;
  uniform float uWell;
  uniform vec4 uKick[${KICKS}];
  uniform sampler2D uRipple;
  uniform sampler2D uNoise;
  varying vec3 vL;
  varying float vReg;
  varying vec3 vTanX;
  varying vec3 vTanZ;
  varying vec4 vRef;
  vec2 wG;
  float stairStep(float x) {
    if (x >= ${f(STAIR.foot)}) return 0.0;
    if (x <= ${f(STAIR.top)}) return ${f(RISE)};
    return ceil((${f(STAIR.foot)} - x) / ${f(STAIR.g)} - 1e-4) * ${f(STAIR.r)};
  }
  bool inRect(vec2 p, float x0, float x1, float z0, float z1) { return p.x >= x0 && p.x <= x1 && p.y >= z0 && p.y <= z1; }
  bool inBand(vec2 p) { return inRect(p, ${f(STAIR.landX0 - 0.05)}, ${f(END + 0.1)}, ${f(STAIR.z0 - 0.05)}, ${f(STAIR.z1 + 0.02)}); }
  bool upperReg(float reg) { return reg > 3.5 || (reg > 0.5 && reg < 1.5 && uWell > 0.5); }
  // the light that reaches a point in the room (for the stand-in mirror): the passage lamps, the green lamps, the
  // sparks, the light under the wireless door, a breath of fill
  vec3 lightAt(vec3 Q, float sea) {
    vec3 c = vec3(0.003, 0.005, 0.005);
    bool passage = abs(Q.z) < ${f(HZ + 0.1)} && Q.y < ${f(H + 0.05)};
    if (passage) {
    ${BOWLS.filter((b) => b.lit).map((b) => `{ vec3 d = Q - ${v3(b.x, H - 0.15, 0)}; float down = smoothstep(-0.2, 0.4, -d.y / max(length(d), 1e-3)); c += vec3(1.0, 0.76, 0.48) * (uMain * (0.15 + 0.85 * down) / (0.35 + dot(d, d))); }`).join('\n    ')}
    { vec3 d = Q - uSpark.xyz; c += vec3(0.7, 0.85, 1.0) * (uSpark.w * 0.9 / (1.0 + 3.0 * dot(d, d))); }
    ${EMERGENCY.map((e) => `{ vec3 d = Q - ${v3(e.x, e.y, e.z - e.side * 0.12)}; c += vec3(0.22, 1.0, 0.45) * (uEmer * 0.6 / (0.25 + dot(d, d))); }`).join('\n    ')}
    } else {
      // the lobby on the deck above: its lamp, the light under the door
      { vec3 d = Q - ${v3(24.5, UPPER.ceil - 0.5, 0)}; c += vec3(1.0, 0.82, 0.6) * (1.6 / (0.6 + dot(d, d))); }
      { vec3 d = Q - ${v3(WIRELESS_DOOR.x - 0.2, RISE + 0.1, WIRELESS_DOOR.z)}; c += vec3(1.0, 0.7, 0.4) * (uDoor * 0.35 / (1.0 + 3.0 * dot(d, d))); }
    }
    return c;
  }
  // the room a point of the surface lies in, as a box
  void roomBox(vec3 P, float reg, out vec3 bmin, out vec3 bmax) {
    if (upperReg(reg)) { bmin = vec3(${f(UPPER.x0)}, ${f(RISE)}, ${f(UPPER.z0)}); bmax = vec3(${f(UPPER.x1)}, ${f(UPPER.ceil)}, ${f(UPPER.z1)}); return; }
    if (reg > 0.5 && reg < 1.5) { bmin = vec3(${f(WELL.x0)}, 0.0, ${f(WELL.z0)}); bmax = vec3(${f(WELL.x1)}, ${f(WELL.top)}, ${f(WELL.z1)}); return; }
    if (reg > 1.5 && reg < 2.5) { bmin = vec3(${f(HOODP.x0)}, 0.0, ${f(HOODP.z0)}); bmax = vec3(${f(HOODP.x1)}, ${f(HOODP.top)}, ${f(HOODP.z1)}); return; }
    if (reg > 2.5 || inBand(P.xz)) { bmin = vec3(${f(STAIR.landX0)}, 0.0, ${f(STAIR.z0)}); bmax = vec3(${f(END)}, ${f(STAIR.ceil)}, ${f(STAIR.z1)}); return; }
    if (P.z > ${f(HZ + 0.05)}) { bmin = vec3(${f(GALLEY.x0)}, 0.0, ${f(GALLEY.z0)}); bmax = vec3(${f(GALLEY.x1)}, ${f(H)}, ${f(GALLEY.z1)}); return; }
    if (P.z < ${f(-HZ - 0.05)}) { bmin = vec3(${f(SHOP.x0)}, 0.0, ${f(SHOP.z0)}); bmax = vec3(${f(SHOP.x1)}, ${f(H)}, ${f(SHOP.z1)}); return; }
    bmin = vec3(-0.9, 0.0, ${f(-HZ)}); bmax = vec3(${f(END)}, ${f(H)}, ${f(HZ)});
  }
  // trace a ray from P (inside the box) to what it meets: the colour there, lit
  vec3 roomEnv(vec3 P, vec3 R, float reg, float sea) {
    vec3 bmin; vec3 bmax;
    roomBox(P, reg, bmin, bmax);
    vec3 Rs = vec3(abs(R.x) < 1e-4 ? 1e-4 : R.x, abs(R.y) < 1e-4 ? 1e-4 : R.y, abs(R.z) < 1e-4 ? 1e-4 : R.z);
    vec3 tf = (mix(bmin, bmax, step(0.0, Rs)) - P) / Rs;
    float t = min(tf.x, min(tf.y, tf.z));
    int face = t == tf.y ? 1 : (t == tf.z ? 2 : 0);
    // the bulkheads across the passage (their doorways open)
    if (reg < 0.5 && abs(P.z) < ${f(HZ + 0.02)}) {
      ${BULKHEADS.map((bx) => `{ float tb = 1e9; if (P.x > ${f(bx + 0.11)} && Rs.x < 0.0) tb = (${f(bx + 0.11)} - P.x) / Rs.x; else if (P.x < ${f(bx - 0.11)} && Rs.x > 0.0) tb = (${f(bx - 0.11)} - P.x) / Rs.x; if (tb > 0.0 && tb < t) { vec3 Hb = P + R * tb; if (abs(Hb.z) > ${f(DOOR.halfZ)} || Hb.y > ${f(DOOR.top)}) { t = tb; face = 3; } } }`).join('\n      ')}
    }
    vec3 Hp = P + R * t;
    vec3 base;
    vec3 emit = vec3(0.0);
    if (face == 1) {
      if (R.y > 0.0) {
        // the boards, the beams across, the pipes along the starboard side
        float board = (0.78 + 0.22 * smoothstep(0.0, 0.1, fract(Hp.z * 6.0))) * (0.92 + 0.08 * sin(floor(Hp.z * 6.0) * 7.1));
        float beam = smoothstep(0.05, 0.08, 1.2 - abs(mod(Hp.x - 1.2, 2.4) - 1.2));
        float pipes = reg < 0.5 ? 1.0 - 0.75 * (1.0 - smoothstep(0.04, 0.06, abs(Hp.z - ${f(HZ - 0.12)}))) - 0.6 * (1.0 - smoothstep(0.025, 0.04, abs(Hp.z - ${f(HZ - 0.27)}))) : 1.0;
        base = vec3(0.62, 0.6, 0.56) * board * mix(0.45, 1.0, beam) * max(pipes, 0.2);
        if (reg > 0.5 && reg < 1.5 && uWell < 0.5) emit = vec3(0.4, 0.36, 0.28); // the frosted lay-light, lit from above
        if (reg > 1.5 && reg < 2.5) base = vec3(0.3, 0.3, 0.29);
        // the lamps in their bowls, seen in the mirror
        ${BOWLS.map((b) => `{ float d = length(Hp.xz - vec2(${f(b.x)}, 0.0)); emit += vec3(1.0, 0.82, 0.56) * (uMain * step((${f(b.x)} - uLines.x) * TANT, ${f(H - 0.15)}) * float(${b.lit ? 1 : 0}) * (smoothstep(0.2, 0.12, d) * 1.6 + 0.25 * exp(-d * d * 18.0))); }`).join('\n        ')}
      } else base = vec3(0.05, 0.04, 0.03);
    } else if (face == 3) {
      base = vec3(0.32, 0.3, 0.25);
    } else {
      float ry = Hp.y - bmin.y;
      base = ry < 0.95 ? vec3(0.13, 0.05, 0.028) : vec3(0.5, 0.46, 0.36);
      if (abs(ry - 0.9) < 0.025) base = vec3(0.6, 0.45, 0.18);
      if (ry < 0.13) base = vec3(0.06, 0.03, 0.02);
      if (reg > 1.5 && reg < 3.5) base = mix(base, vec3(0.34, 0.32, 0.28), 0.6);
      ${EMERGENCY.map((e) => `{ float d = length(Hp - ${v3(e.x, e.y, e.z)}); emit += vec3(0.25, 1.0, 0.5) * (uEmer * smoothstep(0.13, 0.05, d) * 1.4); }`).join('\n      ')}
    }
    return base * lightAt(Hp, sea) + emit;
  }
  // what the underside mirrors: the green-black water and the green lamps
  vec3 underEnv(vec3 P, vec3 R) {
    vec3 c = vec3(0.003, 0.016, 0.013) * (1.0 + uEmer * 0.6);
    ${EMERGENCY.map((e) => `{ vec3 d = ${v3(e.x, e.y, e.z)} - P; float dl = length(d); float g = max(dot(R, d / dl), 0.0); float g2 = g * g; float g8 = g2 * g2 * g2 * g2; c += vec3(0.25, 1.0, 0.5) * uEmer * (g8 * g8 * g8 * 0.9 + g8 * 0.06) / (1.0 + 0.12 * dl * dl); }`).join('\n    ')}
    { vec3 d = uSpark.xyz - P; float dl = length(d); float g = max(dot(R, d / dl), 0.0); float g8 = pow(g, 24.0); c += vec3(0.7, 0.85, 1.0) * uSpark.w * g8 * 1.2 / (1.0 + 0.2 * dl * dl); }
    return c;
  }
  vec2 ringGrad(vec2 p, vec2 c, float ph, float k) {
    vec2 d = p - c;
    float r = length(d) + 1e-4;
    float rr = 0.04 + ph * 1.5;
    float g = (r - rr) / (0.05 + ph * 0.06);
    // a train of two or three crests that weakens as it spreads
    float w = -2.0 * g * exp(-g * g) + 0.6 * sin(g * 3.0) * exp(-g * g * 0.35);
    return d / r * (w * (1.0 - ph) * (1.0 - ph) * k);
  }
`;

function surfaceMaterial(tex, reflTex) {
  const u = {
    uTime: { value: 0 },
    uLines: { value: new THREE.Vector4(DROWNED.waterline, 0, 0, DROWNED.waterline) },
    uCamL: { value: new THREE.Vector3(1, 1.6, 0) },
    uMain: { value: 1 },
    uEmer: { value: 1 },
    uSpark: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDoor: { value: 1 },
    uWell: { value: 0 },
    uKick: { value: Array.from({ length: KICKS }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uRipple: { value: tex.ripple },
    uNoise: { value: tex.noise },
    uRefl: { value: reflTex },
    uReflOn: { value: 0 },
    uTexMat: { value: new THREE.Matrix4() },
  };
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x8a8a80, shininess: 900, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.name = 'drowned:water';
  // one pass, both faces: gl_FrontFacing then says which side the camera is on
  m.forceSinglePass = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader =
      `attribute float aReg;\nuniform mat4 uTexMat;\n${GLSL_COMMON}\nvec3 wP;\n` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          float Lr = aReg < 0.5 ? uLines.x : (aReg < 1.5 ? uLines.y : (aReg < 2.5 ? uLines.z : uLines.w));
          vec2 pp = position.xz;
          float T = uTime;
          float a1 = 0.006, a2 = 0.004;
          float p1 = pp.x * 1.3 + T * 0.7;
          float p2 = pp.y * 2.1 - pp.x * 0.6 + T * 0.95;
          float dx = a1 * 1.3 * cos(p1) - a2 * 0.6 * cos(p2);
          float dz = a2 * 2.1 * cos(p2);
          wP = vec3(position.x, (pp.x - Lr) * TANT + a1 * sin(p1) + a2 * sin(p2), position.z);
          vL = wP;
          vReg = aReg;
          vRef = uTexMat * vec4(position.x, (pp.x - Lr) * TANT, position.z, 1.0);
          vTanX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
          vTanZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
          vec3 objectNormal = normalize(vec3(-dx - TANT, 1.0, -dz));
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = wP;');
    shader.fragmentShader =
      `uniform sampler2D uRefl;\nuniform float uReflOn;\n${GLSL_COMMON}\nfloat wDepth;\nfloat wAir;\nfloat wSea;\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          float yb = vL.y;
          vec2 pxz = vL.xz;
          float floorY = 0.0;
          float ceilY = ${f(H)};
          float top = ${f(H)};
          wSea = (vL.x - uLines.x) * TANT;
          if (vReg < 0.5) {
            if (inBand(pxz)) floorY = stairStep(vL.x);
            if (inRect(pxz, ${f(HOODP.x0)}, ${f(HOODP.x1)}, ${f(HOODP.z0)}, ${f(HOODP.z1)}) && yb > ${f(HOODP.lip)}) discard;
          } else if (vReg < 1.5) {
            floorY = ${f(H)};
            ceilY = uWell > 0.5 ? ${f(UPPER.ceil)} : ${f(WELLP.top)};
            top = ceilY;
          }
          else if (vReg < 2.5) { floorY = ${f(HOODP.lip)}; ceilY = ${f(HOODP.top)}; top = ceilY; }
          else if (vReg < 3.5) { floorY = vL.x > ${f(STAIR.top)} ? max(${f(H)}, stairStep(vL.x)) : ${f(RISE)}; ceilY = ${f(STAIR.ceil)}; top = ceilY; }
          else {
            // the lobby round the lay-light: over its floor, not over the coaming or the opening
            if (inRect(pxz, ${f(CO.x0)}, ${f(CO.x1)}, ${f(CO.z0)}, ${f(CO.z1)})) discard;
            floorY = ${f(RISE)}; ceilY = ${f(UPPER.ceil)}; top = ceilY;
          }
          if (yb < floorY - 0.002 || yb > ceilY) discard;
          wDepth = vReg > 0.5 && vReg < 2.5 ? 9.0 : yb - (vReg > 2.5 && vReg < 3.5 ? (vL.x > ${f(STAIR.top)} ? stairStep(vL.x) : ${f(RISE)}) : floorY);
          // air above here (waterModel.airAt): the silver goes exactly where it does
          wAir = smoothstep(top - ${f(AIR_GAP - 0.02)}, top - ${f(AIR_GAP + 0.02)}, yb);
          diffuseColor.rgb = vec3(0.012, 0.02, 0.018);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          {
            vec2 p = vL.xz;
            float T = uTime;
            vec2 r1 = texture2D(uRipple, p * 0.33 + vec2(T * 0.035, T * 0.012)).rg - 0.5;
            vec2 r2 = texture2D(uRipple, p * 0.9 + vec2(-T * 0.05, T * 0.03)).rg - 0.5;
            vec2 r3 = texture2D(uRipple, p * 2.2 + vec2(T * 0.11, -T * 0.09)).rg - 0.5;
            // heavy water: a long slow swell, fine stirring on it
            vec2 g = (r1 * 0.6 + r2 * 0.4) * 0.2 + r3 * 0.07;
            for (int i = 0; i < ${KICKS}; i++) {
              vec4 kk = uKick[i];
              float ph = (T - kk.z) / 2.4;
              if (ph > 0.0 && ph < 1.0) g += ringGrad(p, kk.xy, ph, kk.w * 0.3);
            }
            wG = g;
            normal = normalize(normal + vTanX * g.x + vTanZ * g.y);
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `{
            vec3 V = normalize(vL - uCamL);
            vec3 nL = normalize(vec3(-TANT - wG.x, 1.0, -wG.y));
            vec3 specL = min(reflectedLight.directSpecular, vec3(2.5));
            if (gl_FrontFacing) {
              // from above: the room mirrored, the lamps' glints, the green glow through the water
              vec3 R = reflect(V, nL);
              R.y = max(R.y, 0.02);
              R = normalize(R);
              float cosI = clamp(-dot(V, nL), 0.0, 1.0);
              float fres = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
              vec3 env = roomEnv(vL, R, vReg, wSea);
              if (vReg < 0.5) env *= mix(0.15, 1.0, smoothstep(0.02, 0.45, ${f(H)} - vL.y));
              // the real mirror, wherever the surface is the sea's plane
              bool seaPlane = vReg < 0.5 || vReg > 2.5 || (vReg < 1.5 && uWell > 0.5);
              if (seaPlane && uReflOn > 0.5) {
                vec2 ruv = vRef.xy / vRef.w + wG * 0.32;
                float inside = step(0.001, ruv.x) * step(ruv.x, 0.999) * step(0.001, ruv.y) * step(ruv.y, 0.999);
                // dark water gives back a darker, slightly greened image than a mirror would
                vec3 rc = texture2D(uRefl, clamp(ruv, 0.001, 0.999)).rgb * vec3(0.5, 0.56, 0.52);
                env = mix(env, rc, inside);
              }
              // the body of the water: near black; a little light scattered in it where a beam falls (the torch), specks
              // afloat that catch it; the green glow of the lamps under it
              vec3 body = vec3(0.003, 0.007, 0.006);
              float speck = smoothstep(0.76, 0.88, texture2D(uNoise, vL.xz * 1.6 + vec2(uTime * 0.006, -uTime * 0.004)).g);
              float film = texture2D(uNoise, vL.xz * 0.35 + vec2(-uTime * 0.003, uTime * 0.002)).b;
              // (kept small: a strong diffuse patch makes the beam's whole footprint a flat grey sheet)
              body += reflectedLight.directDiffuse * vec3(0.7, 0.85, 0.75) * (1.0 + speck * 6.0 + film * 1.0);
              ${EMERGENCY.map((e) => `{ float dep = wSea - ${f(e.y)}; vec2 d = vL.xz - vec2(${f(e.x)}, ${f(e.z - e.side * 0.15)}); if (dep > 0.0) body += vec3(0.05, 0.3, 0.14) * uEmer * exp(-dot(d, d) / (0.08 + dep * 0.3)) / (1.0 + dep * 2.5); }`).join('\n              ')}
              { vec3 d = vL - uSpark.xyz; body += vec3(0.35, 0.45, 0.6) * uSpark.w * 0.12 / (1.0 + 6.0 * dot(d, d)); }
              outgoingLight = body * (1.0 - fres) + env * fres + specL * (0.6 + 0.4 * fres);
              // a crisp meniscus at the edge, the floor seen through shallow water
              float edge = 1.0 - smoothstep(0.002, 0.016, wDepth);
              outgoingLight += edge * (lightAt(vL, wSea) * 0.35);
              diffuseColor.a = mix(0.4, 0.97, smoothstep(0.0, 0.3, wDepth)) * smoothstep(0.0, 0.003, wDepth);
              diffuseColor.a = clamp(diffuseColor.a + fres * 0.6 + dot(specL, vec3(0.33)) + edge * 0.3, 0.0, 1.0);
            } else {
              // from below
              vec3 Vu = V;
              vec3 nD = -nL;
              vec3 Tr = refract(Vu, nD, 1.333);
              vec3 Rm = reflect(Vu, nD);
              vec3 mirror = underEnv(vL, Rm);
              vec3 col = mirror;
              if (dot(Tr, Tr) > 0.0) {
                float cosI = clamp(dot(Vu, nL), 0.0, 1.0);
                float refl = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
                vec3 air = roomEnv(vL, normalize(Tr), vReg, wSea);
                col = mix(air, mirror, clamp(refl * 3.0, 0.0, 1.0));
              }
              float T = uTime;
              vec2 q = vL.xz + wG * 0.6;
              float h1 = texture2D(uRipple, q * 0.62 + vec2(T * 0.045, T * 0.028)).b;
              float h2 = texture2D(uRipple, q * 0.71 + vec2(0.37, 0.11) - vec2(T * 0.035, -T * 0.04)).b;
              float h3 = texture2D(uRipple, q * 1.45 + vec2(T * 0.08, -T * 0.06)).b;
              float h4 = texture2D(uRipple, q * 1.6 + vec2(0.53, 0.29) - vec2(T * 0.07, T * 0.075)).b;
              float c1 = 1.0 - smoothstep(0.0, 0.05, abs(h1 - h2));
              float c2 = 1.0 - smoothstep(0.0, 0.06, abs(h3 - h4));
              float sparkle = clamp(c1 * 0.85 + c2 * 0.5 + c1 * c2 * 0.6, 0.0, 1.6);
              float slope = clamp(length(wG) * 6.0, 0.0, 1.0);
              float base = vReg < 0.5 ? 0.12 : (vReg < 1.5 ? 0.34 : (vReg < 2.5 ? 0.24 : 0.26));
              vec3 lit = lightAt(vL - vec3(0.0, 0.05, 0.0), wSea);
              vec3 silver = vec3(0.6, 0.8, 0.74) * (base + dot(lit, vec3(0.3, 0.5, 0.2)) * 1.4) * (0.22 + 0.9 * sparkle + 0.3 * slope) + lit * vec3(0.2, 0.3, 0.26);
              outgoingLight = col * (0.35 + 0.65 * (1.0 - wAir)) + silver * wAir + specL * 1.4;
              diffuseColor.a = 1.0;
            }
            float gsum = outgoingLight.r + outgoingLight.g + outgoingLight.b + diffuseColor.a;
            if (!(gsum > -1.0 && gsum < 1e4)) { outgoingLight = vec3(0.0); diffuseColor.a = 0.0; }
          }
          #include <opaque_fragment>`,
        );
  };
  m.customProgramCacheKey = () => 'drowned-water-v2';
  m.userData.uniforms = u;
  return m;
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
// planar reflection temporaries (Reflector's method)
const _n = new THREE.Vector3();
const _pp = new THREE.Vector3();
const _cp = new THREE.Vector3();
const _view = new THREE.Vector3();
const _look = new THREE.Vector3();
const _target = new THREE.Vector3();
const _rot = new THREE.Matrix4();
const _plane = new THREE.Plane();
const _clip = new THREE.Vector4();
const _q4 = new THREE.Vector4();
const _size = new THREE.Vector2();

export class Water {
  constructor(parent, opts = {}) {
    this.line = DROWNED.waterline;
    this.wellOpen = false;
    this._t = 0;
    this._kick = 0;
    this.tex = { ripple: rippleTexture(), noise: noiseTexture() };
    this.reflect = opts.reflect ?? typeof document !== 'undefined';
    this.rt = null;
    if (this.reflect) {
      this.rt = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, depthBuffer: true });
      this.rt.texture.name = 'drowned:reflection';
      this.rt.texture.generateMipmaps = false;
      this.virtualCamera = new THREE.PerspectiveCamera();
    }
    this.material = surfaceMaterial(this.tex, this.rt ? this.rt.texture : null);
    this._u = this.material.userData.uniforms;
    this.mesh = new THREE.Mesh(surfaceGeometry(), this.material);
    this.mesh.name = 'Drowned:water';
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = true;
    this._rendering = false;
    this.mesh.onBeforeRender = (renderer, scene, camera) => {
      _m.copy(this.mesh.matrixWorld).invert();
      this._u.uCamL.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_m);
      if (this.reflect && !this._rendering) this._renderReflection(renderer, scene, camera);
    };
    parent.add(this.mesh);
    this.setLine(this.line);
  }

  _renderReflection(renderer, scene, camera) {
    const u = this._u;
    const mw = this.mesh.matrixWorld;
    _pp.set(this.line, 0, 0).applyMatrix4(mw);
    _n.set(-TAN, 1, 0).normalize().transformDirection(mw);
    _cp.setFromMatrixPosition(camera.matrixWorld);
    _view.subVectors(_pp, _cp);
    if (_view.dot(_n) > -0.01) {
      u.uReflOn.value = 0;
      return;
    }
    renderer.getDrawingBufferSize(_size);
    const w = Math.max(64, Math.round(_size.x * 0.5));
    const h = Math.max(64, Math.round(_size.y * 0.5));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const vc = this.virtualCamera;
    _view.reflect(_n).negate().add(_pp);
    _rot.extractRotation(camera.matrixWorld);
    _look.set(0, 0, -1).applyMatrix4(_rot).add(_cp);
    _target.subVectors(_pp, _look).reflect(_n).negate().add(_pp);
    vc.position.copy(_view);
    vc.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_n);
    vc.lookAt(_target);
    vc.far = camera.far;
    vc.near = camera.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    const tm = u.uTexMat.value;
    tm.set(0.5, 0.0, 0.0, 0.5, 0.0, 0.5, 0.0, 0.5, 0.0, 0.0, 0.5, 0.5, 0.0, 0.0, 0.0, 1.0);
    tm.multiply(vc.projectionMatrix);
    tm.multiply(vc.matrixWorldInverse);
    tm.multiply(mw);
    // an oblique near plane at the sea: nothing under the water is mirrored
    _plane.setFromNormalAndCoplanarPoint(_n, _pp);
    _plane.applyMatrix4(vc.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const pm = vc.projectionMatrix.elements;
    _q4.x = (Math.sign(_clip.x) + pm[8]) / pm[0];
    _q4.y = (Math.sign(_clip.y) + pm[9]) / pm[5];
    _q4.z = -1.0;
    _q4.w = (1.0 + pm[10]) / pm[14];
    _clip.multiplyScalar(2.0 / _clip.dot(_q4));
    pm[2] = _clip.x;
    pm[6] = _clip.y;
    pm[10] = _clip.z + 1.0 - 0.003;
    pm[14] = _clip.w;
    vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();
    // render the room into the target, the water itself hidden
    this._rendering = true;
    this.mesh.visible = false;
    const current = renderer.getRenderTarget();
    const xr = renderer.xr.enabled;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, vc);
    renderer.xr.enabled = xr;
    renderer.shadowMap.autoUpdate = shadowAuto;
    renderer.setRenderTarget(current);
    const vp = camera.viewport;
    if (vp !== undefined) renderer.state.viewport(vp);
    this.mesh.visible = true;
    this._rendering = false;
    u.uReflOn.value = 1;
  }

  setLine(x) {
    if (!finite(x)) return;
    this.line = clamp(x, -30, L + 2);
    this._lines();
  }

  setWellOpen(open) {
    this.wellOpen = !!open;
    this._u.uWell.value = this.wellOpen ? 1 : 0;
    this._lines();
  }

  _lines() {
    const U = this._u.uLines.value;
    U.set(this.line, pocketLine(POCKETS[0], this.line, this.wellOpen), pocketLine(POCKETS[1], this.line), this.line);
  }

  levelAt(x) {
    if (!finite(x)) return 0;
    return seaLevel(x, this.line);
  }

  airAt(x, z) {
    return airAt(x, z, this.line, this.wellOpen);
  }

  isUnder(p) {
    if (!p) return false;
    const a = airAt(p.x, p.z, this.line, this.wellOpen);
    if (a === null) {
      // no air over this point: in water if it is inside the set at all
      return seaLevel(p.x, this.line) > 0.02 && p.y > 0 && p.y < STAIR.ceil;
    }
    return p.y < a;
  }

  ripple(x, z, strength = 1) {
    if (!finite(x) || !finite(z)) return;
    const v = this._u.uKick.value[this._kick];
    this._kick = (this._kick + 1) % KICKS;
    v.set(x, z, this._t, finite(strength) ? clamp(strength, 0, 3) : 1);
  }

  setLights(o) {
    const u = this._u;
    if (finite(o.main)) u.uMain.value = o.main;
    if (finite(o.emergency)) u.uEmer.value = o.emergency;
    if (finite(o.door)) u.uDoor.value = o.door;
    if (o.spark) u.uSpark.value.set(o.spark[0], o.spark[1], o.spark[2], o.spark[3]);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    this._t = finite(time) ? time : this._t + Math.min(dt, 0.1);
    this._u.uTime.value = this._t;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    for (const t of Object.values(this.tex)) t.dispose();
    if (this.rt) this.rt.dispose();
    void _v;
  }
}
