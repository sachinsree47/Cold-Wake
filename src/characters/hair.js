// Hair. One geometry and one alpha-tested, double-sided material per figure.
//
//   'short'  the man's hair: a cap on the skull with ribbon "locks" over it, side parting on his left, the top swept
//            over to his right, short back and sides
//   'long'   the woman's hair: the cap, and over it the MANE, one continuous sheet that starts at a side parting,
//            runs over the crown and falls past the shoulders to the shoulder blades in soft waves. Its two front
//            edges frame the face and end in front of the shoulders. The mane is SKINNED between the head, the neck
//            and the chest (see buildLongHair), so the lengths stay on the back when the head turns or nods.
//   'up'     pinned up with a bun (the passengers' women)
//
// The hairline is painted on the face texture (soft roots); the cap's own edge is a clean line just above it.
// Morph target 0 is the WET shape: the hair clings to the skull, the neck and the back, the waves pull straight.
// Texture atlas (colour + alpha map share it): u 0 .. 0.5 the cap (v = hairline -> crown); u 0.5 .. 1 four lock
// strips ('short', 'up') or the mane ('long'), v = root -> tip.

import * as THREE from 'three';
import { paintStreaks, hexCss } from '../core/textures.js';
import { RNG, clamp, lerp, smoothstep } from '../core/mathx.js';
import { TAU, DEG, merge } from './geo.js';
import { HEADS, SKULL_C, CROWN, headPoint, skullPoint, hairline, toVariant } from './head.js';
import { chestPoint } from './extras.js';

/** u range of the cap in the atlas, well inside its half so smaller mip levels cannot bleed the other half in. */
const CAP_U = [0.05, 0.45];
/** u range of the mane in the atlas. */
const MANE_U = [0.54, 0.96];

// parting line as [az, el] in degrees, front to back, on the figure's LEFT
const PARTING = [[24, 50], [38, 64], [70, 74], [120, 74], [150, 66]];

function partingAt(t, side) {
  const f = clamp(t) * (PARTING.length - 1);
  const i = Math.min(PARTING.length - 2, Math.floor(f));
  const k = f - i;
  return [side * lerp(PARTING[i][0], PARTING[i + 1][0], k), lerp(PARTING[i][1], PARTING[i + 1][1], k)];
}

const dirOf = (az, el, out) => {
  const ce = Math.cos(el * DEG);
  out[0] = Math.sin(az * DEG) * ce;
  out[1] = Math.sin(el * DEG);
  out[2] = Math.cos(az * DEG) * ce;
  return out;
};

/**
 * Lock descriptions for a style: { a: [az, el], b: [az, el], arch, lift: [root, mid, tip], w: [root, tip],
 * segs: skull segments }.
 */
function locksOf(style, detail, hat) {
  const L = [];
  if (hat) return L;
  const rng = new RNG(style === 'up' ? 55 : 33);
  if (style === 'short') {
    const n = detail > 1 ? 6 : 4;
    // the top, swept from the parting over to his right; the front one stands up a little (the quiff)
    const tips = [[-36, 45], [-60, 39], [-86, 36], [-112, 36], [-136, 35], [-158, 32]];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const tip = tips[Math.round(t * (tips.length - 1))];
      L.push({ a: partingAt(t * 0.9, 1), b: tip, arch: 0.55, lift: [0.006, i === 0 ? 0.021 : 0.014, 0.006], w: [0.05, 0.034], segs: detail > 1 ? 5 : 3 });
    }
    // below the parting on his left, and down the back from the crown
    const m = detail > 1 ? 4 : 2;
    for (let i = 0; i < m; i++) {
      const t = i / Math.max(1, m - 1);
      L.push({ a: partingAt(0.08 + t * 0.8, 1), b: [lerp(58, 132, t), 31], arch: 0.1, lift: [0.004, 0.008, 0.004], w: [0.042, 0.028], segs: 3 });
    }
    for (const az of detail > 1 ? [150, 180, -152] : [165, -165]) {
      L.push({ a: [az, 68], b: [az + rng.range(-8, 8), 16], arch: 0.05, lift: [0.005, 0.009, 0.004], w: [0.05, 0.034], segs: 3 });
    }
  } else if (style === 'up') {
    // swept up and back from the hairline toward the bun
    for (const [az, el] of [[0, 34], [-48, 28], [48, 28], [-100, 22], [100, 22]]) {
      L.push({ a: [az, el], b: [az === 0 ? 180 : az * 1.55, az === 0 ? 62 : 56], arch: 0.6, lift: [0.008, 0.03, 0.02], w: [0.06, 0.05], segs: 3 });
    }
  }
  return L;
}

const _a = [0, 0, 0];
const _b = [0, 0, 0];
const _m = [0, 0, 0];
const _d = [0, 0, 0];
const _s = [0, 0, 0, 0, 0, 0];

/** Direction at t along the arched path from _a to _b (control _m), as [az, el] in radians. */
function archDir(t, out) {
  for (let c = 0; c < 3; c++) _d[c] = (1 - t) * (1 - t) * _a[c] + 2 * t * (1 - t) * _m[c] + t * t * _b[c];
  const dl = Math.hypot(_d[0], _d[1], _d[2]) || 1;
  out[0] = Math.atan2(_d[0], _d[2]);
  out[1] = Math.asin(clamp(_d[1] / dl, -1, 1));
  return out;
}

function setArch(a, b, arch, fwd = 0) {
  dirOf(a[0], a[1], _a);
  dirOf(b[0], b[1], _b);
  // control direction between root and tip, pushed up over the top (arch) or forward over the forehead (fwd)
  _m[0] = _a[0] + _b[0];
  _m[1] = _a[1] + _b[1] + arch * 2;
  _m[2] = _a[2] + _b[2] + fwd * 2;
  const ml = Math.hypot(_m[0], _m[1], _m[2]) || 1;
  _m[0] /= ml;
  _m[1] /= ml;
  _m[2] /= ml;
}

const _ae = [0, 0];

/** Append one lock's vertices (and, when `topo` is given, its UVs and triangles). */
function addLock(lock, li, V, wet, pos, topo) {
  const K = lock.segs;
  setArch(lock.a, lock.b, lock.arch);
  const cling = wet ? 0.3 : 1;
  const P = [];
  const N = [];
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    archDir(t, _ae);
    const lift = Math.max(0.0035, (t < 0.5 ? lerp(lock.lift[0], lock.lift[1], t * 2) : lerp(lock.lift[1], lock.lift[2], t * 2 - 1)) * cling);
    skullPoint(_ae[0], _ae[1], V, lift, _s);
    P.push([_s[0], _s[1], _s[2]]);
    N.push([_s[3], _s[4], _s[5]]);
  }
  const base = pos.length / 3;
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    // tangent, across vector, half width
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[Math.min(K, i + 1)];
    let tx = p1[0] - p0[0];
    let ty = p1[1] - p0[1];
    let tz = p1[2] - p0[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const n = N[i];
    let bx = n[1] * tz - n[2] * ty;
    let by = n[2] * tx - n[0] * tz;
    let bz = n[0] * ty - n[1] * tx;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const hw = lerp(lock.w[0], lock.w[1], t) * 0.5 * (i === 0 ? 0.7 : 1);
    const ridge = hw * (wet ? 0.12 : 0.34);
    for (let c = -1; c <= 1; c++) {
      const r = c === 0 ? ridge : 0;
      pos.push(P[i][0] + bx * hw * c + n[0] * r, P[i][1] + by * hw * c + n[1] * r, P[i][2] + bz * hw * c + n[2] * r);
      if (topo) topo.uv.push(0.5 + (li % 4) * 0.125 + 0.03 + 0.065 * ((c + 1) / 2), t);
    }
    if (topo && i < K) {
      const a = base + i * 3;
      // wound so the front faces look away from the skull (the shadow pass relies on it)
      for (let c = 0; c < 2; c++) topo.index.push(a + c, a + c + 3, a + c + 1, a + c + 1, a + c + 3, a + c + 4);
    }
  }
}

/** The cap: columns around the head, rows from the hairline up to the crown. Appends to pos / topo. */
function addCap(style, V, hat, wet, cols, rows, pos, topo) {
  const p = [0, 0, 0];
  const base = pos.length / 3;
  for (let i = 0; i < rows; i++) {
    // row 0 is the edge, a couple of millimetres above the painted hairline; row 1 sits just above it
    const f = i < 2 ? 0 : (i - 1) / (rows - 2);
    for (let j = 0; j <= cols; j++) {
      const phi = -Math.PI + (j / cols) * TAU;
      const y0 = hairline(Math.abs(phi), style) + (i === 0 ? 0.002 : 0.008);
      // below the skull (the nape) the hair lies on the neck: take the direction from the lowest full ring
      headPoint(phi, Math.max(y0, -0.02), HEADS.m, p, false);
      const az = Math.atan2(p[0], p[2] - SKULL_C[2]);
      const el0 = Math.atan2(y0 - SKULL_C[1], Math.hypot(p[0], p[2] - SKULL_C[2]));
      const el = el0 + (Math.PI / 2 - el0) * (1 - (1 - f) ** 1.25);
      // never thinner than the sag of the cap's own facets, or the scalp shows through between its vertices
      let bulk = style === 'up' ? 0.006 + 0.024 * Math.sin(Math.PI * Math.min(1, f * 1.3)) : 0.0062 + 0.0055 * smoothstep(0.1, 0.7, f);
      if (hat) bulk = Math.min(bulk, 0.007);
      if (wet) bulk = 0.0052 + (bulk - 0.0052) * 0.3;
      skullPoint(az, el, V, i === 0 ? 0.003 : bulk, _s);
      pos.push(_s[0], _s[1], _s[2]);
      if (topo) topo.uv.push(CAP_U[0] + (CAP_U[1] - CAP_U[0]) * (j / cols), i === 0 ? 0 : 0.1 + 0.9 * f);
    }
  }
  if (!topo) return;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols; j++) {
      const a = base + i * (cols + 1) + j;
      const d = a + cols + 1;
      if (i < rows - 2) topo.index.push(a, a + 1, d, a + 1, d + 1, d);
      else topo.index.push(a, a + 1, d); // the crown row is one point
    }
  }
}

/**
 * Hair geometry for a style on a head variant ('m' | 'f') at a detail level (2 hero, 1 crowd), in the HEAD JOINT's
 * frame. hat: true leaves out the locks (they would poke through the hat). Morph target 0 = wet.
 * ('long' is built by buildLongHair instead.)
 */
export function buildHair(style, variant, detail = 1, hat = false) {
  const V = HEADS[variant];
  const cols = detail > 1 ? 22 : 12;
  const rows = detail > 1 ? 8 : 6;
  const make = (wet, topo) => {
    const pos = [];
    addCap(style, V, hat, wet, cols, rows, pos, topo);
    locksOf(style, detail, hat).forEach((lock, li) => addLock(lock, li, V, wet, pos, topo));
    return pos;
  };
  const topo = { uv: [], index: [] };
  const dry = make(false, topo);
  const wet = make(true, null);
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(dry, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(topo.uv, 2));
  g.setIndex(topo.index);
  let wetPos = wet;
  if (style === 'up') {
    // the bun: lower and flatter when wet
    const bun = (k) => {
      const b = new THREE.SphereGeometry(0.046, 8, 5);
      b.scale(1.15, 0.85 * k, 0.95);
      b.translate(0, 0.118 - (1 - k) * 0.02, -0.092);
      const p = b.attributes.position;
      const q = [0, 0, 0];
      for (let i = 0; i < p.count; i++) {
        q[0] = p.getX(i);
        q[1] = p.getY(i);
        q[2] = p.getZ(i);
        toVariant(q, V);
        p.setXYZ(i, q[0], q[1], q[2]);
      }
      const u = b.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setXY(i, CAP_U[0] + u.getX(i) * (CAP_U[1] - CAP_U[0]), 0.25 + u.getY(i) * 0.6);
      b.deleteAttribute('normal');
      return b;
    };
    const dryBun = bun(1);
    const wetBun = bun(0.8);
    wetPos = wet.concat(Array.from(wetBun.attributes.position.array));
    wetBun.dispose();
    g = merge([g, dryBun]);
  }
  g.computeVertexNormals();
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(wetPos, 3)];
  g.computeBoundingSphere();
  g.boundingSphere.radius += 0.03;
  return g;
}

// ------------------------------------------------------------------------------------------- long hair
// RIG SPACE, bind pose. The mane is a grid: columns go round the head from the front edge on her left (azimuth
// +EDGE) by way of the back to the front edge on her right; rows run from the parting over the skull to where the
// hair leaves the head (about ear level), then down to the tips. Below the head every point keeps clear of the
// body: the hair lies ON the shoulders, the back and (the two front strands) the chest.

const MANE = {
  cols: { 2: 30, 1: 14 },
  skull: { 2: 5, 1: 3 },
  hang: { 2: 9, 1: 5 },
  edge: 60, // degrees from the front where the sheet begins and ends
  lobes: 9, // locks across the sheet
};
// how far down the hair reaches, by angle from the front (degrees): [angle, rig y of the tips]. In front of the
// shoulders to the top of the chest, lying on the shoulders at the side, to the shoulder blades behind.
const TIPS = [[60, 1.372], [70, 1.392], [82, 1.5], [96, 1.5], [112, 1.385], [134, 1.305], [158, 1.276], [180, 1.266]];
const SKIN_BONES = { head: 0, neck: 1, chest: 2 };

const tipAt = (deg) => {
  for (let i = 1; i < TIPS.length; i++) {
    if (deg <= TIPS[i][0]) {
      const t = smoothstep(TIPS[i - 1][0], TIPS[i][0], deg);
      return lerp(TIPS[i - 1][1], TIPS[i][1], t);
    }
  }
  return TIPS[TIPS.length - 1][1];
};

const _hp = [0, 0, 0];
const _cp = [0, 0, 0];

/** Horizontal distance from the head's axis to the face / skull of variant V in direction |az| at canonical y. */
function headRadius(az, yc, V) {
  const want = Math.abs(az);
  let lo = 0;
  let hi = Math.PI;
  for (let i = 0; i < 18; i++) {
    const phi = (lo + hi) / 2;
    headPoint(phi, yc, V, _hp, true);
    if (Math.atan2(_hp[0] * V.sx, _hp[2] * V.sz) < want) lo = phi;
    else hi = phi;
  }
  headPoint((lo + hi) / 2, yc, V, _hp, true);
  return Math.hypot(_hp[0] * V.sx, _hp[2] * V.sz);
}

/**
 * How far the BODY reaches from the vertical axis through the head joint, at rig height y in direction az
 * (radians, 0 = front, + toward her left): the face and jaw, the neck, the chest, the round of the shoulders.
 */
function bodyRadius(az, y, V, G) {
  const s = Math.sin(az);
  const c = Math.cos(az);
  let r = 0;
  const yv = y - G.head[1]; // variant head frame
  const yc = CROWN - (CROWN - yv) / V.sy; // canonical
  if (yc > -0.078) r = headRadius(az, Math.min(yc, 0.06), V);
  if (y > G.chestTop - 0.02) r = Math.max(r, G.neckR);
  if (y < G.chestTop + 0.004) {
    chestPoint(G.rings, G.sq, Math.PI + az, clamp(y - G.chest[1], G.rings[0][0], G.rings[G.rings.length - 1][0]), 0, _cp);
    r = Math.max(r, Math.hypot(_cp[0], _cp[2] + G.chest[2] - G.head[2]));
  }
  for (const [sx, sy, sz, sr] of G.shoulders) {
    // far end of the ray from the axis through the sphere
    const ox = -sx;
    const oy = y - sy;
    const oz = G.head[2] - sz;
    const b = ox * s + oz * c;
    const disc = b * b - (ox * ox + oy * oy + oz * oz - sr * sr);
    if (disc > 0) r = Math.max(r, -b + Math.sqrt(disc));
  }
  return r;
}

/**
 * Positions of the mane (dry or wet), row by row for each column. Returns { pos: number[], rows, cols } and, with
 * `uv`, fills the texture coordinates (v by length along the hair).
 */
function manePositions(V, G, detail, wet, belt, uv) {
  const cols = MANE.cols[detail];
  const ks = MANE.skull[detail];
  const kh = MANE.hang[detail];
  const rng = new RNG(71);
  const pos = [];
  const span = 360 - 2 * MANE.edge;
  const col = [];
  for (let j = 0; j <= cols; j++) {
    const cfrac = j / cols;
    const theta = MANE.edge + cfrac * span; // 46 .. 314 degrees, by way of the back (180)
    const side = theta <= 180 ? 1 : -1;
    const front = side > 0 ? theta : 360 - theta; // degrees from the front, 46 .. 180
    const backness = smoothstep(72, 118, front);
    const edge = j === 0 || j === cols ? 1 : j === 1 || j === cols - 1 ? 0.5 : 0; // the front edges tuck in
    const lobe = Math.cos(TAU * cfrac * MANE.lobes);
    // root on the parting (her left). The hair of her right side crosses the top of the head.
    const tp = clamp((front - MANE.edge) / (150 - MANE.edge));
    const root = partingAt(tp, 1);
    if (side < 0) root[0] -= 6;
    const leave = [side * front, lerp(-9, -21, smoothstep(60, 130, front))];
    // her right side: the first locks sweep forward across the forehead, the rest go over the top of the head
    const sweep = 1 - smoothstep(0, 0.34, tp);
    if (side > 0) setArch(root, leave, lerp(0.12, 0.2, tp), 0.12 * sweep);
    else setArch(root, leave, lerp(0.02, 0.62, smoothstep(0, 0.4, tp)) * lerp(1, 0.4, smoothstep(0.5, 1, tp)), 0.5 * sweep);
    col.length = 0;
    // over the skull, with volume at the crown and the sides
    for (let i = 0; i <= ks; i++) {
      const t = i / ks;
      archDir(t, _ae);
      const vol = wet ? 0.0075 : lerp(0.007, side > 0 ? 0.019 : 0.023, Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 0.8) + 0.008 * t * t;
      const wave = (wet ? 0.0008 : 0.0034) * t * lobe;
      skullPoint(_ae[0], _ae[1], V, Math.max(0.0062, vol + wave - edge * 0.004 * t), _s);
      col.push([_s[0] + G.head[0], _s[1] + G.head[1], _s[2] + G.head[2]]);
    }
    // hanging: straight down from where it leaves the head, flaring a little, never inside the body
    const L = col[ks];
    const az0 = Math.atan2(L[0] - G.head[0], L[2] - G.head[2]);
    const r0 = Math.hypot(L[0] - G.head[0], L[2] - G.head[2]);
    const yTip = tipAt(front) - 0.007 * lobe + rng.range(-0.003, 0.003) - (wet ? 0.006 : 0);
    // the front strands turn in over the collar bones, the back hair gathers toward the spine
    // (behind the shoulders it swings in sharply, so the hair lies between the shoulder blades, not on the arms)
    const drift = (front < 82 ? -lerp(24, 0, (front - MANE.edge) / 22) : (180 - front) * 0.52 * smoothstep(94, 114, front)) * DEG * side;
    for (let i = 1; i <= kh; i++) {
      const f = i / kh;
      const y = lerp(L[1], yTip, f);
      // (and every lock sways a little from side to side on the way down)
      const az = az0 + drift * smoothstep(0.15, 1, f) + (wet ? 0.008 : 0.045) * Math.sin(TAU * 1.4 * f + cfrac * 23) * smoothstep(0.05, 0.4, f);
      const body = bodyRadius(az, y, V, G);
      const lift = lerp(wet ? 0.009 : 0.015, wet ? 0.03 : 0.037, backness) * smoothstep(0, 0.3, f) + 0.006;
      let r = Math.max(r0 + (wet ? -0.012 * smoothstep(0, 0.4, f) : 0.05 * (L[1] - y)), body + lift);
      // soft waves: the locks snake from side to side on the way down, and ripple in and out
      const snake = TAU * (cfrac * MANE.lobes - 0.17 * Math.sin(TAU * 1.5 * f));
      r += (wet ? 0.0018 : 0.0105) * smoothstep(0, 0.3, f) * Math.cos(snake);
      if (!wet) r += 0.0055 * Math.sin(TAU * 2.1 * f + cfrac * 41) * smoothstep(0.1, 0.4, f);
      if (edge) r = lerp(r, Math.max(body + 0.007, r - 0.02), edge);
      // wearing the lifebelt, the strands in front lie over its cushions instead of running into them
      if (belt && y < G.belt.top + 0.012) {
        const over = (1 - smoothstep(G.belt.az, G.belt.az + 0.3, Math.abs(az))) * (1 - smoothstep(G.belt.top - 0.014, G.belt.top + 0.012, y));
        r = Math.max(r, body + (G.belt.thick + 0.007) * over);
      }
      col.push([G.head[0] + r * Math.sin(az), y, G.head[2] + r * Math.cos(az)]);
    }
    // v by the length along the hair
    let len = 0;
    const lens = [0];
    for (let i = 1; i < col.length; i++) lens.push((len += Math.hypot(col[i][0] - col[i - 1][0], col[i][1] - col[i - 1][1], col[i][2] - col[i - 1][2])));
    for (let i = 0; i < col.length; i++) {
      pos.push(col[i][0], col[i][1], col[i][2]);
      if (uv) uv.push(lerp(MANE_U[0], MANE_U[1], cfrac), lens[i] / len);
    }
  }
  return { pos, rows: ks + kh + 1, cols };
}

/**
 * The woman's long hair in RIG SPACE (bind pose), ready for a SkinnedMesh on the bones [head, neck, chest]:
 * attributes position, uv, normal, skinIndex, skinWeight and two RELATIVE morph targets: 0 = wet, 1 = the strands in
 * front lifted over the lifebelt's cushions.
 * @param {{ head: number[], chest: number[], chestTop: number, neckR: number, rings: number[][], sq: number,
 *           shoulders: number[][], belt: { top: number, az: number, thick: number } }} G   bind positions of the head
 *           and chest joints, the top of the chest, the neck radius, the chest rings (chest frame, [y, rx, rz, cx,
 *           cz]) with their squareness, the shoulder spheres [x, y, z, r] the hair must stay out of, and the
 *           lifebelt's front cushions (rig height of their top edge, reach round from the front, thickness)
 */
export function buildLongHair(variant, detail, G) {
  const V = HEADS[variant];
  const capCols = detail > 1 ? 20 : 12;
  const capRows = detail > 1 ? 7 : 6;
  const make = (wet, belt, topo) => {
    const pos = [];
    addCap('long', V, false, wet, capCols, capRows, pos, topo);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] += G.head[0];
      pos[i + 1] += G.head[1];
      pos[i + 2] += G.head[2];
    }
    const base = pos.length / 3;
    if (topo) topo.capTris = topo.index.length / 3;
    const mane = manePositions(V, G, detail, wet, belt, topo ? topo.uv : null);
    for (const v of mane.pos) pos.push(v);
    if (topo) {
      // columns are stored one after the other: vertex (column j, row i) = base + j * rows + i
      for (let j = 0; j < mane.cols; j++) {
        for (let i = 0; i < mane.rows - 1; i++) {
          const a = base + j * mane.rows + i;
          const b = a + mane.rows;
          topo.index.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    return pos;
  };
  const topo = { uv: [], index: [] };
  const dry = make(false, false, topo);
  const wet = make(true, false, null);
  const over = make(false, true, null);
  for (let i = 0; i < dry.length; i++) {
    wet[i] -= dry[i];
    over[i] -= dry[i];
  }
  const n = dry.length / 3;
  // skin by rest height: the head above the chin, the chest from the shoulders down, the neck in between
  const index = new Uint16Array(n * 4);
  const weight = new Float32Array(n * 4);
  const yChin = G.head[1] - 0.06;
  for (let i = 0; i < n; i++) {
    const y = dry[i * 3 + 1];
    const wh = smoothstep(G.chestTop - 0.045, yChin, y);
    const wc = 1 - smoothstep(G.chestTop - 0.075, G.chestTop + 0.012, y);
    const wn = Math.max(0, 1 - wh - wc);
    const sum = wh + wc + wn;
    index.set([SKIN_BONES.head, SKIN_BONES.neck, SKIN_BONES.chest, 0], i * 4);
    weight.set([wh / sum, wn / sum, wc / sum, 0], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(dry, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(topo.uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  g.setIndex(topo.index);
  // Both sheets (the cap, then the mane) must face away from the body: the shadow pass draws back faces only.
  // Each is a regular grid, so one vote per sheet decides its winding.
  const p = g.attributes.position;
  const idx = g.index.array;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  for (const [from, to] of [[0, topo.capTris * 3], [topo.capTris * 3, idx.length]]) {
    let vote = 0;
    for (let i = from; i < to; i += 3) {
      a.fromBufferAttribute(p, idx[i]);
      b.fromBufferAttribute(p, idx[i + 1]);
      c.fromBufferAttribute(p, idx[i + 2]);
      nrm.crossVectors(b.sub(a), c.sub(a)).normalize();
      vote += nrm.x * (a.x - G.head[0]) + nrm.z * (a.z - G.head[2]) + (a.y > G.head[1] + 0.05 ? nrm.y * 0.1 : 0);
    }
    if (vote < 0) {
      for (let i = from; i < to; i += 3) {
        const t = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = t;
      }
    }
  }
  g.computeVertexNormals();
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(wet, 3), new THREE.Float32BufferAttribute(over, 3)];
  g.morphTargetsRelative = true;
  g.computeBoundingSphere();
  g.boundingSphere.radius += 0.06;
  return g;
}

// --------------------------------------------------------------------------------------------- painters

const shade = (hex, f) => {
  const r = Math.min(255, Math.max(0, ((hex >> 16) & 255) * f));
  const g = Math.min(255, Math.max(0, ((hex >> 8) & 255) * f));
  const b = Math.min(255, Math.max(0, (hex & 255) * f));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};

/** u (0 .. 1 of the canvas) of lock boundary k + off of the mane at length v: the same snake the geometry makes. */
const maneLine = (k, off, v) => {
  const f = clamp((v - 0.32) / 0.68);
  return lerp(MANE_U[0], MANE_U[1], (k + off + 0.17 * Math.sin(TAU * 1.5 * f)) / MANE.lobes);
};

/** Hair colour: strands along v everywhere; lock strips / the mane's locks are lighter down their middles. */
export function paintHair(o) {
  return (ctx, W, H) => {
    ctx.fillStyle = hexCss(o.hair);
    ctx.fillRect(0, 0, W, H);
    const k = W / 256;
    const long = o.hairStyle === 'long';
    paintStreaks(ctx, W, H, { seed: 101, count: 520 * k, color: '#000', alpha: long ? 0.22 : 0.4, direction: 'y', minLen: 0.2, maxLen: 0.8, width: 1.3 * k, wobble: 3 * k });
    paintStreaks(ctx, W, H, { seed: 103, count: 340 * k, color: shade(o.hair, 2.3), alpha: 0.2, direction: 'y', minLen: 0.15, maxLen: 0.6, width: k, wobble: 3 * k });
    paintStreaks(ctx, W, H, { seed: 107, count: 90 * k, color: shade(o.hair, 3.2), alpha: 0.12, direction: 'y', minLen: 0.1, maxLen: 0.35, width: 0.8 * k, wobble: 2 * k });
    // cap: darker toward the hairline (v = 0 is the canvas bottom)
    const g = ctx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.26)');
    g.addColorStop(0.3, 'rgba(0,0,0,0.12)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W * 0.5, H);
    if (long) {
      const Y = (v) => (1 - v) * H;
      // the locks: a soft dark line where two meet, light along each crest
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowOffsetX = W * 3;
      for (const [off, color, width, blur] of [[0.5, 'rgba(0,0,0,0.5)', 5, 5], [0, 'rgba(255,236,214,0.2)', 7, 6], [0.27, 'rgba(0,0,0,0.2)', 2, 3], [0.76, 'rgba(0,0,0,0.2)', 2, 3]]) {
        ctx.shadowColor = color;
        ctx.shadowBlur = blur * k;
        ctx.lineWidth = width * k;
        for (let i = -1; i <= MANE.lobes; i++) {
          ctx.beginPath();
          for (let s = 0; s <= 40; s++) {
            const v = 0.06 + (s / 40) * 0.94;
            const x = maneLine(i, off, v) * W - W * 3;
            if (s) ctx.lineTo(x, Y(v));
            else ctx.moveTo(x, Y(v));
          }
          ctx.stroke();
        }
      }
      ctx.restore();
      // sheen: a band round the crown and a broader, fainter one on the lengths; darker ends
      const sg = ctx.createLinearGradient(0, H, 0, 0);
      sg.addColorStop(0, 'rgba(0,0,0,0.16)');
      sg.addColorStop(0.1, 'rgba(255,240,220,0)');
      sg.addColorStop(0.19, 'rgba(255,240,220,0.17)');
      sg.addColorStop(0.3, 'rgba(255,240,220,0)');
      sg.addColorStop(0.5, 'rgba(255,240,220,0)');
      sg.addColorStop(0.62, 'rgba(255,240,220,0.09)');
      sg.addColorStop(0.76, 'rgba(255,240,220,0)');
      sg.addColorStop(0.86, 'rgba(0,0,0,0.04)');
      sg.addColorStop(1, 'rgba(0,0,0,0.24)');
      ctx.fillStyle = sg;
      ctx.fillRect(W * 0.5, 0, W * 0.5, H);
      return;
    }
    for (let i = 0; i < 4; i++) {
      const x0 = W * (0.5 + i * 0.125);
      const lg = ctx.createLinearGradient(x0, 0, x0 + W * 0.125, 0);
      lg.addColorStop(0.05, 'rgba(0,0,0,0.26)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0.1)');
      lg.addColorStop(0.95, 'rgba(0,0,0,0.26)');
      ctx.fillStyle = lg;
      ctx.fillRect(x0, 0, W * 0.125, H);
      // a band of sheen across each lock, and darker tips
      const sg = ctx.createLinearGradient(0, H, 0, 0);
      sg.addColorStop(0, 'rgba(0,0,0,0.18)');
      sg.addColorStop(0.3, 'rgba(255,255,255,0.1)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0)');
      sg.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = sg;
      ctx.fillRect(x0, 0, W * 0.125, H);
    }
  };
}

/** Alpha map (white = hair): the cap is solid; locks and the mane thin into separate tips at their ends. */
export function paintHairAlpha(o) {
  return (ctx, W, H) => {
    const long = o.hairStyle === 'long';
    const rng = new RNG(long ? 211 : 199);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W * 0.5, H);
    if (long) {
      // the mane: solid, its hem cut into pointed ends that are longest at the middle of each lock
      const x0 = MANE_U[0] * W;
      const x1 = MANE_U[1] * W;
      const pad = 0.03 * W;
      const hem = 0.925;
      ctx.fillRect(x0 - pad, (1 - hem) * H, x1 - x0 + 2 * pad, hem * H);
      const strands = MANE.lobes * 9;
      for (let s = 0; s < strands; s++) {
        const f = (s + 0.5) / strands;
        const lobe = 0.5 + 0.5 * Math.cos(TAU * (f * MANE.lobes + 0.17 * Math.sin(TAU * 1.5)));
        // each lock ends in a soft rounded point made of many fine ones
        const end = lerp(hem + 0.015, 1, 0.3 + 0.7 * lobe * rng.range(0.82, 1)); // v of the tip
        const sw = ((x1 - x0) / strands) * rng.range(2.2, 3.2);
        const x = x0 + f * (x1 - x0);
        const lean = rng.range(-0.3, 0.3) * sw;
        const yb = (1 - hem) * H + 1;
        const yt = (1 - Math.min(1, end)) * H;
        ctx.beginPath();
        ctx.moveTo(x - sw / 2, yb);
        ctx.quadraticCurveTo(x - sw * 0.42 + lean * 0.5, (yb + yt) / 2, x + lean, yt);
        ctx.quadraticCurveTo(x + sw * 0.42 + lean * 0.5, (yb + yt) / 2, x + sw / 2, yb);
        ctx.fill();
      }
      return;
    }
    // locks: v = 0 (root) at the canvas bottom
    for (let i = 0; i < 4; i++) {
      const x0 = W * (0.5 + i * 0.125 + 0.022);
      const w = W * 0.081;
      const strands = 9;
      for (let s = 0; s < strands; s++) {
        const f = (s + 0.5) / strands;
        const top = H * (1 - rng.range(0.9, 0.995)) * (0.4 + 0.6 * Math.sin(Math.PI * f) ** 0.5);
        const sw = (w / strands) * rng.range(1.3, 1.9);
        const x = x0 + f * w;
        const lean = rng.range(-0.25, 0.25) * sw;
        ctx.beginPath();
        ctx.moveTo(x - sw / 2, H);
        ctx.lineTo(x - sw / 2, H * 0.4);
        ctx.quadraticCurveTo(x - sw * 0.35 + lean, top + H * 0.12, x + lean, top);
        ctx.quadraticCurveTo(x + sw * 0.35 + lean, top + H * 0.12, x + sw / 2, H * 0.4);
        ctx.lineTo(x + sw / 2, H);
        ctx.fill();
      }
    }
  };
}
