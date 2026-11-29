// The two lifeboats: the EMPTY one (white, clinker built, its oars adrift, its painter trailing) that fetches up
// against the ice at the end of the swim, and the LAST one, low in the water with ten people, four oars working and
// a lantern on a pole in the stern, pulling away into the dark. Both ride the swell (getHeightAt at bow, stern and
// both sides) and are moved by the level (x, z; heading).
//
// Boat frame: +X bow, +Y up, +Z starboard, origin at the waterline amidships. heading: radians about +Y,
// 0 = bow toward world +X (object.rotation.y = heading). The oars of both boats are one InstancedMesh (OarSet).

import * as THREE from 'three';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { RNG, TAU, clamp, smoothstep, valueNoise2, angleDelta } from '../../core/mathx.js';
import { LIFEBOAT } from './layout.js';
import { ATLAS } from './paint.js';
import { PartRecorder, disposeParts } from './parts.js';
import { sweepGeometry } from './geom.js';

const L = LIFEBOAT.length;
const B = LIFEBOAT.beam;
const D = LIFEBOAT.depth;
const STRAKES = 7;
const LAP = 0.02;

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0);

/** Height of the gunwale above the keel at x (the sheer rises toward both ends). */
export function sheer(x) {
  const t = (2 * x) / L;
  return D + 0.42 * t * t * (0.6 + 0.4 * t * t);
}

/** Half-breadth at x and height h above the keel (0 .. sheer). Double-ended: pointed at both posts. */
export function boatHalf(x, h) {
  const t = Math.min(1, Math.abs((2 * x) / L));
  const plan = (B / 2) * Math.pow(Math.max(0, 1 - Math.pow(t, 2.3)), 0.6);
  const k = clamp(h / sheer(x), 0, 1);
  return plan * Math.pow(k, 0.42) * (0.92 + 0.08 * k);
}

/** The hull shell (outer, white; inner, wood), keel, posts, gunwale, thwarts, bottom boards. Into GeoBatch key 'b'. */
function buildHull(b, rng, { draft, grabLines = true }) {
  const xs = [];
  for (let i = 0; i <= 26; i++) {
    const u = -1 + (2 * i) / 26;
    xs.push((Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.6)) * L) / 2 * 0.995);
  }
  const P = [];
  const UV = [];
  const C = [];
  const I = [];
  const white = new THREE.Color(0xe9e7e0);
  const wood = new THREE.Color(0x8a6a48);
  const wr = ATLAS.white;
  const skin = (inner) => {
    for (let j = 0; j < STRAKES; j++) {
      const base = P.length / 3;
      for (let i = 0; i < xs.length; i++) {
        const x = xs[i];
        const sh = sheer(x);
        const h0 = (sh * j) / STRAKES - (j ? 0.03 : 0);
        const h1 = (sh * (j + 1)) / STRAKES;
        for (const [h, lap] of [[h0, LAP], [h1, 0]]) {
          const half = boatHalf(x, Math.max(h, 0.02)) + (inner ? -0.03 : lap);
          P.push(x, h - draft, Math.max(0, half));
          UV.push(wr[0] + (wr[2] - wr[0]) * ((x / L) + 0.5), wr[1] + (wr[3] - wr[1]) * (h / 1.3));
          const col = inner ? wood : white;
          // each strake's lower (lapped) edge darker: the shadow under the plank above
          const k = inner ? 0.85 + 0.15 * (j % 2) : (lap > 0 ? 0.72 : 1.0) * (0.95 + 0.05 * (j % 2));
          C.push(col.r * k, col.g * k, col.b * k);
        }
      }
      for (let i = 0; i < xs.length - 1; i++) {
        const a = base + i * 2;
        const c = a + 2;
        if (inner) I.push(a, a + 1, c + 1, a, c + 1, c);
        else I.push(a, c + 1, a + 1, a, c, c + 1);
      }
    }
  };
  skin(false);
  skin(true);
  // mirror to port
  const n = P.length / 3;
  const idxCount = I.length;
  for (let i = 0; i < n; i++) {
    P.push(P[i * 3], P[i * 3 + 1], -P[i * 3 + 2]);
    UV.push(UV[i * 2], UV[i * 2 + 1]);
    C.push(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]);
  }
  for (let i = 0; i < idxCount; i += 3) I.push(I[i] + n, I[i + 2] + n, I[i + 1] + n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  b.geo('b', g, {});
  // GeoBatch replaces colours with the tint: write ours back into the bucket's tail
  const bucket = b.buckets.get('b');
  const start = bucket.col.length - C.length;
  for (let i = 0; i < C.length; i++) bucket.col[start + i] = C[i];

  // keel, stem and stern posts
  b.box('b', -L / 2 + 0.25, -draft - 0.09, -0.045, L / 2 - 0.25, -draft + 0.02, 0.045, { uv: 'fit', rect: ATLAS.pine, tint: 0x6a5038 });
  for (const s of [1, -1]) {
    const path = [];
    for (let i = 0; i <= 8; i++) {
      const h = (sheer(s * L / 2) + 0.08) * (i / 8);
      const x = s * (L / 2 - 0.25 + 0.27 * Math.pow(i / 8, 0.5));
      path.push({ x, y: h - draft - 0.06, z: 0, nx: 0, nz: 1 });
    }
    b.geo('b', sweepGeometry(path, [[-0.045, -0.05], [0.045, -0.05], [0.045, 0.05], [-0.045, 0.05]], { tile: 1 }), { rect: ATLAS.pine, tint: 0x7a5a3c });
  }
  // gunwale capping, both sides
  for (const side of [1, -1]) {
    const path = [];
    for (let i = 0; i <= 24; i++) {
      const x = (-0.5 + i / 24) * (L - 0.25);
      const h = sheer(x);
      const z = side * (boatHalf(x, h) + 0.005);
      const nx = 0;
      path.push({ x, y: h - draft, z, nx, nz: side });
    }
    b.geo('b', sweepGeometry(path, [[-0.07, -0.02], [0.025, -0.02], [0.025, 0.035], [-0.07, 0.035]], { tile: 1 }), { rect: ATLAS.mahogany, tint: 0xa08060 });
  }
  // thwarts, bottom boards, stern sheets
  const thwarts = [-2.1, -1.05, 0, 1.05, 2.1];
  for (const x of thwarts) {
    const h = 0.6;
    const half = boatHalf(x, h) - 0.03;
    b.box('b', x - 0.12, h - draft - 0.04, -half, x + 0.12, h - draft, half, { uv: 'fit', rect: ATLAS.pine, tint: 0x9c8466 });
  }
  b.box('b', -2.9, 0.55 - draft - 0.04, -0.45, -2.45, 0.55 - draft, 0.45, { uv: 'fit', rect: ATLAS.pine, tint: 0x9c8466 });
  b.box('b', -2.6, 0.16 - draft, -0.42, 2.6, 0.19 - draft, 0.42, { uv: 'fit', rect: ATLAS.pine, tint: 0x6e5840 });
  // rowlocks
  for (const x of [-1.5, -0.55, 0.55, 1.5]) {
    for (const side of [1, -1]) {
      const h = sheer(x) + 0.035;
      const z = side * boatHalf(x, sheer(x));
      b.cyl('b', 0.016, [x - 0.05, h - draft, z], [x - 0.05, h - draft + 0.08, z], { seg: 5, rect: ATLAS.brass, tint: 0x6a6460 });
      b.cyl('b', 0.016, [x + 0.05, h - draft, z], [x + 0.05, h - draft + 0.08, z], { seg: 5, rect: ATLAS.brass, tint: 0x6a6460 });
    }
  }
  // the rudder on the sternpost
  b.box('b', -L / 2 - 0.42, -draft + 0.05, -0.025, -L / 2 + 0.02, sheer(-L / 2) - draft - 0.05, 0.025, { uv: 'fit', rect: ATLAS.white, tint: 0xd8d4c8 });
  // grab lines festooned along the sides
  for (const side of grabLines ? [1, -1] : []) {
    for (let i = 0; i < 8; i++) {
      const x0 = -2.8 + i * 0.7;
      const x1 = x0 + 0.7;
      const pts = [];
      for (let k = 0; k <= 4; k++) {
        const x = x0 + ((x1 - x0) * k) / 4;
        const h = sheer(x) - 0.08 - 0.18 * Math.sin((Math.PI * k) / 4);
        pts.push({ x, y: h - draft, z: side * (boatHalf(x, h) + 0.035), nx: 0, nz: side });
      }
      b.geo('b', sweepGeometry(pts, [[-0.012, -0.012], [0.012, -0.012], [0.012, 0.012], [-0.012, 0.012]], { tile: 1, capEnds: false }), { rect: ATLAS.rope, tint: 0xb8aa88 });
    }
  }
  void rng;
  return thwarts;
}

/** A huddled person (ship-blanket, coat, hat), seated at (x, z) on a thwart of height h, facing `face` (+1 bow / -1 stern). */
function person(b, rng, x, z, seat, face, { scale = 1, blanket = false, rower = false } = {}) {
  const coat = rng.pick([0x2a2c30, 0x3a3028, 0x22262e, 0x46403a, 0x30343a]);
  const s = scale;
  const lean = rower ? 0 : rng.range(-0.15, 0.1);
  const hx = x - face * 0.08 * s + lean * face;
  // hips and thighs
  b.box('b', x - 0.14 * s, seat, z - 0.17 * s, x + 0.14 * s, seat + 0.16 * s, z + 0.17 * s, { uv: 'fit', rect: ATLAS.dark, tint: coat });
  for (const dz of [-0.09, 0.09]) b.cyl('b', 0.065 * s, [x, seat + 0.07 * s, z + dz * s], [x + face * 0.38 * s, seat + 0.04 * s, z + dz * s], { seg: 6, rect: ATLAS.dark, tint: coat });
  // body: a blanket hunched over the shoulders, or a coat
  if (blanket) {
    const g = new THREE.LatheGeometry([[0.001, 0], [0.24, 0.02], [0.26, 0.2], [0.22, 0.42], [0.16, 0.55], [0.1, 0.6], [0.001, 0.62]].map(([r, y]) => new THREE.Vector2(r * s, y * s)), 8);
    g.scale(1, 1, 1.15).rotateZ(-face * 0.15).translate(hx, seat + 0.1 * s, z);
    b.geo('b', g, { rect: ATLAS.cloth, tint: rng.pick([0x8a8478, 0x7a7466, 0x6c675e]) });
  } else {
    const g = new THREE.CapsuleGeometry(0.17 * s, 0.32 * s, 2, 7);
    g.scale(0.85, 1, 1.15).rotateZ(-face * (rower ? 0 : 0.2)).translate(hx, seat + 0.42 * s, z);
    b.geo('b', g, { rect: ATLAS.dark, tint: coat });
  }
  // head, and a hat or a scarf
  const hy = seat + (blanket ? 0.72 : 0.8) * s;
  b.geo('b', new THREE.SphereGeometry(0.105 * s, 8, 6), { at: [hx + face * 0.03, hy, z], rect: ATLAS.skin, tint: 0xc8a08a });
  if (rng.chance(0.6)) b.cyl('b', 0.12 * s, [hx, hy + 0.05 * s, z], [hx, hy + 0.12 * s, z], { seg: 10, r1: 0.105 * s, rect: ATLAS.dark, tint: rng.pick([0x1a1a1c, 0x2a2420, 0x34302c]) });
  else b.geo('b', new THREE.SphereGeometry(0.118 * s, 8, 4, 0, TAU, 0, Math.PI * 0.6), { at: [hx, hy + 0.01, z], rect: ATLAS.cloth, tint: 0x5a4e46 });
  // arms: rowers reach forward for the loom, others hug themselves
  for (const dz of [-0.2, 0.2]) {
    const sx = hx;
    const sy = seat + 0.6 * s;
    const ex = rower ? sx - face * 0.42 * s : sx + face * 0.2 * s;
    const ey = rower ? sy - 0.08 * s : sy - 0.2 * s;
    const ez = rower ? z + dz * 1.1 * s : z + dz * 0.3 * s;
    b.cyl('b', 0.05 * s, [sx, sy, z + dz * s], [ex, ey, ez], { seg: 6, rect: ATLAS.dark, tint: coat });
  }
}

/** Rope: a crossed ribbon along points (updated in place). */
class Rope {
  constructor(mats, n = 14, width = 0.035) {
    this.n = n;
    this.w = width;
    const g = new THREE.BufferGeometry();
    const count = (n + 1) * 4;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const col = new Float32Array(count * 3).fill(0.62);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = new Float32Array(count * 2);
    const r = ATLAS.rope;
    for (let i = 0; i <= n; i++) {
      for (let k = 0; k < 4; k++) {
        uv[(i * 4 + k) * 2] = r[0] + ((r[2] - r[0]) * i) / n;
        uv[(i * 4 + k) * 2 + 1] = r[1] + (r[3] - r[1]) * (k % 2);
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const I = [];
    for (let i = 0; i < n; i++) {
      for (const k of [0, 2]) {
        const a = i * 4 + k;
        const c = a + 4;
        I.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
    g.setIndex(I);
    this.mesh = new THREE.Mesh(g, mats.atlas);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'opensea:painter';
  }

  /** points: world-space array of THREE.Vector3 (n + 1). */
  set(points) {
    const pos = this.mesh.geometry.attributes.position;
    const nor = this.mesh.geometry.attributes.normal;
    const w = this.w;
    for (let i = 0; i <= this.n; i++) {
      const p = points[i];
      const q = points[Math.min(this.n, i + 1)];
      const o = points[Math.max(0, i - 1)];
      _d.subVectors(q, o).normalize();
      // one ribbon flat (seen from above), one upright (seen from the side)
      const side = _v.set(-_d.z, 0, _d.x).normalize();
      pos.setXYZ(i * 4, p.x - side.x * w, p.y, p.z - side.z * w);
      pos.setXYZ(i * 4 + 1, p.x + side.x * w, p.y, p.z + side.z * w);
      pos.setXYZ(i * 4 + 2, p.x, p.y - w, p.z);
      pos.setXYZ(i * 4 + 3, p.x, p.y + w, p.z);
      for (let k = 0; k < 2; k++) nor.setXYZ(i * 4 + k, 0, 1, 0);
      for (let k = 2; k < 4; k++) nor.setXYZ(i * 4 + k, side.x, 0, side.z);
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.removeFromParent();
  }
}

/** Every oar in the set, one InstancedMesh. Oar frame: +X from the handle (0) to the blade tip (3.6). */
export class OarSet {
  constructor(mats, count = 6) {
    const b = new GeoBatch();
    b.cyl('o', 0.026, [0, 0, 0], [0.28, 0, 0], { seg: 6, rect: ATLAS.pine, tint: 0x9a8262 });
    b.cyl('o', 0.032, [0.28, 0, 0], [2.9, 0, 0], { seg: 7, r1: 0.04, rect: ATLAS.pine, tint: 0xb09a78 });
    b.cyl('o', 0.046, [0.95, 0, 0], [1.25, 0, 0], { seg: 7, rect: ATLAS.rope, tint: 0x5a4632 });
    b.box('o', 2.85, -0.013, -0.075, 3.6, 0.013, 0.075, { uv: 'fit', rect: ATLAS.pine, tint: 0xc0aa88 });
    this.geometry = b.geometry('o');
    this.mesh = new THREE.InstancedMesh(this.geometry, mats.atlas, count);
    this.mesh.name = 'opensea:oars';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, _m.identity());
  }

  set(i, matrix) {
    this.mesh.setMatrixAt(i, matrix);
  }

  update() {
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

/** Common: float a boat frame on the sea. */
class Boat {
  constructor(mats, oars, oarBase, seed, draft) {
    this.mats = mats;
    this.oars = oars;
    this.oarBase = oarBase;
    this.rng = new RNG(seed * 613 + 1);
    this.draft = draft;
    this.x = 0;
    this.z = 0;
    this.heading = 0;
    this.beam = B;
    this.length = L;
    this.object = new THREE.Group();
    this._pitch = 0;
    this._roll = 0;
    this._t = 0;
    this._phase = this.rng.range(0, TAU);
  }

  _float(dt, host) {
    this._t += dt;
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    const fx = c;
    const fz = -s; // bow direction
    const sx = s;
    const sz = c; // starboard direction
    const hb = host.getHeightAt(this.x + fx * L * 0.4, this.z + fz * L * 0.4);
    const ha = host.getHeightAt(this.x - fx * L * 0.4, this.z - fz * L * 0.4);
    const hs = host.getHeightAt(this.x + sx * B * 0.45, this.z + sz * B * 0.45);
    const hp = host.getHeightAt(this.x - sx * B * 0.45, this.z - sz * B * 0.45);
    const hc = host.getHeightAt(this.x, this.z);
    const k = 1 - Math.exp(-dt * 2.5);
    this._pitch += (Math.atan2(hb - ha, L * 0.8) - this._pitch) * k;
    this._roll += (Math.atan2(hs - hp, B * 0.9) - this._roll) * k;
    const y = (hb + ha + hs + hp + hc * 2) / 6;
    this.object.position.set(this.x, y + 0.012 * Math.sin(this._t * 2.1 + this._phase), this.z);
    // yaw, then pitch about the boat's athwartships axis, then roll about its length
    _e.set(-this._roll + 0.02 * Math.sin(this._t * 1.3 + this._phase), this.heading, this._pitch, 'YZX');
    this.object.quaternion.setFromEuler(_e);
    this.object.updateMatrixWorld();
  }

  _oar(i, pivot, dir, inboard = 1.0) {
    // pivot and dir in boat frame -> world
    _v.copy(pivot).applyMatrix4(this.object.matrixWorld);
    _d.copy(dir).transformDirection(this.object.matrixWorld);
    _q.setFromUnitVectors(X, _d);
    _v.addScaledVector(_d, -inboard);
    this.oars.set(this.oarBase + i, _m.compose(_v, _q, _s));
  }
}

export class Lifeboat extends Boat {
  constructor(mats, oars, oarBase = 0, seed = 1) {
    super(mats, oars, oarBase, seed, 0.3);
    this.object.name = 'opensea:lifeboat';
    const b = new GeoBatch();
    buildHull(b, this.rng, { draft: this.draft });
    const geo = b.geometry('b');
    this.mesh = new THREE.Mesh(geo, mats.atlas);
    this.mesh.name = 'opensea:lifeboat:hull';
    this.object.add(this.mesh);
    // the near gunwale (port side), amidships: where the swimmer reaches the boat
    this.gunwale = new THREE.Object3D();
    this.gunwale.name = 'opensea:lifeboat:gunwale';
    this.gunwale.position.set(0, sheer(0) - this.draft + 0.03, -boatHalf(0, sheer(0)) - 0.02);
    this.gunwale.rotation.y = Math.PI; // facing out of the boat over the port side
    this.object.add(this.gunwale);
    // oars adrift, the painter trailing from the stem head
    this._adrift = [
      { dx: 1.3, dz: -B / 2 - 0.65, yaw: 0.25, ph: 0.3 },
      { dx: -1.9, dz: B / 2 + 1.4, yaw: 2.6, ph: 1.7 },
    ];
    this.rope = new Rope(mats, 16, 0.016);
    this._ropePts = Array.from({ length: 17 }, () => new THREE.Vector3());
  }

  update(dt, host) {
    this._float(dt, host);
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    // the oars float beside her, each on its own bit of sea, drifting a little
    this._adrift.forEach((o, i) => {
      const wx = this.x + c * o.dx + s * o.dz + 0.25 * Math.sin(this._t * 0.21 + o.ph);
      const wz = this.z - s * o.dx + c * o.dz + 0.2 * Math.cos(this._t * 0.17 + o.ph);
      const sf = host.getSurfaceAt(wx, wz, {});
      const yaw = this.heading + o.yaw + 0.08 * Math.sin(this._t * 0.3 + o.ph);
      _d.set(Math.cos(yaw), -sf.dx * Math.cos(yaw) + sf.dz * Math.sin(yaw), -Math.sin(yaw)).normalize();
      _v.set(wx - _d.x * 1.8, sf.height + 0.015, wz - _d.z * 1.8);
      _q.setFromUnitVectors(X, _d);
      this.oars.set(this.oarBase + i, _m.compose(_v, _q, _s));
    });
    // the painter: from the stem head down into the sea, then trailing astern of her on the surface
    const head = _v.set(L / 2 - 0.05, sheer(L / 2) - this.draft + 0.05, 0).applyMatrix4(this.object.matrixWorld).clone();
    const pts = this._ropePts;
    const tx = Math.cos(this.heading + 2.5);
    const tz = -Math.sin(this.heading + 2.5);
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      if (u < 0.18) {
        const k = u / 0.18;
        const wx = head.x + tx * 0.5 * k;
        const wz = head.z + tz * 0.5 * k;
        const sea = host.getHeightAt(wx, wz) + 0.01;
        pts[i].set(wx, head.y + (sea - head.y) * Math.pow(k, 0.7) - 0.15 * Math.sin(Math.PI * k), wz);
      } else {
        const d = 0.5 + (u - 0.18) * 7;
        const wx = head.x + tx * d + Math.sin(this._t * 0.5 + u * 6) * 0.25 * u;
        const wz = head.z + tz * d + Math.cos(this._t * 0.4 + u * 5) * 0.25 * u;
        pts[i].set(wx, host.getHeightAt(wx, wz) + 0.008, wz);
      }
    }
    this.rope.set(pts);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.rope.dispose();
    this.object.removeFromParent();
  }
}

export class LastBoat extends Boat {
  constructor(mats, oars, oarBase = 2, seed = 2) {
    super(mats, oars, oarBase, seed, 0.6);
    this.object.name = 'opensea:lastBoat';
    const b = new GeoBatch();
    const rec = new PartRecorder(b, 'b');
    rec.begin([0, 0, 0]);
    const thwarts = buildHull(b, this.rng, { draft: this.draft, grabLines: false });
    const seat = 0.6 - this.draft;
    const r = this.rng;
    // passengers on the bow and stern thwarts and in the stern sheets, huddled in blankets; Tom among them
    person(b, r, 2.1, -0.42, seat, -1, { blanket: true });
    person(b, r, 2.1, 0.42, seat, -1, { blanket: true, scale: 0.95 });
    person(b, r, -2.1, -0.45, seat, 1, { blanket: true });
    person(b, r, -2.1, 0.0, seat, 1, { blanket: true, scale: 0.78 }); // the boy
    person(b, r, -2.1, 0.45, seat, 1, { blanket: false });
    person(b, r, 0, 0, seat, 1, { blanket: true, scale: 0.97 });
    // the coxswain at the tiller, and the lantern on its pole beside him
    person(b, r, -2.72, 0.0, 0.55 - this.draft, 1, { blanket: false });
    const px = -2.95;
    const py = 0.55 - this.draft;
    b.cyl('b', 0.02, [px, py, 0.38], [px - 0.05, py + 1.35, 0.38], { seg: 5, rect: ATLAS.pine, tint: 0x5a4632 });
    b.cyl('b', 0.008, [px - 0.05, py + 1.35, 0.38], [px - 0.05, py + 1.24, 0.38], { seg: 4, rect: ATLAS.dark, tint: 0x222222 });
    this.lanternPos = new THREE.Vector3(px - 0.05, py + 1.13, 0.38);
    const lp = this.lanternPos;
    b.box('b', lp.x - 0.07, lp.y - 0.12, lp.z - 0.07, lp.x + 0.07, lp.y - 0.1, lp.z + 0.07, { uv: 'fit', rect: ATLAS.dark, tint: 0x1c1c1c });
    b.box('b', lp.x - 0.07, lp.y + 0.1, lp.z - 0.07, lp.x + 0.07, lp.y + 0.12, lp.z + 0.07, { uv: 'fit', rect: ATLAS.dark, tint: 0x1c1c1c });
    b.cyl('b', 0.055, [lp.x, lp.y - 0.1, lp.z], [lp.x, lp.y + 0.1, lp.z], { seg: 8, rect: ATLAS.skin, tint: 0xffe2a0 });
    b.cyl('b', 0.06, [lp.x, lp.y + 0.12, lp.z], [lp.x, lp.y + 0.2, lp.z], { seg: 8, r1: 0.012, rect: ATLAS.dark, tint: 0x1c1c1c });
    rec.end();
    // the four rowers, each a part swinging with the stroke (facing aft, as oarsmen sit)
    this.rowers = [];
    for (const [x, z] of [[1.05, -0.45], [1.05, 0.45], [-1.05, -0.45], [-1.05, 0.45]]) {
      rec.begin([x, seat, z]);
      person(b, r, x, z, seat, -1, { rower: true });
      rec.end();
    }
    this.mesh = rec.build(mats.atlas, 'opensea:lastBoat:hull');
    this.object.add(this.mesh);
    this.rowerParts = this.mesh.userData.parts.slice(1);
    void thwarts;

    // the lantern's light
    this.lantern = 1;
    this.light = new THREE.PointLight(0xffb060, 0, 16, 2);
    this.light.name = 'opensea:lantern';
    this.light.position.copy(lp);
    this.object.add(this.light);
    this.glowMat = mats.glow.clone();
    this.glowMat.color.set(0xffc070);
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.position.copy(lp);
    this.glow.name = 'opensea:lantern:glow';
    this.object.add(this.glow);
    this._last = null;
    this._wake = 0;
  }

  setLantern(k) {
    if (!Number.isFinite(k)) return;
    this.lantern = clamp(k, 0, 1);
  }

  update(dt, host, time) {
    // heading follows the way she is being moved
    if (this._last) {
      const dx = this.x - this._last.x;
      const dz = this.z - this._last.z;
      const sp = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
      if (sp > 0.05) {
        const want = Math.atan2(-dz, dx);
        this.heading += angleDelta(this.heading, want) * (1 - Math.exp(-dt * 0.8));
      }
      this.speed = sp;
    }
    this._last = { x: this.x, z: this.z };
    this._float(dt, host);
    // the stroke: about 24 a minute, the blades dipping on the pull and feathered on the recovery
    const t = Number.isFinite(time) ? time : this._t;
    const ph = (t / 2.5) * TAU + this._phase;
    const sweep = 0.42 * Math.sin(ph);
    const pull = Math.cos(ph) > 0;
    const dip = pull ? 0.24 : 0.04 - 0.06 * Math.sin(ph * 2);
    const rows = [[1.5, 1], [1.5, -1], [-0.55, 1], [-0.55, -1]];
    rows.forEach(([x, side], i) => {
      const h = sheer(x) - this.draft + 0.06;
      const pivot = _v.set(x, h, side * boatHalf(x, sheer(x))).clone();
      const dir = new THREE.Vector3(Math.sin(sweep), -Math.sin(dip), side * Math.cos(sweep)).normalize();
      this._oar(i, pivot, dir, 1.0);
      // a puddle where each blade comes out of the water
      if (host.foam && pull && Math.sin(ph) > 0.95 && this._wake <= 0) {
        _v.copy(pivot).addScaledVector(dir, 2.6).applyMatrix4(this.object.matrixWorld);
        host.foam.add({ x: _v.x, z: _v.z, kind: 'ring', length: 0.9, ring: 0.3, ringTo: 0.95, grow: 2, life: 2.5, alpha: 0.45 });
      }
    });
    if (this._wake <= 0 && Math.sin(ph) > 0.95) this._wake = 1.2;
    this._wake -= dt;
    this.rowerParts.forEach((p, i) => {
      _e.set(0, 0, -0.32 * Math.sin(ph) * (i < 2 ? 1 : 1), 'XYZ');
      p.bone.quaternion.setFromEuler(_e);
    });
    // the lantern burns unsteadily
    const fl = 0.85 + 0.15 * valueNoise2(t * 6, 1.3, 77) + 0.05 * Math.sin(t * 23);
    const k = this.lantern * fl;
    this.light.intensity = 3.2 * k;
    this.glowMat.opacity = Math.min(1, k * 1.1);
    this.glow.scale.setScalar(0.4 + 0.9 * k);
    // a faint wake astern when she is under way
    if (host.foam && (this.speed ?? 0) > 0.3 && this.rng.next() < dt * 3) {
      _v.set(-L / 2 - 0.4, 0, 0).applyMatrix4(this.object.matrixWorld);
      host.foam.add({ x: _v.x, z: _v.z, kind: 'patch', length: 1.6, width: 0.9, angle: -this.heading, life: 5, grow: 2, alpha: 0.3 });
    }
    void smoothstep;
  }

  dispose() {
    disposeParts(this.mesh);
    this.light.removeFromParent();
    this.light.dispose();
    this.glowMat.dispose();
    this.object.removeFromParent();
  }
}
