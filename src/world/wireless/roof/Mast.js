// Mast - the wireless mast's topmast (Part 6), the spreader across its head that the aerial hangs from, the aerial's
// four wires away forward to the foremast and the two backstays set up to the eyes at the roof's forward corners.
// ROOF frame. The lower mast is static (build.js); the topmast is stepped in its cap at SHIP.mast.break.
//
//   new Mast(parent, mats, opts)    opts.onLand(): called the moment the spreader comes down on the roof
//   fall() -> s      the topmast goes: it swings aft about its heel, faster and faster, and comes down with its head
//                    across the skylight's coaming; the spreader breaks in two: one half across the coaming and the
//                    port rail, the other jammed into the opening and over the starboard rail; the stays go slack and
//                    whip. Returns the seconds until it hits (about 2.3). Idempotent (a second call returns what is
//                    left). falling: on the way down;  fallen: from the moment it hits
//   spreaderMid(out) -> out    where the lead-in hangs from (roof frame, live)
//   angle            the topmast's angle from the vertical (radians, positive aft)
//   lines            LineSegments of the aerial and the backstays (rebuilt each frame, they whip in the wind)
//   update(dt, gust), dispose()

import * as THREE from 'three';
import { clamp } from '../../../core/mathx.js';
import { GeoBatch } from '../../cabin/build/GeoBatch.js';
import { SHIP, TOPMAST, RSKY, RHX, RHZ, RAIL_H, fcsleY } from './layout.js';
import { WIND_DIR } from './Wire.js';

const SEGS = 12;
const G = 9.81;
const A0 = 0.035; // a little off the vertical when it lets go
const W0 = 0.22;
const SPREAD_Z = [-2.7, -0.9, 0.9, 2.7];

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** The time it takes to come down from A0 (a rod pivoting about its heel: a'' = 3g / 2L sin a). */
function fallTime() {
  let a = A0;
  let w = W0;
  let t = 0;
  const h = 1 / 240;
  while (a < TOPMAST.fallen && t < 10) {
    w += ((3 * G) / (2 * TOPMAST.L)) * Math.sin(a) * h;
    a += w * h;
    t += h;
  }
  return t;
}

export class Mast {
  constructor(parent, mats, opts = {}) {
    this.onLand = opts.onLand || null;
    this.falling = false;
    this.fallen = false;
    this.angle = 0;
    this._w = 0;
    this._t = 0;
    this._slack = 0; // how slack the stays are (0 taut .. 1 lying)
    this._fallT = 0;
    this._after = 0;
    this.time = fallTime();
    const M = SHIP.mast;
    const L = TOPMAST.L;

    // ---- the topmast in its pivot at the heel
    this.pivot = new THREE.Group();
    this.pivot.name = 'Mast:topmast';
    this.pivot.position.set(M.x, M.break, M.z);
    parent.add(this.pivot);
    const tb = new GeoBatch();
    tb.cyl('paint', M.r1, [0, -0.3, 0], [0, L, 0], { seg: 10, r1: M.r1 * 0.65, tint: 0xc8b88a, segL: 4, grad: [0.7, 1] });
    tb.cyl('paint', M.r1 * 1.3, [0, L, 0], [0, L + 0.12, 0], { seg: 10, tint: 0x2a2a28 }); // the truck
    tb.box('paint', -0.09, L - 0.25, -0.12, 0.09, L - 0.05, 0.12, { tint: 0x3a3a38 }); // the band the spreader is on
    tb.geo('paint', new THREE.TorusGeometry(0.04, 0.01, 4, 8), { at: [0, L - 0.32, 0], rot: [0, Math.PI / 2, 0], tint: 0x3a3a38 });
    this.meshes = tb.build((k) => mats.set[k], this.pivot, 'topmast');

    // ---- the spreader's two halves (each from the head's middle outward), insulators at their ends
    this.halves = [-1, 1].map((s) => {
      const g = new THREE.Group();
      g.name = s < 0 ? 'Mast:spreaderPort' : 'Mast:spreaderStbd';
      parent.add(g);
      const b = new GeoBatch();
      b.cyl('paint', 0.05, [0, 0, 0], [0, 0, s * M.spreader], { seg: 8, r1: 0.04, tint: 0x8a8678, segL: 3 });
      for (const z of SPREAD_Z) {
        if (Math.sign(z) !== s) continue;
        b.lathe('porcelain', [[0.001, 0], [0.022, 0.01], [0.03, 0.04], [0.022, 0.07], [0.001, 0.08]], { at: [0, -0.13, z], seg: 8, tint: 0xf0ece0 });
        b.cyl('paint', 0.006, [0, -0.04, z], [0, -0.05, z], { seg: 4, tint: 0x3a3a38 });
      }
      const meshes = b.build((k) => mats.set[k], g, 'spreader');
      for (const m of meshes) m.castShadow = true;
      return { g, s, meshes };
    });
    for (const m of this.meshes) m.castShadow = true;

    // ---- the stays: four aerial wires to the foremast's yard, two backstays to the roof's corners
    const F = SHIP.foremast;
    const yard = fcsleY(F.x) + F.h - 2.1;
    this._far = SPREAD_Z.map((z) => new THREE.Vector3(F.x, yard, clamp(z, -2.6, 2.6)));
    this._eyes = [-1, 1].map((s) => new THREE.Vector3(RHX - 0.3, 0.06, s * (RHZ - 0.3)));
    const nLines = SPREAD_Z.length + this._eyes.length;
    this._lp = new Float32Array(nLines * SEGS * 2 * 3);
    const lg = new THREE.BufferGeometry();
    this._lpAttr = new THREE.BufferAttribute(this._lp, 3).setUsage(THREE.DynamicDrawUsage);
    lg.setAttribute('position', this._lpAttr);
    this.lineMat = new THREE.LineBasicMaterial({ color: 0x5c646e });
    this.lineMat.name = 'mast:stays';
    this.lines = new THREE.LineSegments(lg, this.lineMat);
    this.lines.name = 'Mast:stays';
    this.lines.frustumCulled = false;
    parent.add(this.lines);

    // the broken spreader's resting poses (roof frame)
    const pIn = new THREE.Vector3(RSKY.x, RSKY.coam + 0.06, RSKY.z0 - 0.07);
    const pA = Math.atan((RAIL_H + 0.03 - pIn.y) / (RHZ - 0.08 + pIn.z));
    const sIn = new THREE.Vector3(RSKY.x + 0.05, 0.24, RSKY.z);
    const sA = Math.atan(0.345);
    this._broken = [
      { pos: pIn, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(pA, 0.06, 0, 'YXZ')) },
      { pos: sIn, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-sA, -0.05, 0, 'YXZ')) },
    ];
    this._pose(0);
  }

  fall() {
    if (this.fallen) return 0;
    if (this.falling) return Math.max(0, this.time - this._fallT);
    this.falling = true;
    this.angle = A0;
    this._w = W0;
    this._fallT = 0;
    return this.time;
  }

  spreaderMid(out = new THREE.Vector3()) {
    out.set(0, TOPMAST.L - 0.06, 0).applyQuaternion(this.pivot.quaternion).add(this.pivot.position);
    return out;
  }

  _land() {
    this.falling = false;
    this.fallen = true;
    this.angle = TOPMAST.fallen;
    this._after = 0;
    if (this.onLand) this.onLand();
  }

  update(dt, gust = 0) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    if (this.falling) {
      const n = Math.ceil(h * 240);
      const sh = h / n;
      for (let i = 0; i < n && this.falling; i++) {
        this._w += ((3 * G) / (2 * TOPMAST.L)) * Math.sin(this.angle) * sh;
        this.angle += this._w * sh;
        this._fallT += sh;
        if (this.angle >= TOPMAST.fallen) this._land();
      }
      this._slack = clamp(this.angle / TOPMAST.fallen);
    }
    if (this.fallen) this._after += h;
    this._pose(gust);
  }

  _pose(gust) {
    const a = this.fallen ? TOPMAST.fallen - 0.025 * Math.exp(-this._after * 6) * Math.abs(Math.sin(this._after * 18)) : this.angle;
    this.pivot.rotation.set(0, 0, a);
    this.pivot.updateMatrix();
    const head = this.spreaderMid(_a);
    // the spreader rides the head until it breaks on the roof
    for (let i = 0; i < 2; i++) {
      const H = this.halves[i];
      if (this.fallen) {
        H.g.position.copy(this._broken[i].pos);
        H.g.quaternion.copy(this._broken[i].q);
      } else {
        H.g.position.copy(head);
        H.g.quaternion.copy(this.pivot.quaternion);
      }
    }
    // the stays: catenaries that whip in the wind, slack (and whipping hard) once it has come down
    const t = this._t;
    const slack = this.fallen ? 1 : this._slack;
    const whip = 0.02 + 0.12 * gust + slack * 0.35 * Math.exp(-this._after * 0.8);
    const arr = this._lp;
    let k = 0;
    const line = (A, B, sag, amp, ph) => {
      let px = A.x;
      let py = A.y;
      let pz = A.z;
      for (let i = 1; i <= SEGS; i++) {
        const s = i / SEGS;
        const env = Math.sin(Math.PI * s);
        const w = env * amp * Math.sin(s * 6.3 - t * (11 + 8 * gust) + ph);
        let x = A.x + (B.x - A.x) * s + WIND_DIR.x * w;
        let y = A.y + (B.y - A.y) * s - sag * 4 * s * (1 - s) + w * 0.4;
        let z = A.z + (B.z - A.z) * s + WIND_DIR.z * w + w * 0.6;
        if (y < 0.03 && Math.abs(x) < RHX && Math.abs(z) < RHZ) y = 0.03; // lying on the roof, not through it
        arr[k++] = px;
        arr[k++] = py;
        arr[k++] = pz;
        arr[k++] = x;
        arr[k++] = y;
        arr[k++] = z;
        px = x;
        py = y;
        pz = z;
      }
    };
    SPREAD_Z.forEach((z, i) => {
      const H = this.halves[z < 0 ? 0 : 1];
      _b.set(0, -0.06, z).applyQuaternion(H.g.quaternion);
      if (!this.fallen) _b.set(0, 0, z).applyQuaternion(this.pivot.quaternion);
      _v.copy(H.g.position).add(_b);
      line(_v, this._far[i], 0.6 + slack * 6, whip * 1.6, i * 1.3);
    });
    for (let i = 0; i < 2; i++) line(head, this._eyes[i], 0.05 + slack * 2.2, whip, 4 + i);
    this._lpAttr.needsUpdate = true;
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    for (const H of this.halves) {
      for (const m of H.meshes) m.geometry.dispose();
      H.g.removeFromParent();
    }
    this.lines.geometry.dispose();
    this.lineMat.dispose();
    this.pivot.removeFromParent();
  }
}

export const MAST_SPREAD = SPREAD_Z;
