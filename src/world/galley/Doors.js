// The two doors of the Part 5 set that move.
//
// FireDoor - the bulkhead's steel door. Hinged on the port jamb (bow face) on two swing arms, so that open it lies
// flat against the port wall on the bow side (held by the hook there) and shut it closes the doorway from the bow
// side. Steel plate with a stiffened edge, clips (dogs) and a small wired-glass port. Shut, the fire's light shows
// round its edges and through the port.
//   new FireDoor(parent, mats, collision)
//   setOpen(k)        1 open flat against the port wall .. 0 shut in the doorway; poses at once (NaN ignored, clamped)
//   open              number            pivot (Group), box ('fireDoor' collider, on while open < 0.15),
//                                       openBox ('fireDoorLeaf', the leaf against the wall, on while open > 0.85)
//   setGlow(k)        how bright the fire behind it is (0..~1.5); update(dt, time); dispose()
//
// WirelessDoor - the mahogany door in the bow wall with the brass WIRELESS plate, hinged on its port side, opening
// into the wireless room (away from the passage).
//   new WirelessDoor(parent, mats, collision)
//   setOpen(k)        0 shut .. 1 swung 100 degrees into the room; poses at once; open; box ('wireless', on while
//                     open < 0.85); pivot; dispose()

import * as THREE from 'three';
import { clamp, smoothstep } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { gatlasRect } from './paint.js';
import { HINGE } from './build/bulkhead.js';
import { BH, PORT, WDOOR } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const LEAF_W = BH.hz * 2 + 0.11; // overlaps the frame
const LEAF_H = BH.h + 0.08;
const LEAF_T = 0.045;
const PIVOT_OPEN_Z = PORT + 0.055;

export class FireDoor {
  constructor(parent, mats, collision) {
    this.open = 1;
    this.glow = 1;
    this.group = new THREE.Group();
    this.group.name = 'FireDoor';
    parent.add(this.group);
    this.pivot = new THREE.Group();
    this.pivot.name = 'FireDoor:pivot';
    this.group.add(this.pivot);
    // the leaf in its own frame: hinge line on the origin's y axis, the leaf along +z, its bow face at +x
    const b = new GeoBatch();
    const st = { tint: 0xc4b898 };
    b.box('steel', -0.003, 0, 0, LEAF_T, LEAF_H, LEAF_W, { uv: 1.0, ...st, sz: 3 });
    // a stiffened rim and a cross stiffener on the bow face
    for (const [z0, z1] of [[0, 0.06], [LEAF_W - 0.06, LEAF_W]]) b.box('steel', LEAF_T, 0, z0, LEAF_T + 0.025, LEAF_H, z1, { uv: 0.5, tint: 0xb0a488 });
    b.box('steel', LEAF_T, LEAF_H - 0.06, 0.06, LEAF_T + 0.025, LEAF_H, LEAF_W - 0.06, { uv: 0.5, tint: 0xb0a488 });
    b.box('steel', LEAF_T, 0, 0.06, LEAF_T + 0.025, 0.06, LEAF_W - 0.06, { uv: 0.5, tint: 0xb0a488 });
    b.box('steel', LEAF_T, 0.95, 0.06, LEAF_T + 0.02, 1.01, LEAF_W - 0.06, { uv: 0.5, tint: 0xb0a488 });
    // the leaf's hinge knuckles, the clips (dogs) on the free edge, a pull handle
    for (const y of [0.2, 0.9, 1.6]) b.cyl('paint', 0.024, [0, y, -0.0], [0, y + 0.12, 0], { seg: 8, tint: 0x7a7060 });
    for (const y of [0.5, 1.5]) {
      b.cyl('paint', 0.012, [LEAF_T + 0.01, y, LEAF_W - 0.09], [LEAF_T + 0.09, y, LEAF_W - 0.09], { seg: 6, tint: 0x4a4440 });
      b.box('paint', LEAF_T + 0.07, y - 0.012, LEAF_W - 0.22, LEAF_T + 0.095, y + 0.012, LEAF_W - 0.06, { tint: 0x4a4440 });
    }
    b.cyl('paint', 0.012, [LEAF_T + 0.06, 0.9, LEAF_W - 0.3], [LEAF_T + 0.06, 1.2, LEAF_W - 0.3], { seg: 6, tint: 0x3a3634 });
    for (const y of [0.9, 1.2]) b.cyl('paint', 0.01, [LEAF_T, y, LEAF_W - 0.3], [LEAF_T + 0.06, y, LEAF_W - 0.3], { seg: 5, tint: 0x3a3634 });
    // the port's ring on both faces
    const pz = LEAF_W / 2;
    const py = 1.55;
    for (const x of [-0.006, LEAF_T + 0.004]) b.geo('paint', new THREE.TorusGeometry(0.105, 0.014, 6, 18).rotateY(Math.PI / 2), { at: [x, py, pz], tint: 0x5a5448 });
    b.quad('atlas', '-x', -0.004, py, pz, 0.19, 0.19, { rect: gatlasRect('steelPort', 2) });
    this._meshes = b.build((k) => mats.set[k], this.pivot, 'fireDoor');
    for (const m of this._meshes) m.castShadow = true;
    // the port glowing with the fire behind it (bow face), and the light round the shut leaf's edges (fixed)
    this.glowMat = mats.track(new THREE.MeshBasicMaterial({ map: mats.tex.atlas, color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 'add');
    this.glowMat.name = 'galley:fireDoorGlow';
    const gp = new GeoBatch();
    gp.quad('glow', '+x', LEAF_T + 0.006, py, pz, 0.19, 0.19, { rect: gatlasRect('wired', 2) });
    this._portMeshes = gp.build(() => this.glowMat, this.pivot, 'fireDoorPort');
    const ge = new GeoBatch();
    const x = BH.x1 + 0.004;
    const R = gatlasRect('white', 4);
    ge.quad('glow', '+x', x, BH.h + 0.012, 0, BH.hz * 2 + 0.04, 0.018, { rect: R, tint: 0xff9040 });
    ge.quad('glow', '+x', x, BH.h / 2, BH.hz + 0.012, 0.018, BH.h, { rect: R, tint: 0xff8030 });
    ge.quad('glow', '+x', x, 0.012, 0, BH.hz * 2, 0.022, { rect: R, tint: 0xffa050 });
    this._edgeMeshes = ge.build(() => this.glowMat, this.group, 'fireDoorEdges');
    for (const m of [...this._portMeshes, ...this._edgeMeshes]) m.renderOrder = 8;
    // the swing arms between the jamb and the leaf's hinge
    const ab = new GeoBatch();
    for (const y of [0.32, 1.72]) ab.box('paint', -0.5, y - 0.02, -0.012, 0.5, y + 0.02, 0.012, { tint: 0x6a6258 });
    this.arms = ab.build((k) => mats.set[k], this.group, 'fireDoorArms')[0];
    // colliders
    this.box = collision.addBox({ min: [BH.x1, 0, -BH.hz - 0.05], max: [BH.x1 + 0.09, 2.4, BH.hz + 0.05], tag: 'fireDoor' });
    this.openBox = collision.addBox({ min: [BH.x1, 0, PORT], max: [BH.x1 + LEAF_W + 0.1, 2.4, PORT + 0.1], tag: 'fireDoorLeaf' });
    this.setOpen(1);
  }

  setOpen(k) {
    if (!finite(k)) return;
    this.open = clamp(k);
    const a = this.open * (Math.PI / 2);
    // the hinge slides out on its arms toward the wall as the leaf comes round
    const slide = smoothstep(0.3, 1, this.open);
    const px = HINGE.x + 0.01 * slide;
    const pz = HINGE.z + (PIVOT_OPEN_Z + LEAF_T - HINGE.z) * slide;
    this.pivot.position.set(px, 0, pz);
    this.pivot.rotation.y = a;
    const dz = pz - HINGE.z;
    const len = Math.max(0.001, Math.hypot(px - HINGE.x, dz));
    this.arms.position.set((HINGE.x + px) / 2, 0, (HINGE.z + pz) / 2);
    this.arms.scale.set(len, 1, 1);
    this.arms.rotation.y = Math.atan2(-dz, px - HINGE.x);
    this.arms.visible = len > 0.02;
    this.box.enabled = this.open < 0.15;
    this.openBox.enabled = this.open > 0.85;
    this._applyGlow();
  }

  setGlow(k) {
    if (!finite(k)) return;
    this.glow = Math.max(0, k);
    this._applyGlow();
  }

  _applyGlow() {
    const shut = 1 - smoothstep(0.0, 0.12, this.open);
    const g = this.glow * shut;
    this.glowMat.color.setRGB(g * 2.2, g * 1.4, g * 0.9);
  }

  dispose() {
    for (const m of [...this._meshes, ...this._portMeshes, ...this._edgeMeshes, this.arms]) m.geometry.dispose();
    this.group.removeFromParent();
  }
}

export class WirelessDoor {
  constructor(parent, mats, collision) {
    this.open = 0;
    this.pivot = new THREE.Group();
    this.pivot.name = 'WirelessDoor';
    const hz = WDOOR.w / 2;
    this.pivot.position.set(WDOOR.x - 0.01, 0, WDOOR.z - hz);
    parent.add(this.pivot);
    const b = new GeoBatch();
    const w = WDOOR.w - 0.01;
    const h = WDOOR.h - 0.01;
    // the leaf along +z from the hinge, its passage face at -x
    b.box('wood', 0, 0.005, 0.005, 0.045, h, w, { uv: 0.5, rot: true, tint: 0x6a3a24, skip: 'nx' });
    b.quad('atlas', '-x', -0.001, h / 2, w / 2, w - 0.01, h - 0.01, { rect: gatlasRect('doorPanel', 2) });
    b.quad('atlas', '-x', -0.004, 1.5, w / 2, 0.3, 0.075, { rect: gatlasRect('wireless', 2) });
    b.geo('brass', new THREE.SphereGeometry(0.03, 8, 6), { at: [-0.055, 1.0, w - 0.09], tint: 0xd8b060 });
    b.cyl('brass', 0.01, [-0.055, 1.0, w - 0.09], [0, 1.0, w - 0.09], { seg: 6, tint: 0xd8b060 });
    b.box('brass', -0.004, 0.95, w - 0.13, 0, 1.12, w - 0.05, { tint: 0xc8a050 });
    this._meshes = b.build((k) => mats.set[k], this.pivot, 'wirelessDoor');
    for (const m of this._meshes) m.castShadow = true;
    this.box = collision.addBox({ min: [WDOOR.x - 0.04, 0, WDOOR.z - hz], max: [WDOOR.x + 0.12, 2.4, WDOOR.z + hz], tag: 'wireless' });
    this.setOpen(0);
  }

  setOpen(k) {
    if (!finite(k)) return;
    this.open = clamp(k);
    this.pivot.rotation.y = -this.open * ((100 * Math.PI) / 180) * -1;
    this.box.enabled = this.open < 0.85;
  }

  dispose() {
    for (const m of this._meshes) m.geometry.dispose();
    this.pivot.removeFromParent();
  }
}
