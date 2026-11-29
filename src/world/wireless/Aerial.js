// Aerial - the lead-in of the main aerial (Part 6): a heavy rubber-covered cable that comes down through the deck head
// in a big ribbed porcelain bushing and runs across to the porcelain stand-off on the transmitter's top.
//
//   new Aerial(mats, parent, fx)       fx: { sparks, smoke } ParticleSystems (room-local)
//   fall()          the bushing tears out of the deck head: sparks and plaster dust, the cable whips down across the
//                   front of the transmitter (it pays out a little more cable from above as it goes), strikes sparks
//                   where it hits, and hangs. Idempotent.
//   falling         true from fall() until it has come down;  fallen: true once it has come down (and for ever after)
//   cable: Mesh     the cable (a tube rebuilt from a rope of points while it moves)
//   bushing: Mesh   the porcelain bushing (rides on the cable's free end once torn out)
//   hole: Mesh      the torn deck head round where it was (hidden until it falls)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { watlasRect } from './paint.js';
import { H, TX, AERIAL, STBD } from './layout.js';

const N = 26; // rope points
const RADIAL = 7;
const RADIUS = 0.013;
const GRAV = 9.81;
const UP = new THREE.Vector3(0, 1, 0);

/** Boxes the falling cable cannot pass through (the transmitter's body, its ledge, the set-back top). */
const SOLIDS = [
  [TX.x0 - 0.01, 0, TX.z0 - 0.01, TX.x1 + 0.03, TX.ledgeY + 0.01, STBD],
  [TX.x0 - 0.02, TX.ledgeY, TX.z0 - 0.02, TX.tallX1, TX.h + 0.03, STBD],
  [TX.tallX1, TX.ledgeY, TX.faceZ - 0.02, TX.x1 + 0.02, TX.h + 0.03, STBD],
];

export class Aerial {
  constructor(mats, parent, fx) {
    this.fx = fx;
    this.fallen = false;
    this.falling = false;
    this._rng = new RNG(6161);
    this._t = 0;
    this._sim = null;
    this.group = new THREE.Group();
    this.group.name = 'Aerial';
    parent.add(this.group);

    const T = TX.terminal;
    const B = AERIAL.bushing;
    this.anchor = new THREE.Vector3(T.x, T.y, T.z);
    this.top = new THREE.Vector3(B.x, H - 0.19, B.z); // where the cable leaves the bushing
    // the rope at rest: a shallow catenary between the terminal and the bushing
    this.p = [];
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1);
      const v = new THREE.Vector3().lerpVectors(this.anchor, this.top, s);
      v.y -= Math.sin(Math.PI * s) * AERIAL.sag;
      this.p.push(v);
    }
    this.restLen = this._length();

    // ---- the cable: a tube whose vertices follow the rope
    const geo = new THREE.BufferGeometry();
    this._pos = new Float32Array(N * RADIAL * 3);
    this._nor = new Float32Array(N * RADIAL * 3);
    const idx = [];
    for (let i = 0; i < N - 1; i++) {
      for (let j = 0; j < RADIAL; j++) {
        const a = i * RADIAL + j;
        const b2 = i * RADIAL + ((j + 1) % RADIAL);
        const c = a + RADIAL;
        const d = b2 + RADIAL;
        idx.push(a, c, b2, b2, c, d);
      }
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(this._nor, 3).setUsage(THREE.DynamicDrawUsage));
    const col = new Float32Array(N * RADIAL * 3).fill(0.09);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.cable = new THREE.Mesh(geo, mats.set.bakelite);
    this.cable.name = 'Aerial:cable';
    this.cable.frustumCulled = false;
    this.cable.castShadow = true;
    this.group.add(this.cable);
    this._writeTube();

    // ---- the bushing: brass flange on the deck head, ribbed porcelain body, brass cap where the cable comes out
    const bb = new GeoBatch();
    bb.cyl('metal', 0.09, [0, 0.19, 0], [0, 0.175, 0], { seg: 16, tint: 0xa88440 });
    const ribs = [[0.03, 0], [0.034, 0.01], [0.05, 0.02], [0.036, 0.035], [0.062, 0.05], [0.04, 0.068], [0.072, 0.085], [0.045, 0.105], [0.075, 0.125], [0.05, 0.15], [0.055, 0.175]];
    bb.lathe('porcelain', ribs, { seg: 16, tint: 0xf2eee2 });
    bb.cyl('metal', 0.022, [0, 0.005, 0], [0, -0.02, 0], { seg: 10, tint: 0xc8a050 });
    this.bushingMeshes = bb.build((k) => mats.set[k], this.group, 'aerialBushing');
    // ride as one: parent the meshes to one Object3D
    this.bushing = new THREE.Group();
    this.bushing.name = 'Aerial:bushing';
    this.group.add(this.bushing);
    for (const m of this.bushingMeshes) {
      this.bushing.add(m);
      m.castShadow = true;
    }
    this.bushing.position.set(B.x, H - 0.19, B.z);

    // ---- the hole it leaves in the deck head
    const hb = new GeoBatch();
    hb.quad('atlas', '-y', B.x, H - 0.003, B.z, 0.42, 0.42, { rect: watlasRect('hole') });
    this.hole = hb.build(() => mats.set.atlas, this.group, 'aerialHole')[0];
    this.hole.visible = false;
  }

  _length() {
    let L = 0;
    for (let i = 1; i < this.p.length; i++) L += this.p[i].distanceTo(this.p[i - 1]);
    return L;
  }

  _writeTube() {
    const p = this.p;
    const t = new THREE.Vector3();
    const n = new THREE.Vector3();
    const bn = new THREE.Vector3();
    const ref = new THREE.Vector3(0, 0, 1);
    const prevN = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < N; i++) {
      t.subVectors(p[Math.min(N - 1, i + 1)], p[Math.max(0, i - 1)]).normalize();
      // a frame that turns smoothly along the rope
      n.copy(prevN).sub(t.clone().multiplyScalar(prevN.dot(t)));
      if (n.lengthSq() < 1e-6) n.crossVectors(t, ref);
      n.normalize();
      prevN.copy(n);
      bn.crossVectors(t, n);
      for (let j = 0; j < RADIAL; j++) {
        const a = (j / RADIAL) * Math.PI * 2;
        const cx = Math.cos(a);
        const sx = Math.sin(a);
        const k = (i * RADIAL + j) * 3;
        const nx = n.x * cx + bn.x * sx;
        const ny = n.y * cx + bn.y * sx;
        const nz = n.z * cx + bn.z * sx;
        this._pos[k] = p[i].x + nx * RADIUS;
        this._pos[k + 1] = p[i].y + ny * RADIUS;
        this._pos[k + 2] = p[i].z + nz * RADIUS;
        this._nor[k] = nx;
        this._nor[k + 1] = ny;
        this._nor[k + 2] = nz;
      }
    }
    const g = this.cable.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.computeBoundingSphere();
  }

  fall() {
    if (this._sim || this.fallen) return;
    this.falling = true;
    const prev = this.p.map((v) => v.clone());
    // the free end gets a jerk downward and out into the room as it tears loose
    const last = prev[N - 1];
    last.y += 0.03;
    last.z += 0.01;
    this._sim = { prev, t: 0, hit: false, settle: 0 };
    this.hole.visible = true;
    const B = this.top;
    for (let i = 0; i < 34; i++) this._spark(B.x, H - 0.05, B.z, 2.6);
    for (let i = 0; i < 26; i++) this._dust(B.x, H - 0.04, B.z, 1);
  }

  _spark(x, y, z, speed) {
    const r = this._rng;
    this.fx.sparks.emit({
      position: [x + r.range(-0.03, 0.03), y, z + r.range(-0.03, 0.03)],
      velocity: [r.range(-1, 1) * speed, r.range(-0.6, 1.0) * speed, r.range(-1, 0.6) * speed],
      life: r.range(0.35, 0.9),
      size: [r.range(0.02, 0.045), 0.006],
      color: 0xe8f0ff,
      colorEnd: 0xff7020,
      alpha: 1,
      fadeIn: 0,
      fadeOut: 0.5,
      gravity: -9.8,
      drag: 0.5,
    });
  }

  _dust(x, y, z, k) {
    const r = this._rng;
    const flake = r.chance(0.4);
    this.fx.smoke.emit({
      position: [x + r.range(-0.12, 0.12), y, z + r.range(-0.12, 0.12)],
      velocity: flake ? [r.range(-0.4, 0.4), -r.range(0.4, 1.4), r.range(-0.4, 0.4)] : [r.range(-0.35, 0.35) * k, -r.range(0.1, 0.5), r.range(-0.35, 0.35) * k],
      life: flake ? r.range(0.7, 1.3) : r.range(1.6, 3.0),
      size: flake ? [0.025, 0.02] : [r.range(0.08, 0.16), r.range(0.4, 0.7)],
      color: 0x9a9488,
      colorEnd: 0x6a665e,
      alpha: flake ? 0.9 : 0.35,
      fadeIn: flake ? 0 : 0.12,
      fadeOut: 0.6,
      gravity: flake ? -9.8 : -0.2,
      drag: flake ? 0.4 : 1.6,
      rotation: r.range(0, 6.28),
      spin: flake ? r.range(-6, 6) : r.range(-0.5, 0.5),
    });
  }

  _step(h) {
    const s = this._sim;
    s.t += h;
    const p = this.p;
    const prev = s.prev;
    // more cable pays out of the deck head over the first half second
    const len = this.restLen + Math.min(1, s.t / 0.45) * 0.55;
    const seg = len / (N - 1);
    const damp = s.hit ? 0.94 : 0.995;
    for (let i = 1; i < N; i++) {
      const v = p[i];
      const o = prev[i];
      const vx = (v.x - o.x) * damp;
      const vy = (v.y - o.y) * damp;
      const vz = (v.z - o.z) * damp;
      o.copy(v);
      v.x += vx;
      v.y += vy - GRAV * h * h * (i === N - 1 ? 1.6 : 1);
      v.z += vz;
    }
    for (let it = 0; it < 14; it++) {
      p[0].copy(this.anchor);
      for (let i = 1; i < N; i++) {
        const a = p[i - 1];
        const b = p[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const diff = (d - seg) / d;
        // the anchor does not move; the free end (with the bushing on it) is heavier
        const wa = i === 1 ? 0 : i === N - 1 ? 0.75 : 0.5;
        const wb = 1 - wa;
        a.x += dx * diff * wa;
        a.y += dy * diff * wa;
        a.z += dz * diff * wa;
        b.x -= dx * diff * wb;
        b.y -= dy * diff * wb;
        b.z -= dz * diff * wb;
      }
      for (let i = 1; i < N; i++) this._collide(p[i], i);
    }
    // strikes the cabinet: sparks where it touches, and it has come down
    const end = p[N - 1];
    if (!s.hit && (end.y < TX.h - 0.05 || s.t > 0.9)) {
      s.hit = true;
      this.falling = false;
      this.fallen = true;
      for (let i = 0; i < 40; i++) this._spark(end.x, end.y, end.z, 2.2);
      for (let i = 0; i < 16; i++) this._spark(this.anchor.x, this.anchor.y, this.anchor.z, 1.6);
    }
    if (s.hit) {
      s.settle += h;
      // a crackle of sparks at the end for a moment while it swings
      if (s.settle < 1.2 && this._rng.chance(h * 14)) this._spark(end.x, end.y, end.z, 1.0);
    }
    if (s.t < 1.5) for (let i = 0; i < 2; i++) if (this._rng.chance(h * 10)) this._dust(this.top.x, H - 0.04, this.top.z, 0.8);
  }

  _collide(v, i) {
    const r = RADIUS + 0.004;
    if (v.y < r) v.y = r;
    if (v.y > H - r) v.y = H - r;
    if (v.z > STBD - r) v.z = STBD - r;
    for (const [x0, y0, z0, x1, y1, z1] of SOLIDS) {
      if (v.x > x0 - r && v.x < x1 + r && v.y > y0 - r && v.y < y1 + r && v.z > z0 - r && v.z < z1 + r) {
        const pen = [v.x - (x0 - r), x1 + r - v.x, v.y - (y0 - r), y1 + r - v.y, v.z - (z0 - r), z1 + r - v.z];
        let k = 0;
        for (let j = 1; j < 6; j++) if (pen[j] < pen[k]) k = j;
        if (k === 0) v.x = x0 - r;
        else if (k === 1) v.x = x1 + r;
        else if (k === 2) v.y = y0 - r;
        else if (k === 3) v.y = y1 + r;
        else if (k === 4) v.z = z0 - r;
        else v.z = z1 + r;
        if (i > 0 && this._sim) {
          // friction: kill most of the motion along the surface
          const o = this._sim.prev[i];
          o.lerp(v, 0.5);
        }
      }
    }
  }

  update(dt) {
    if (!(dt > 0) || !this._sim) return;
    const h = Math.min(dt, 1 / 30);
    this._t += h;
    // sub-steps keep the whip stable
    const n = Math.ceil(h / (1 / 120));
    for (let i = 0; i < n; i++) this._step(h / n);
    this._writeTube();
    // the bushing rides on the free end, hanging along the last segment
    const e = this.p[N - 1];
    const away = new THREE.Vector3().subVectors(e, this.p[N - 2]).normalize();
    this.bushing.position.copy(e);
    this.bushing.quaternion.setFromUnitVectors(UP, away);
    // stop simulating once it has hung still for a while
    if (this._sim.settle > 4) this._sim = null;
  }

  dispose() {
    this.cable.geometry.dispose();
    for (const m of this.bushingMeshes) m.geometry.dispose();
    this.hole.geometry.dispose();
    this.group.removeFromParent();
  }
}
