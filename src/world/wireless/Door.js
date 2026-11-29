// WirelessDoor - the door in the aft wall of the wireless room (Part 6): a varnished hardwood leaf hinged on its
// starboard edge at the passage face of the wall, swinging out into the passage. Brass lever handles both sides, a
// kick plate, the WIRELESS plate on its passage face.
//
//   new WirelessDoor(mats, parent, collider)
//   setOpen(k)      0 shut .. 1 swung right out (DOOR.openDeg); NaN ignored, clamped; poses at once
//   open            the k last set; the collider ('door') blocks while open < 0.85
//   leaf: Object3D  the pivot (rotation.y)
//   dispose()

import * as THREE from 'three';
import { clamp, DEG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { watlasRect } from './paint.js';
import { AFT, WT, DOOR } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export class WirelessDoor {
  constructor(mats, parent, collider) {
    this.open = 0;
    this._collider = collider;
    this.leaf = new THREE.Group();
    this.leaf.name = 'WirelessDoor:leaf';
    const hingeX = AFT - WT + 0.004;
    this.leaf.position.set(hingeX, 0, DOOR.z1 - 0.006);
    parent.add(this.leaf);
    // the leaf in the hinge's frame: x 0..thick (toward the room), z -w..0
    const t = DOOR.thick;
    const w = DOOR.w - 0.012;
    const h = DOOR.h - 0.012;
    const b = new GeoBatch();
    b.box('wood', 0, 0.006, -w, t, h, 0, { uv: [0.5, 0.5], rot: true, tint: 0x8a5a3e, grad: [0.7, 1] });
    // raised panels on both faces
    for (const [x0, x1] of [[t, t + 0.006], [-0.006, 0]]) { // prettier-ignore
      b.box('wood', x0, 0.25, -w + 0.1, x1, 0.95, -0.1, { uv: [0.5, 0.5], rot: true, tint: 0x9a6a4a });
      b.box('wood', x0, 1.1, -w + 0.1, x1, h - 0.15, -0.1, { uv: [0.5, 0.5], rot: true, tint: 0x9a6a4a });
    }
    const atlas = (n) => watlasRect(n);
    // kick plates (brass), lever handles, the hinges, the WIRELESS plate outside
    b.box('atlas', t, 0.01, -w + 0.02, t + 0.002, 0.2, -0.02, { uv: 'fit', rect: atlas('brass') });
    b.box('atlas', -0.002, 0.01, -w + 0.02, 0, 0.2, -0.02, { uv: 'fit', rect: atlas('brass') });
    const hz = -w + 0.07;
    for (const [x, dir] of [[t, 1], [0, -1]]) { // prettier-ignore
      b.box('atlas', x, 0.98, hz - 0.025, x + dir * 0.008, 1.16, hz + 0.025, { uv: 'fit', rect: atlas('brass') });
      b.cyl('atlas', 0.01, [x + dir * 0.008, 1.06, hz], [x + dir * 0.055, 1.06, hz], { seg: 8, rect: atlas('brass') });
      b.cyl('atlas', 0.01, [x + dir * 0.055, 1.06, hz], [x + dir * 0.055, 1.06, hz + 0.12], { seg: 8, rect: atlas('brass') });
    }
    for (const y of [0.25, 1.75]) b.cyl('atlas', 0.011, [-0.002, y - 0.06, 0.004], [-0.002, y + 0.06, 0.004], { seg: 8, rect: atlas('brass') });
    b.quad('atlas', '-x', -0.007, 1.5, -w / 2, 0.3, 0.075, { rect: atlas('doorPlate') });
    this.meshes = b.build((k) => mats.set[k], this.leaf, 'wirelessDoor');
    for (const m of this.meshes) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    this.setOpen(0);
  }

  setOpen(k) {
    if (!finite(k)) return;
    this.open = clamp(k);
    this.leaf.rotation.y = this.open * DOOR.openDeg * DEG;
    if (this._collider) this._collider.enabled = this.open < 0.85;
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this.leaf.removeFromParent();
  }
}
