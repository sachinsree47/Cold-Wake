// Machinery - the three things the fuse board's circuits work (Part 5, the "Domino Protocol", 29 Nov 2026): cut a
// circuit at the board and the thing it feeds is seen to stop.
//   circuit 3  LIGHTING MAIN     the passage lamps (Lamps.setMain)
//   circuit 7  BILGE PUMP MOTOR  the bilge pump on the port wall of the dry end (Pump)
//   circuit 11 W.T. DOOR MAGNET  the magnet catch holding the second bulkhead's watertight door open (WTDoor)
// and the junction box low on the starboard wall just aft of the water's edge that feeds the green emergency lamps
// (Junction): when the sea reaches it, it shorts and the green lamps go (the level then calls lamps.setEmergency(0)).
// The conduits from the board to each of them run on the walls and the deck head (buildMachinery, static).
//
//   buildMachinery(b)          static: the conduits, the magnet box, the pump's bracket and pipes, the grating, the
//                              junction box, into the set's batch
//   new WTDoor(parent, { paint, water, spray, sparks, segment })    segment: a Floaters obstacle kept on the leaf
//   new Pump(parent, { paint, water, bubbles, foamTex })
//   new Junction(parent, { water, sparks })
//   each: update(dt, time), dispose()          (contracts: DrownedDeck's header, set.wtDoor / set.pump / set.junction)

import * as THREE from 'three';
import { clamp, smoothstep, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { HZ, H, TAN, BH, DOOR, FUSE } from './layout.js';
import { datlasRect } from './paint.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

// ---- where things are (passage frame)
const BX = 19; // the second bulkhead
export const WT = {
  hinge: { x: BX - BH.half - BH.flange - 0.005, z: DOOR.halfZ + 0.09 }, // on the starboard jamb, aft face of the frame
  y0: DOOR.sill - 0.09, // the leaf's foot (it closes on the frame ring)
  h: DOOR.top - DOOR.sill + 0.18, // 2.01
  w: 2 * (DOOR.halfZ + 0.09), // 1.18
  t: 0.04,
  open: (120 * Math.PI) / 180, // open: swung back aft until its free edge rests against the starboard wall
};
WT.magnet = { x: WT.hinge.x - WT.w * Math.sin(WT.open), y: 1.62, z: HZ - 0.06 };
export const PUMP = { x: 5.6, z: -HZ, grating: { x: 7.45, z: -0.88 } };
export const JUNCTION = { x: 7.15, y: 0.32, z: HZ };

/** The conduit runs, as polylines [[x, y, z], ...] (also drawn by buildMachinery). */
function conduitRuns() {
  const top = FUSE.y + FUSE.h / 2;
  const yH = H - 0.05;
  const pz = -HZ + 0.06;
  return [
    // circuit 7: board to the pump's terminal box, along the port wall
    [[FUSE.x + 0.45, top, pz], [FUSE.x + 0.45, 2.1, pz], [PUMP.x - 0.15, 2.1, pz], [PUMP.x - 0.15, 0.82, pz]],
    // circuit 11: board up to the deck head, forward along it (port side), across at the magnet, down to its box
    [[FUSE.x - 0.3, H - 0.02, pz], [FUSE.x - 0.3, yH, pz + 0.14], [WT.magnet.x + 0.05, yH, pz + 0.14], [WT.magnet.x + 0.05, yH, HZ - 0.08], [WT.magnet.x + 0.05, WT.magnet.y + 0.08, HZ - 0.06]],
    // the emergency lamps' feed: the junction box up to the deck head, forward along the starboard wall, a drop to
    // each green lamp; across the deck head at 15 to the port lamps
    [[JUNCTION.x, JUNCTION.y + 0.13, HZ - 0.05], [JUNCTION.x, 2.18, HZ - 0.05], [22.2, 2.18, HZ - 0.05], [22.2, 0.64, HZ - 0.05]],
    [[6.6, 2.18, HZ - 0.05], [6.6, 0.64, HZ - 0.05]],
    [[18.1, 2.18, HZ - 0.05], [18.1, 0.64, HZ - 0.05]],
    [[15.0, 2.18, HZ - 0.05], [15.0, yH, HZ - 0.4], [15.0, yH, -HZ + 0.4], [15.0, 2.18, -HZ + 0.05], [21.0, 2.18, -HZ + 0.05]],
    [[15.6, 2.18, -HZ + 0.05], [15.6, 0.64, -HZ + 0.05]],
    [[21.0, 2.18, -HZ + 0.05], [21.0, 2.06, -HZ + 0.05]], // (down to the top of the shop window; the lamp's own lead under it)
  ];
}

export function buildMachinery(b) {
  // ---- conduits (galvanised, painted over) with saddles every metre or so
  for (const run of conduitRuns()) {
    for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i];
      const c = run[i + 1];
      b.cyl('paint', 0.012, a, c, { seg: 6, tint: 0x6a6a62 });
      const len = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      for (let s = 0.5; s < len; s += 1.1) {
        const k = s / len;
        b.box('paint', a[0] + (c[0] - a[0]) * k - 0.012, a[1] + (c[1] - a[1]) * k - 0.012, a[2] + (c[2] - a[2]) * k - 0.012, a[0] + (c[0] - a[0]) * k + 0.012, a[1] + (c[1] - a[1]) * k + 0.012, a[2] + (c[2] - a[2]) * k + 0.012, { uv: 0.2, tint: 0x4a4a44 });
      }
    }
  }
  // ---- the magnet catch on the starboard wall, where the open door's free edge rests: a brass box, its coil's lead
  {
    const m = WT.magnet;
    b.box('brass', m.x - 0.07, m.y - 0.06, HZ - 0.1, m.x + 0.07, m.y + 0.06, HZ - 0.005, { uv: 0.2, tint: 0xb89040 });
    b.box('paint', m.x - 0.05, m.y - 0.045, HZ - 0.115, m.x + 0.05, m.y + 0.045, HZ - 0.1, { uv: 0.2, tint: 0x2a2a28 }); // the pole face
    b.quad('atlas', '-z', m.x, m.y + 0.1, HZ - 0.006, 0.16, 0.05, { rect: datlasRect('label') });
  }
  // ---- the bilge pump's fixed parts: a bracket on the port wall, the suction pipe down to the floor and forward to
  // the grating at the water's edge, the discharge pipe up through the deck head, the gauge's stem
  {
    const { x, z } = PUMP;
    const zc = z + 0.18;
    b.box('paint', x - 0.36, 0.4, z, x + 0.36, 0.44, z + 0.34, { uv: 0.3, tint: 0x2a2c28 });
    for (const dx of [-0.3, 0.3]) b.box('paint', dx + x - 0.02, 0.0, z, dx + x + 0.02, 0.4, z + 0.04, { uv: 0.2, tint: 0x2a2c28 });
    const px = x + 0.2;
    b.cyl('paint', 0.035, [px, 0.45, zc], [px, 0.06, zc], { seg: 10, tint: 0x5a5a52 });
    b.cyl('paint', 0.035, [px, 0.06, zc], [PUMP.grating.x - 0.05, 0.06, zc], { seg: 10, tint: 0x5a5a52 });
    b.cyl('paint', 0.035, [PUMP.grating.x - 0.05, 0.06, zc], [PUMP.grating.x, 0.0, PUMP.grating.z], { seg: 10, tint: 0x5a5a52 });
    for (const fx of [px, PUMP.grating.x - 0.4]) b.geo('paint', new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10).rotateZ(Math.PI / 2), { at: [fx + 0.06, 0.06, zc], tint: 0x4a4a44 });
    b.cyl('paint', 0.03, [px, 0.72, zc], [px, H, zc], { seg: 10, tint: 0x5a5a52 });
    b.geo('paint', new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10), { at: [px, 1.4, zc], tint: 0x4a4a44 });
    b.geo('paint', new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10), { at: [px, H - 0.015, zc], tint: 0x4a4a44 });
    // the gauge: a stem off the discharge, the dial's case (the face and the needle are Pump's)
    b.cyl('paint', 0.008, [px, 1.05, zc], [px, 1.05, zc + 0.08], { seg: 6, tint: 0xb89040 });
    b.geo('brass', new THREE.CylinderGeometry(0.058, 0.058, 0.03, 18).rotateX(Math.PI / 2), { at: [px, 1.05, zc + 0.095], tint: 0xb89040 });
    // the motor's terminal box on the wall, its lead
    b.box('paint', x - 0.2, 0.74, z, x - 0.1, 0.86, z + 0.06, { uv: 0.2, tint: 0x3a4438 });
    b.quad('atlas', '+z', x, 0.95, z + 0.002, 0.24, 0.07, { rect: datlasRect('label') });
    // the grating: a cast-iron grid flush in the linoleum
    const g = PUMP.grating;
    b.box('paint', g.x - 0.17, 0, g.z - 0.17, g.x + 0.17, 0.006, g.z + 0.17, { uv: 0.2, tint: 0x1a1a18, skip: 'ny' });
    for (let i = -3; i <= 3; i++) b.box('paint', g.x - 0.15, 0.006, g.z + i * 0.045 - 0.008, g.x + 0.15, 0.012, g.z + i * 0.045 + 0.008, { uv: 0.2, tint: 0x3a3a36, skip: 'ny' });
  }
  // ---- the junction box low on the starboard wall: cast iron, a gland for the conduit, a brass plate
  {
    const { x, y } = JUNCTION;
    b.box('paint', x - 0.12, y - 0.13, HZ - 0.1, x + 0.12, y + 0.13, HZ - 0.002, { uv: 0.2, tint: 0x3a4438 });
    b.box('paint', x - 0.105, y - 0.115, HZ - 0.108, x + 0.105, y + 0.115, HZ - 0.1, { uv: 0.2, tint: 0x46524a });
    for (const [dx, dy] of [[-0.09, -0.1], [0.09, -0.1], [-0.09, 0.1], [0.09, 0.1]]) b.geo('brass', new THREE.SphereGeometry(0.008, 6, 4), { at: [x + dx, y + dy, HZ - 0.108], tint: 0x9a8a5a });
    b.quad('atlas', '-z', x, y + 0.05, HZ - 0.109, 0.14, 0.045, { rect: datlasRect('label') });
  }
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s1 = new THREE.Vector3(1, 1, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

// =============================================================================================== the W.T. door
/**
 * WTDoor - the second bulkhead's watertight door (x 19). A steel leaf 1.18 x 2.01 hinged on the starboard jamb on
 * the AFT side; open, it is swung back 120 degrees, its free edge resting against the starboard wall on the magnet
 * catch, and the whole doorway is clear (the leaf keeps to z > 0.55); shut, it lies in the frame.
 *   setShut(k), shut      0 open .. 1 shut (NaN ignored, clamped); poses at once
 *   release()             the magnet lets go: its armature drops (a clunk, sparks at the coil); visual only
 *   setLeak(k), leak      0..1 water forcing in round its edges (sheets at the seams, strongest low down); shown only
 *                         as it is shut
 *   surge(strength)       it is forced open: a wave through the doorway
 *   anchor                Object3D on the leaf's free edge, about 0.5 m over the water (where hands or a paddle push)
 */
export class WTDoor {
  constructor(parent, opts) {
    this.water = opts.water;
    this.spray = opts.spray;
    this.sparks = opts.sparks;
    this.segment = opts.segment || null;
    this.shut = 0;
    this.leak = 0;
    this.released = false;
    this._drop = 1; // the armature: 1 held up, 0 dropped
    this._t = 0;
    this.rng = new RNG(1919);
    this.group = new THREE.Group();
    this.group.name = 'WTDoor';
    this.group.position.set(WT.hinge.x, WT.y0, WT.hinge.z);
    parent.add(this.group);
    // the leaf, in the hinge frame: shut it runs along -Z from the hinge, its thickness aft (-X)
    const b = new GeoBatch();
    const { w, h, t } = WT;
    b.box('paint', -t, 0, -w, 0, h, -0.02, { uv: 0.6, tint: 0x6e6c60 });
    // the aft face: angle-bar stiffeners, the dog handles round the edge, the hinge knuckles and arms, a stencil
    for (const y of [0.42, 1.0, 1.58]) b.box('paint', -t - 0.05, y - 0.03, -w + 0.08, -t, y + 0.03, -0.1, { uv: 0.3, tint: 0x7a786a });
    for (const z of [-w + 0.15, -0.25]) b.box('paint', -t - 0.05, 0.1, z - 0.03, -t, h - 0.1, z + 0.03, { uv: 0.3, tint: 0x7a786a });
    for (const [y, z] of [[0.35, -w + 0.03], [1.0, -w + 0.03], [1.65, -w + 0.03], [h - 0.03, -0.4], [h - 0.03, -0.85]]) {
      b.cyl('paint', 0.012, [-t, y, z], [-t - 0.07, y, z], { seg: 6, tint: 0x4a4840 });
      b.box('paint', -t - 0.09, y - 0.012, z - 0.04, -t - 0.06, y + 0.012, z + 0.04, { uv: 0.2, tint: 0x3a3830 });
    }
    for (const y of [0.35, h - 0.35]) {
      b.cyl('paint', 0.04, [0.005, y - 0.12, 0.01], [0.005, y + 0.12, 0.01], { seg: 10, tint: 0x5a564c });
      b.box('paint', -t - 0.01, y - 0.05, -0.32, 0.0, y + 0.05, 0.0, { uv: 0.2, tint: 0x4a463c });
    }
    b.quad('atlas', '-x', -t - 0.002, h - 0.25, -w / 2, 0.5, 0.065, { rect: datlasRect('wtdoor') });
    // the magnet's armature plate on the free edge
    b.box('brass', -t - 0.04, WT.magnet.y - WT.y0 - 0.05, -w - 0.012, -t + 0.02, WT.magnet.y - WT.y0 + 0.05, -w + 0.01, { uv: 0.2, tint: 0xa88a40 });
    this.leaf = new THREE.Group();
    this.leaf.name = 'WTDoor:leaf';
    this.group.add(this.leaf);
    this.meshes = b.build((k) => opts[k] || opts.paint, this.leaf, 'wtDoor');
    // the magnet box's armature (a hinged keeper under the box that drops when the coil lets go)
    this.keeperMat = new THREE.MeshPhongMaterial({ color: 0x8a7a50, specular: 0xb09050, shininess: 60 });
    this.keeperMat.name = 'drowned:wtKeeper';
    this.keeper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.06).translate(0, -0.01, -0.03), this.keeperMat);
    this.keeper.name = 'WTDoor:keeper';
    this.keeper.position.set(WT.magnet.x, WT.magnet.y - 0.06, HZ - 0.005);
    parent.add(this.keeper);
    // the leak: thin sheets of water forced out of the two upright seams, arcing aft and down into the sea
    this.jetMat = new THREE.MeshLambertMaterial({ map: opts.foamTex, color: 0x9aa8a4, transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide });
    this.jetMat.name = 'drowned:wtJets';
    this._rows = 7;
    this._cols = 7;
    const nv = 2 * (this._rows + 1) * (this._cols + 1);
    const jg = new THREE.BufferGeometry();
    this._jp = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2);
    const idx = [];
    for (let s = 0; s < 2; s++) {
      for (let r = 0; r <= this._rows; r++) {
        for (let c = 0; c <= this._cols; c++) {
          const i = s * (this._rows + 1) * (this._cols + 1) + r * (this._cols + 1) + c;
          uv[i * 2] = c / this._cols;
          uv[i * 2 + 1] = r / this._rows;
          if (r < this._rows && c < this._cols) idx.push(i, i + 1, i + this._cols + 1, i + 1, i + this._cols + 2, i + this._cols + 1);
        }
      }
    }
    jg.setAttribute('position', new THREE.BufferAttribute(this._jp, 3).setUsage(THREE.DynamicDrawUsage));
    jg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    jg.setIndex(idx);
    // (a fixed normal, up and aft: computed from the collapsed starting positions they would be NaN, and a NaN pixel
    // spreads over the whole frame through the bloom)
    const nrm = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      nrm[i * 3] = -0.6;
      nrm[i * 3 + 1] = 0.8;
    }
    jg.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    jg.boundingSphere = new THREE.Sphere(new THREE.Vector3(BX - 0.6, 1.5, 0), 2.5);
    this.jets = new THREE.Mesh(jg, this.jetMat);
    this.jets.name = 'WTDoor:jets';
    this.jets.renderOrder = 4;
    this.jets.visible = false;
    parent.add(this.jets);
    this.anchor = new THREE.Object3D();
    this.anchor.name = 'anchor:wtDoor';
    this.leaf.add(this.anchor);
    this.setShut(0);
  }

  setShut(k) {
    if (!finite(k)) return;
    this.shut = clamp(k);
    this.leaf.rotation.y = WT.open * (1 - this.shut);
    this.leaf.updateMatrix();
    if (this.segment) {
      // its footprint for the floaters: hinge to free edge, on the aft face
      const a = this.leaf.rotation.y;
      this.segment.ax = WT.hinge.x - 0.03 * Math.cos(a);
      this.segment.az = WT.hinge.z;
      this.segment.bx = WT.hinge.x - WT.w * Math.sin(a);
      this.segment.bz = WT.hinge.z - WT.w * Math.cos(a);
    }
    this._placeAnchor();
  }

  _placeAnchor() {
    const yw = this.water.levelAt(WT.hinge.x) + 0.5;
    this.anchor.position.set(-WT.t - 0.05, clamp(yw - WT.y0, 0.2, WT.h - 0.1), -WT.w + 0.08);
  }

  release() {
    if (this.released) return;
    this.released = true;
    this.sparks?.(WT.magnet.x, WT.magnet.y, HZ - 0.12, 6);
  }

  setLeak(k) {
    if (!finite(k)) return;
    this.leak = clamp(k);
  }

  surge(strength) {
    if (!finite(strength)) return;
    const s = clamp(strength, 0, 3);
    if (s <= 0) return;
    const x = WT.hinge.x - 0.25;
    const y = this.water.levelAt(x);
    for (const z of [-0.35, 0, 0.35]) this.water.ripple(x - 0.1, z, 0.9 + s * 0.6);
    this.water.ripple(x - 1.2, 0, 0.6 + s * 0.5);
    for (let i = 0; i < 5; i++) this.spray?.emit(x, y + 0.05, -0.4 + i * 0.2, -1.2 - s * 0.6, 0.9 + s * 0.4, (i - 2) * 0.15, 0.6, 14 + s * 10, 0xc8d6d0, 1.4);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    // the armature drops when released, and is put back up when the door is opened again (by hand: the level)
    if (this.released && this.shut > 0.98) this._drop = Math.max(0, this._drop - h * 9);
    else if (!this.released) this._drop = 1;
    this.keeper.rotation.x = (1 - this._drop) * 1.2;
    this._placeAnchor();
    // the jets: from the seams between the surface and the half height of what is above it, arcing aft and down
    const k = this.leak * smoothstep(0.9, 1, this.shut);
    this.jets.visible = k > 0.01;
    if (!this.jets.visible) return;
    this.jetMat.opacity = 0.25 + 0.35 * k;
    if (this.jetMat.map) this.jetMat.map.offset.y = (this.jetMat.map.offset.y - h * 2.2) % 1;
    const xs = WT.hinge.x - WT.t;
    const sea = this.water.levelAt(xs);
    const top = Math.min(WT.y0 + WT.h - 0.05, sea + 0.15 + 0.55 * k);
    const P = this._jp;
    for (let s = 0; s < 2; s++) {
      const zs = s === 0 ? WT.hinge.z - 0.06 : WT.hinge.z - WT.w + 0.06;
      for (let r = 0; r <= this._rows; r++) {
        const y0 = sea + ((top - sea) * r) / this._rows;
        // the pressure is the head of water behind it: strongest low down
        const head = Math.max(0.05, top + 0.25 - y0);
        const reach = (0.25 + 1.1 * Math.sqrt(head)) * k;
        for (let c = 0; c <= this._cols; c++) {
          const u = c / this._cols;
          const i = (s * (this._rows + 1) * (this._cols + 1) + r * (this._cols + 1) + c) * 3;
          const x = xs - u * reach;
          const fall = u * u * (y0 - sea + 0.02) * 1.0;
          P[i] = x;
          P[i + 1] = Math.max(sea - 0.02, y0 - fall);
          P[i + 2] = zs + (s === 0 ? -1 : 1) * u * 0.08 + Math.sin(this._t * 23 + r + c) * 0.006;
        }
      }
      // spray and rings where the jets strike the water
      if (Math.sin(this._t * 17 + s * 2) > 0.7) {
        const reach0 = (0.25 + 1.1 * Math.sqrt(top + 0.25 - sea)) * k;
        this.spray?.emit(xs - reach0, sea + 0.02, zs, -0.3, 0.6, 0, 0.35, 3, 0xc8d6d0, 0.7);
        if (this.rng.next() < 0.15) this.water.ripple(xs - reach0, zs, 0.3 + 0.4 * k);
      }
    }
    this.jets.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.keeper.removeFromParent();
    this.jets.removeFromParent();
    for (const m of this.meshes) m.geometry.dispose();
    this.keeper.geometry.dispose();
    this.keeperMat.dispose();
    this.jets.geometry.dispose();
    this.jetMat.dispose();
  }
}

// =============================================================================================== the bilge pump
/**
 * Pump - the bilge pump on the port wall of the dry end (x 5.6): a motor and a pump on a bracket, its suction pipe
 * down to the floor and forward to a grating at the water's edge (7.45, -0.88), its discharge up through the deck head;
 * a pilot lamp on the motor and a pressure gauge on the discharge.
 *   setRunning(on), running   running: the lamp lit, the gauge up, the motor shivering, the water drawn toward the
 *                             grating (once the sea is over it); stopped: all of that dies, the grating bubbles once
 */
export class Pump {
  constructor(parent, opts) {
    this.water = opts.water;
    this.bubbles = opts.bubbles;
    this.running = false;
    this._run = 0; // eased
    this._t = 0;
    const { x, z } = PUMP;
    const zc = z + 0.18;
    const b = new GeoBatch();
    // the motor (dark green, cooling ribs, end bells), the coupling, the pump's volute, the pilot lamp's housing
    b.cyl('paint', 0.11, [x - 0.3, 0.58, zc], [x + 0.02, 0.58, zc], { seg: 18, tint: 0x2e4a36 });
    for (let i = 0; i < 6; i++) b.cyl('paint', 0.118, [x - 0.27 + i * 0.05, 0.58, zc], [x - 0.255 + i * 0.05, 0.58, zc], { seg: 18, tint: 0x284030 });
    for (const ex of [x - 0.32, x + 0.03]) b.geo('paint', new THREE.SphereGeometry(0.09, 14, 8).scale(0.4, 1, 1), { at: [ex, 0.58, zc], tint: 0x223828 });
    b.cyl('paint', 0.03, [x + 0.04, 0.58, zc], [x + 0.12, 0.58, zc], { seg: 10, tint: 0x8a8a80 });
    b.geo('paint', new THREE.CylinderGeometry(0.12, 0.12, 0.13, 18).rotateZ(Math.PI / 2), { at: [x + 0.2, 0.58, zc], tint: 0x6a6a62 });
    b.box('paint', x - 0.25, 0.44, zc - 0.1, x + 0.0, 0.48, zc + 0.1, { uv: 0.2, tint: 0x1e2a20 });
    b.box('paint', x - 0.16, 0.68, zc - 0.035, x - 0.08, 0.72, zc + 0.035, { uv: 0.2, tint: 0x1a1a18 });
    b.quad('atlas', '+z', x - 0.14, 0.58, zc + 0.112, 0.12, 0.04, { rect: datlasRect('cardB') });
    this.motor = new THREE.Group();
    this.motor.name = 'Pump:motor';
    parent.add(this.motor);
    this.meshes = b.build((k) => opts[k] || opts.paint, this.motor, 'pump');
    // the pilot lamp (a jewel), the gauge's face and needle
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0x220a04, toneMapped: false });
    this.lampMat.name = 'drowned:pumpLamp';
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), this.lampMat);
    this.lamp.position.set(x - 0.12, 0.735, zc);
    this.motor.add(this.lamp);
    this.faceMat = new THREE.MeshLambertMaterial({ color: 0xe8e2d0, emissive: 0x0c0b09 });
    this.faceMat.name = 'drowned:gaugeFace';
    const px = x + 0.2;
    this.face = new THREE.Mesh(new THREE.CircleGeometry(0.048, 22), this.faceMat);
    this.face.position.set(px, 1.05, zc + 0.111);
    parent.add(this.face);
    this.needleMat = new THREE.MeshBasicMaterial({ color: 0x1a0806 });
    this.needleMat.name = 'drowned:gaugeNeedle';
    this.needle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.04, 0.002).translate(0, 0.016, 0), this.needleMat);
    this.needle.position.set(px, 1.05, zc + 0.113);
    parent.add(this.needle);
    // the draw: streaks on the water closing in on the grating
    this.drawMat = new THREE.MeshLambertMaterial({ map: opts.foamTex2, color: 0x9aaaa4, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
    this.drawMat.name = 'drowned:pumpDraw';
    const rg = new THREE.RingGeometry(0.06, 0.75, 32, 3).rotateX(-Math.PI / 2);
    // u around, v in toward the grating (the foam texture scrolls along v)
    const p = rg.attributes.position;
    const uvs = rg.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const r = Math.hypot(p.getX(i), p.getZ(i));
      uvs.setXY(i, (a / (Math.PI * 2)) * 6 + r * 1.5, r * 1.6);
    }
    this.draw = new THREE.Mesh(rg, this.drawMat);
    this.draw.name = 'Pump:draw';
    this.draw.renderOrder = 3;
    this.draw.visible = false;
    parent.add(this.draw);
    this._pose();
  }

  setRunning(on) {
    const r = !!on;
    if (r === this.running) return;
    this.running = r;
    if (!r) {
      // the column of water in the suction pipe falls back: the grating gulps and bubbles once
      const g = PUMP.grating;
      this.bubbles?.(g.x, 0.03, g.z, 9);
      if (this.water.levelAt(g.x) > 0.02) this.water.ripple(g.x, g.z, 0.6);
    }
  }

  _pose() {
    const k = this._run;
    const sh = k * 0.0016;
    this.motor.position.set(Math.sin(this._t * 97) * sh, Math.sin(this._t * 131 + 1) * sh, Math.sin(this._t * 83 + 2) * sh * 0.6);
    this.needle.rotation.z = 2.1 - k * (2.6 + Math.sin(this._t * 9) * 0.04 * k);
    this.lampMat.color.setRGB(0.13 + 1.6 * (this.running ? 1 : 0), 0.04 + 0.55 * (this.running ? 1 : 0), 0.02 + 0.12 * (this.running ? 1 : 0));
    const g = PUMP.grating;
    const sea = this.water.levelAt(g.x);
    const wet = smoothstep(0.01, 0.06, sea);
    this.draw.visible = k * wet > 0.01;
    this.drawMat.opacity = 0.5 * k * wet;
    this.draw.position.set(g.x, sea + 0.003, g.z);
    this.draw.rotation.y = this._t * 0.6;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    // spins up quickly, runs down slowly
    const target = this.running ? 1 : 0;
    this._run += (target - this._run) * (1 - Math.exp(-(this.running ? 3 : 1.2) * h));
    if (this.drawMat.map) this.drawMat.map.offset.y = (this.drawMat.map.offset.y + h * 0.5 * this._run) % 1;
    this._pose();
  }

  dispose() {
    this.motor.removeFromParent();
    this.face.removeFromParent();
    this.needle.removeFromParent();
    this.draw.removeFromParent();
    for (const m of this.meshes) m.geometry.dispose();
    this.lamp.geometry.dispose();
    this.lampMat.dispose();
    this.face.geometry.dispose();
    this.faceMat.dispose();
    this.needle.geometry.dispose();
    this.needleMat.dispose();
    this.draw.geometry.dispose();
    this.drawMat.dispose();
  }
}

// =============================================================================================== the junction box
/**
 * Junction - the emergency lighting's junction box, low on the starboard wall just aft of the water's edge (x 7.15,
 * its middle 0.32 up): a little neon behind a window in its lid shows it is live.
 *   x, y, z, floodLine        where it is; floodLine = the waterline at which the sea reaches its foot
 *   setFlooded(on), flooded   on: the water has it: a burst of sparks over half a second, the neon dies; off: live again
 *                             (the green lamps themselves: lamps.setEmergency(k), the level's call)
 */
export class Junction {
  constructor(parent, opts) {
    this.water = opts.water;
    this.sparks = opts.sparks;
    this.x = JUNCTION.x;
    this.y = JUNCTION.y;
    this.z = JUNCTION.z;
    this.floodLine = JUNCTION.x - (JUNCTION.y - 0.13) / TAN;
    this.flooded = false;
    this.rng = new RNG(717);
    this._burst = 0;
    this._next = 0;
    this.neonMat = new THREE.MeshBasicMaterial({ color: 0xff7a30, toneMapped: false });
    this.neonMat.name = 'drowned:junctionNeon';
    this.neon = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.02), this.neonMat);
    this.neon.name = 'Junction:neon';
    this.neon.rotation.y = Math.PI;
    this.neon.position.set(this.x, this.y - 0.05, HZ - 0.11);
    parent.add(this.neon);
    this._set();
  }

  setFlooded(on) {
    const f = !!on;
    if (f === this.flooded) return;
    this.flooded = f;
    if (f) {
      this._burst = 0.6;
      this._next = 0;
    }
    this._set();
  }

  _set() {
    const k = this.flooded ? 0 : 1;
    this.neonMat.color.setRGB(0.06 + 1.8 * k, 0.03 + 0.7 * k, 0.02 + 0.2 * k);
  }

  update(dt) {
    if (!(dt > 0) || this._burst <= 0) return;
    const h = Math.min(dt, 0.1);
    this._burst -= h;
    this._next -= h;
    if (this._next <= 0) {
      this._next = 0.07;
      this.sparks?.(this.x + (this.rng.next() - 0.5) * 0.12, this.y + (this.rng.next() - 0.5) * 0.15, HZ - 0.12, 12);
    }
  }

  dispose() {
    this.neon.removeFromParent();
    this.neon.geometry.dispose();
    this.neonMat.dispose();
  }
}
void _m;
void _v;
void _q;
void _s1;
void Y_AXIS;
