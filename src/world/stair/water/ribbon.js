// The running water's geometry and material (StairWater.js). One mesh of separate strips, wall to wall:
//
//   kind 0  RUN      the water on a tread (or a landing, or the hall floor) from where the fall from above lands to
//                    the lip of the next nosing: a white roller at the impact, thin streaky clear water after it,
//                    whitening again at the lip
//   kind 1  FALL     the sheet over a nosing: shot THROW past it, dropping one rise on a parabola (positions computed
//                    in the vertex shader from the nosing and the fall parameter): glassy at the lip, stretching into
//                    vertical white streaks as it drops
//   kind 2  GAP      the one free-falling sheet off the upper edge of the torn-out treads into the cavity (shown only
//                    while the gap is open; its drop follows the pool level): glassy and whole off the edge, bellying
//                    in lobes along it, torn open lower down and falling apart into strings, white and aerated
// Over the nosings the water comes heavier in some places than others (a slow noise along each edge), so the steps do
// not read as stripes: where it is thin the drop tears into strings; the rollers' reach wanders; broken foam is carried
// down the dark runs.
//   kind 3  ARCH     the two tongues of sea gushing out of the arches in the side walls of the top landing, landing
//                    in a white fan that spreads toward the middle
//
// Vertex attributes: aUv (across, along: metres; `along` is arc length from the top, increasing downstream),
// aA (kind, metres after the impact, metres to the lip, unit = tread index or a code), aB (region, fall parameter,
// side, slope). Regions: 0 always shown, 1 the treads that go when the gap opens (collapsed then), 2 below the gap
// (thinner while it is open), 3 the gap's free fall (shown only while it is open).
//
//   buildRibbonGeometry() -> { geometry, nosings }   nosings: [{ g, x, y, xl, yl, region }] (impact points)
//   ribbonMaterial(tex, env) -> MeshPhongMaterial    (userData.uniforms: the uniforms StairWater drives)

import * as THREE from 'three';
import { HZ, SZ, X0, X1, RISE, TREADS, STAIR, ARCHES } from '../layout.js';
import { GAP, THROW, STAIR_GLSL, ENV_GLSL } from './common.js';

export const SURGE_SLOTS = 4;
const NZ = 14;
const Z0 = -HZ + 0.02;
const Z1 = HZ - 0.02;
const f = (v) => v.toFixed(4);

function regionOf(t, isFall) {
  if (!t) return 2; // the hall floor
  if (t.flight === 1) return 2;
  if (isFall ? t.index >= GAP.from && t.index <= GAP.to : t.index >= GAP.from && t.index < GAP.to) return 1;
  return t.index < GAP.from ? 2 : 0;
}

export function buildRibbonGeometry() {
  const P = [];
  const UV = [];
  const A = [];
  const B = [];
  const IDX = [];
  const nosings = [];
  let s = 0;
  let last = null;
  // a strip of rows (downstream order), NZ + 1 columns across the hall
  const strip = (rows, cols = null) => {
    const base = P.length / 3;
    const nc = cols ? cols.length - 1 : NZ;
    for (const r of rows) {
      for (let j = 0; j <= nc; j++) {
        if (cols) {
          const c = cols[j](r);
          P.push(c[0], c[1], c[2]);
          UV.push(c[3], r.s);
        } else {
          const z = Z0 + ((Z1 - Z0) * j) / NZ;
          P.push(r.x, r.y, z);
          UV.push(z, r.s);
        }
        A.push(r.kind, r.imp, r.lip, r.unit);
        B.push(r.region, r.ft, r.side || 0, r.slope || 0);
      }
    }
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j < nc; j++) {
        const a = base + i * (nc + 1) + j;
        const b = a + nc + 1;
        if (cols && rows[0].side > 0) IDX.push(a, a + 1, b, a + 1, b + 1, b);
        else IDX.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  };
  // advance the arc length to a nominal surface point
  const at = (x, y) => {
    if (last) s += Math.hypot(x - last[0], y - last[1]);
    last = [x, y];
    return s;
  };
  // a run from xs (impact, or the far end of a landing) down to xe at height y; lipAt = x of the lip (or null)
  const run = (xs, xe, y, unit, region, impAt, lipAt) => {
    const xsList = [];
    const L = xs - xe;
    const marks = impAt !== null ? [0, 0.025, 0.06, 0.12] : [0];
    for (const m of marks) if (m < L - 0.05) xsList.push(xs - m);
    let x = xsList[xsList.length - 1];
    const tail = lipAt !== null ? [0.045, 0.012] : [0];
    const endX = xe + tail[0];
    while (x - endX > 0.24) {
      x -= Math.min(0.22, (x - endX) / Math.ceil((x - endX) / 0.22));
      if (x - endX > 0.03) xsList.push(x);
    }
    for (const t of tail) xsList.push(xe + t);
    const rows = xsList.map((xx) => ({
      x: xx,
      y,
      s: at(xx, y),
      kind: 0,
      imp: impAt !== null ? impAt - xx : 9,
      lip: lipAt !== null ? xx - lipAt : 9,
      unit,
      region,
      ft: 0,
    }));
    strip(rows);
  };
  const FT = [0, 0.25, 0.55, 0.82, 1];
  const fall = (t, g) => {
    const region = regionOf(t, true);
    const rows = FT.map((ft) => {
      const sx = t.x0 - THROW * ft;
      const sy = t.y - RISE * ft * ft;
      return { x: t.x0, y: t.y, s: at(sx, sy), kind: 1, imp: 9, lip: 9, unit: g, region, ft };
    });
    strip(rows);
    nosings.push({ g, x: t.x0, y: t.y, xl: t.x0 - THROW, yl: t.y - RISE, region });
  };

  // the top landing (and the top tread of flight 2, flush with it) down to that tread's nosing
  const top = TREADS[TREADS.length - 1];
  run(X1 - 0.04, top.x0, top.y, TREADS.length - 1, 0, null, top.x0);
  let gapS = 0;
  for (let g = TREADS.length - 1; g >= 0; g--) {
    const t = TREADS[g];
    if (t.flight === 2 && t.index === GAP.to) gapS = s;
    fall(t, g);
    const below = TREADS[g - 1];
    const xl = t.x0 - THROW;
    if (below) run(xl, below.x0, below.y, g - 1, regionOf(below, false), xl, below.x0);
    else run(xl, X0 + 0.04, 0, -1, 2, xl, null);
  }

  // the free fall at the gap: off the upper edge (the nosing of tread GAP.to of flight 2), positions in the shader
  {
    const FG = [0, 0.04, 0.1, 0.18, 0.28, 0.4, 0.53, 0.67, 0.82, 1];
    let sg = gapS;
    let prev = null;
    const rows = FG.map((ft) => {
      const nx = GAP.x1 - 1.3 * ft;
      const ny = GAP.topY - 3.0 * ft * ft;
      if (prev) sg += Math.hypot(nx - prev[0], ny - prev[1]);
      prev = [nx, ny];
      return { x: GAP.x1, y: GAP.topY, s: sg, kind: 2, imp: 9, lip: 9, unit: 12 + GAP.to, region: 3, ft };
    });
    strip(rows);
  }

  // the arch cascades: through the arch, over the sill, a tongue arcing out and a white fan on the landing
  const ty = STAIR.topY;
  const sill = ty + ARCHES.sill;
  const DEPTH = 0.2; // how deep the sea runs through the arch
  const V = 2.2; // m/s off the sill
  const drop = ARCHES.sill + DEPTH - 0.03;
  const thr = V * Math.sqrt((2 * drop) / 9.81);
  const NX = 10;
  for (const side of [-1, 1]) {
    const rows = [];
    let sa = 0;
    let pv = null;
    const add = (az, y, ft, imp, spread, slope) => {
      if (pv) sa += Math.hypot(az - pv[0], y - pv[1]);
      pv = [az, y];
      rows.push({ az, y, s: sa, kind: 3, imp, lip: 9, unit: 30 + side, region: 0, ft, side, slope, spread });
    };
    add(HZ + 1.0, sill + DEPTH, 0, 0, 0, 0.02);
    add(HZ + 0.45, sill + DEPTH, 0, 0, 0, 0.04);
    add(HZ + 0.1, sill + DEPTH - 0.01, 0, 0, 0, 0.1);
    for (const ft of [0, 0.18, 0.38, 0.58, 0.78, 0.92, 1]) {
      add(HZ - thr * ft, sill + DEPTH - drop * ft * ft, ft, 0, ft * 0.1, (2 * drop * ft) / thr);
    }
    for (const d of [0.06, 0.16, 0.32, 0.55, 0.85, 1.25]) add(HZ - thr - d, ty + 0.045 - d * 0.012, 1, d, 0.1 + d * 0.45, 0.03);
    const xm = (ARCHES.x0 + ARCHES.x1) / 2;
    const hw = (ARCHES.x1 - ARCHES.x0) / 2 - 0.05;
    const cols = [];
    for (let i = 0; i <= NX; i++) {
      const u = (i / NX) * 2 - 1;
      cols.push((r) => {
        const x = xm + u * (hw + r.spread);
        return [x, r.y, side * r.az, x];
      });
    }
    strip(rows, cols);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4));
  g.setIndex(IDX);
  // normals are made in the shader; generous bounds: surges lift the sheet up to ~1.6 m
  g.boundingBox = new THREE.Box3(new THREE.Vector3(X0 - 0.5, -0.5, -HZ - 1.2), new THREE.Vector3(X1 + 0.5, STAIR.topY + 2.2, HZ + 1.2));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return { geometry: g, nosings };
}

const SURGE_GLSL = /* glsl */ `
  uniform vec4 uSurge[${SURGE_SLOTS}];
  float stairSurge(float x) {
    float b = 0.0;
    for (int i = 0; i < ${SURGE_SLOTS}; i++) {
      vec4 s = uSurge[i];
      if (s.y <= 0.0) continue;
      float d = x - s.x;
      float p = d < 0.0 ? exp(-d * d / 0.09) : 0.7 * exp(-d / 1.8) + 0.3 * exp(-d * d / 0.25);
      b += s.y * p;
    }
    return b;
  }
  float surgeAt(float x) { return stairSurge(x) * gapMul(x); }
`;

const VARY = /* glsl */ `
  varying vec3 vLocal;
  varying vec2 vUv2;
  varying vec4 vA;
  varying vec4 vB;
  varying float vBump;
  varying float vDepth;
  varying float vHide;
  varying vec3 vDirV;
`;

export function ribbonMaterial(tex, env) {
  const u = {
    uH: { value: 0 },
    uTime: { value: 0 },
    uFlow: { value: 0 },
    uPool: { value: -10 },
    uGap: { value: 0 },
    uThrow: { value: THROW },
    uFeedLow: { value: 0.32 },
    uGapDrop: { value: 3 },
    uGapThrow: { value: 1.2 },
    uGapSurge: { value: 0 },
    uSurge: { value: Array.from({ length: SURGE_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uNoise: { value: tex.noise },
    uRipple: { value: tex.ripple },
    ...env,
  };
  const m = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    specular: 0x4a4640,
    shininess: 140,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  m.name = 'stair:water';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader =
      `uniform float uH;\nuniform float uTime;\nuniform float uFlow;\nuniform float uGap;\nuniform float uThrow;\nuniform float uFeedLow;\nuniform float uGapDrop;\nuniform float uGapThrow;\nuniform float uGapSurge;\nattribute vec2 aUv;\nattribute vec4 aA;\nattribute vec4 aB;\n${VARY}\n${STAIR_GLSL}\n${SURGE_GLSL}\nvec3 wP;\n` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          float kind = aA.x;
          float region = aB.x;
          float ft = aB.y;
          float hide = region > 0.5 && region < 1.5 ? uGap : (region > 2.5 ? 1.0 - uGap : 0.0);
          float feed = region > 1.5 && region < 2.5 ? mix(1.0, uFeedLow, uGap) : 1.0;
          float h = uH * feed;
          vec3 p = position;
          vec3 nrm = vec3(0.0, 1.0, 0.0);
          vec3 dir = vec3(-1.0, 0.0, 0.0);
          float bed = position.y;
          float wallK = smoothstep(${f(HZ - 0.5)}, ${f(HZ - 0.03)}, abs(p.z));
          float postK = postFoam(p.xz, 0.08, 0.5);
          if (kind < 0.5) {
            // a run: the roller just after the impact, piled up along the walls and round the posts
            float roll = exp(-aA.y * 14.0);
            float boil = sin(p.z * 3.7 + uTime * 13.0 + aA.y * 40.0 + aA.w * 1.7) * 0.5 + sin(p.z * 2.3 - uTime * 9.0 + aA.y * 25.0 + aA.w * 2.9) * 0.5;
            p.y += h * (1.0 + 2.2 * roll + 1.3 * wallK + 1.5 * postK) + uH * 0.45 * roll * boil * feed;
          } else if (kind < 1.5) {
            // over a nosing: a parabola one rise down, THROW out; the sheet wavers across the width
            float th = uThrow * (0.55 + 0.45 * feed) * (0.6 + 0.4 * uFlow);
            p.x -= th * ft + 0.014 * ft * sin(p.z * 3.3 + uTime * 15.0 + position.x * 13.0);
            p.y += h * (1.0 + 0.6 * wallK) - ${f(RISE)} * ft * ft;
            bed = position.y - ${f(RISE)} * ft * ft;
            vec2 tg = normalize(vec2(-th, -2.0 * ${f(RISE)} * ft));
            dir = vec3(tg, 0.0);
            nrm = vec3(tg.y, -tg.x, 0.0);
          } else if (kind < 2.5) {
            // the free fall at the gap, down to the pool in the cavity (or its floor)
            float D = uGapDrop;
            float th = uGapThrow * (0.75 + 0.25 * uFlow) * (1.0 + 0.25 * uGapSurge);
            p.x -= th * ft + (0.06 + 0.1 * uGapSurge) * ft * sin(p.z * 3.1 + uTime * 6.0 + ft * 4.0) + 0.03 * ft * ft * sin(p.z * 4.0 - uTime * 11.0);
            // not one smooth tube: the curtain bellies out in lobes and sags in tongues along the edge, shifting
            float lobe = sin(p.z * 2.1 + 0.7) * 0.55 + sin(p.z * 4.7 + uTime * 1.1) * 0.3 + sin(p.z * 9.3 - uTime * 2.7) * 0.15;
            p.x -= th * ft * 0.2 * lobe;
            p.y += uH * (1.0 + 4.0 * uGapSurge) - D * ft * ft * (1.0 + 0.06 * sin(p.z * 3.3 + uTime * 0.8) + 0.04 * sin(p.z * 7.9 - uTime * 1.9));
            bed = position.y - D * ft * ft;
            vec2 tg = normalize(vec2(-th, -2.0 * D * ft));
            dir = vec3(tg, 0.0);
            nrm = vec3(tg.y, -tg.x, 0.0);
          } else {
            // an arch cascade: baked shape, a little heave on the tongue
            p.y += 0.012 * sin(p.x * 6.0 + uTime * 11.0 + aUv.y * 9.0) * (1.0 - ft * 0.5);
            float sl = aB.w;
            float sd = aB.z;
            dir = normalize(vec3(0.0, -sl, -sd));
            nrm = normalize(vec3(0.0, 1.0, -sd * sl));
          }
          float bump = 0.0;
          if (kind < 1.5) {
            bump = surgeAt(p.x);
            float sgTop = stairSlope(p.x) + bump + h * 0.5;
            if (sgTop > p.y - 0.02 && bump > 0.002) {
              float heave = sin(p.x * 3.1 + uTime * 9.0 + p.z * 2.7) * 0.5 + sin(p.z * 2.9 - uTime * 7.0 + p.x * 1.7) * 0.35 + sin(p.x * 7.9 + p.z * 3.4 + uTime * 15.0) * 0.15;
              float k = smoothstep(0.0, 0.1, sgTop - p.y + 0.02);
              heave += 0.35 * sin(p.x * 13.0 + uTime * 21.0 + p.z * 1.3) * sin(p.x * 7.0 - uTime * 12.0);
              p.y = max(p.y, sgTop + bump * 0.26 * heave * smoothstep(0.05, 0.3, bump));
              float y1 = stairSlope(p.x + 0.06) + surgeAt(p.x + 0.06);
              float y0 = stairSlope(p.x - 0.06) + surgeAt(p.x - 0.06);
              float dydx = (y1 - y0) / 0.12;
              nrm = normalize(mix(nrm, normalize(vec3(-dydx, 1.0, 0.0)), k));
              dir = normalize(mix(dir, normalize(vec3(-1.0, -dydx, 0.0)), k));
            }
          }
          if (hide > 0.5) p = vec3(0.0, -60.0, 0.0);
          wP = p;
          vLocal = p;
          vUv2 = aUv;
          vA = aA;
          vB = vec4(region, ft, feed, kind);
          vBump = bump;
          vDepth = p.y - bed;
          vHide = hide;
          vDirV = normalize((modelViewMatrix * vec4(dir, 0.0)).xyz);
          vec3 objectNormal = nrm;
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = wP;');
    shader.fragmentShader =
      `uniform float uTime;\nuniform float uFlow;\nuniform float uPool;\nuniform float uGap;\nuniform float uGapSurge;\nuniform sampler2D uNoise;\nuniform sampler2D uRipple;\n${VARY}\n${STAIR_GLSL}\n${ENV_GLSL}\nfloat wF;\nfloat wH;\nfloat wRough;\nfloat wTear;\nvec2 wQ;\nvec2 wO;\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          if (vHide > 0.5 || vLocal.y < uPool - 0.01) discard;
          float kind = vB.w;
          float ft = vB.y;
          float feed = vB.z;
          float T = uTime;
          vec2 q = vUv2;
          vec2 o = vec2(vA.w * 0.137, vA.w * 0.291);
          wQ = q;
          wO = o;
          float V = kind > 1.5 && kind < 2.5 ? 5.0 : 3.4;
          float sT = q.y - V * T;
          // fine streaks running with the flow (ridged noise, long along it), two octaves at two speeds
          float fs1 = texture2D(uNoise, vec2(q.x * 3.1, sT * 0.45) + o).a;
          float fs2 = texture2D(uNoise, vec2(q.x * 6.3 + 0.31, (q.y - V * 1.2 * T) * 0.9) + o * 1.7).a;
          float fine = fs1 * 0.6 + fs2 * 0.5;
          float st2 = fs2;
          // a slow churn at a larger scale: where the foam is thicker or thinner
          float boil1 = texture2D(uNoise, vec2(q.x * 0.85 + T * 0.37, q.y * 1.1 - T * 2.1) + o).g;
          float boil2 = texture2D(uNoise, vec2(q.x * 1.4 - T * 0.29, q.y * 1.6 - T * 1.3) + o * 0.7).r;
          float boil = boil1 * 0.65 + boil2 * 0.55;
          // a fine boil for the rollers: lumps a few centimetres across, churning fast in place
          float fb = texture2D(uNoise, vec2(q.x * 1.4 + T * 0.6, q.y * 1.4 - T * 2.4) + o).g * 0.75 + boil2 * 0.35;
          float edge = max(wallFoam(vLocal.z, 0.4), postFoam(vLocal.xz, 0.08, 0.42));
          float bal = 1.0 - smoothstep(0.02, 0.16, abs(abs(vLocal.z) - ${f(SZ)}));
          edge = max(edge, bal * 0.7 * step(${f(STAIR.f1x0 - 0.25)}, vLocal.x));
          // foam piled against walls, posts and banisters is lumps and lace carried along, never a painted band
          float edgeLace = texture2D(uNoise, vec2(q.x * 1.7 + 0.5, (q.y - 3.4 * T) * 0.8) + o).b;
          edge *= 0.3 + 0.9 * smoothstep(0.2, 0.75, edgeLace * 0.7 + boil * 0.45);
          float surge = smoothstep(0.04, 0.32, vBump);
          float dens;
          float tex;
          float clearA;
          wTear = 1.0;
          // where along each nosing the water comes over heavier or thinner (slow, so the steps are not stripes)
          float heavy = texture2D(uNoise, vec2(q.x * 0.33 + o.x * 3.0, T * 0.11 + o.y * 2.0)).r;
          if (kind < 0.5) {
            // a run: the roller where the sheet lands (its reach wandering across the tread), dark glassy fast water
            // after it with broken foam carried down it, white again at the lip
            float roll = exp(-vA.y * mix(26.0, 9.0, smoothstep(0.3, 0.75, heavy)));
            float lip = 1.0 - smoothstep(0.0, 0.035, vA.z);
            float far = smoothstep(0.6, 3.0, vA.y);
            float lace = texture2D(uNoise, vec2(q.x * 0.9 + 0.13, sT * 0.55) + o).b;
            dens = -0.16 + 1.2 * roll + 0.15 * lip + 0.65 * edge + 0.08 * far + (boil - 0.6) * 0.45 + lace * 0.34 * (1.0 - roll) * smoothstep(0.25, 0.7, heavy);
            tex = mix((fine - 0.55) * 0.8, fb - 0.55, roll);
            // the thin sheet on the tread: dark, glassy, the carpet dimly through it
            clearA = 0.8 + 0.1 * clamp(vDepth * 12.0, 0.0, 1.0);
            wRough = 0.08 + 0.2 * roll + 0.1 * lip;
          } else if (kind < 1.5) {
            // over a nosing: glassy at the lip, tearing into fine vertical streaks and whitening as it drops
            float a2 = smoothstep(0.3, 1.0, ft);
            float vs1 = texture2D(uNoise, vec2(q.x * 4.3 + 0.17, (q.y - V * 1.3 * T) * 0.5) + o).a;
            float vs2 = texture2D(uNoise, vec2(q.x * 9.1, (q.y - V * 1.5 * T) * 0.9) + o).a;
            dens = -0.05 + 1.15 * a2 * mix(0.5, 1.35, heavy) + 0.45 * edge + (boil - 0.6) * 0.5;
            tex = vs1 * 0.6 + vs2 * 0.45 - 0.45;
            clearA = 0.85;
            wRough = 0.12 + 0.3 * a2;
            // where it pours thin, the lower half of the drop tears into strings
            float st1 = texture2D(uNoise, vec2(q.x * 7.3 + 0.21, (q.y - V * 1.4 * T) * 0.6) + o).a;
            wTear = mix(1.0, smoothstep(0.1, 0.28, st1 + heavy * 0.55), smoothstep(0.45, 1.0, ft) * (1.0 - smoothstep(0.55, 0.85, heavy)));
          } else if (kind < 2.5) {
            // the free fall: glassy off the edge, tearing into curtains and white streaks, white below
            float vs = texture2D(uNoise, vec2(q.x * 2.2, (q.y - V * T) * 0.18) + o).a;
            float vs2 = texture2D(uNoise, vec2(q.x * 5.3 + 0.3, (q.y - V * 1.2 * T) * 0.35) + o).a;
            dens = -0.15 + 1.0 * smoothstep(0.12, 0.95, ft) + 1.2 * uGapSurge + (boil - 0.6) * 0.6;
            tex = (vs * 0.6 + vs2 * 0.5 - 0.45) * 1.4;
            clearA = mix(0.8, 0.45, smoothstep(0.3, 0.9, ft));
            wRough = 0.15 + 0.4 * ft;
            // whole and glassy off the edge; lower down it tears open in holes, then into strings falling apart
            float tearK = smoothstep(0.1, 0.85, ft) * (1.0 - 0.7 * smoothstep(0.2, 1.0, uGapSurge));
            float strand = texture2D(uNoise, vec2(q.x * 2.6 + 0.11, (q.y - V * T) * 0.1) + o).a;
            float holes = texture2D(uNoise, vec2(q.x * 0.75 + 0.37, (q.y - V * 0.85 * T) * 0.3) + o).r;
            float body = strand * 0.95 + holes * 0.75 - tearK * 1.15;
            wTear = smoothstep(0.08, 0.24, body + 0.35 * (1.0 - tearK));
            dens += 0.35 * tearK; // what is left of it is aerated, white
          } else {
            // an arch cascade: a glassy tongue whitening as it falls, a boiling fan where it lands
            float roll = ft > 0.99 ? exp(-vA.y * 3.5) : 0.0;
            float fade = 1.0 - smoothstep(0.7, 1.25, vA.y);
            float vs = texture2D(uNoise, vec2(q.x * 3.4, (q.y - 2.6 * T) * 0.4) + o).a;
            dens = 0.15 + 0.7 * pow(max(ft, 0.0), 1.3) + 0.9 * roll + 0.3 * edge + (boil - 0.6) * 0.5;
            tex = mix(vs - 0.4, fb - 0.55, roll);
            clearA = 0.5 * fade;
            wRough = 0.15 + 0.4 * ft + 0.4 * roll;
            if (fade < 0.01) discard;
          }
          // a surge: a churning white mass with dark torn gaps, ragged where it thins
          dens = max(dens, surge * (1.05 + (boil - 0.6) * 0.8));
          tex = mix(tex, (fb - 0.55) * 0.5 + (boil1 - 0.5) * 0.6, surge);
          wRough += surge * 0.5;
          wF = smoothstep(0.12, 0.88, dens + tex * 0.9);
          // even the thickest foam is torn: holes in a moving lace let the dark water and the carpet show through
          float lace2 = texture2D(uNoise, vec2(q.x * 2.3, sT * 1.1) + o * 1.3).b;
          float fHoles = smoothstep(0.12, 0.55, lace2 * 0.8 + fb * 0.5);
          wF *= mix(1.0, 0.4 + 0.6 * fHoles, smoothstep(0.45, 1.0, wF) * (1.0 - 0.6 * surge));
          // the foam's own relief (bump mapped in the normal stage)
          wH = mix(fb, boil, smoothstep(0.04, 0.32, vBump)) * wF;
          vec3 clearCol = vec3(0.012, 0.026, 0.023);
          vec3 aer = vec3(0.2, 0.25, 0.24);
          vec3 white = vec3(0.66, 0.68, 0.67);
          vec3 col = mix(clearCol, aer, smoothstep(0.0, 0.3, wF));
          col = mix(col, white, smoothstep(0.25, 0.8, wF));
          // creases between the lumps are greyer
          col *= mix(1.0, 0.7 + 0.3 * smoothstep(0.25, 0.85, boil), wF);
          diffuseColor.rgb = col;
          diffuseColor.a = max(mix(clearA, 0.96, smoothstep(0.0, 0.65, wF)), smoothstep(0.02, 0.15, vBump) * 0.97);
          if (wTear < 0.03 && vBump < 0.05) discard;
          diffuseColor.a *= mix(wTear, 1.0, smoothstep(0.05, 0.25, vBump));
          if (kind > 2.5) diffuseColor.a *= (1.0 - smoothstep(0.7, 1.25, vA.y)) * (1.0 - smoothstep(0.5, 1.0, abs(vLocal.x - ${f((ARCHES.x0 + ARCHES.x1) / 2)}) / (${f((ARCHES.x1 - ARCHES.x0) / 2)} + 0.1 + 0.45 * vA.y)));`,
        )
        .replace(
          '#include <specularmap_fragment>',
          `#include <specularmap_fragment>
          specularStrength *= 1.0 - wF * 0.9;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          {
            float Vr = vB.w > 1.5 && vB.w < 2.5 ? 5.0 : 3.4;
            vec2 r1 = texture2D(uRipple, vec2(wQ.x * 1.3, (wQ.y - Vr * uTime) * 0.8) + wO).rg - 0.5;
            vec2 rr = r1 * 1.4 * wRough;
            vec3 tA = normalize(cross(normal, vDirV));
            vec3 tF = cross(tA, normal);
            normal = normalize(normal + tA * rr.x + tF * rr.y);
            normal = foamBump(-vViewPosition, normal, wH, 0.012 + 0.04 * smoothstep(0.04, 0.32, vBump));
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += wF * vec3(0.012, 0.013, 0.013);`,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `{
            vec3 Vv = normalize(vViewPosition);
            float NdV = clamp(dot(normal, Vv), 0.0, 1.0);
            float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
            float clearK = 1.0 - wF;
            vec3 specL = min(reflectedLight.directSpecular, vec3(0.9));
            outgoingLight = waterShoulder(outgoingLight - reflectedLight.directSpecular) + specL;
            outgoingLight += stairEnv(reflect(-Vv, normal), -vViewPosition) * fres * clearK;
            float spec = dot(specL, vec3(0.3333));
            diffuseColor.a = clamp(diffuseColor.a + (spec * 1.2 + fres * 0.3) * clearK * wTear, 0.0, 1.0);
            // never hand the bloom a NaN (it spreads over the whole frame)
            float gsum = outgoingLight.r + outgoingLight.g + outgoingLight.b + diffuseColor.a;
            if (!(gsum > -1.0 && gsum < 1e4)) { outgoingLight = vec3(0.0); diffuseColor.a = 0.0; }
          }
          #include <opaque_fragment>`,
        );
  };
  m.customProgramCacheKey = () => 'stair-water-v4';
  m.userData.uniforms = u;
  return m;
}
