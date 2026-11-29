// The head: a shaped skull-and-face surface (jaw, cheekbones, brow ridge, eye sockets, nose bridge and tip, lips,
// chin), ears, a jaw-drop morph target for the open / shouting mouth, and the painted face textures.
//
// CANONICAL HEAD: everything is authored for the man's head in the head joint's frame (metres): chin at y = CHIN,
// crown at y = CROWN, face toward +Z, his left toward +X. A variant (HEADS.m / HEADS.f) has its own outline rings
// (the woman's jaw and chin are narrower, her face rounder in plan), scales the result (x, z and the height below
// the crown) and sets how strong each sculpted feature is. Painters always work in canonical coordinates: a feature
// at canonical (x, y) is the point with the same ring parameter on either head, so one set of painters serves both
// and the painted features always sit on the sculpted ones.
//
// The surface is a stack of horizontal rings (half-width, front, back, widest point, squareness) sampled smoothly,
// plus feature offsets that are functions of the canonical position. Rings are close to ellipses in plan: the cheeks
// fall away from the nose as on a real face (a squarer section reads as a flat mask). UV: v by canonical height, u by
// arc length around a reference ring, stretched so the FACE (front half) takes 72 % of the texture width.
// The two ears share one island of the texture, at the back of the skull where hair always covers the head.

import * as THREE from 'three';
import { paintBlotches, hexCss } from '../core/textures.js';
import { RNG, mulberry32, clamp, lerp, smoothstep } from '../core/mathx.js';
import { TAU, DEG, gauss, grid, merge, sampleTable } from './geo.js';

export const CROWN = 0.153;
export const CHIN = -0.082;
/** Texture v range (canonical head height). */
const V0 = -0.085;
const V1 = 0.153;

// [y, rx, zF, zB, zW, nF]: half-width, front, back, depth of the widest point, squareness of the front half
const RINGS_M = [
  [-0.0795, 0.0175, 0.0865, 0.058, 0.072, 2.0],
  [-0.072, 0.0335, 0.0905, 0.04, 0.056, 2.06],
  [-0.062, 0.0455, 0.0932, 0.02, 0.036, 2.12],
  [-0.052, 0.0532, 0.0945, -0.005, 0.02, 2.14],
  [-0.043, 0.0576, 0.0952, -0.024, 0.012, 2.14],
  [-0.034, 0.0608, 0.0958, -0.041, 0.008, 2.12],
  [-0.024, 0.0642, 0.096, -0.056, 0.006, 2.1],
  [-0.014, 0.0678, 0.096, -0.068, 0.004, 2.08],
  [-0.004, 0.0708, 0.096, -0.078, 0.002, 2.06],
  [0.008, 0.073, 0.096, -0.087, 0.0, 2.06],
  [0.02, 0.0742, 0.096, -0.094, -0.002, 2.07],
  [0.031, 0.0748, 0.0962, -0.099, -0.003, 2.09],
  [0.041, 0.0755, 0.097, -0.103, -0.004, 2.11],
  [0.05, 0.0764, 0.0976, -0.106, -0.005, 2.13],
  [0.062, 0.077, 0.0966, -0.108, -0.006, 2.15],
  [0.078, 0.0765, 0.0932, -0.109, -0.008, 2.15],
  [0.095, 0.074, 0.0878, -0.108, -0.009, 2.13],
  [0.112, 0.0686, 0.079, -0.102, -0.01, 2.1],
  [0.128, 0.0588, 0.0652, -0.09, -0.011, 2.05],
  [0.141, 0.045, 0.046, -0.07, -0.012, 2.0],
  [0.149, 0.027, 0.022, -0.046, -0.012, 2.0],
];
// the woman: a softer oval. The jaw narrows from the cheekbones down, the chin is smaller, the section rounder
const JAW_F = [[-0.0795, 0.76], [-0.072, 0.84], [-0.062, 0.885], [-0.052, 0.9], [-0.043, 0.905], [-0.024, 0.915], [0.0, 0.945], [0.05, 0.975], [0.16, 1]];
const RINGS_F = RINGS_M.map(([y, rx, zF, zB, zW, n]) => {
  const jaw = sampleTable(JAW_F, y, [])[0];
  const brow = 1 - 0.0016 * gauss(y - 0.05, 0.02) / 0.097; // no brow shelf: the forehead runs straight into the nose
  return [y, rx * jaw, zF * brow - 0.0012 * smoothstep(-0.05, -0.075, y), zB, zW, Math.min(n, 2.04)];
});

/** Head variants. sy scales the height below the crown: the woman's head is 0.225 m, the man's 0.235 m. */
export const HEADS = {
  m: {
    rings: RINGS_M, sx: 1, sy: 1, sz: 1, brow: 0.0036, socket: 0.0058, eyeball: 0.003, cheek: 0.003, cheekY: 0.008, apple: 0.0016, hollow: 0.0018,
    chin: 0.0046, chinW: 0.021, lips: 0.0028, nose: 1, noseW: 1, masseter: 0.0024,
  },
  f: {
    rings: RINGS_F, sx: 0.948, sy: 0.9575, sz: 0.955, brow: 0.0006, socket: 0.0046, eyeball: 0.0032, cheek: 0.0018, cheekY: 0.011, apple: 0.0034, hollow: 0,
    chin: 0.0026, chinW: 0.016, lips: 0.0046, nose: 0.78, noseW: 0.8, masseter: 0,
  },
};

const POLE_TOP = [0, CROWN, -0.012];
const POLE_CHIN = [0, CHIN, 0.074];
const N_BACK = 2.12;
const Y_MIN = RINGS_M[0][0];
const Y_MAX = RINGS_M[RINGS_M.length - 1][0];

const _r = [];
/** Ring at canonical height y for a variant: { rx, zF, zB, zW, n }. */
function ringAt(y, V, out) {
  sampleTable(V.rings, y, _r);
  out.rx = _r[0];
  out.zF = _r[1];
  out.zB = _r[2];
  out.zW = _r[3];
  out.n = _r[4];
  return out;
}

// nose: [y, how far the ridge stands out of the face, half-width]. A straight bridge from the root (between the
// eyes) to the tip, a short underside tucked back to the lip.
const NOSE = [
  [-0.0245, 0, 0.008],
  [-0.0225, 0.0032, 0.0104],
  [-0.0195, 0.0112, 0.0136],
  [-0.0155, 0.0184, 0.0148],
  [-0.011, 0.0204, 0.014],
  [-0.006, 0.0188, 0.0126],
  [0.002, 0.0157, 0.0104],
  [0.012, 0.0119, 0.0088],
  [0.022, 0.0081, 0.0079],
  [0.032, 0.0043, 0.0081],
  [0.04, 0.0013, 0.0092],
  [0.046, 0, 0.011],
];
const _n = [];

function noseDz(ax, y) {
  if (y >= 0.046 || y <= -0.0245) return 0;
  sampleTable(NOSE, y, _n);
  const t = ax / _n[1];
  const ridge = t >= 1 ? 0 : 1 - smoothstep(0.18, 1, t);
  // the wings of the nostrils
  return Math.max(0, _n[0]) * ridge + 0.0026 * gauss(ax - 0.0116, 0.003) * gauss(y + 0.014, 0.004);
}

/** Forward offset of the face at canonical (|x|, y). */
function faceDz(ax, y, V) {
  let d = 0;
  // brow ridge, eye sockets with the swell of the eyeball inside
  d += V.brow * gauss(y - 0.0478, 0.007) * smoothstep(0.07, 0.04, ax);
  d -= V.socket * gauss(ax - 0.0318, 0.0165) * gauss(y - 0.0315, 0.0115);
  d += V.eyeball * gauss(ax - 0.0318, 0.0086) * gauss(y - 0.0312, 0.0056);
  d += V.nose * noseDz(ax / V.noseW, y);
  // the apple of the cheek, the muzzle, the lips
  d += V.apple * gauss(ax - 0.034, 0.016) * gauss(y + 0.004, 0.015);
  d += 0.003 * gauss(ax, 0.026) * gauss(y + 0.04, 0.019);
  const lx = Math.max(0, 1 - (ax / 0.0275) ** 2);
  d += V.lips * lx * (gauss(y + 0.0386, 0.0032) + 1.12 * gauss(y + 0.047, 0.0036));
  d -= 0.0012 * lx * gauss(y + 0.0422, 0.0014);
  // the fold under the lower lip, the chin
  d -= 0.002 * gauss(ax, 0.02) * gauss(y + 0.0565, 0.0048);
  d += V.chin * gauss(ax, V.chinW) * gauss(y + 0.069, 0.009);
  return d;
}

/** Outward (horizontal) offset by direction around the head: cheekbones, hollows, temples, jaw muscle. */
function faceDr(aphi, y, V) {
  let d = V.cheek * gauss(aphi - 58 * DEG, 17 * DEG) * gauss(y - V.cheekY, 0.012);
  d -= V.hollow * gauss(aphi - 47 * DEG, 18 * DEG) * gauss(y + 0.03, 0.016);
  d -= 0.0018 * gauss(aphi - 62 * DEG, 14 * DEG) * gauss(y - 0.052, 0.016);
  d += V.masseter * gauss(aphi - 84 * DEG, 14 * DEG) * gauss(y + 0.034, 0.012);
  return d;
}

const _ring = {};
const _ringM = {};

/**
 * Surface point (canonical frame, before the variant's scale) for ring parameter phi (0 = front, + toward his left,
 * +/-PI = back) at canonical height y. face = false gives the bare skull (the guide surface for hair and hats).
 */
export function headPoint(phi, y, V, out, face = true) {
  const yc = clamp(y, Y_MIN, Y_MAX);
  const R = ringAt(yc, V, _ring);
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const e = 2 / (c >= 0 ? R.n : N_BACK);
  const as = Math.abs(s) ** e;
  const ac = Math.abs(c) ** e;
  const rz = c >= 0 ? R.zF - R.zW : R.zW - R.zB;
  let x = R.rx * Math.sign(s) * as;
  let z = R.zW + rz * Math.sign(c) * ac;
  if (face) {
    // feature coordinate: where the man's head is at this ring parameter (see the header)
    const M = V === HEADS.m ? R : ringAt(yc, HEADS.m, _ringM);
    const ax = M.rx * Math.abs(s) ** (2 / (c >= 0 ? M.n : N_BACK));
    if (c > 0) z += faceDz(ax, y, V) * smoothstep(0, 0.22, c);
    const dr = faceDr(Math.abs(phi), y, V);
    if (dr !== 0) {
      // horizontal outward normal of the superellipse
      const nx = (Math.sign(s) * Math.abs(s) ** (2 - e)) / R.rx;
      const nz = (Math.sign(c) * Math.abs(c) ** (2 - e)) / Math.max(rz, 1e-4);
      const l = Math.hypot(nx, nz) || 1;
      x += (nx / l) * dr;
      z += (nz / l) * dr;
    }
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

/** Canonical point -> the variant's head-joint frame. */
export function toVariant(p, V) {
  p[0] *= V.sx;
  p[1] = CROWN - (CROWN - p[1]) * V.sy;
  p[2] *= V.sz;
  return p;
}

// ----------------------------------------------------------------------------------------------- UV
// u: arc length around the reference ring (canonical y = 0.02), the front half stretched to FRONT_SHARE of the width.

const FRONT_SHARE = 0.72;
const ARC_N = 180;
const ARC = (() => {
  const t = new Float32Array(ARC_N + 1);
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  headPoint(0, 0.02, HEADS.m, a, false);
  for (let i = 1; i <= ARC_N; i++) {
    headPoint((i / ARC_N) * Math.PI, 0.02, HEADS.m, b, false);
    t[i] = t[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]);
    a[0] = b[0];
    a[2] = b[2];
  }
  for (let i = 0; i <= ARC_N; i++) t[i] /= t[ARC_N];
  return t;
})();

/** Texture u of ring parameter phi. */
export function uOf(phi) {
  const f = (Math.min(Math.PI, Math.abs(phi)) / Math.PI) * ARC_N;
  const i = Math.min(ARC_N - 1, Math.floor(f));
  const a = ARC[i] + (ARC[i + 1] - ARC[i]) * (f - i);
  const w = a < 0.5 ? (a / 0.5) * FRONT_SHARE : FRONT_SHARE + ((a - 0.5) / 0.5) * (1 - FRONT_SHARE);
  return 0.5 + 0.5 * Math.sign(phi) * w;
}
const vOf = (y) => (y - V0) / (V1 - V0);

/** Ring parameter of the canonical point with lateral offset x at height y (front half). */
function phiOfX(x, y) {
  const R = ringAt(clamp(y, Y_MIN, Y_MAX), HEADS.m, _ringM);
  const t = Math.min(1, Math.abs(x) / R.rx);
  return Math.sign(x) * Math.asin(t ** (R.n / 2));
}

// ear island in the face texture (both ears), and the strip of plain skin beside it for the back of the ear
const EAR_U = [0.936, 0.996];
const EAR_V = [0.63, 0.975];
const EAR_SKIN_U = 0.928;

// --------------------------------------------------------------------------------------------- geometry

// columns: ring parameters (degrees) of one half, front to back. The first eleven are chosen by lateral position at
// eye level (3.5, 7.5, 11.5, 15, 19.5, 25, 32, 39, 47, 56, 66 mm): nose ridge, wings, eye corners and centre.
const COLS = {
  2: [2.7, 5.8, 8.9, 11.6, 15.2, 19.6, 25.3, 31.6, 39.1, 48.7, 62.4, 80, 101, 126, 153],
  1: [4.6, 10.2, 17.4, 25.3, 35.5, 48.7, 66, 90, 128],
};
const ROWS = {
  2: [-0.078, -0.072, -0.064, -0.0565, -0.0505, -0.046, -0.0422, -0.0386, -0.0345, -0.0295, -0.0245, -0.0215, -0.018, -0.0145, -0.0105, -0.006, 0.001, 0.009, 0.017, 0.0245, 0.031, 0.0375, 0.044, 0.05, 0.058, 0.072, 0.09, 0.108, 0.126, 0.141, 0.149],
  1: [-0.076, -0.064, -0.052, -0.0422, -0.033, -0.0225, -0.0145, -0.008, 0.006, 0.019, 0.031, 0.0475, 0.066, 0.105, 0.14],
};
// ear outline [y, half-depth] and ring sides
const EARS = {
  // (an ear is an oval: a full lobe, widest above the middle, a rounded top - not a point at either end)
  2: { rows: [[-0.0165, 0.001], [-0.0135, 0.0058], [-0.006, 0.0082], [0.006, 0.0098], [0.019, 0.0112], [0.03, 0.0112], [0.038, 0.009], [0.0425, 0.0052], [0.0445, 0.0012]], sides: 6 },
  1: { rows: [[-0.0165, 0.001], [-0.009, 0.0078], [0.012, 0.0108], [0.032, 0.0102], [0.0445, 0.0012]], sides: 5 },
};
const EAR_PHI = 93 * DEG;
const EAR_OUT = 11 * DEG;

function buildEar(s, V, detail) {
  const { rows, sides } = EARS[detail];
  const p = [0, 0, 0];
  const y0 = rows[0][0];
  const y1 = rows[rows.length - 1][0];
  // rear-outward direction of the ear's plane, and its outward normal
  const dx = s * Math.sin(EAR_OUT);
  const dz = -Math.cos(EAR_OUT);
  const nx = s * Math.cos(EAR_OUT);
  const nz = Math.sin(EAR_OUT);
  const g = grid(
    rows.length,
    sides,
    (i, j, P, UV) => {
      const [y, A] = rows[i];
      const tip = i === 0 || i === rows.length - 1; // top and lobe close to a point
      headPoint(s * EAR_PHI, y, V, p, false);
      const lean = -0.06 * (y - 0.015); // the top of the ear leans back a little
      const a = (j / sides) * TAU;
      const ca = tip ? 0 : Math.cos(a);
      const sa = tip ? 0 : Math.sin(a);
      const cx = p[0] * 0.97 + dx * (A - 0.0035) + nx * 0.001;
      const cz = p[2] + lean + dz * (A - 0.0035) + nz * 0.001;
      P[0] = cx + dx * A * ca + nx * 0.003 * sa;
      P[1] = y;
      P[2] = cz + dz * A * ca + nz * 0.003 * sa;
      toVariant(P, V);
      const front = (1 - Math.cos(a)) / 2; // 0 at the rear rim, 1 at the front
      UV[0] = Math.sin(a) >= -0.01 ? lerp(EAR_U[1], EAR_U[0], front) : EAR_SKIN_U;
      UV[1] = lerp(EAR_V[0], EAR_V[1], (y - y0) / (y1 - y0));
    },
    { outward: true, poles: [0, rows.length - 1] },
  );
  return g;
}

/** How far the jaw-drop morph moves a canonical point down (fraction of the full drop). */
function jawWeight(y, z) {
  return smoothstep(-0.04, -0.05, y) * clamp(z / 0.09) ** 0.9;
}
export const JAW_DROP = 0.015;

/**
 * Head mesh geometry for a variant ('m' | 'f') at a detail level (2 = hero, 1 = crowd): face + skull + ears, with one
 * morph target (index 0) that drops the jaw for the open and shouting mouth.
 */
export function buildHead(variant, detail = 1) {
  const V = HEADS[variant];
  const half = COLS[detail];
  const phis = [-180, ...half.slice().reverse().map((d) => -d), 0, ...half, 180].map((d) => d * DEG);
  const ys = ROWS[detail];
  const rows = ys.length + 2;
  const cols = phis.length - 1;
  const canon = new Float32Array(rows * (cols + 1) * 3);
  const p = [0, 0, 0];
  let k = 0;
  const head = grid(
    rows,
    cols,
    (i, j, P, UV) => {
      if (i === 0) p.splice(0, 3, ...POLE_CHIN);
      else if (i === rows - 1) p.splice(0, 3, ...POLE_TOP);
      else headPoint(phis[j], ys[i - 1], V, p, true);
      canon.set(p, k * 3);
      k++;
      UV[0] = uOf(phis[j]);
      UV[1] = vOf(p[1]);
      P[0] = p[0];
      P[1] = p[1];
      P[2] = p[2];
      toVariant(P, V);
    },
    { poles: [0, rows - 1] },
  );
  // SHADING NORMALS. Across the face the normals are pulled toward those of the plain head underneath, so the
  // sculpted features (the sides and the underside of the nose, the sockets, the lips) turn the light gently instead
  // of each showing as a dark facet; the underside of the nose is shaded almost like the lip below it.
  const plain = grid(
    rows,
    cols,
    (i, j, P) => {
      if (i === 0) p.splice(0, 3, ...POLE_CHIN);
      else if (i === rows - 1) p.splice(0, 3, ...POLE_TOP);
      else headPoint(phis[j], ys[i - 1], V, p, false);
      P[0] = p[0];
      P[1] = p[1];
      P[2] = p[2];
      toVariant(P, V);
    },
    { poles: [0, rows - 1] },
  );
  const nrm = head.attributes.normal;
  const nb = plain.attributes.normal;
  for (let i = 1; i < rows - 1; i++) {
    const y = ys[i - 1];
    for (let j = 0; j <= cols; j++) {
      const v = i * (cols + 1) + j;
      const aphi = Math.abs(phis[j]);
      const ax = Math.abs(canon[v * 3]);
      const face = 0.62 * (1 - smoothstep(58 * DEG, 96 * DEG, aphi)) * smoothstep(-0.082, -0.058, y) * (1 - smoothstep(0.058, 0.09, y));
      const under = 0.94 * (1 - smoothstep(0.012, 0.019, ax)) * smoothstep(-0.03, -0.0245, y) * (1 - smoothstep(-0.0155, -0.0095, y));
      const k = Math.max(face, under);
      if (k <= 0) continue;
      const x = lerp(nrm.getX(v), nb.getX(v), k);
      const yy = lerp(nrm.getY(v), nb.getY(v), k);
      const z = lerp(nrm.getZ(v), nb.getZ(v), k);
      const l = Math.hypot(x, yy, z) || 1;
      nrm.setXYZ(v, x / l, yy / l, z / l);
    }
  }
  plain.dispose();
  const g = merge([head, buildEar(1, V, detail), buildEar(-1, V, detail)]);
  // jaw morph: absolute positions (ears and everything above the mouth stay where they are)
  const pos = g.attributes.position;
  const morph = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i);
    let z = pos.getZ(i);
    if (i < rows * (cols + 1)) {
      const w = jawWeight(canon[i * 3 + 1], canon[i * 3 + 2]) * JAW_DROP;
      y -= w * V.sy;
      z -= w * 0.22 * V.sz;
    }
    morph[i * 3] = pos.getX(i);
    morph[i * 3 + 1] = y;
    morph[i * 3 + 2] = z;
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(morph, 3)];
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.boundingSphere.radius += JAW_DROP;
  return g;
}

// --------------------------------------------------------------------------------- hair / hat guide surface

export const SKULL_C = [0, 0.045, -0.006];
const _sp = [0, 0, 0];

/** Is the canonical point inside the bare skull? Below the ears the skull is continued straight down (hair hangs). */
function insideSkull(x, y, z, V) {
  if (y >= CROWN) return false;
  const R = ringAt(clamp(y, -0.02, Y_MAX), V, _ring);
  let k = 1;
  if (y > Y_MAX) k = Math.sqrt(Math.max(0, 1 - ((y - Y_MAX) / (CROWN - Y_MAX)) ** 2)) * 0.999 + 0.001;
  const dz = z - R.zW;
  const rz = (dz >= 0 ? R.zF - R.zW : R.zW - R.zB) * k;
  const n = dz >= 0 ? R.n : N_BACK;
  return Math.abs(x / (R.rx * k)) ** n + Math.abs(dz / rz) ** n < 1;
}

/**
 * Point on the bare skull along the direction (az: 0 = front, + toward his left; el: elevation, PI/2 = up) from the
 * head centre, lifted outward by `lift`, in the VARIANT's head-joint frame. out = [x, y, z, nx, ny, nz].
 */
export function skullPoint(az, el, V, lift, out) {
  const ce = Math.cos(el);
  const dx = Math.sin(az) * ce;
  const dy = Math.sin(el);
  const dz = Math.cos(az) * ce;
  let lo = 0.01;
  let hi = 0.3;
  for (let i = 0; i < 22; i++) {
    const t = (lo + hi) / 2;
    if (insideSkull(SKULL_C[0] + dx * t, SKULL_C[1] + dy * t, SKULL_C[2] + dz * t, V)) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2 + lift;
  _sp[0] = SKULL_C[0] + dx * t;
  _sp[1] = SKULL_C[1] + dy * t;
  _sp[2] = SKULL_C[2] + dz * t;
  toVariant(_sp, V);
  out[0] = _sp[0];
  out[1] = _sp[1];
  out[2] = _sp[2];
  out[3] = dx;
  out[4] = dy;
  out[5] = dz;
  return out;
}

/** Hairline height (canonical) around the head: [fraction of the way from the front to the back, y]. */
const HAIRLINES = {
  short: [[0, 0.09], [0.08, 0.0925], [0.17, 0.098], [0.24, 0.0965], [0.3, 0.088], [0.36, 0.08], [0.4, 0.064], [0.425, 0.036], [0.445, 0.022], [0.47, 0.022], [0.5, 0.047], [0.58, 0.05], [0.64, 0.02], [0.72, -0.02], [0.84, -0.04], [1, -0.045]],
  long: [[0, 0.0965], [0.1, 0.099], [0.2, 0.1], [0.27, 0.094], [0.33, 0.08], [0.38, 0.056], [0.43, 0.036], [0.47, 0.034], [0.5, 0.047], [0.58, 0.05], [0.64, 0.02], [0.72, -0.008], [0.85, -0.018], [1, -0.02]],
  up: [[0, 0.098], [0.16, 0.098], [0.3, 0.078], [0.4, 0.05], [0.45, 0.036], [0.5, 0.047], [0.58, 0.05], [0.64, 0.022], [0.8, -0.02], [1, -0.03]],
};
export function hairline(aphi, style) {
  const pts = HAIRLINES[style] || HAIRLINES.short;
  const d = Math.min(1, Math.abs(aphi) / Math.PI);
  for (let i = 1; i < pts.length; i++) {
    if (d <= pts[i][0]) {
      const t = (d - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
      return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
    }
  }
  return pts[pts.length - 1][1];
}

// --------------------------------------------------------------------------------------------- painters

const shade = (hex, f) => {
  const r = Math.min(255, Math.max(0, ((hex >> 16) & 255) * f));
  const g = Math.min(255, Math.max(0, ((hex >> 8) & 255) * f));
  const b = Math.min(255, Math.max(0, (hex & 255) * f));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};
const mixHex = (a, b, t, alpha = 1) => {
  const r = lerp((a >> 16) & 255, (b >> 16) & 255, t);
  const g = lerp((a >> 8) & 255, (b >> 8) & 255, t);
  const bl = lerp(a & 255, b & 255, t);
  return `rgba(${r | 0},${g | 0},${bl | 0},${alpha})`;
};
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// noise tiles by strength: painted once per page, then stamped over every texture (a few 128 px 2D canvases)
const GRAIN_TILES = new Map();
const GRAIN_N = 128;

/**
 * Fine skin / cloth grain: a small noise tile repeated over the canvas, shifted by `seed` so no two textures
 * line up. Painting speckles one by one on every texture is what made building a figure slow.
 */
export function tileGrain(ctx, W, H, seed, strength = 0.05) {
  const key = Math.round(strength * 400);
  let tile = GRAIN_TILES.get(key);
  if (!tile) {
    tile = document.createElement('canvas');
    tile.width = tile.height = GRAIN_N;
    const x = tile.getContext('2d');
    const rnd = mulberry32(977 + key);
    for (const [color, a] of [['#000', strength * 1.5], ['#fff', strength * 0.9]]) {
      x.fillStyle = color;
      for (let i = 0; i < GRAIN_N * GRAIN_N * 0.22; i++) {
        x.globalAlpha = Math.min(1, a * (0.35 + rnd() * 0.65));
        x.fillRect((rnd() * GRAIN_N) | 0, (rnd() * GRAIN_N) | 0, 1, 1);
      }
    }
    GRAIN_TILES.set(key, tile);
  }
  ctx.save();
  ctx.translate((seed * 37) % GRAIN_N, (seed * 91) % GRAIN_N);
  ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.fillRect(-GRAIN_N, -GRAIN_N, W + GRAIN_N, H + GRAIN_N);
  ctx.restore();
}

/**
 * Face texture painter. o: outfit (skin, hair, eyes, facial, female, hairStyle, lips?), eyesClosed: boolean,
 * mouth: 0 closed | 1 open (gasp) | 2 shout.
 *
 * Everything is drawn in canonical head coordinates (metres). The face is modelled with SOFT light and shade (no
 * hard-edged patches): sockets, the sides of a straight nose, cheekbones, the fold under the lower lip, the jaw.
 * There is deliberately no shadow painted under the nose: the nose's own underside shades itself.
 */
/**
 * Expressions the face can be painted with (paintFace's `expr`): browDy raises (+) / lowers the brows, tilt raises
 * (+) / lowers their inner ends, knit draws them together; lid scales how far the upper lid stands open (lidLo the
 * lower), squeeze screws the eyes shut; teeth bares clenched teeth between parted lips, open parts the lips (m),
 * wide stretches the mouth, corner lifts (+) / drops the shade at its corners.
 */
export const FACE_EXPRESSIONS = ['pain', 'strain', 'fear', 'effort', 'relief'];
const EXPR = {
  pain: { browDy: 0.0004, tilt: 0.36, knit: 0.0026, lid: 1, lidLo: 1, squeeze: true, teeth: true, open: 0.0052, wide: 1.2, corner: -0.0018 },
  strain: { browDy: -0.0022, tilt: -0.08, knit: 0.002, lid: 0.55, lidLo: 0.9, teeth: true, open: 0.0028, wide: 1.07, corner: -0.0008 },
  fear: { browDy: 0.0034, tilt: 0.16, knit: 0.0012, lid: 1.45, lidLo: 1.18, open: 0.0056, wide: 1.04, corner: -0.001 },
  effort: { browDy: -0.0028, tilt: -0.18, knit: 0.0022, lid: 0.6, lidLo: 0.85, teeth: true, open: 0.0034, wide: 1.1, corner: 0.0004 },
  relief: { browDy: 0.0014, tilt: 0.06, knit: 0, lid: 0.72, lidLo: 1, open: 0.0018, wide: 1.0, corner: 0.0012 },
};

export function paintFace(o, eyesClosed, mouth, expr = null) {
  const XP = EXPR[expr] || null;
  if (XP && XP.squeeze) eyesClosed = true;
  return (ctx, W, H) => {
    const F = !!o.female;
    const SY = H / (V1 - V0);
    const Y = (y) => (1 - vOf(y)) * H;
    const X = (x, y) => uOf(phiOfX(x, y)) * W;
    const px = W / 1024;
    const OFF = W * 3;
    const frame = (x, y, mirror) => {
      const sx = (X(x + 0.0005, y) - X(x - 0.0005, y)) / 0.001;
      ctx.translate(X(x, y), Y(y));
      ctx.scale(sx * mirror, -SY);
    };
    /** Draw in a local frame centred on canonical (x, y): metres, +x toward his left, +y up. */
    const local = (x, y, fn, mirror = 1) => {
      ctx.save();
      frame(x, y, mirror);
      fn();
      ctx.restore();
    };
    /** Like local(), but whatever fn fills or strokes lands as a BLURRED shape of `color` (blur in texels at 1024). */
    const soft = (x, y, color, blur, fn, mirror = 1) => {
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = blur * px;
      ctx.shadowOffsetX = OFF;
      ctx.translate(-OFF, 0);
      frame(x, y, mirror);
      ctx.fillStyle = '#000';
      ctx.strokeStyle = '#000';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      fn();
      ctx.restore();
    };
    const blob = (x, y, rx, ry, c, alpha) => {
      local(x, y, () => {
        ctx.scale(rx, ry);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, rgba(c, alpha));
        g.addColorStop(0.5, rgba(c, alpha * 0.55));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, TAU);
        ctx.fill();
      });
    };
    const skin = o.skin;
    const dark = ((skin >> 16) & 255) < 150; // darker complexions take deeper, cooler shading
    const SH = dark ? [40, 20, 14] : [126, 64, 48];
    const WARM = dark ? [150, 60, 50] : [216, 98, 88];
    const LIGHT = dark ? [255, 215, 190] : [255, 241, 228];

    // ---- skin
    ctx.fillStyle = hexCss(skin);
    ctx.fillRect(0, 0, W, H);
    paintBlotches(ctx, W, H, { seed: 133, count: 20, color: 'rgba(170,80,60,1)', alpha: 0.03, minR: 0.03, maxR: 0.1 });
    // light on the forehead, the cheekbones and the chin; warmth in the cheeks
    blob(0, 0.074, 0.05, 0.027, LIGHT, 0.13);
    blob(0, -0.068, 0.012, 0.008, LIGHT, 0.12);
    for (const s of [-1, 1]) {
      blob(s * 0.044, -0.005, 0.027, 0.021, WARM, F ? 0.2 : 0.1);
      blob(s * 0.049, 0.013, 0.021, 0.008, LIGHT, F ? 0.16 : 0.13);
      blob(s * 0.06, 0.05, 0.018, 0.024, SH, 0.1); // temple
      // the eye socket: deepest under the brow and beside the bridge
      blob(s * 0.031, 0.037, 0.022, 0.012, SH, F ? 0.15 : 0.2);
      blob(s * 0.0135, 0.036, 0.007, 0.011, SH, F ? 0.13 : 0.19);
      blob(s * 0.031, 0.0205, 0.016, 0.006, SH, F ? 0.03 : 0.07);
      // the side of the nose: one long soft shadow from the inner corner of the eye to the wing
      soft(0, 0.016, rgba(SH, F ? 0.13 : 0.19), 6, () => {
        ctx.lineWidth = 0.0042;
        ctx.beginPath();
        ctx.moveTo(s * 0.0102, 0.02);
        ctx.quadraticCurveTo(s * 0.0086, 0.002, s * 0.0128, -0.021);
        ctx.stroke();
      });
      // round the wing, the fold from the nose toward the corner of the mouth
      soft(0, -0.014, rgba(SH, F ? 0.14 : 0.22), 2.5, () => {
        ctx.lineWidth = 0.0013;
        ctx.beginPath();
        ctx.moveTo(s * 0.0142, 0.004);
        ctx.quadraticCurveTo(s * 0.0178, -0.001, s * 0.0152, -0.0072);
        ctx.stroke();
      });
      if (!F) {
        soft(0, -0.026, rgba(SH, 0.07), 5, () => {
          ctx.lineWidth = 0.0026;
          ctx.beginPath();
          ctx.moveTo(s * 0.0178, 0.009);
          ctx.quadraticCurveTo(s * 0.0262, 0.0, s * 0.0286, -0.013);
          ctx.stroke();
        });
      }
      // under the cheekbone, along the jaw
      soft(0, -0.016, rgba(SH, F ? 0.05 : 0.08), 12, () => {
        ctx.lineWidth = 0.013;
        ctx.beginPath();
        ctx.moveTo(s * 0.064, 0.012);
        ctx.quadraticCurveTo(s * 0.052, -0.004, s * 0.041, -0.02);
        ctx.stroke();
      });
      blob(s * 0.054, -0.052, 0.03, 0.024, SH, F ? 0.07 : 0.1);
      // nostril: small and soft
      soft(s * 0.0062, -0.0192, 'rgba(84,38,30,0.42)', 1.8, () => {
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.0026, 0.001, s * -0.25, 0, TAU);
        ctx.fill();
      });
    }
    // the bridge of the nose catches a little light on the way down (a faint, wide gleam: a bright line here reads
    // as a stripe of paint down the face); the tip catches more
    soft(0, 0.012, rgba(LIGHT, 0.13), 7, () => {
      ctx.lineWidth = 0.0038;
      ctx.beginPath();
      ctx.moveTo(0, 0.016);
      ctx.lineTo(0, -0.012);
      ctx.stroke();
    });
    blob(0, -0.0098, 0.0062, 0.0046, LIGHT, 0.2);
    blob(0, -0.0192, 0.0105, 0.0042, LIGHT, 0.2); // the underside of the nose is in reflected light, not in a hole
    blob(0, -0.0085, 0.012, 0.008, WARM, F ? 0.1 : 0.07);
    blob(0, -0.0568, 0.016, 0.0042, SH, F ? 0.17 : 0.25); // the fold under the lower lip
    blob(0, -0.0318, 0.0045, 0.006, SH, F ? 0.07 : 0.1); // philtrum
    // under the chin and jaw
    // (faint: the underside of the jaw shades itself, and a painted band here shows as a line across the chin)
    const jg = ctx.createLinearGradient(0, Y(-0.07), 0, Y(-0.085));
    jg.addColorStop(0, 'rgba(70,34,24,0)');
    jg.addColorStop(1, 'rgba(70,34,24,0.12)');
    ctx.fillStyle = jg;
    ctx.fillRect(0, Y(-0.07), W, H - Y(-0.07));

    // ---- stubble / beard / moustache
    if (o.facial === 'stubble' || o.facial === 'beard') {
      const beard = o.facial === 'beard';
      const rng = new RNG(137);
      if (!beard) {
        // the cool cast of a day's growth: jaw, chin and upper lip
        for (const s of [-1, 1]) blob(s * 0.037, -0.052, 0.034, 0.028, [58, 52, 60], 0.15);
        blob(0, -0.0305, 0.021, 0.0075, [58, 52, 60], 0.13);
        blob(0, -0.069, 0.026, 0.014, [58, 52, 60], 0.16);
      }
      ctx.fillStyle = beard ? hexCss(o.hair) : 'rgba(46,34,30,1)';
      const n = (beard ? 9000 : 3600) * (W / 1024);
      for (let i = 0; i < n; i++) {
        const x = rng.range(-0.074, 0.074);
        const y = rng.range(-0.084, -0.004);
        // spare the lips; keep the cheeks clear above a line slanting from the mouth corners up to the ears
        if (Math.abs(x) < 0.0275 && y > -0.0525 && y < -0.036) continue;
        if (y > -0.026 - Math.abs(x) * 0.42 && !(Math.abs(x) < 0.024 && y < -0.025 && y > -0.036)) continue;
        if (Math.abs(x) > 0.062 + (y + 0.084) * 0.2) continue;
        ctx.globalAlpha = (beard ? 0.85 : 0.2) * rng.range(0.3, 1);
        ctx.fillRect(X(x, y), Y(y), 1.3 * px, (beard ? 3.5 : 1.8) * px);
      }
      ctx.globalAlpha = 1;
    }
    if (o.facial === 'moustache' || o.facial === 'beard') {
      local(0, -0.0315, () => {
        ctx.fillStyle = shade(o.hair, 0.9);
        ctx.beginPath();
        ctx.moveTo(-0.03, -0.009);
        ctx.quadraticCurveTo(-0.012, 0.007, 0, 0.0052);
        ctx.quadraticCurveTo(0.012, 0.007, 0.03, -0.009);
        ctx.quadraticCurveTo(0.012, -0.0052, 0, -0.0062);
        ctx.quadraticCurveTo(-0.012, -0.0052, -0.03, -0.009);
        ctx.fill();
      });
    }

    // ---- mouth
    const lipC = o.lips ?? (F ? 0xb23f4c : 0x9c5a52);
    const w = (F ? 0.0228 : 0.0242) * (XP ? XP.wide : 1); // half width
    const uh = F ? 0.0066 : 0.0047; // height of the upper lip at its peaks
    const ld = F ? 0.0098 : 0.0072; // depth of the lower lip
    const open = Math.max(mouth === 1 ? 0.0046 : mouth === 2 ? 0.0072 : 0, XP ? XP.open : 0);
    const teeth = !!(XP && XP.teeth && mouth !== 2);
    if (XP && open > 0 && !mouth) mouth = 1; // (parted lips: draw the inside)
    const cw = mouth === 2 ? w * 0.84 : w * 0.92; // the opening is narrower than the lips
    const lipLine = () => {
      ctx.moveTo(-w, 0);
      ctx.bezierCurveTo(-w * 0.55, 0.0006, -0.006, -0.0002, 0, -0.001);
      ctx.bezierCurveTo(0.006, -0.0002, w * 0.55, 0.0006, w, 0);
    };
    const upperLip = () => {
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.bezierCurveTo(-w * 0.62, uh * 0.5, -0.0092, uh * 1.06, -0.0042, uh);
      ctx.quadraticCurveTo(0, uh * 0.66, 0.0042, uh);
      ctx.bezierCurveTo(0.0092, uh * 1.06, w * 0.62, uh * 0.5, w, 0);
      ctx.bezierCurveTo(w * 0.55, 0.0006, 0.006, -0.0002, 0, -0.001);
      ctx.bezierCurveTo(-0.006, -0.0002, -w * 0.55, 0.0006, -w, 0);
      ctx.closePath();
    };
    const lowerLip = () => {
      ctx.beginPath();
      lipLine();
      ctx.bezierCurveTo(w * 0.66, -ld * 1.26, -w * 0.66, -ld * 1.26, -w, 0);
      ctx.closePath();
    };
    // a soft rim so the lips sit in the face instead of on it
    soft(0, -0.0422, mixHex(skin, lipC, 0.6, 0.5), 2.2, () => {
      upperLip();
      ctx.fill();
      ctx.translate(0, -open);
      lowerLip();
      ctx.fill();
    });
    local(0, -0.0422, () => {
      if (mouth) {
        // the inside of the mouth, the upper teeth, the tongue
        ctx.fillStyle = '#200a0a';
        ctx.beginPath();
        ctx.moveTo(-cw, -0.0002);
        ctx.quadraticCurveTo(0, 0.0016, cw, -0.0002);
        ctx.quadraticCurveTo(cw * 0.72, -open - 0.0012, 0, -open - 0.0014);
        ctx.quadraticCurveTo(-cw * 0.72, -open - 0.0012, -cw, -0.0002);
        ctx.fill();
        ctx.fillStyle = 'rgba(226,218,204,0.92)';
        ctx.beginPath();
        ctx.moveTo(-cw * 0.64, 0.0002);
        ctx.quadraticCurveTo(0, 0.0012, cw * 0.64, 0.0002);
        ctx.quadraticCurveTo(0, -0.0026, -cw * 0.64, 0.0002);
        ctx.fill();
        if (teeth) {
          // clenched: the upper teeth down to the middle of the opening, the lower ones up to meet them
          const m = -open * 0.5;
          ctx.fillStyle = 'rgba(232,224,208,0.97)';
          ctx.beginPath();
          ctx.moveTo(-cw * 0.86, -0.0001);
          ctx.quadraticCurveTo(0, 0.0012, cw * 0.86, -0.0001);
          ctx.lineTo(cw * 0.8, m);
          ctx.quadraticCurveTo(0, m - 0.0004, -cw * 0.8, m);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(214,204,186,0.97)';
          ctx.beginPath();
          ctx.moveTo(-cw * 0.78, m - 0.0003);
          ctx.quadraticCurveTo(0, m - 0.0007, cw * 0.78, m - 0.0003);
          ctx.quadraticCurveTo(cw * 0.6, -open - 0.0006, 0, -open - 0.0008);
          ctx.quadraticCurveTo(-cw * 0.6, -open - 0.0006, -cw * 0.78, m - 0.0003);
          ctx.fill();
          // the line where they meet and the gaps between them
          ctx.strokeStyle = 'rgba(60,30,26,0.75)';
          ctx.lineWidth = 0.00045;
          ctx.beginPath();
          ctx.moveTo(-cw * 0.8, m - 0.0001);
          ctx.quadraticCurveTo(0, m - 0.0005, cw * 0.8, m - 0.0001);
          for (let i = -3; i <= 3; i++) {
            const x = i * cw * 0.21;
            ctx.moveTo(x, m + 0.0012);
            ctx.lineTo(x, m - 0.0012);
          }
          ctx.stroke();
        }
        if (mouth === 2) {
          ctx.fillStyle = 'rgba(156,66,64,0.85)';
          ctx.beginPath();
          ctx.ellipse(0, -open + 0.0008, cw * 0.48, 0.0018, 0, 0, TAU);
          ctx.fill();
        }
      }
      ctx.fillStyle = mixHex(skin, lipC, F ? 0.8 : 0.7);
      upperLip();
      ctx.fill();
      ctx.save();
      ctx.translate(0, -open);
      ctx.fillStyle = mixHex(skin, lipC, F ? 0.7 : 0.56);
      lowerLip();
      ctx.fill();
      // the lower lip is full: light on it, a little shade toward the corners
      const lg = ctx.createRadialGradient(0, -ld * 0.52, 0, 0, -ld * 0.52, w * 0.62);
      lg.addColorStop(0, `rgba(255,232,220,${F ? 0.42 : 0.26})`);
      lg.addColorStop(1, 'rgba(255,232,220,0)');
      ctx.save();
      lowerLip();
      ctx.clip();
      ctx.fillStyle = lg;
      ctx.fillRect(-w, -ld * 1.3, w * 2, ld * 1.3);
      ctx.restore();
      ctx.restore();
      if (!mouth) {
        // the line between the lips: firm in the middle, fading to the corners
        ctx.strokeStyle = F ? 'rgba(96,30,34,0.85)' : 'rgba(74,32,28,0.85)';
        ctx.lineWidth = 0.00085;
        ctx.lineCap = 'round';
        ctx.beginPath();
        lipLine();
        ctx.stroke();
      }
    });
    for (const s of [-1, 1]) blob(s * (w + 0.0012), -0.0424 - open * 0.3 + (XP ? XP.corner : 0), 0.003, 0.0024, SH, XP ? 0.24 : 0.14);

    // ---- eyes and brows
    // (large, open eyes: they are what makes a small face on a screen look alive)
    const ew = F ? 1.3 : 1.17; // width
    const up = (F ? 0.0088 : 0.0063) * (XP ? XP.lid : 1); // how far the upper lid stands open
    const lo = (F ? -0.0061 : -0.005) * (XP ? XP.lidLo : 1);
    const ir = F ? 0.0086 : 0.0072;
    const iy = F ? 0.001 : 0.0012;
    const inner = [-0.0148 * ew, -0.0012];
    const outer = [0.014 * ew, F ? 0.0017 : 0.001];
    const upperCurve = (dy = 0) => ctx.bezierCurveTo(-0.0088 * ew, up * 1.22 + dy, 0.0042 * ew, up * 1.3 + dy, outer[0], outer[1] + dy * 0.4);
    const lowerCurve = () => ctx.bezierCurveTo(0.0078 * ew, lo * 1.12, -0.006 * ew, lo * 1.15, inner[0], inner[1]);
    const almond = () => {
      ctx.beginPath();
      ctx.moveTo(inner[0], inner[1]);
      upperCurve();
      lowerCurve();
      ctx.closePath();
    };
    for (const s of [-1, 1]) {
      // drawn with +x toward the temple on both sides
      const ex = s * 0.0318;
      const ey = 0.0312;
      if (F) {
        // a little shadow on the upper lid
        soft(ex, ey, 'rgba(120,66,60,0.3)', 3, () => {
          ctx.beginPath();
          ctx.moveTo(inner[0], inner[1] + 0.001);
          upperCurve(0.0034);
          ctx.lineTo(outer[0], outer[1]);
          ctx.bezierCurveTo(0.0042 * ew, up * 1.3, -0.0088 * ew, up * 1.22, inner[0], inner[1]);
          ctx.fill();
        }, s);
      }
      // the crease above the lid
      soft(ex, ey, rgba(SH, F ? 0.5 : 0.6), 1.4, () => {
        ctx.lineWidth = 0.0007;
        ctx.beginPath();
        ctx.moveTo(inner[0] + 0.002, inner[1] + (F ? 0.0042 : 0.0034));
        ctx.bezierCurveTo(-0.0075 * ew, up * 1.22 + (F ? 0.0046 : 0.0036), 0.0045 * ew, up * 1.3 + (F ? 0.0046 : 0.0034), outer[0] + 0.0006, outer[1] + 0.0028);
        ctx.stroke();
      }, s);
      local(ex, ey, () => {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (eyesClosed) {
          // the lid closed over the eye: its edge lies along the lower lid, lashes down
          almond();
          ctx.fillStyle = mixHex(skin, 0x7a4636, F ? 0.16 : 0.12);
          ctx.fill();
          ctx.strokeStyle = 'rgba(34,18,14,0.95)';
          ctx.lineWidth = F ? 0.0016 : 0.0011;
          ctx.beginPath();
          ctx.moveTo(outer[0], outer[1] - 0.0012);
          ctx.bezierCurveTo(0.0078 * ew, lo * 1.05, -0.006 * ew, lo * 1.08, inner[0], inner[1] - 0.0004);
          ctx.stroke();
          if (XP && XP.squeeze) {
            // screwed shut: creases fanning out at the outer corner, a fold under the eye, the lid pulled down
            ctx.strokeStyle = 'rgba(90,46,38,0.55)';
            ctx.lineWidth = 0.0006;
            ctx.beginPath();
            for (const a of [-0.5, -0.1, 0.3]) {
              ctx.moveTo(outer[0] + 0.001, outer[1] - 0.0006);
              ctx.lineTo(outer[0] + 0.005 * Math.cos(a), outer[1] - 0.0006 + 0.005 * Math.sin(a));
            }
            ctx.moveTo(inner[0] + 0.002, lo * 1.5);
            ctx.quadraticCurveTo(0, lo * 1.9, outer[0] - 0.002, lo * 1.45);
            ctx.moveTo(inner[0] + 0.003, up * 0.9);
            ctx.quadraticCurveTo(0, up * 1.25, outer[0] - 0.001, up * 0.75);
            ctx.stroke();
          }
          if (F) {
            ctx.lineWidth = 0.00065;
            for (let i = 0; i < 8; i++) {
              const t = 0.12 + i * 0.1;
              const x = lerp(outer[0], inner[0], t);
              const y = lo * 0.86 * Math.sin(Math.PI * t) ** 0.7 - 0.0008;
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(x + 0.0012 - t * 0.0012, y - 0.0019);
              ctx.stroke();
            }
          }
        } else {
          almond();
          ctx.save();
          ctx.clip();
          ctx.fillStyle = '#f3eee8';
          ctx.fillRect(-0.03, -0.015, 0.06, 0.03);
          // the corners of the white are in shade
          const wg = ctx.createLinearGradient(inner[0], 0, outer[0], 0);
          wg.addColorStop(0, 'rgba(150,96,90,0.36)');
          wg.addColorStop(0.22, 'rgba(150,96,90,0)');
          wg.addColorStop(0.8, 'rgba(120,90,90,0)');
          wg.addColorStop(1, 'rgba(120,90,90,0.32)');
          ctx.fillStyle = wg;
          ctx.fillRect(-0.03, -0.015, 0.06, 0.03);
          // iris: a dark rim, lighter toward the pupil
          const ix = 0.0002;
          const ig = ctx.createRadialGradient(ix, iy - ir * 0.2, ir * 0.18, ix, iy, ir);
          ig.addColorStop(0, shade(o.eyes, 1.7));
          ig.addColorStop(0.5, shade(o.eyes, 1.12));
          ig.addColorStop(0.82, shade(o.eyes, 0.7));
          ig.addColorStop(1, shade(o.eyes, 0.24));
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.arc(ix, iy, ir, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#070505';
          ctx.beginPath();
          ctx.arc(ix, iy, ir * 0.4, 0, TAU);
          ctx.fill();
          // the upper lid shades the top of the eye
          const lg = ctx.createLinearGradient(0, up, 0, up - 0.0058);
          lg.addColorStop(0, 'rgba(36,22,22,0.5)');
          lg.addColorStop(1, 'rgba(36,22,22,0)');
          ctx.fillStyle = lg;
          ctx.fillRect(-0.03, up - 0.0058, 0.06, 0.008);
          // catch-light on the same side of both eyes, a faint second one opposite
          ctx.fillStyle = 'rgba(255,255,255,0.96)';
          ctx.beginPath();
          ctx.arc(ix - s * 0.0026, iy + 0.0027, F ? 0.0018 : 0.00145, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.34)';
          ctx.beginPath();
          ctx.arc(ix + s * 0.0028, iy - 0.0028, 0.001, 0, TAU);
          ctx.fill();
          ctx.restore();
          // upper lash line: a tapered band along the lid (longer and winged for her)
          ctx.fillStyle = 'rgba(28,15,12,0.97)';
          const th = F ? 0.0019 : 0.00115;
          ctx.beginPath();
          ctx.moveTo(inner[0], inner[1]);
          upperCurve();
          if (F) ctx.lineTo(outer[0] + 0.0028, outer[1] + 0.0021);
          ctx.bezierCurveTo(0.0046 * ew, up * 1.3 + th * 1.5, -0.0086 * ew, up * 1.22 + th * 1.2, inner[0], inner[1]);
          ctx.fill();
          if (F) {
            ctx.strokeStyle = 'rgba(28,15,12,0.9)';
            ctx.lineWidth = 0.0006;
            for (let i = 0; i < 7; i++) {
              const t = 0.36 + i * 0.1; // along the lid, inner 0 .. outer 1
              const x = lerp(inner[0], outer[0], t);
              const y = up * (1 - (2 * t - 1.08) ** 2 * 0.9) + 0.0008;
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.quadraticCurveTo(x + 0.0008 + t * 0.0006, y + 0.0012, x + 0.0012 + t * 0.0014, y + 0.0024);
              ctx.stroke();
            }
          }
          // lower lid
          ctx.strokeStyle = F ? 'rgba(96,50,44,0.5)' : 'rgba(96,50,44,0.42)';
          ctx.lineWidth = 0.0006;
          ctx.beginPath();
          ctx.moveTo(outer[0], outer[1]);
          lowerCurve();
          ctx.stroke();
          if (F) {
            ctx.strokeStyle = 'rgba(40,22,18,0.5)';
            ctx.lineWidth = 0.0005;
            for (let i = 0; i < 4; i++) {
              const x = outer[0] - 0.003 - i * 0.0026;
              const y = lo * (0.62 + i * 0.1);
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(x + 0.0008, y - 0.0011);
              ctx.stroke();
            }
          }
        }
      }, s);

      // brow: his low and straight, thick by the bridge; hers thinner, higher, arched
      const bx0 = F ? -0.0166 : -0.0178;
      const bx1 = F ? 0.0236 : 0.0246;
      const bxp = F ? 0.0108 : 0.0085;
      const by0 = F ? 0.0166 : 0.0128; // lower edge at the bridge end
      const byp = F ? 0.0236 : 0.0178; // centre line at the peak
      const by1 = F ? 0.0186 : 0.0138; // the tail
      const bt = F ? 0.0029 : 0.0043;
      const brow = () => {
        ctx.beginPath();
        ctx.moveTo(bx0, by0);
        ctx.quadraticCurveTo(bxp * 0.5, byp - bt * 0.62, bxp, byp - bt * 0.32);
        ctx.quadraticCurveTo((bxp + bx1) * 0.5, byp - bt * 0.18, bx1, by1);
        ctx.quadraticCurveTo((bxp + bx1) * 0.5, byp + bt * 0.34, bxp, byp + bt * 0.42);
        ctx.quadraticCurveTo(bxp * 0.4, byp + bt * 0.52, bx0 + 0.0008, by0 + bt);
        ctx.quadraticCurveTo(bx0 - 0.0008, by0 + bt * 0.5, bx0, by0);
        ctx.closePath();
      };
      // the expression moves the brow: up / down, the inner end up / down, drawn in toward the bridge
      const browSet = () => {
        if (!XP) return;
        const cx = (bx0 + bx1) / 2;
        ctx.translate(-XP.knit, XP.browDy);
        ctx.translate(cx, byp);
        ctx.rotate(-XP.tilt);
        ctx.translate(-cx, -byp);
      };
      if (XP && XP.knit > 0.0015) {
        // the furrow between knitted brows
        local(0, ey + by0 + 0.002, () => {
          ctx.strokeStyle = rgba(SH, 0.45);
          ctx.lineWidth = 0.0006;
          ctx.beginPath();
          for (const x of [-0.0028, 0.0028]) {
            ctx.moveTo(x, -0.004);
            ctx.lineTo(x * 0.7, 0.004);
          }
          ctx.stroke();
        });
      }
      soft(ex, ey, shade(o.hair, 0.66), 2.2, () => {
        browSet();
        ctx.globalAlpha = 0.55;
        brow();
        ctx.fill();
      }, s);
      local(ex, ey, () => {
        browSet();
        ctx.fillStyle = shade(o.hair, 0.66);
        ctx.globalAlpha = F ? 0.82 : 0.86;
        brow();
        ctx.fill();
        // hairs along it
        ctx.globalAlpha = F ? 0.25 : 0.5;
        ctx.strokeStyle = shade(o.hair, 0.46);
        ctx.lineWidth = 0.00045;
        const rb = new RNG(151 + (s > 0 ? 1 : 0));
        for (let i = 0; i < 30; i++) {
          const t = rb.next();
          const x = lerp(bx0 + 0.001, bx1 - 0.002, t);
          const yc = t < 0.62 ? lerp(by0 + bt * 0.5, byp, t / 0.62) : lerp(byp, by1, (t - 0.62) / 0.38);
          const y = yc + rb.range(-0.4, 0.3) * bt * (1 - t * 0.7);
          ctx.beginPath();
          ctx.moveTo(x, y - 0.0008);
          ctx.lineTo(x + 0.002, y + 0.001 - t * 0.0012);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }, s);
    }

    // ---- hair behind the hairline (no skin under the hair meshes). The edge itself is soft: the roots thin out
    // over a few millimetres of skin, so the hairline needs no cut-out fringe on the hair mesh.
    const style = o.hairStyle === 'short' || o.hairStyle === 'up' ? o.hairStyle : 'long';
    const hairFill = (drop) => {
      ctx.beginPath();
      ctx.moveTo(-10, -10);
      for (let i = -90; i <= 90; i++) {
        const phi = (i / 90) * Math.PI;
        ctx.lineTo(uOf(phi) * W, Y(hairline(Math.abs(phi), style) + drop));
      }
      ctx.lineTo(W + 10, -10);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = shade(o.hair, 0.85);
    ctx.shadowBlur = 6 * px;
    ctx.shadowOffsetX = OFF;
    ctx.translate(-OFF, 0);
    ctx.fillStyle = '#000';
    hairFill(0.003);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = shade(o.hair, 0.85);
    hairFill(0.006);
    ctx.fill();
    // a second, fainter and wider veil of fine roots below the edge
    ctx.save();
    ctx.shadowColor = shade(o.hair, 0.85);
    ctx.shadowBlur = 14 * px;
    ctx.shadowOffsetX = OFF;
    ctx.translate(-OFF, 0);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#000';
    hairFill(0.004);
    ctx.fill();
    ctx.restore();

    // ---- ear island (both ears): a soft rim, the bowl in gentle shade
    const ex0 = EAR_U[0] * W;
    const ex1 = EAR_U[1] * W;
    const ey0 = (1 - EAR_V[1]) * H;
    const ey1 = (1 - EAR_V[0]) * H;
    ctx.fillStyle = hexCss(skin);
    ctx.fillRect(EAR_SKIN_U * W - 6 * px, ey0 - 4 * px, W - EAR_SKIN_U * W + 6 * px, ey1 - ey0 + 8 * px);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ex0 - 2 * px, ey0 - 2 * px, ex1 - ex0 + 4 * px, ey1 - ey0 + 4 * px);
    ctx.clip();
    ctx.translate(ex0, ey0);
    ctx.scale(ex1 - ex0, ey1 - ey0);
    // u: 0 = front (attached) .. 1 = rear rim; v: 0 = top .. 1 = lobe
    ctx.fillStyle = mixHex(skin, 0xd07a66, 0.2);
    ctx.fillRect(-0.1, -0.1, 1.2, 1.2);
    const bowl = ctx.createRadialGradient(0.42, 0.5, 0, 0.42, 0.5, 0.36);
    bowl.addColorStop(0, 'rgba(110,52,40,0.42)');
    bowl.addColorStop(0.6, 'rgba(110,52,40,0.2)');
    bowl.addColorStop(1, 'rgba(110,52,40,0)');
    ctx.fillStyle = bowl;
    ctx.fillRect(0, 0, 1, 1);
    ctx.strokeStyle = 'rgba(255,236,222,0.34)';
    ctx.lineWidth = 0.11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.22, 0.12);
    ctx.bezierCurveTo(0.76, 0.0, 0.96, 0.26, 0.84, 0.62);
    ctx.stroke();
    ctx.restore();
    tileGrain(ctx, W, H, 131, 0.03);
  };
}

/** Neck texture (loft UV: front at u = 0.5), v over neck-local y -0.05 .. 0.13. */
export function paintNeck(o) {
  return (ctx, W, H) => {
    const px = W / 64;
    ctx.fillStyle = hexCss(o.skin);
    ctx.fillRect(0, 0, W, H);
    const Y = (y) => ((0.13 - y) / 0.18) * H;
    // shade under the jaw, the two neck muscles running down to the notch, the hollow between the collar bones
    const g = ctx.createLinearGradient(0, 0, 0, Y(0.03));
    g.addColorStop(0, 'rgba(80,40,30,0.2)');
    g.addColorStop(1, 'rgba(80,40,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Y(0.03));
    ctx.lineCap = 'round';
    const k = o.female ? 0.6 : 1;
    for (const s of [-1, 1]) {
      ctx.strokeStyle = `rgba(96,48,36,${0.2 * k})`;
      ctx.lineWidth = 3 * px;
      ctx.beginPath();
      ctx.moveTo(W * (0.5 + s * 0.2), Y(0.1));
      ctx.quadraticCurveTo(W * (0.5 + s * 0.1), Y(0.03), W * (0.5 + s * 0.035), Y(-0.03));
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,236,220,${0.12 * k})`;
      ctx.lineWidth = 2 * px;
      ctx.beginPath();
      ctx.moveTo(W * (0.5 + s * 0.17), Y(0.1));
      ctx.quadraticCurveTo(W * (0.5 + s * 0.075), Y(0.03), W * (0.5 + s * 0.015), Y(-0.03));
      ctx.stroke();
    }
    if (!o.female) {
      const a = ctx.createRadialGradient(W * 0.5, Y(0.055), 0, W * 0.5, Y(0.055), 5 * px);
      a.addColorStop(0, 'rgba(255,232,214,0.2)');
      a.addColorStop(1, 'rgba(255,232,214,0)');
      ctx.fillStyle = a;
      ctx.fillRect(0, 0, W, H);
    }
    const n = ctx.createRadialGradient(W * 0.5, Y(-0.035), 0, W * 0.5, Y(-0.035), 6 * px);
    n.addColorStop(0, `rgba(90,44,34,${0.26 * k})`);
    n.addColorStop(1, 'rgba(90,44,34,0)');
    ctx.fillStyle = n;
    ctx.fillRect(0, 0, W, H);
    if (o.facial === 'stubble' || o.facial === 'beard') {
      const rng = new RNG(93);
      ctx.fillStyle = o.facial === 'beard' ? hexCss(o.hair) : 'rgba(46,34,30,1)';
      for (let i = 0; i < 200 * px * px; i++) {
        const u = rng.range(0.24, 0.76);
        ctx.globalAlpha = (o.facial === 'beard' ? 0.8 : 0.18) * rng.next();
        ctx.fillRect(u * W, Y(rng.range(0.085, 0.125)), px * 0.6, px * 0.8);
      }
      ctx.globalAlpha = 1;
    }
    let collar = null;
    if (o.top === 'suit' || o.top === 'uniform' || (o.top === 'overcoat' && !o.female)) collar = 0xdcd6ca;
    if (o.female && o.top !== 'coat' && !o.openNeck) collar = o.top === 'blouse' ? o.cloth : o.cloth2;
    if (o.female && o.top === 'coat') collar = o.cloth;
    if (collar !== null) {
      const top = o.female ? 0.035 : 0.01;
      ctx.fillStyle = hexCss(collar);
      ctx.fillRect(0, Y(top), W, H - Y(top));
      ctx.strokeStyle = shade(collar, 0.7);
      ctx.lineWidth = 1.5 * px;
      ctx.beginPath();
      ctx.moveTo(0, Y(top));
      ctx.lineTo(W, Y(top));
      ctx.stroke();
      if (!o.female) {
        ctx.strokeStyle = shade(collar, 0.6);
        ctx.lineWidth = px;
        ctx.beginPath();
        ctx.moveTo(W * 0.5 - 4 * px, Y(top));
        ctx.lineTo(W * 0.5, Y(-0.05));
        ctx.lineTo(W * 0.5 + 4 * px, Y(top));
        ctx.stroke();
      }
      if (!o.female && o.top !== 'overcoat') {
        ctx.fillStyle = hexCss(o.tie ?? 0x15151a);
        ctx.fillRect(W * 0.5 - 3 * px, Y(-0.02), 6 * px, H - Y(-0.02));
      }
    }
    tileGrain(ctx, W, H, 91, 0.03);
  };
}
