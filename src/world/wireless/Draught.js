// Draught - the room with a hole in its deck head (Part 6): the gale comes down the open skylight. Loose message forms
// lift off the floor and the desk, flutter and settle again; the desk lamp's shade rocks on its swivel (and its light
// with it); rain and spray blow in through the opening and spatter on the lino under it. Stronger in a gust.
//
//   new Draught(parent, mats, fx, lamp, rng)    lamp: Object3D the shade hangs from (its pivot); fx.spray particles
//   setGust(k)       0 the steady draught .. 1 a gust (NaN ignored, clamped);  gust: the k last set
//   kick(x, y, z, strength = 1)   a blast from a point (the hatch hitting the floor): the sheets near it fly
//   sheets           [{ p: Vector3, flying }] the loose forms (room-local)
//   mesh             the forms (one mesh, the atlas material)
//   update(dt, time), dispose()
//
// Everything is seeded and allocates nothing per frame.

import * as THREE from 'three';
import { clamp, valueNoise2 } from '../../core/mathx.js';
import { watlasRect } from './paint.js';
import { SKY, ROOF_Y, DESK, AFT, BATT, TX } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const W2 = 0.085; // half a sheet's width (x of the sheet) and length
const L2 = 0.108;

/** Where the loose forms lie to begin with: [x, y, z, yaw, atlas] (y: the floor, or the desk top). */
const START = [
  [-0.62, 0.0, 0.62, 0.4, 'paperA'],
  [-1.2, 0.0, -0.05, 2.2, 'paperB'],
  [-0.2, 0.0, 0.2, -0.9, 'paperA'],
  [0.95, 0.0, -0.55, 1.4, 'paperB'],
  [1.7, DESK.top + 0.004, -0.42, 0.2, 'paperA'],
  [-1.5, 0.0, 0.85, -2.0, 'paperB'],
  [0.2, 0.0, -0.95, 0.8, 'paperA'],
];

/** The open floor the forms may fly over (they never go into the furniture). */
const BOX = { x0: AFT + 0.25, x1: DESK.x0 - 0.1, z0: BATT.z1 + 0.06, z1: TX.z0 - 0.06, y1: 1.9 };

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _v = new THREE.Vector3();

export class Draught {
  constructor(parent, mats, fx, lamp, rng) {
    this.fx = fx;
    this.lamp = lamp;
    this.gust = 0;
    this._g = 0; // the gust as felt (smoothed)
    this._rng = rng;
    this._spray = 0;
    this.sheets = START.map(([x, y, z, yaw, n], i) => ({
      p: new THREE.Vector3(x, y + 0.003 + i * 0.0007, z),
      v: new THREE.Vector3(),
      floorY: y + 0.003 + i * 0.0007,
      yaw,
      roll: 0,
      pitch: 0,
      spin: 0,
      bend: 0,
      flying: false,
      rest: rng.range(0.5, 3),
      phase: rng.range(0, 6.28),
      rect: watlasRect(n),
    }));
    // one quad strip per sheet: 3 x 2 vertices, folded along its middle when it flies
    const n = this.sheets.length;
    const pos = new Float32Array(n * 6 * 3);
    const nor = new Float32Array(n * 6 * 3);
    const uv = new Float32Array(n * 6 * 2);
    const col = new Float32Array(n * 6 * 3).fill(0.82);
    const idx = [];
    this.sheets.forEach((s, i) => {
      const r = s.rect;
      for (let j = 0; j < 3; j++) {
        for (let k = 0; k < 2; k++) {
          const vi = i * 6 + j * 2 + k;
          uv[vi * 2] = r[0] + (r[2] - r[0]) * k;
          uv[vi * 2 + 1] = r[1] + (r[3] - r[1]) * (j / 2);
        }
      }
      const b = i * 6;
      idx.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 5, b + 2, b + 5, b + 4);
    });
    const g = new THREE.BufferGeometry();
    this._pos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    this._nor = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this._pos);
    g.setAttribute('normal', this._nor);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mats.set.atlas);
    this.mesh.name = 'Draught:forms';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.02, 0.012], color: 0x9aa6b4, colorEnd: 0x6a7480, alpha: 0.5, fadeIn: 0.05, fadeOut: 0.3, gravity: -9.8, drag: 0.4, rotation: 0, spin: 0 };
    this._write();
  }

  setGust(k) {
    if (!finite(k)) return;
    this.gust = clamp(k);
  }

  kick(x, y, z, strength = 1) {
    if (!finite(x) || !finite(y) || !finite(z)) return;
    const st = finite(strength) ? clamp(strength, 0, 3) : 1;
    const r = this._rng;
    for (const s of this.sheets) {
      _v.set(s.p.x - x, 0, s.p.z - z);
      const d = _v.length();
      if (d > 2.2) continue;
      const f = st * (1 - d / 2.2);
      _v.normalize();
      s.flying = true;
      s.v.set(_v.x * f * 2.2 + r.range(-0.3, 0.3), f * r.range(1.6, 2.8), _v.z * f * 2.2 + r.range(-0.3, 0.3));
      s.spin = r.range(-9, 9) * f;
    }
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    const r = this._rng;
    this._g += (this.gust - this._g) * Math.min(1, h * 3);
    const g = this._g;
    const t = time;
    // the down-draught: strongest under the opening, it spreads out over the floor from there
    for (const s of this.sheets) {
      const dx = s.p.x - SKY.x;
      const dz = s.p.z - SKY.z;
      const d = Math.hypot(dx, dz) + 0.2;
      const blow = (0.25 + 0.75 * g) * Math.min(1.4, 0.9 / d) * (0.55 + 0.45 * valueNoise2(t * 1.3, s.phase * 3, 77));
      if (!s.flying) {
        s.rest -= h * (0.3 + blow * 2.2);
        if (s.rest <= 0 && blow > 0.18) {
          s.flying = true;
          s.v.set((dx / d) * blow * 1.6 + r.range(-0.2, 0.2), r.range(0.5, 1.2) * blow * 2.2, (dz / d) * blow * 1.6 + r.range(-0.2, 0.2));
          s.spin = r.range(-4, 4) * (0.5 + g);
        } else if (s.rest <= 0) s.rest = r.range(0.5, 2);
        // lying still, an edge lifts and drops
        s.bend = 0.25 * blow * (0.5 + 0.5 * Math.sin(t * 7 + s.phase));
        continue;
      }
      // in the air: pushed out from under the opening and swirled, a paper's slow fall with a side-slip
      const sw = valueNoise2(t * 0.9 + s.phase, s.phase, 91) - 0.5;
      s.v.x += ((dx / d) * blow * 2.4 + sw * 2.0) * h;
      s.v.z += ((dz / d) * blow * 2.4 - sw * 1.6) * h;
      s.v.y += (-2.6 + blow * 2.0 * (s.p.y < 1.0 ? 1 : 0.3)) * h;
      const drag = Math.exp(-2.4 * h);
      s.v.multiplyScalar(drag);
      s.p.addScaledVector(s.v, h);
      s.yaw += s.spin * h;
      s.spin *= Math.exp(-0.6 * h);
      s.roll = Math.sin(t * 5.3 + s.phase) * 0.6 * Math.min(1, s.p.y * 3);
      s.pitch = Math.sin(t * 4.1 + s.phase * 2) * 0.4 * Math.min(1, s.p.y * 3);
      s.bend = 0.35 * Math.sin(t * 9 + s.phase);
      // walls and furniture: kept over the open floor
      if (s.p.x < BOX.x0) (s.p.x = BOX.x0), (s.v.x = Math.abs(s.v.x) * 0.3);
      const xMax = s.p.y > DESK.top + 0.01 ? DESK.x0 + 0.2 : BOX.x1; // over the desk top, short of the receiver
      if (s.p.x > xMax) (s.p.x = xMax), (s.v.x = -Math.abs(s.v.x) * 0.3);
      if (s.p.z < BOX.z0) (s.p.z = BOX.z0), (s.v.z = Math.abs(s.v.z) * 0.3);
      if (s.p.z > BOX.z1) (s.p.z = BOX.z1), (s.v.z = -Math.abs(s.v.z) * 0.3);
      if (s.p.y > BOX.y1) (s.p.y = BOX.y1), (s.v.y = -Math.abs(s.v.y) * 0.3);
      // down on the floor again
      const fy = s.p.x > DESK.x0 - 0.06 ? DESK.top + 0.004 + (s.floorY % 0.003) : 0.003 + (s.floorY % 0.006);
      if (s.p.y <= fy && s.v.y <= 0) {
        s.p.y = fy;
        s.flying = false;
        s.v.set(0, 0, 0);
        s.roll = 0;
        s.pitch = 0;
        s.rest = r.range(1.2, 4.5) * (1.3 - g);
      }
    }
    // the lamp's shade swings on its swivel
    if (this.lamp) {
      const a = 0.035 + 0.13 * g;
      this.lamp.rotation.set(Math.sin(t * 2.3) * a * 0.6 + (valueNoise2(t * 2.1, 3.3, 41) - 0.5) * a, 0, Math.sin(t * 1.9 + 1.1) * a + (valueNoise2(t * 1.7, 7.7, 43) - 0.5) * a * 0.8);
    }
    // rain and spray down the opening, spattering on the floor under it
    this._spray += h * (14 + 50 * g);
    const e = this._em;
    while (this._spray >= 1) {
      this._spray -= 1;
      e.position[0] = SKY.x + r.range(-SKY.half, SKY.half) * 0.9;
      e.position[1] = ROOF_Y + 0.2;
      e.position[2] = SKY.z + r.range(-SKY.half, SKY.half) * 0.9;
      e.velocity[0] = r.range(-0.6, 0.2) - 1.2 * g;
      e.velocity[1] = -r.range(2.5, 4.5);
      e.velocity[2] = r.range(-0.3, 0.6) + 0.4 * g;
      e.life = r.range(0.45, 0.65);
      e.size[0] = r.range(0.012, 0.022);
      e.rotation = r.range(0, 6.28);
      this.fx.spray.emit(e);
    }
    this._write();
  }

  /** Write every sheet's six vertices from its pose (folded along its length by `bend`). */
  _write() {
    const P = this._pos.array;
    const N = this._nor.array;
    this.sheets.forEach((s, i) => {
      _q.setFromEuler(_e.set(s.pitch, s.yaw, s.roll, 'YXZ'));
      _m.compose(s.p, _q, _s);
      const e = _m.elements;
      const ny = Math.cos(s.bend);
      for (let j = 0; j < 3; j++) {
        const lz = (j - 1) * L2;
        for (let k = 0; k < 2; k++) {
          const lx = (k * 2 - 1) * W2;
          // the long edges lift by the fold
          const ly = Math.abs(lx) * Math.sin(Math.abs(s.bend)) * 0.6 + (j === 1 ? 0 : Math.abs(s.bend) * 0.01);
          const vi = (i * 6 + j * 2 + k) * 3;
          P[vi] = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
          P[vi + 1] = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
          P[vi + 2] = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
          const nx = -Math.sign(lx) * Math.sin(Math.abs(s.bend)) * 0.5;
          N[vi] = e[0] * nx + e[4] * ny;
          N[vi + 1] = e[1] * nx + e[5] * ny;
          N[vi + 2] = e[2] * nx + e[6] * ny;
        }
      }
    });
    this._pos.needsUpdate = true;
    this._nor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.removeFromParent();
  }
}

export const DRAUGHT_BOX = BOX;
