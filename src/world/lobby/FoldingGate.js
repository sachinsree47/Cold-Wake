// FoldingGate - a period collapsible lattice gate (the lift's landing gate and the car's own gate): vertical channel
// bars joined by tiers of crossed diagonal straps. Folding it slides the bars together toward its stack side, and
// the straps steepen into a tight concertina. One InstancedMesh (bars and straps are scaled unit boxes), so a gate
// is one draw call whatever its state, and casts real shadow bars in a torch beam.
//
//   new FoldingGate(material, opts)   opts: { width, height, bars = 9, tiers = 6, foldPitch = 0.026, tint, y0 = 0,
//                                      handleZ = -0.03 (the handle's side of the lattice) }
//   mesh: THREE.InstancedMesh          its frame: x from 0 (the stack side) to `width` (the leading edge, shut),
//                                      y from y0 up, the lattice centred on z = 0. Place / parent it yourself.
//   set(k)                             0 shut .. 1 folded against the stack (NaN ignored, clamped)
//   fold: number                       current k
//   leadX(): number                    x of the leading edge now
//   dispose()                          its geometry (the material is the owner's)

import * as THREE from 'three';
import { clamp, lerp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

export class FoldingGate {
  constructor(material, opts = {}) {
    this.width = opts.width ?? 1.2;
    this.height = opts.height ?? 2.0;
    this.bars = opts.bars ?? 9;
    this.tiers = opts.tiers ?? 6;
    this.foldPitch = opts.foldPitch ?? 0.026;
    this.y0 = opts.y0 ?? 0;
    this.handleZ = opts.handleZ ?? -0.03;
    this.fold = -1;
    // a unit box carrying the brass tint in its vertex colours (the shared vertex-coloured material needs them)
    const b = new GeoBatch();
    b.box('g', -0.5, -0.5, -0.5, 0.5, 0.5, 0.5, { uv: 'fit', tint: opts.tint ?? 0xd8aa58 });
    this.geometry = b.geometry('g');
    const count = this.bars + (this.bars - 1) * this.tiers * 2 + 1; // bars, straps, the leading edge's handle
    this.mesh = new THREE.InstancedMesh(this.geometry, material, count);
    this.mesh.name = opts.name || 'FoldingGate';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false; // its bounds change as it folds
    this.set(0);
  }

  leadX() {
    return (this.bars - 1) * this._pitch;
  }

  set(k) {
    if (!(typeof k === 'number' && Number.isFinite(k))) return;
    const v = clamp(k);
    if (v === this.fold) return;
    this.fold = v;
    const n = this.bars;
    const pitch = (this._pitch = lerp(this.width / (n - 1), this.foldPitch, v));
    const h = this.height;
    const y0 = this.y0;
    const th = h / this.tiers;
    let i = 0;
    const put = (x, y, z, sx, sy, sz, rz = 0) => {
      _q.setFromEuler(_e.set(0, 0, rz));
      _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
      this.mesh.setMatrixAt(i++, _m);
    };
    // the channel bars (the end ones heavier)
    for (let b = 0; b < n; b++) {
      const end = b === 0 || b === n - 1;
      put(b * pitch, y0 + h / 2, 0, end ? 0.03 : 0.016, h, end ? 0.03 : 0.022);
    }
    // the crossed straps, tier by tier in every bay, a hair in front of and behind the bars
    for (let b = 0; b < n - 1; b++) {
      const xa = b * pitch;
      const xb = xa + pitch;
      for (let t = 0; t < this.tiers; t++) {
        const ya = y0 + t * th;
        const yb = ya + th;
        const len = Math.hypot(pitch, th);
        const ang = Math.atan2(th, pitch);
        put((xa + xb) / 2, (ya + yb) / 2, 0.016, len, 0.011, 0.005, ang);
        put((xa + xb) / 2, (ya + yb) / 2, -0.016, len, 0.011, 0.005, -ang);
      }
    }
    // the handle on the leading edge, at hand height
    put((n - 1) * pitch + 0.02, y0 + Math.min(1.05, h * 0.5), this.handleZ, 0.025, 0.16, 0.025);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
