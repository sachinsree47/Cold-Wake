// Parrot - a green Amazon parrot in a small domed brass cage (Part 3: the boy passes it up out of the lift car first).
// A prop with its own materials (stock Phong: it answers to scene lights).
//
//   new Parrot(opts?)        opts.shadows (default true), opts.seed
//   group: THREE.Group       origin = the ring on top of the cage: hang it from a hand. The cage swings from the ring
//                            like a pendulum as `group` is moved (it stays roughly plumb whatever the group's own
//                            rotation, and settles)
//   cage: THREE.Group        the swinging cage (child of group)
//   bird: THREE.Object3D     origin between its feet; it faces its +Z. A child of the cage until release()
//   flight: THREE.Object3D   the owner adds this to the scene (at the scene root, or anywhere: release() keeps the
//                            bird where it is in the world); after release() the bird is its child
//   setTalk(k)               0..1: the beak opens, the head bobs (NaN ignored, clamped)
//   flap(strength = 1)       a startled flurry in the cage: wings beating, a hop on the perch, the cage knocked
//   setDoorOpen(k)           0 shut .. 1 the cage door swung open
//   release()                the bird leaves the cage (from then on `bird` is a child of `flight`); released: boolean
//   flyTo(worldPoint, { speed = 5, perch = false }) -> Promise   flies there, flapping, on a slightly arcing path;
//                            resolves on arrival; with perch it lands and folds its wings (else it hovers there).
//                            Releases the bird first if need be. A new flyTo replaces the last (the old promise
//                            resolves at once)
//   update(dt, time)         a no-op for dt <= 0 or NaN
//   dispose()                every geometry and material it made

import * as THREE from 'three';
import { clamp, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const G = 9.8;
const L = 0.26; // pendulum length: ring to the cage's centre of mass
const R = 0.15; // cage radius
const WALL_TOP = -0.17;
const BASE = -0.43;
const PERCH_Y = -0.33;
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _e = new THREE.Euler();

export class Parrot {
  constructor(opts = {}) {
    this._rng = new RNG(opts.seed ?? 9011);
    const shadows = opts.shadows !== false;
    this._mats = [];
    this._geos = [];
    const phong = (name, extra = {}) => {
      const m = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, specular: 0x303030, shininess: 30, ...extra });
      m.name = `parrot:${name}`;
      this._mats.push(m);
      return m;
    };
    const mat = {
      brass: phong('brass', { specular: 0xc8a050, shininess: 80 }),
      feather: phong('feather', { specular: 0x405040, shininess: 22 }),
      horn: phong('horn', { specular: 0x806040, shininess: 50 }),
      eye: phong('eye', { specular: 0xffffff, shininess: 120 }),
      wood: phong('wood', { specular: 0x201810, shininess: 10 }),
    };
    const build = (b, parent, name) => {
      for (const m of b.build((k) => mat[k], parent, name)) {
        m.castShadow = shadows;
        m.receiveShadow = true;
        this._geos.push(m.geometry);
      }
    };

    this.group = new THREE.Group();
    this.group.name = 'Parrot';
    this.cage = new THREE.Group();
    this.cage.name = 'Parrot:cage';
    this.group.add(this.cage);
    this.flight = new THREE.Object3D();
    this.flight.name = 'Parrot:flight';

    // ---- the cage: ring, dome, wall of wires, hoops, base tray, the perch and the door
    const cb = new GeoBatch();
    const BR = 0xd8a850;
    cb.geo('brass', new THREE.TorusGeometry(0.028, 0.0045, 6, 16), { at: [0, 0, 0], tint: BR });
    cb.cyl('brass', 0.006, [0, -0.03, 0], [0, -0.05, 0], { tint: BR, seg: 6 });
    cb.geo('brass', new THREE.SphereGeometry(0.014, 8, 6), { at: [0, -0.05, 0], tint: BR });
    const N = 18;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const door = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.PI / 2) < 0.4; // the door's gap, at +Z
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      // the dome: a wire curving up from the wall's top to the finial
      let px = cx * R;
      let py = WALL_TOP;
      let pz = cz * R;
      for (let k = 1; k <= 5; k++) {
        const th = (k / 5) * (Math.PI / 2);
        const rr = R * Math.cos(th);
        const nx = cx * Math.max(rr, 0.01);
        const ny = WALL_TOP + (0.12 * Math.sin(th));
        const nz = cz * Math.max(rr, 0.01);
        cb.cyl('brass', 0.0016, [px, py, pz], [nx, ny, nz], { tint: BR, seg: 3 });
        px = nx;
        py = ny;
        pz = nz;
      }
      if (!door) cb.cyl('brass', 0.0018, [cx * R, BASE + 0.03, cz * R], [cx * R, WALL_TOP, cz * R], { tint: BR, seg: 3 });
    }
    for (const y of [WALL_TOP, -0.25, BASE + 0.03]) cb.geo('brass', new THREE.TorusGeometry(R, 0.003, 4, 28), { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], tint: BR });
    // the base: a deep tray with a turned rim, sand in it
    cb.lathe('brass', [[0.001, BASE - 0.02], [R + 0.012, BASE - 0.02], [R + 0.016, BASE], [R + 0.01, BASE + 0.035], [R - 0.004, BASE + 0.035]], { seg: 24, tint: 0xc89840 });
    cb.geo('wood', new THREE.CircleGeometry(R - 0.004, 20), { at: [0, BASE + 0.02, 0], rot: [-Math.PI / 2, 0, 0], tint: 0xb89a6a });
    // the perch: a dowel across, its ends in brass cups; a seed pot
    cb.cyl('wood', 0.008, [-R + 0.004, PERCH_Y, 0], [R - 0.004, PERCH_Y, 0], { tint: 0xa87a4a, seg: 8 });
    cb.cyl('brass', 0.01, [0.09, BASE + 0.03, -0.08], [0.09, BASE + 0.07, -0.08], { r1: 0.014, tint: BR, seg: 10 });
    build(cb, this.cage, 'Parrot:cage');
    // the door: a little panel of wires hinged on its left edge (seen from the front)
    this.door = new THREE.Group();
    this.door.name = 'Parrot:door';
    const db = new GeoBatch();
    const dw = 2 * R * Math.sin(0.4);
    for (let i = 0; i <= 4; i++) db.cyl('brass', 0.0016, [(i / 4) * dw, BASE + 0.04, 0], [(i / 4) * dw, -0.21, 0], { tint: BR, seg: 3 });
    for (const y of [BASE + 0.04, -0.21]) db.cyl('brass', 0.0022, [0, y, 0], [dw, y, 0], { tint: BR, seg: 3 });
    build(db, this.door, 'Parrot:door');
    this.door.position.set(-dw / 2, 0, R * Math.cos(0.4));
    this.cage.add(this.door);

    // ---- the bird: an Amazon parrot, green, a yellow face, red on the wing, blue in the flight feathers
    this.bird = new THREE.Object3D();
    this.bird.name = 'Parrot:bird';
    this.bird.position.set(0, PERCH_Y + 0.008, 0);
    this.cage.add(this.bird);
    const GREEN = 0x3fae3a;
    const DKGREEN = 0x2a7a2c;
    const body = new GeoBatch();
    body.geo('feather', new THREE.SphereGeometry(1, 14, 10), { at: [0, 0.08, 0], rot: [0.32, 0, 0], scale: [0.043, 0.078, 0.047], tint: GREEN });
    body.geo('feather', new THREE.SphereGeometry(1, 10, 8), { at: [0, 0.075, 0.018], rot: [0.32, 0, 0], scale: [0.036, 0.06, 0.035], tint: 0x5cc24a }); // a paler breast
    // the legs and feet round the perch (zygodactyl: two toes front, two back)
    for (const s of [-1, 1]) {
      body.cyl('horn', 0.006, [s * 0.017, 0.03, 0.004], [s * 0.017, 0.006, 0.004], { tint: 0x8a8a84, seg: 5 });
      for (const [dz, dy] of [[0.014, -0.004], [-0.012, -0.004]]) body.cyl('horn', 0.0035, [s * 0.017, 0.006, 0.004], [s * 0.017 + s * 0.004, dy, dz], { tint: 0x7a7a74, seg: 4 }); // prettier-ignore
    }
    build(body, this.bird, 'Parrot:body');
    // the tail: long, green, yellow-green at the tip, angled down and back
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.03, -0.03);
    this.tail.rotation.x = -2.55;
    const tb = new GeoBatch();
    tb.geo('feather', new THREE.SphereGeometry(1, 10, 6), { at: [0, 0.055, 0], scale: [0.026, 0.065, 0.008], tint: DKGREEN });
    tb.geo('feather', new THREE.SphereGeometry(1, 8, 5), { at: [0, 0.105, 0], scale: [0.022, 0.025, 0.007], tint: 0xa8c840 });
    build(tb, this.tail, 'Parrot:tail');
    this.bird.add(this.tail);
    // the head on its neck (it bobs), the beak's lower half on its own hinge (it talks)
    this.head = new THREE.Group();
    this.head.position.set(0, 0.148, 0.03);
    const hb = new GeoBatch();
    hb.geo('feather', new THREE.SphereGeometry(0.043, 14, 10), { at: [0, 0.012, 0], scale: [1, 0.98, 1.05], tint: GREEN });
    hb.geo('feather', new THREE.SphereGeometry(0.03, 12, 8), { at: [0, 0.03, 0.02], scale: [1.1, 0.8, 1], tint: 0xf2d22a }); // the yellow crown and face
    hb.geo('feather', new THREE.SphereGeometry(0.02, 10, 8), { at: [0, 0.018, 0.03], scale: [1.4, 0.8, 0.8], tint: 0xf6dc3a });
    hb.geo('feather', new THREE.SphereGeometry(0.009, 8, 6), { at: [0, 0.042, 0.03], tint: 0x5a9ad0 }); // a touch of blue on the forehead
    for (const s of [-1, 1]) {
      hb.geo('eye', new THREE.SphereGeometry(0.0085, 10, 8), { at: [s * 0.032, 0.02, 0.02], tint: 0xf2eee0 });
      hb.geo('eye', new THREE.SphereGeometry(0.0062, 10, 8), { at: [s * 0.0365, 0.021, 0.0225], tint: 0xd88a1a }); // orange iris
      hb.geo('eye', new THREE.SphereGeometry(0.0036, 8, 6), { at: [s * 0.0405, 0.0215, 0.0245], tint: 0x080808 });
    }
    // the upper beak: a hooked horn
    hb.geo('horn', new THREE.SphereGeometry(0.016, 10, 8), { at: [0, 0.006, 0.045], scale: [0.85, 1, 1.15], tint: 0x5a4a3a });
    hb.geo('horn', new THREE.ConeGeometry(0.009, 0.026, 8), { at: [0, -0.008, 0.058], rot: [2.6, 0, 0], tint: 0x4a3a2c });
    hb.geo('horn', new THREE.SphereGeometry(0.0075, 8, 6), { at: [0, 0.018, 0.04], scale: [1.3, 0.6, 0.8], tint: 0x8a8070 }); // the cere
    build(hb, this.head, 'Parrot:head');
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -0.004, 0.036);
    const jb = new GeoBatch();
    jb.geo('horn', new THREE.SphereGeometry(0.011, 8, 6), { at: [0, -0.004, 0.01], scale: [0.9, 0.7, 1.1], tint: 0x3e3226 });
    build(jb, this.jaw, 'Parrot:jaw');
    this.head.add(this.jaw);
    this.bird.add(this.head);
    // the wings, hinged at the shoulders: green coverts, a red patch at the front, blue-black flight feathers
    this.wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(s * 0.038, 0.122, 0.006);
      const wb = new GeoBatch();
      wb.geo('feather', new THREE.SphereGeometry(1, 12, 8), { at: [s * 0.006, -0.05, -0.012], rot: [0.36, 0, 0], scale: [0.012, 0.068, 0.036], tint: GREEN });
      wb.geo('feather', new THREE.SphereGeometry(1, 8, 6), { at: [s * 0.011, -0.03, 0.008], rot: [0.36, 0, 0], scale: [0.007, 0.024, 0.016], tint: 0xd8201a }); // the red speculum
      wb.geo('feather', new THREE.SphereGeometry(1, 10, 6), { at: [s * 0.004, -0.1, -0.04], rot: [0.5, 0, 0], scale: [0.01, 0.05, 0.022], tint: 0x24489a }); // blue flight feathers
      build(wb, w, `Parrot:wing${s < 0 ? 'L' : 'R'}`);
      w.userData.side = s;
      this.bird.add(w);
      this.wings.push(w);
    }

    // ---- state
    this.talk = 0;
    this.doorOpen = 0;
    this.released = false;
    this._flap = 0; // the flurry's strength now
    this._beat = 0; // wing beat phase
    this._hop = 0;
    this._t = 0;
    // the pendulum (angles about world X and Z), and the group's last world position for its acceleration
    this._sw = { ax: 0, az: 0, vx: 0, vz: 0 };
    this._last = new THREE.Vector3();
    this._lastV = new THREE.Vector3();
    this._first = true;
    // flight
    this._fly = null;
    this._perched = true;
    this.setDoorOpen(0);
  }

  setTalk(k) {
    if (!finite(k)) return;
    this.talk = clamp(k);
  }

  flap(strength = 1) {
    const s = finite(strength) ? clamp(strength, 0, 2) : 1;
    this._flap = Math.max(this._flap, s);
    this._hop = Math.max(this._hop, 0.6 * s);
    // the cage is knocked
    const r = this._rng;
    this._sw.vx += r.range(-1, 1) * 1.6 * s;
    this._sw.vz += r.range(-1, 1) * 1.6 * s;
  }

  setDoorOpen(k) {
    if (!finite(k)) return;
    this.doorOpen = clamp(k);
    this.door.rotation.y = -this.doorOpen * 1.9;
  }

  release() {
    if (this.released) return;
    this.released = true;
    this.group.updateWorldMatrix(true, true);
    this.flight.updateWorldMatrix(true, false);
    this.flight.attach(this.bird);
    this._perched = false;
    this._flap = Math.max(this._flap, 0.8);
  }

  flyTo(worldPoint, opts = {}) {
    if (!worldPoint || !finite(worldPoint.x) || !finite(worldPoint.y) || !finite(worldPoint.z)) return Promise.resolve(false);
    if (!this.released) this.release();
    if (this._fly) this._fly.resolve(false);
    const speed = finite(opts.speed) && opts.speed > 0 ? opts.speed : 5;
    this.flight.updateWorldMatrix(true, false);
    const to = this.flight.worldToLocal(new THREE.Vector3(worldPoint.x, worldPoint.y, worldPoint.z));
    const from = this.bird.position.clone();
    const dist = from.distanceTo(to);
    // a slightly arcing path: the control point lifted and pushed to one side
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const side = new THREE.Vector3(to.z - from.z, 0, from.x - to.x);
    if (side.lengthSq() > 1e-8) side.normalize().multiplyScalar(dist * 0.12 * this._rng.sign());
    mid.add(side);
    mid.y += Math.max(0.25, dist * 0.18);
    return new Promise((resolve) => {
      this._fly = { from, mid, to, u: 0, dur: Math.max(0.2, (dist * 1.12) / speed), perch: !!opts.perch, resolve };
      this._perched = false;
    });
  }

  _swing(h) {
    // the pendulum under the ring: driven by the ring's acceleration (in the world), damped
    this.group.updateWorldMatrix(true, false);
    const p = _v.setFromMatrixPosition(this.group.matrixWorld);
    const s = this._sw;
    if (this._first) {
      this._last.copy(p);
      this._lastV.set(0, 0, 0);
      this._first = false;
    }
    const vx = (p.x - this._last.x) / h;
    const vz = (p.z - this._last.z) / h;
    const ax = clamp((vx - this._lastV.x) / h, -40, 40);
    const az = clamp((vz - this._lastV.z) / h, -40, 40);
    this._last.copy(p);
    this._lastV.set(vx, 0, vz);
    // angle "az" about world Z swings the cage toward +X; "ax" about world X swings it toward -Z
    s.vz += (-(G / L) * Math.sin(s.az) + (ax / L) * Math.cos(s.az) - 2.6 * s.vz) * h;
    s.vx += (-(G / L) * Math.sin(s.ax) - (az / L) * Math.cos(s.ax) - 2.6 * s.vx) * h;
    s.az = clamp(s.az + s.vz * h, -1.2, 1.2);
    s.ax = clamp(s.ax + s.vx * h, -1.2, 1.2);
    // world orientation of the cage = the swing; in the group's frame: inverse(group world rotation) * swing
    this.group.getWorldQuaternion(_qi).invert();
    _q.setFromEuler(_e.set(s.ax, 0, s.az, 'XZY'));
    this.cage.quaternion.copy(_qi).multiply(_q);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    this._swing(h);
    // the flurry dies away; wings beat fast in it and in flight
    this._flap = Math.max(0, this._flap - h * 0.9);
    this._hop = Math.max(0, this._hop - h * 1.5);
    const flying = !!this._fly || (this.released && !this._perched);
    const beatK = flying ? 1 : clamp(this._flap * 1.2);
    this._beat += h * (flying ? 26 : 30);
    for (const w of this.wings) {
      const s = w.userData.side;
      const open = beatK * (0.75 + 0.55 * Math.sin(this._beat));
      w.rotation.set(-0.1 * beatK, 0, s * (open * 1.25));
    }
    // talking: the beak, a bob of the head; idle: small looks about
    const tk = this.talk;
    this.jaw.rotation.x = tk * (0.32 + 0.12 * Math.sin(t * 17));
    this.head.position.y = 0.148 + tk * 0.008 * Math.sin(t * 9);
    this.head.rotation.set(tk * 0.15 * Math.sin(t * 9) - this._flap * 0.2, 0.5 * Math.sin(t * 0.7) * (1 - tk) + 0.2 * Math.sin(t * 2.3) * this._flap, 0.12 * Math.sin(t * 1.3));
    this.tail.rotation.x = -2.55 + 0.08 * Math.sin(t * 2.1) + this._flap * 0.25 * Math.sin(t * 21);
    if (!this.released) {
      this.bird.position.y = PERCH_Y + 0.008 + this._hop * 0.04 * Math.abs(Math.sin(t * 14));
      this.bird.rotation.set(-this._flap * 0.15, 0.3 * this._flap * Math.sin(t * 7), 0);
    }
    // flight along the arc
    const f = this._fly;
    if (f) {
      f.u = Math.min(1, f.u + h / f.dur);
      const u = f.u;
      const a = (1 - u) * (1 - u);
      const b = 2 * (1 - u) * u;
      const c = u * u;
      const bp = this.bird.position;
      _w.copy(bp);
      bp.set(a * f.from.x + b * f.mid.x + c * f.to.x, a * f.from.y + b * f.mid.y + c * f.to.y, a * f.from.z + b * f.mid.z + c * f.to.z);
      _w.subVectors(bp, _w);
      if (_w.lengthSq() > 1e-10) {
        // face along the path, body leaning into flight
        const yaw = Math.atan2(_w.x, _w.z);
        this.bird.rotation.set(0.9 - 0.4 * u * (f.perch ? 1 : 0), yaw, 0, 'YXZ');
      }
      if (u >= 1) {
        this._fly = null;
        this._perched = f.perch;
        this.bird.rotation.x = 0;
        f.resolve(true);
      }
    } else if (this.released && !this._perched) {
      // hovering where it arrived
      this.bird.position.y += Math.sin(t * 6) * 0.002;
    }
  }

  dispose() {
    if (this._fly) this._fly.resolve(false);
    this._fly = null;
    for (const g of this._geos) g.dispose();
    for (const m of this._mats) m.dispose();
    this.bird.removeFromParent();
    this.flight.removeFromParent();
    this.group.removeFromParent();
  }
}
