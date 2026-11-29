// StairDoor - the steel door in the deckhouse wall over the stairs down to the deck below (BOATDECK.stairDoor), hinged
// on its aft jamb and opening OUTWARD onto the deck (the sea inside pushes it open). Two heavy slide bolts on the
// outside, top and bottom, shoot into keepers on the forward jamb; a round wired-glass port; stiffeners.
//
//   setOpen(k), open       0 shut .. 1 swung open flat against the wall (aft of the doorway); poses at once.
//                          Ignored once it has burst (it stays thrown wide)
//   buck(strength = 1)     slammed from inside: it jumps in its frame (less when bolted), water squirts round the
//                          edges, the bolts rattle
//   leak(k), leakLevel     0..1 water running out under it and weeping round the frame
//   setBolt(which, k)      'top' | 'bottom': 0 drawn .. 1 shot home;  bolts: { top, bottom }
//   burst(), burstOpen     the door is thrown wide (the bolts torn out of their keepers) and the stairwell's water
//                          pours out across the deck; burstOpen stays true
//   The 'stairDoor' collider blocks while open < 0.85 and it has not burst.
//   ADDITIONS: pivot (the hinge Object3D), angle (radians, the drawn opening), bucking (0..1, decays)

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { STAIR_DOOR, WALL } from './layout.js';

const W = STAIR_DOOR.w;
const H = STAIR_DOOR.h;
const T = 0.05;
const BOLT_Y = { top: 1.78, bottom: 0.32 };
const BOLT_TRAVEL = 0.17;
const Y0 = 0.17; // the leaf's foot, over the coaming

export class StairDoor {
  constructor(parent, mats, collision, water) {
    this.water = water;
    this.collision = collision;
    this.box = collision.getByTag('stairDoor')[0];
    this.pivot = new THREE.Group();
    this.pivot.name = 'stairDoor:hinge';
    this.pivot.position.set(STAIR_DOOR.x - W / 2, 0, WALL + 0.06);
    parent.add(this.pivot);
    this.leaf = new THREE.Group();
    this.pivot.add(this.leaf);

    // ---- the leaf, drawn in hinge space: +x across the doorway, outer face at z = 0
    const b = new GeoBatch();
    b.box('paint', 0.01, Y0, -T, W - 0.01, H, 0, { uv: 2, tint: 0xd6d2c4, grad: [0.7, 1] });
    // a flat-bar frame round the edge and two stiffeners across
    for (const [x0, y0, x1, y1] of [
      [0.01, Y0, 0.07, H],
      [W - 0.07, Y0, W - 0.01, H],
      [0.01, H - 0.06, W - 0.01, H],
      [0.01, Y0, W - 0.01, Y0 + 0.06],
      [0.07, 0.9, W - 0.07, 0.95],
      [0.07, 1.2, W - 0.07, 1.25],
    ])
      b.box('paint', x0, y0, 0, x1, y1, 0.02, { tint: 0xcac6b8 });
    // the wired-glass port: a brass rim, dogs round it
    const port = { x: W / 2, y: 1.55, r: 0.13 };
    b.geo('paint', new THREE.TorusGeometry(port.r + 0.02, 0.025, 6, 16), { at: [port.x, port.y, 0.01], tint: 0x9a7a44 });
    const glass = new GeoBatch();
    glass.geo('glass', new THREE.CircleGeometry(port.r, 16), { at: [port.x, port.y, 0.005], tint: 0x2a3a40 });
    // the wire in the glass, a fine diamond net
    for (let i = -3; i <= 3; i++) {
      const o = i * 0.04;
      const l = Math.sqrt(Math.max(0, port.r * port.r - o * o)) * 2;
      if (l < 0.02) continue;
      b.box('paint', port.x + o - 0.002, port.y - l / 2, 0.006, port.x + o + 0.002, port.y + l / 2, 0.008, { tint: 0x3a3a38 });
      b.box('paint', port.x - l / 2, port.y + o - 0.002, 0.006, port.x + l / 2, port.y + o + 0.002, 0.008, { tint: 0x3a3a38 });
    }
    // the handle (a lever dog) and the bolts' guides on the latch side
    b.box('paint', W - 0.2, 1.0, 0, W - 0.17, 1.2, 0.07, { tint: 0x2a2c2e });
    b.box('paint', W - 0.32, 1.04, 0.05, W - 0.17, 1.07, 0.08, { tint: 0x2a2c2e });
    for (const y of Object.values(BOLT_Y)) {
      for (const gx of [W - 0.34, W - 0.12]) b.box('paint', gx - 0.03, y - 0.05, 0, gx + 0.03, y + 0.05, 0.06, { tint: 0x3a3c3e });
    }
    // rust weeping from its foot and hinges
    b.quad('paint', '+z', 0.3, Y0 + 0.15, 0.021, 0.2, 0.3, { tint: 0x7a5a3a });
    this.meshes = [...b.build((k) => mats.set[k], this.leaf, 'stairDoor'), ...glass.build((k) => mats.set[k], this.leaf, 'stairDoorGlass')];

    // ---- the two slide bolts (one instanced mesh): a round bar with a knob
    const bar = new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8);
    bar.rotateZ(Math.PI / 2);
    const knob = new THREE.CylinderGeometry(0.014, 0.014, 0.08, 6);
    knob.rotateX(Math.PI / 2);
    knob.translate(-0.06, 0, 0.05);
    this.bolts = { top: 0, bottom: 0 };
    this._boltGeo = mergeTwo(bar, knob);
    this._boltMat = mats.track(new THREE.MeshPhongMaterial({ color: 0x4a4c4e, specular: 0x8a8a8a, shininess: 50 }));
    this.boltMesh = new THREE.InstancedMesh(this._boltGeo, this._boltMat, 2);
    this.boltMesh.name = 'stairDoor:bolts';
    this.leaf.add(this.boltMesh);

    this.open = 0;
    this.angle = 0;
    this.leakLevel = 0;
    this.burstOpen = false;
    this.bucking = 0;
    this._buck = { a: 0, v: 0, z: 0, vz: 0, rattle: 0 };
    this._burstT = -1;
    this._t = 0;
    this._pose();
  }

  /** Ignored once it has burst: it stays thrown wide. */
  setOpen(k) {
    if (typeof k !== 'number' || Number.isNaN(k) || this.burstOpen) return;
    this.open = clamp(k);
    this._burstT = -1;
    this._pose();
  }

  setBolt(which, k) {
    if (!(which in this.bolts) || typeof k !== 'number' || Number.isNaN(k)) return;
    this.bolts[which] = clamp(k);
    this._pose();
  }

  leak(k) {
    if (typeof k !== 'number' || Number.isNaN(k)) return;
    this.leakLevel = clamp(k);
    this.water.setLeak(this.burstOpen ? 0 : this.leakLevel);
  }

  buck(strength = 1) {
    if (typeof strength !== 'number' || Number.isNaN(strength)) strength = 1;
    const s = clamp(strength, 0, 3);
    if (this.burstOpen) return;
    const bolted = (this.bolts.top + this.bolts.bottom) / 2;
    const b = this._buck;
    // it jumps outward in its frame: far less when bolted
    b.v += s * (2.2 - 1.6 * bolted);
    b.vz += s * 0.45;
    b.rattle = Math.min(1, b.rattle + 0.6 * s);
    this.bucking = Math.min(1, this.bucking + 0.7 * s);
    this.water.squirt(Math.round(60 * s), 1 + 0.6 * s);
  }

  burst() {
    if (this.burstOpen) return;
    this.burstOpen = true;
    this._burstT = 0;
    this.water.setLeak(0);
    this.water.rush();
    this._sync();
  }

  _sync() {
    if (this.box) this.box.enabled = this.open < 0.85 && !this.burstOpen;
  }

  _pose() {
    const b = this._buck;
    let a = this.open * Math.PI;
    if (this._burstT >= 0) {
      // thrown wide: fast, a slam against the wall and a bounce back
      const t = this._burstT;
      const k = t < 0.35 ? Math.sin(((t / 0.35) * Math.PI) / 2) : 1 - 0.08 * Math.exp(-(t - 0.35) * 5) * Math.sin((t - 0.35) * 18);
      a = Math.min(1, k) * Math.PI * 0.985;
      if (t > 0.35) this.open = 1;
    }
    a += Math.max(0, b.a);
    this.angle = a;
    // negative y rotation swings the free edge out over the deck
    this.pivot.rotation.y = -a;
    this.leaf.position.z = Math.max(0, b.z);
    // bolts: drawn back on the leaf, or shot home past its edge into the keepers; rattling when it bucks
    const m = new THREE.Matrix4();
    let i = 0;
    for (const which of ['top', 'bottom']) {
      const torn = this.burstOpen;
      const k = torn ? 0 : this.bolts[which];
      const jitter = b.rattle * 0.006 * Math.sin(this._t * 90 + i * 2);
      m.makeTranslation(W - 0.23 + k * BOLT_TRAVEL + jitter, BOLT_Y[which] + jitter * 0.5, 0.045);
      if (torn) m.multiply(new THREE.Matrix4().makeRotationZ(i ? 0.5 : -0.35));
      this.boltMesh.setMatrixAt(i++, m);
    }
    this.boltMesh.instanceMatrix.needsUpdate = true;
    this._sync();
  }

  update(dt) {
    if (!(dt > 0)) return;
    this._t += dt;
    const b = this._buck;
    const h = Math.min(dt, 0.05);
    // the jump: a stiff spring back into the frame (the hero's weight against it is the level's business)
    b.v += (-140 * b.a - 9 * b.v) * h;
    b.a += b.v * h;
    if (b.a < 0) {
      b.a = 0;
      b.v = Math.abs(b.v) * 0.2;
    }
    b.vz += (-200 * b.z - 14 * b.vz) * h;
    b.z += b.vz * h;
    b.rattle *= Math.exp(-dt * 5);
    this.bucking *= Math.exp(-dt * 3);
    if (this._burstT >= 0) this._burstT += dt;
    this._pose();
  }

  dispose() {
    this.pivot.removeFromParent();
    this._boltGeo.dispose();
  }
}

function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  const pa = a.toNonIndexed();
  const pb = b.toNonIndexed();
  for (const name of ['position', 'normal', 'uv']) {
    const A = pa.attributes[name];
    const B = pb.attributes[name];
    const arr = new Float32Array(A.array.length + B.array.length);
    arr.set(A.array, 0);
    arr.set(B.array, A.array.length);
    g.setAttribute(name, new THREE.BufferAttribute(arr, A.itemSize));
  }
  for (const x of [a, b, pa, pb]) x.dispose();
  return g;
}
