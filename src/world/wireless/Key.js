// MorseKey - the lever of the operating key on the desk (Part 6). The base, trunnion posts, contact and terminals are
// static (build/props.js); this is the brass lever with its black knob, pivoting about Z at the trunnions.
//
//   new MorseKey(mats, parent)
//   setDown(k)          0 up .. 1 pressed hard; NaN ignored, clamped. Poses at once (the knob travels 8 mm)
//   down                the k last set
//   pressed             down > 0.5 (what makes the contacts spark while the set has power)
//   spot: {x, y, z}     the knob at rest, room-local (KEY.x, KEY.y, KEY.z)
//   contact: {x, y, z}  where the contacts meet (sparks are drawn there by WirelessSet)
//   lever: Object3D     rotates about Z;  knob: Object3D at the knob's centre (moves with the lever)
//   knobPosition(out)   where the knob is now, room-local
//   dispose()

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { KEY } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export class MorseKey {
  constructor(mats, parent) {
    const K = KEY;
    this.down = 0;
    this.spot = { x: K.x, y: K.y, z: K.z };
    this.maxAngle = Math.asin(K.travel / K.arm);
    this.lever = new THREE.Group();
    this.lever.name = 'MorseKey:lever';
    this.lever.position.set(K.pivotX, K.pivotY, K.z);
    parent.add(this.lever);

    // the lever in the pivot's frame: a flat brass bar from the trunnion down to the knob, the knob's stem and cap
    const dy = K.y - K.pivotY; // the knob's centre, below the pivot
    const knobTop = dy + K.knobH / 2;
    const barEnd = [-K.arm, knobTop + 0.004];
    const b = new GeoBatch();
    const len = Math.hypot(barEnd[0], barEnd[1]);
    const ang = Math.atan2(barEnd[1], barEnd[0]);
    b.geo('metal', new THREE.BoxGeometry(len, 0.006, 0.012), { at: [barEnd[0] / 2, barEnd[1] / 2, 0], rot: [0, 0, ang], tint: 0xd0a850 });
    // the tail past the pivot (the spring end) and the trunnion collar
    b.geo('metal', new THREE.BoxGeometry(0.06, 0.006, 0.012), { at: [0.03, 0.001, 0], tint: 0xd0a850 });
    b.cyl('metal', 0.007, [0, 0, -0.013], [0, 0, 0.013], { seg: 10, tint: 0xc09840 });
    b.cyl('metal', 0.006, [0.045, 0.004, 0], [0.045, 0.018, 0], { seg: 8, tint: 0xb89040 }); // the spring
    // the contact point under the bar
    const cx = K.contactX - K.pivotX;
    b.cyl('metal', 0.003, [cx, -0.009, 0], [cx, -0.003 + (cx / -K.arm) * barEnd[1], 0], { seg: 6, tint: 0xe0e0d8 });
    // the stem and the knob: a black bakelite mushroom
    b.cyl('metal', 0.004, [-K.arm, knobTop, 0], [-K.arm, barEnd[1] + 0.002, 0], { seg: 6, tint: 0xd0a850 });
    b.lathe('metal', [[0.004, -K.knobH / 2], [K.knobR * 0.8, -K.knobH / 2], [K.knobR, -K.knobH / 4], [K.knobR, K.knobH * 0.15], [K.knobR * 0.7, K.knobH / 2], [0.001, K.knobH / 2 + 0.001]], { at: [-K.arm, dy, 0], seg: 16, tint: 0x141210 });
    this.meshes = b.build(() => mats.set.metal, this.lever, 'morseKey');
    for (const m of this.meshes) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    this.knob = new THREE.Object3D();
    this.knob.name = 'MorseKey:knob';
    this.knob.position.set(-K.arm, dy, 0);
    this.lever.add(this.knob);
    this.contact = { x: K.contactX, y: K.pivotY - 0.011, z: K.z };
  }

  get pressed() {
    return this.down > 0.5;
  }

  setDown(k) {
    if (!finite(k)) return;
    this.down = clamp(k);
    this.lever.rotation.z = this.maxAngle * this.down;
  }

  knobPosition(out = new THREE.Vector3()) {
    const a = this.lever.rotation.z;
    const x = -KEY.arm;
    const y = KEY.y - KEY.pivotY;
    out.set(KEY.pivotX + x * Math.cos(a) - y * Math.sin(a), KEY.pivotY + x * Math.sin(a) + y * Math.cos(a), KEY.z);
    return out;
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this.lever.removeFromParent();
  }
}
