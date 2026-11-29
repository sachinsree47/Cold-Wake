// Floaters - what a boat runs into, afloat at the surface of the flooded passage (Part 5, WP30). NO PEOPLE: the owner
// would not have figures in the water (29 Nov 2026: the shop's dummies are gone). In the second compartment a dining
// chair on its side just inside the first doorway, a dining chair upside down (legs up out of the water), a suitcase,
// a cushion; in the third, just through the second doorway, a café table on its side, a striped hatbox, bottles, a
// cabin trunk floating low, a deck chair awash, a third chair, a lifebelt, a second hatbox by the well. Placed so a
// boat (0.86 wide) has to steer round them, never a wall of them.
//
// Each floats the way such a thing floats (`lift`: how far its origin rides over the surface; a trunk low and heavy, a
// hatbox high and light, a chair mostly under), lies level in the WORLD (the passage's trim taken out) and rides the
// surface (water.levelAt): they rise and fall with the water, and each is held down under the deck head where the gap
// is small (`top`: nothing goes into it). They drift where they are shoved, turn, slow down and stop; they never pass
// through each other, the passage's walls or a bulkhead (each keeps to its compartment). All of them are ONE
// BatchedMesh (one draw call).
//
//   new Floaters(parent, water)          water: Water (levelAt, ripple)
//   items: [{ id, kind, x, z, radius, object }]     kind: 'chair' | 'suitcase' | 'cushion' | 'hatbox' | 'table' |
//                                        'trunk' | 'deckchair' | 'lifebelt' | 'bottles';
//                                        object: an Object3D kept on the item's pose (the drawn instance follows it)
//   shove(index, dx, dz, spin = 0)       pushed that way: dx, dz added to its velocity (m/s, the total clamped to 2),
//                                        spin (rad/s) added to its turn. NaN ignored.
//   nearest(x, z, out?) -> { index, distance } | null    distance = from (x, z) to its edge (centre distance - radius)
//   overlaps() -> worst overlap between two (m);  wallGap() -> worst intrusion into a wall or bulkhead (m)
//   update(dt, time), reset(), mesh (BatchedMesh), dispose()

import * as THREE from 'three';
import { RNG, clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { HZ, H, TRIM, BULKHEADS, BH } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const BULK = BH.half + BH.flange; // 0.11: a bulkhead's half thickness with its frame

function chairGeometry() {
  // a dining chair floating upside down: the seat just awash, the four legs and their stretchers up out of the water,
  // the back hanging down into it. Origin at the seat's middle.
  const b = new GeoBatch();
  const wood = 0x5a2a16;
  b.box('f', -0.21, -0.02, -0.2, 0.21, 0.02, 0.2, { uv: 0.3, tint: wood });
  b.box('f', -0.19, -0.035, -0.18, 0.19, -0.02, 0.18, { uv: 0.3, tint: 0x7a2a2a }); // the stuffed seat, underneath now
  for (const sx of [-0.18, 0.18]) for (const sz of [-0.17, 0.17]) b.cyl('f', 0.017, [sx, 0.02, sz], [sx * 1.04, 0.45, sz * 1.05], { r1: 0.012, seg: 7, tint: 0x4a2010 });
  for (const sz of [-0.17, 0.17]) b.cyl('f', 0.008, [-0.185, 0.22, sz * 1.02], [0.185, 0.22, sz * 1.02], { seg: 5, tint: 0x4a2010 });
  b.cyl('f', 0.008, [-0.185, 0.3, 0], [0.185, 0.3, 0], { seg: 5, tint: 0x4a2010 });
  // the back, hanging down under the seat's rear edge
  for (const sx of [-0.18, 0.18]) b.cyl('f', 0.017, [sx, -0.02, -0.19], [sx, -0.5, -0.24], { seg: 7, tint: 0x4a2010 });
  b.box('f', -0.18, -0.46, -0.25, 0.18, -0.36, -0.22, { uv: 0.3, tint: wood });
  b.box('f', -0.05, -0.36, -0.24, 0.05, -0.06, -0.21, { uv: 0.3, tint: wood });
  return b.geometry('f');
}

function suitcaseGeometry() {
  // a leather suitcase floating flat, lid up: straps, a handle, brass corners and locks, a luggage label
  const b = new GeoBatch();
  b.box('f', -0.31, -0.11, -0.2, 0.31, 0.07, 0.2, { uv: 0.4, tint: 0x5a3a20 });
  b.box('f', -0.315, -0.02, -0.205, 0.315, 0.0, 0.205, { uv: 0.4, tint: 0x3a2412 });
  for (const s of [-1, 1]) {
    b.box('f', s * 0.2 - 0.022, 0.07, -0.205, s * 0.2 + 0.022, 0.076, 0.205, { uv: 0.3, tint: 0x2a1a0c });
    b.box('f', s * 0.16 - 0.02, 0.03, 0.2, s * 0.16 + 0.02, 0.06, 0.208, { uv: 0.2, tint: 0xc8a050 });
    for (const sz of [-1, 1]) b.box('f', s * 0.31 - 0.03, 0.03, sz * 0.2 - 0.03, s * 0.31 + 0.005, 0.075, sz * 0.2 + 0.005, { uv: 0.2, tint: 0xb89040 });
  }
  b.cyl('f', 0.012, [-0.06, 0.09, 0.2], [0.06, 0.09, 0.2], { seg: 6, tint: 0x2a1a0a });
  b.box('f', 0.05, 0.076, -0.12, 0.17, 0.079, -0.04, { uv: 0.2, tint: 0xe8e0c8 });
  return b.geometry('f');
}

function cushionGeometry() {
  // a velvet cushion, plump, buttoned, with piping
  const b = new GeoBatch();
  const g = new THREE.BoxGeometry(0.46, 0.12, 0.46, 4, 1, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const y = p.getY(i);
    const k = 1 - Math.min(1, (Math.abs(x) + Math.abs(z)) / 0.46) * 0.55;
    p.setY(i, y * k);
  }
  g.computeVertexNormals();
  b.geo('f', g, { tint: 0x7a1e24 });
  b.geo('f', new THREE.TorusGeometry(0.235, 0.008, 4, 24).rotateX(Math.PI / 2).scale(1, 1, 1), { tint: 0xd8c08a });
  b.geo('f', new THREE.SphereGeometry(0.014, 6, 4), { at: [0, 0.06, 0], tint: 0xd8c08a });
  return b.geometry('f');
}

function hatboxGeometry() {
  // a round striped hatbox with its lid and cord, from the shop
  const b = new GeoBatch();
  for (let i = 0; i < 6; i++) {
    const y0 = -0.12 + i * 0.033;
    b.geo('f', new THREE.CylinderGeometry(0.2, 0.2, 0.033, 20, 1, true), { at: [0, y0 + 0.0165, 0], tint: i % 2 ? 0xe8dcc0 : 0x6a2a3a });
  }
  b.geo('f', new THREE.CylinderGeometry(0.208, 0.208, 0.05, 20), { at: [0, 0.1, 0], tint: 0x6a2a3a });
  b.geo('f', new THREE.CylinderGeometry(0.2, 0.2, 0.01, 20), { at: [0, -0.12, 0], tint: 0x4a1a2a });
  b.geo('f', new THREE.TorusGeometry(0.05, 0.006, 4, 12), { at: [0, 0.135, 0], rot: [0, 0, 0], tint: 0xd8c8a0 });
  return b.geometry('f');
}

function tableGeometry() {
  // a café table on its side: the round marble-and-mahogany top on edge, half out of the water; its iron pedestal and
  // foot slanting down into the water (the heavy end sinks). Origin at the middle of the top.
  const b = new GeoBatch();
  b.geo('f', new THREE.CylinderGeometry(0.3, 0.3, 0.03, 26).rotateX(Math.PI / 2), { tint: 0xd8d2c4 }); // marble
  b.geo('f', new THREE.CylinderGeometry(0.31, 0.31, 0.012, 26, 1, true).rotateX(Math.PI / 2), { at: [0, 0, -0.012], tint: 0x5a2a16 });
  b.geo('f', new THREE.CylinderGeometry(0.08, 0.1, 0.03, 12).rotateX(Math.PI / 2), { at: [0, 0, -0.03], tint: 0x1a1a18 });
  b.cyl('f', 0.028, [0, 0, -0.04], [0, -0.32, -0.62], { seg: 8, tint: 0x1e1e1c });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.cyl('f', 0.02, [0, -0.32, -0.62], [Math.cos(a) * 0.22, -0.32 + Math.sin(a) * 0.12, -0.66 - Math.sin(a) * 0.08], { seg: 6, tint: 0x1e1e1c });
  }
  return b.geometry('f');
}

function trunkGeometry() {
  // a cabin trunk: canvas over wood, hide bindings, brass corners and lock, two leather straps, a shipping label.
  // Heavy: it floats with only its lid out. Origin at the middle of the waterline.
  const b = new GeoBatch();
  const y0 = -0.33;
  const y1 = 0.13;
  b.box('f', -0.4, y0, -0.23, 0.4, y1 - 0.02, 0.23, { uv: 0.4, tint: 0x3a4a3a });
  b.box('f', -0.405, y1 - 0.06, -0.235, 0.405, y1, 0.235, { uv: 0.4, tint: 0x34402f });
  for (const x of [-0.3, 0.3]) b.box('f', x - 0.02, y0, -0.236, x + 0.02, y1 + 0.004, 0.236, { uv: 0.3, tint: 0x5a3418 });
  for (const s of [-1, 1]) for (const t of [-1, 1]) b.box('f', s * 0.4 - (s > 0 ? 0.05 : -0.05) * 0, y1 - 0.06, t * 0.235 - 0.03, s * 0.4 + (s > 0 ? 0.008 : -0.008), y1 + 0.006, t * 0.235 + 0.03, { uv: 0.2, tint: 0xb89040 });
  b.box('f', -0.04, y1 - 0.08, 0.232, 0.04, y1 - 0.02, 0.242, { uv: 0.2, tint: 0xc8a050 });
  b.box('f', -0.405, -0.1, -0.237, 0.405, -0.07, 0.237, { uv: 0.3, tint: 0x4a2a14 });
  b.box('f', 0.08, y1 + 0.001, -0.12, 0.26, y1 + 0.004, 0.02, { uv: 0.2, tint: 0xd8ccae });
  return b.geometry('f');
}

function deckchairGeometry() {
  // a wooden deck chair folded flat and awash: two long rails, cross bars, a striped canvas sling sagging into the
  // water. Origin at its middle on the surface.
  const b = new GeoBatch();
  for (const s of [-1, 1]) b.box('f', s * 0.26 - 0.022, -0.02, -0.6, s * 0.26 + 0.022, 0.03, 0.6, { uv: 0.3, tint: 0x9a7040, rot: true });
  for (const z of [-0.55, 0.0, 0.55]) b.cyl('f', 0.014, [-0.27, 0.02, z], [0.27, 0.02, z], { seg: 6, tint: 0x8a6034 });
  for (let i = 0; i < 6; i++) {
    const x = -0.24 + i * 0.08;
    b.box('f', x, -0.03 - 0.02 * Math.sin((i / 5) * Math.PI), -0.5, x + 0.08, -0.02 - 0.02 * Math.sin((i / 5) * Math.PI), 0.5, { uv: 0.3, tint: i % 2 ? 0xe0d8c4 : 0x2a4a7a });
  }
  return b.geometry('f');
}

function lifebeltGeometry() {
  // a cork lifebelt in white canvas with four red bands and its grab line in loops. Floats half out.
  const b = new GeoBatch();
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    b.geo('f', new THREE.TorusGeometry(0.29, 0.065, 8, 6, (Math.PI * 2) / segs).rotateZ((i / segs) * Math.PI * 2).rotateX(Math.PI / 2), { tint: i % 2 ? 0xa8241a : 0xe8e4d8 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.geo('f', new THREE.TorusGeometry(0.07, 0.007, 4, 10, Math.PI).rotateY(a + Math.PI / 2).rotateZ(0.3), { at: [Math.cos(a) * 0.37, 0.0, Math.sin(a) * 0.37], tint: 0xb8a882 });
  }
  return b.geometry('f');
}

function bottlesGeometry() {
  // three bottles adrift together: a champagne bottle neck up, two lying (one green, one brown), corked
  const b = new GeoBatch();
  b.lathe('f', [[0.001, -0.22], [0.045, -0.22], [0.046, -0.04], [0.016, 0.06], [0.014, 0.1], [0.001, 0.1]], { seg: 10, rot: [0.5, 0, 0.3], tint: 0x1a3a1e });
  b.geo('f', new THREE.CylinderGeometry(0.018, 0.018, 0.04, 8), { at: [0.03, 0.08, 0.05], rot: [0.5, 0, 0.3], tint: 0xc8b070 });
  b.lathe('f', [[0.001, -0.12], [0.035, -0.12], [0.036, 0.03], [0.012, 0.08], [0.001, 0.1]], { seg: 10, at: [0.12, -0.01, -0.08], rot: [0, 0.8, Math.PI / 2], tint: 0x4a2a10 });
  b.lathe('f', [[0.001, -0.12], [0.035, -0.12], [0.036, 0.03], [0.012, 0.08], [0.001, 0.1]], { seg: 10, at: [-0.1, -0.012, 0.06], rot: [0, -1.9, Math.PI / 2], tint: 0x2a4a2a });
  return b.geometry('f');
}

// lift: the origin's height over the surface; top: its highest point over the origin (it is held under the deck
// head by it); tiltX / tiltZ: how it lies; spin: its slow turn (rad/s)
const SPECS = [
  { id: 'chair2', kind: 'chair', x: 13.4, z: -0.72, yaw: 2.2, radius: 0.32, lift: -0.16, top: 0.32, tiltX: 0.1, tiltZ: 1.25, spin: -0.025 },
  { id: 'chair', kind: 'chair', x: 14.9, z: 0.5, yaw: 0.5, radius: 0.32, lift: -0.012, top: 0.46, tiltX: 0.06, tiltZ: -0.05, spin: 0.03 },
  { id: 'suitcase', kind: 'suitcase', x: 16.6, z: -0.6, yaw: 2.3, radius: 0.36, lift: 0.0, top: 0.1, tiltX: 0.02, tiltZ: 0.03, spin: -0.02 },
  { id: 'cushion', kind: 'cushion', x: 17.7, z: 0.68, yaw: 0.9, radius: 0.27, lift: -0.015, top: 0.07, tiltX: 0.04, tiltZ: 0.0, spin: 0.04 },
  { id: 'hatbox', kind: 'hatbox', x: 19.75, z: 1.02, yaw: 0.2, radius: 0.22, lift: 0.04, top: 0.14, tiltX: 0.12, tiltZ: -0.08, spin: 0.05 },
  // the third compartment. The way through: in at the doorway, to port of the table (dead ahead, a little to
  // starboard), then a gentle swing back to the middle between the rest, alternately starboard and port, to the well.
  { id: 'table', kind: 'table', x: 20.3, z: 0.6, yaw: 0.35, radius: 0.36, lift: 0.0, top: 0.31, spin: 0.02 },
  { id: 'bottles', kind: 'bottles', x: 20.85, z: -1.02, yaw: 0.6, radius: 0.18, lift: 0.0, top: 0.1, spin: 0.08 },
  { id: 'trunk', kind: 'trunk', x: 21.35, z: 0.8, yaw: 1.42, radius: 0.46, lift: 0.0, top: 0.14, tiltX: 0.03, tiltZ: -0.04, spin: -0.01 },
  { id: 'deckchair', kind: 'deckchair', x: 21.95, z: -0.86, yaw: 1.25, radius: 0.42, lift: 0.0, top: 0.04, tiltX: 0.04, spin: 0.015 },
  { id: 'chair3', kind: 'chair', x: 22.7, z: 0.86, yaw: -0.7, radius: 0.32, lift: -0.012, top: 0.46, tiltX: 0.05, tiltZ: 0.06, spin: 0.03 },
  { id: 'lifebelt', kind: 'lifebelt', x: 23.2, z: -0.86, yaw: 0.0, radius: 0.37, lift: 0.015, top: 0.06, tiltX: 0.05, spin: 0.03 },
  { id: 'hatbox2', kind: 'hatbox', x: 24.35, z: 0.98, yaw: 1.2, radius: 0.22, lift: 0.04, top: 0.14, tiltX: -0.1, tiltZ: 0.14, spin: -0.04 },
];

const _qTrim = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), TRIM);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _s1 = new THREE.Vector3(1, 1, 1);

export class Floaters {
  constructor(parent, water) {
    this.water = water;
    this.rng = new RNG(4471);
    this.group = new THREE.Group();
    this.group.name = 'Floaters';
    parent.add(this.group);
    this.material = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x2a2a28, shininess: 30 });
    this.material.name = 'drowned:floaters';
    const geos = SPECS.map((s) => {
      if (s.kind === 'chair') return chairGeometry();
      if (s.kind === 'suitcase') return suitcaseGeometry();
      if (s.kind === 'cushion') return cushionGeometry();
      if (s.kind === 'hatbox') return hatboxGeometry();
      if (s.kind === 'table') return tableGeometry();
      if (s.kind === 'trunk') return trunkGeometry();
      if (s.kind === 'deckchair') return deckchairGeometry();
      if (s.kind === 'lifebelt') return lifebeltGeometry();
      return bottlesGeometry();
    });
    let nv = 0;
    let ni = 0;
    for (const g of geos) {
      nv += g.attributes.position.count;
      ni += g.index.count;
    }
    this.mesh = new THREE.BatchedMesh(SPECS.length, nv, ni, this.material);
    this.mesh.name = 'Floaters:batch';
    this.mesh.castShadow = true;
    this.group.add(this.mesh);
    this.items = SPECS.map((s, i) => {
      const gid = this.mesh.addGeometry(geos[i]);
      const inst = this.mesh.addInstance(gid);
      geos[i].dispose();
      const object = new THREE.Object3D();
      object.name = `Floater:${s.id}`;
      this.group.add(object);
      return { id: s.id, kind: s.kind, x: s.x, z: s.z, radius: s.radius, object, _s: s, _inst: inst, vx: 0, vz: 0, yaw: s.yaw, spin: s.spin, ph: i * 1.37, ring: 1.5 + i * 0.7 };
    });
    this._out = { index: -1, distance: 0 };
    /** Moving obstacles: [{ ax, az, bx, bz, half }] (DrownedDeck keeps the W.T. door's leaf here). */
    this.segments = [];
    this._t = 0;
    this._pose(0);
  }

  reset() {
    for (const it of this.items) {
      const s = it._s;
      it.x = s.x;
      it.z = s.z;
      it.vx = 0;
      it.vz = 0;
      it.yaw = s.yaw;
      it.spin = s.spin;
    }
    this._pose(this._t);
  }

  shove(index, dx, dz, spin = 0) {
    const it = this.items[index];
    if (!it || !finite(dx) || !finite(dz)) return;
    it.vx += dx;
    it.vz += dz;
    const sp = Math.hypot(it.vx, it.vz);
    if (sp > 2) {
      it.vx *= 2 / sp;
      it.vz *= 2 / sp;
    }
    if (finite(spin)) it.spin = clamp(it.spin + spin, -3, 3);
  }

  nearest(x, z, out) {
    if (!finite(x) || !finite(z)) return null;
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const d = Math.hypot(it.x - x, it.z - z) - it.radius;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0) return null;
    const o = out || this._out;
    o.index = best;
    o.distance = bd;
    return o;
  }

  /** The x span a floater of radius r at x must keep to: its compartment, between two bulkheads. */
  _span(x, r, out) {
    let lo = 0.2;
    let hi = 33.8;
    for (const bx of BULKHEADS) {
      if (bx <= x) lo = bx;
      else {
        hi = bx;
        break;
      }
    }
    out[0] = lo + BULK + r + 0.01;
    out[1] = hi - BULK - r - 0.01;
    return out;
  }

  _keep(it) {
    const sp = (this._sp ||= [0, 0]);
    this._span(it._s.x, it.radius, sp); // always the compartment it started in
    const zl = HZ - it.radius - 0.02;
    if (it.x < sp[0]) {
      it.x = sp[0];
      if (it.vx < 0) it.vx *= -0.3;
    } else if (it.x > sp[1]) {
      it.x = sp[1];
      if (it.vx > 0) it.vx *= -0.3;
    }
    // obstacles that move (the W.T. door's leaf): segments with a half thickness
    for (const sg of this.segments) {
      const ex = sg.bx - sg.ax;
      const ez = sg.bz - sg.az;
      const L2 = ex * ex + ez * ez || 1e-9;
      const u = clamp(((it.x - sg.ax) * ex + (it.z - sg.az) * ez) / L2, 0, 1);
      const cx = sg.ax + ex * u;
      const cz = sg.az + ez * u;
      const dx = it.x - cx;
      const dz = it.z - cz;
      const d = Math.hypot(dx, dz) || 1e-6;
      const need = it.radius + (sg.half ?? 0.05);
      if (d < need) {
        it.x = cx + (dx / d) * need;
        it.z = cz + (dz / d) * need;
        it.vx *= 0.3;
        it.vz *= 0.3;
      }
    }
    if (it.z < -zl) {
      it.z = -zl;
      if (it.vz < 0) it.vz *= -0.3;
    } else if (it.z > zl) {
      it.z = zl;
      if (it.vz > 0) it.vz *= -0.3;
    }
  }

  _separate() {
    const its = this.items;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = 0; i < its.length; i++) {
        for (let j = i + 1; j < its.length; j++) {
          const a = its[i];
          const c = its[j];
          const dx = c.x - a.x;
          const dz = c.z - a.z;
          const d = Math.hypot(dx, dz) || 1e-6;
          const need = a.radius + c.radius;
          if (d >= need) continue;
          const nx = dx / d;
          const nz = dz / d;
          const push = (need - d) / 2 + 1e-4;
          a.x -= nx * push;
          a.z -= nz * push;
          c.x += nx * push;
          c.z += nz * push;
          const rel = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz;
          if (rel < 0) {
            const k = rel * 0.5;
            a.vx += nx * k;
            a.vz += nz * k;
            c.vx -= nx * k;
            c.vz -= nz * k;
          }
          this._keep(a);
          this._keep(c);
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  overlaps() {
    let worst = 0;
    const its = this.items;
    for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++) worst = Math.max(worst, its[i].radius + its[j].radius - Math.hypot(its[i].x - its[j].x, its[i].z - its[j].z));
    return worst;
  }

  wallGap() {
    let worst = 0;
    for (const it of this.items) {
      worst = Math.max(worst, Math.abs(it.z) + it.radius - HZ);
      for (const bx of BULKHEADS) worst = Math.max(worst, it.radius + BULK - Math.abs(it.x - bx));
    }
    return worst;
  }

  _pose(t) {
    for (const it of this.items) {
      const s = it._s;
      const sea = this.water.levelAt(it.x);
      let y = sea + s.lift + Math.sin(t * 1.05 + it.ph) * 0.008;
      y = Math.min(y, H - (s.top ?? 0.2) - 0.02); // held down under the deck head
      y = Math.max(y, 0.12);
      const o = it.object;
      o.position.set(it.x, y, it.z);
      const sway = it.kind === 'trunk' ? 0.015 : 0.04;
      _e.set((s.tiltX || 0) + Math.sin(t * 0.37 + it.ph) * sway, it.yaw, (s.tiltZ || 0) + Math.sin(t * 0.29 + it.ph * 1.3) * sway, 'YXZ');
      _q.setFromEuler(_e);
      o.quaternion.copy(_qTrim).multiply(_q);
      _m.compose(o.position, o.quaternion, _s1);
      this.mesh.setMatrixAt(it._inst, _m);
    }
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    const damp = Math.exp(-0.55 * h);
    for (const it of this.items) {
      it.vx *= damp;
      it.vz *= damp;
      if (Math.hypot(it.vx, it.vz) < 0.004) {
        it.vx = 0;
        it.vz = 0;
      }
      it.x += it.vx * h;
      it.z += it.vz * h;
      // the turn dies down to the slow turn it had (never to nothing: they keep turning)
      const base = it._s.spin;
      it.spin = base + (it.spin - base) * Math.exp(-0.7 * h);
      it.yaw += it.spin * h;
      this._keep(it);
    }
    this._separate();
    this._pose(t);
  }

  dispose() {
    this.group.removeFromParent();
    this.mesh.dispose();
    this.material.dispose();
  }
}
