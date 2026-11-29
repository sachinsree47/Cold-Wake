// =====================================================================================================
// Torch - Tom's small electric torch: a brass tube with a bullseye lens, the cone of light it throws (a
// shadow-casting spot light) and the little it throws back on whoever holds it. In chapters 2 to 4 it is the only light in
// the dark places, so everything the sets build must respond to scene lights.
//
// All positions are ROOM-LOCAL: add `group` to the room root.
//
// CONTRACT
//   new Torch({ shadows = true, intensity = 46, reach = 13 })
//   group: THREE.Group                the torch body, the light and its target, the spill light
//   light: THREE.SpotLight            intensity: its strength at full (may be changed)
//   spill: THREE.PointLight           spillIntensity: its strength at full
//   on: number                        0 (dark) .. 1, eased
//   setOn(k, now = false)
//   place(position, aim)              put the lens at `position` (room-local) shining toward the room-local point `aim`
//   carry(humanoid, room, aim = null) hold it in the figure's right hand: lens at the hand, shining where the figure
//                                     faces (a little down), or toward the room-local point `aim`; the turn is eased
//   update(dt, time)                  easing, the bulb's small unsteadiness
//   dispose()
// =====================================================================================================

import * as THREE from 'three';
import { clamp, damp } from '../core/mathx.js';

const ANGLE = 0.44; // half angle of the cone (radians)
const _hand = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion();

export class Torch {
  constructor({ shadows = true, intensity = 46, reach = 13 } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'Torch';
    this.intensity = intensity;
    this.spillIntensity = 1.6;
    this.on = 0;
    this._to = 0;
    this._dir = new THREE.Vector3(1, -0.1, 0).normalize();
    this._fresh = true;

    // the body: local +Z is the way it shines
    this.body = new THREE.Group();
    this._geos = [];
    this._mats = [];
    const geo = (g) => (this._geos.push(g), g);
    const mat = (m) => (this._mats.push(m), m);
    const brass = mat(new THREE.MeshStandardMaterial({ color: 0x8a6a34, roughness: 0.45, metalness: 0.7 }));
    const tube = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.016, 0.016, 0.13, 10)), brass);
    tube.rotation.x = Math.PI / 2;
    tube.position.z = -0.05;
    const head = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.027, 0.018, 0.04, 12)), brass);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.03;
    this._lensMat = mat(new THREE.MeshBasicMaterial({ color: 0xfff2d0 }));
    const lens = new THREE.Mesh(geo(new THREE.CircleGeometry(0.024, 14)), this._lensMat);
    lens.position.z = 0.051;
    this.body.add(tube, head, lens);
    this.group.add(this.body);

    // the light
    const light = (this.light = new THREE.SpotLight(0xffe8c0, 0, reach, ANGLE, 0.55, 1.5));
    light.castShadow = !!shadows;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.12;
    light.shadow.camera.far = reach;
    light.shadow.bias = -0.0015;
    light.shadow.normalBias = 0.002; // (more than this and the lift gate's 1 cm straps throw no shadow)
    this.group.add(light, light.target);

    // what the lens and the brass throw back: a small soft light round the torch itself, so that whoever holds it
    // (and whoever stands beside them) is seen. No shadow.
    this.spill = new THREE.PointLight(0xffd9a8, 0, 2.8, 1.4);
    this.group.add(this.spill);
  }

  setOn(k, now = false) {
    this._to = clamp(k);
    if (now) this.on = this._to;
  }

  place(position, aim) {
    _dir.copy(aim).sub(position);
    if (_dir.lengthSq() < 1e-8) _dir.set(1, 0, 0);
    _dir.normalize();
    this._dir.copy(_dir);
    this._fresh = false;
    this._pose(position);
  }

  carry(humanoid, room, aim = null, dt = 0) {
    humanoid.getBonePosition('handR', _hand);
    room.worldToLocal(_hand);
    if (aim) _dir.copy(aim).sub(_hand);
    else {
      const ry = humanoid.group.rotation.y;
      _dir.set(Math.sin(ry), -0.16, Math.cos(ry));
    }
    if (_dir.lengthSq() < 1e-8) _dir.set(1, 0, 0);
    _dir.normalize();
    if (this._fresh || !(dt > 0)) this._dir.copy(_dir);
    else this._dir.lerp(_dir, 1 - Math.exp(-7 * dt)).normalize();
    this._fresh = false;
    // the lens is a hand's length ahead of the grip
    _hand.addScaledVector(this._dir, 0.07);
    this._pose(_hand);
  }

  update(dt, time = 0) {
    if (dt > 0) this.on = Math.abs(this.on - this._to) < 0.005 ? this._to : damp(this.on, this._to, 9, dt);
    // a 1913 dry cell: never quite steady
    const k = this.on * (0.93 + 0.05 * Math.sin(time * 23) + 0.03 * Math.sin(time * 7.3 + 1));
    this.light.intensity = this.intensity * k;
    this.spill.intensity = this.spillIntensity * k;
    this._lensMat.color.setScalar(0.12 + 0.88 * k);
  }

  dispose() {
    this.group.removeFromParent();
    for (const g of this._geos) g.dispose();
    for (const m of this._mats) m.dispose();
    this.light.dispose();
    this.spill.dispose();
  }

  _pose(position) {
    this.body.position.copy(position);
    this.body.quaternion.copy(_q.setFromUnitVectors(_z, this._dir));
    // keep the body from rolling about its own axis as it turns
    this.light.position.copy(position);
    _aim.copy(position).addScaledVector(this._dir, 4);
    this.light.target.position.copy(_aim);
    // (a little behind and above the lens: on the holder, not on what the beam is pointed at)
    this.spill.position.copy(position).addScaledVector(this._dir, -0.18);
    this.spill.position.y += 0.22;
  }
}
