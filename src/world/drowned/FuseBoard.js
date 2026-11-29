// FuseBoard - the fuse board on the port wall of the dry end (Part 5): a painted steel cabinet (carcass in shell.js),
// its door thrown back flat against the wall, twelve lever switches in two rows of six on a black panel, each over an
// engraved label (FUSE_LABELS in paint.js), and the water-stained card pinned beside them (CARD_TEXT).
// A pulled switch is thrown DOWN with a snap and a small spark; reset throws it back up.
//
//   new FuseBoard(parent, batch, { spark })     batch: the set's static GeoBatch (labels, bases, the card go in it);
//                                                spark(x, y, z, n): the sparks (Cable.spark)
//   switches: [{ id, label, anchor, pulled }]   anchor: Object3D at the handle (it follows the lever)
//   pull(id) -> boolean, reset(id) -> boolean   true if it changed; unknown ids / NaN do nothing
//   card: { text }, need: [3, 7, 11]
//   levers (InstancedMesh), door (Mesh), update(dt), dispose()

import * as THREE from 'three';
import { FUSE } from './layout.js';
import { FUSE_LABELS, CARD_TEXT, fuseRect, datlasRect } from './paint.js';

const UP = 0.32; // radians: on (lever up, a little out from the panel)
const DOWN = Math.PI - 0.32; // off
const SNAP = 0.09; // seconds the throw takes

export const SWITCH_POS = (id) => {
  const i = id - 1;
  const col = i % 6;
  const row = Math.floor(i / 6);
  return { x: FUSE.x + (col - 2.5) * 0.168, y: FUSE.y + (row === 0 ? 0.18 : -0.17), labelY: FUSE.y + (row === 0 ? 0.065 : -0.285), z: FUSE.z + 0.06 };
};

function leverGeometry(red) {
  const arm = new THREE.CylinderGeometry(0.007, 0.009, 0.075, 8).translate(0, 0.0375, 0);
  const knob = new THREE.SphereGeometry(0.017, 12, 8).scale(1, 1.3, 1).translate(0, 0.085, 0);
  const pivot = new THREE.CylinderGeometry(0.012, 0.012, 0.05, 10).rotateZ(Math.PI / 2);
  const parts = [
    [arm, [0.75, 0.75, 0.72]],
    [knob, red ? [0.55, 0.04, 0.03] : [0.02, 0.02, 0.02]],
    [pivot, [0.55, 0.55, 0.52]],
  ];
  const pos = [];
  const nrm = [];
  const col = [];
  const idx = [];
  let off = 0;
  for (const [g, c] of parts) {
    pos.push(...g.attributes.position.array);
    nrm.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(...c);
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    off += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _x = new THREE.Vector3(1, 0, 0);

export class FuseBoard {
  constructor(parent, b, opts = {}) {
    this.sparkFn = opts.spark || null;
    this.need = [3, 7, 11];
    this.card = { text: CARD_TEXT };
    this.group = new THREE.Group();
    this.group.name = 'FuseBoard';
    parent.add(this.group);
    // static: switch bases (porcelain), labels, the card, the panel's frame
    for (let id = 1; id <= 12; id++) {
      const p = SWITCH_POS(id);
      b.box('paint', p.x - 0.032, p.y - 0.05, FUSE.z + 0.01, p.x + 0.032, p.y + 0.05, p.z - 0.005, { uv: 0.2, tint: 0xe8e2d0 });
      b.box('paint', p.x - 0.018, p.y - 0.04, p.z - 0.005, p.x + 0.018, p.y + 0.04, p.z, { uv: 0.2, tint: 0x2a2a28 });
      b.quad('atlas', '+z', p.x, p.labelY, FUSE.z + 0.016, 0.15, 0.052, { rect: fuseRect(id) });
    }
    b.quad('atlas', '+z', FUSE.x + FUSE.w / 2 + 0.13, FUSE.y + 0.02, FUSE.z + 0.004, 0.2, 0.15, { rect: datlasRect('card'), spin: -0.05 });
    // levers (one instanced mesh); the one that must not be pulled has a red knob (its own small mesh would cost a
    // draw: the colour goes in per instance instead)
    this.material = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x9a9a90, shininess: 70 });
    this.material.name = 'drowned:levers';
    this.levers = new THREE.InstancedMesh(leverGeometry(false), this.material, 12);
    this.levers.name = 'FuseBoard:levers';
    this.levers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(36).fill(1), 3);
    this.levers.setColorAt(11, new THREE.Color(1, 0.35, 0.3));
    this.group.add(this.levers);
    // the door, thrown back flat against the wall to the aft side of the cabinet
    this.doorMaterial = new THREE.MeshPhongMaterial({ color: 0x4a5a4e, specular: 0x2a2a28, shininess: 30 });
    this.doorMaterial.name = 'drowned:fuseDoor';
    const dg = new THREE.BoxGeometry(FUSE.w, FUSE.h, 0.025).translate(-FUSE.w / 2, 0, 0);
    this.door = new THREE.Mesh(dg, this.doorMaterial);
    this.door.name = 'FuseBoard:door';
    this.door.position.set(FUSE.x - FUSE.w / 2, FUSE.y, FUSE.z + FUSE.d + 0.012);
    this.door.rotation.y = 0.12;
    this.group.add(this.door);

    this.switches = [];
    for (let id = 1; id <= 12; id++) {
      const p = SWITCH_POS(id);
      const anchor = new THREE.Object3D();
      anchor.name = `anchor:fuse${id}`;
      this.group.add(anchor);
      this.switches.push({ id, label: FUSE_LABELS[id], anchor, pulled: false, angle: UP, from: UP, t: 1, pos: p });
    }
    for (const s of this.switches) this._pose(s);
    this.levers.instanceMatrix.needsUpdate = true;
  }

  _get(id) {
    if (typeof id !== 'number' || !Number.isInteger(id)) return null;
    return this.switches[id - 1] || null;
  }

  _throw(s, down) {
    if (s.pulled === down) return false;
    s.pulled = down;
    s.from = s.angle;
    s.t = 0;
    return true;
  }

  pull(id) {
    const s = this._get(id);
    return s ? this._throw(s, true) : false;
  }

  reset(id) {
    const s = this._get(id);
    return s ? this._throw(s, false) : false;
  }

  _pose(s) {
    const p = s.pos;
    _p.set(p.x, p.y, p.z);
    _q.setFromAxisAngle(_x, s.angle);
    _m.compose(_p, _q, _s);
    this.levers.setMatrixAt(s.id - 1, _m);
    // the handle: 0.085 up the lever
    s.anchor.position.set(p.x, p.y + Math.cos(s.angle) * 0.085, p.z + Math.sin(s.angle) * 0.085);
  }

  update(dt) {
    if (!(dt > 0)) return;
    let any = false;
    for (const s of this.switches) {
      if (s.t >= 1) continue;
      s.t = Math.min(1, s.t + dt / SNAP);
      const k = s.t * s.t; // it gives, then snaps over
      s.angle = s.from + ((s.pulled ? DOWN : UP) - s.from) * k;
      this._pose(s);
      any = true;
      if (s.t >= 1 && this.sparkFn) this.sparkFn(s.pos.x, s.pos.y, s.pos.z + 0.03, s.pulled ? 10 : 5);
    }
    if (any) this.levers.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.levers.geometry.dispose();
    this.material.dispose();
    this.door.geometry.dispose();
    this.doorMaterial.dispose();
    this.levers.dispose?.();
  }
}
