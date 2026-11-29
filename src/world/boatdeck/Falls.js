// Falls - the boat falls (the tackles from the davit heads): every rope that moves, drawn as two instanced meshes
// (rope parts, lower blocks): two draw calls for all of them.
//
// The six empty pairs' falls were run out to the sea when their boats went: each hangs from its head block 12 m
// down the ship's side with its lower block on the end, swinging slowly (a pendulum on its own phase, hanging along
// the WORLD's down, so as the ship lists and trims they hang away from the side). The last boat's two falls run from
// their head blocks to the lifting hooks in the boat (BoatDeck tells them where the hooks are each frame); cast off,
// they swing free like the others.

import * as THREE from 'three';
import { headBlock } from './build/davits.js';

const ROPE_R = 0.014;
const EMPTY_LEN = 12.5;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _side = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Falls {
  /** heads: x of each empty davit; boatHeads: x of the last boat's two davits. */
  constructor(parent, mats, emptyXs, boatXs, rng) {
    this.group = new THREE.Group();
    this.group.name = 'falls';
    parent.add(this.group);
    const nRope = emptyXs.length * 2 + boatXs.length * 3;
    const nBlock = emptyXs.length + boatXs.length;
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    cyl.translate(0, 0.5, 0);
    this.ropes = new THREE.InstancedMesh(cyl, mats.set.rope, nRope);
    this.ropes.name = 'falls:ropes';
    this.ropes.frustumCulled = false;
    const blk = new THREE.BoxGeometry(0.11, 0.3, 0.2);
    this.blocks = new THREE.InstancedMesh(blk, mats.set.wood, nBlock);
    this.blocks.name = 'falls:blocks';
    this.blocks.frustumCulled = false;
    // the instanced meshes are not vertex-coloured: give them colours of their own
    this.ropes.material = mats.track(new THREE.MeshLambertMaterial({ map: mats.tex.rope, color: 0xb0a080 }));
    this.blocks.material = mats.track(new THREE.MeshLambertMaterial({ map: mats.tex.wood, color: 0x8a6a48 }));
    this.group.add(this.ropes, this.blocks);
    this.empty = emptyXs.map((x) => ({
      head: new THREE.Vector3(...headBlock(x)),
      phase: rng.range(0, Math.PI * 2),
      amp: rng.range(0.025, 0.07),
      ampZ: rng.range(0.02, 0.05),
      len: EMPTY_LEN + rng.range(-1.5, 1.0),
    }));
    this.boat = boatXs.map((x) => ({
      head: new THREE.Vector3(...headBlock(x)),
      hook: new THREE.Vector3(x, 0.3, 3.55),
      free: false,
      phase: rng.range(0, Math.PI * 2),
      swing: 0,
    }));
    this.down = new THREE.Vector3(0, -1, 0); // the world's down in deck-local terms (BoatDeck keeps it)
    this._t = 0;
    this.pose(0);
  }

  _rope(i, a, b, r = ROPE_R) {
    _d.subVectors(b, a);
    const len = _d.length() || 1e-4;
    _q.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
    _m.compose(a, _q, _s.set(r, len, r));
    this.ropes.setMatrixAt(i, _m);
  }

  _block(i, p, dir) {
    _q.setFromUnitVectors(UP, _d.copy(dir).negate().normalize());
    _m.compose(p, _q, _s.set(1, 1, 1));
    this.blocks.setMatrixAt(i, _m);
  }

  /** Set where the last boat's lifting hook of fall `i` (0 aft, 1 forward) is, deck-local. */
  setHook(i, v) {
    this.boat[i].hook.copy(v);
  }

  /** The boat's falls are cast off: they swing free from where they were. */
  castOff() {
    for (const f of this.boat) {
      f.free = true;
      f.swing = 0.25;
    }
  }

  pose(t) {
    let r = 0;
    let k = 0;
    const down = this.down;
    _side.set(0, 0, 1);
    for (const f of this.empty) {
      const ax = Math.sin(t * (2 * Math.PI) / 7.2 + f.phase) * f.amp;
      const az = Math.sin(t * (2 * Math.PI) / 8.3 + f.phase * 1.7) * f.ampZ;
      _a.copy(f.head);
      _b.set(down.x + ax, down.y, down.z + az).normalize().multiplyScalar(f.len).add(_a);
      // two parts of the tackle, a hand apart
      this._rope(r++, _a.clone().setX(_a.x - 0.03), _b.clone().setX(_b.x - 0.03));
      this._rope(r++, _a.clone().setX(_a.x + 0.03), _b.clone().setX(_b.x + 0.03));
      this._block(k++, _b, _d.subVectors(_b, _a));
    }
    for (const f of this.boat) {
      _a.copy(f.head);
      if (f.free) {
        const sw = f.swing * Math.sin(t * 1.4 + f.phase);
        _b.set(down.x + sw * 0.3, down.y, down.z + sw).normalize().multiplyScalar(3.2).add(_a);
      } else {
        _b.copy(f.hook).addScaledVector(down, -0.24);
      }
      for (const dx of [-0.045, 0, 0.045]) this._rope(r++, _a.clone().setX(_a.x + dx), _b.clone().setX(_b.x + dx * 0.6));
      this._block(k++, _b, _d.subVectors(_b, _a));
    }
    this.ropes.instanceMatrix.needsUpdate = true;
    this.blocks.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    this._t += dt;
    for (const f of this.boat) if (f.free) f.swing *= Math.exp(-dt * 0.15);
    this.pose(this._t);
  }

  dispose() {
    this.group.removeFromParent();
    this.ropes.geometry.dispose();
    this.blocks.geometry.dispose();
    this.ropes.dispose();
    this.blocks.dispose();
  }
}
