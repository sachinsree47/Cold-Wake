// WaveField - the analytic motion of the flood surface, shared by the CPU (depthAt, debris, leaks) and the surface
// shader so both always agree. Everything is in ROOM-LOCAL x/z.
//
//   low-frequency height (moves the surface and counts toward depth):
//     level + bob + slosh.x * x + slosh.y * z + surge ridge
//       slosh  a slow rocking tilt of the whole surface as the ship moves (grows for a while after a surge)
//       bob    the whole level heaving for a couple of seconds after a surge
//       surge  a ridge spreading out from the doorway at SURGE_SPEED, SURGE_WIDTH wide
//   detail (normals / foam only, drawn by the shader):
//     ripples  a pool of RIPPLE_COUNT ring sources (x, z, age, strength) from splashes, wakes, drips and jets
//     boils    up to BOIL_COUNT patches of churning foam (x, z, radius, amount), re-requested every frame
//     bodies   up to BODY_COUNT wading bodies (x, z, heading, speed; speed < 0 = slot unused): the shader draws a
//              contact foam ring, a bow wave and a V wake around each
//
// Wakes: wake(x, z, speed) is called every frame per wading body; the field keeps a few trackers matched by
// proximity and drops a ring source behind each body as it moves, so overlapping rings form the V behind it.

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';

export const RIPPLE_COUNT = 24;
export const BOIL_COUNT = 6;
export const BODY_COUNT = 4; // = the number of wake trackers
export const RING_SPEED = 0.55; // m/s outward speed of a ring
export const SURGE_SPEED = 2.3;
export const SURGE_WIDTH = 0.5;

const SURGE_SECONDS = 4.5;
const SLOSH_AMP = 0.0042; // surface tilt (m per m) of the idle slosh
const WAKE_STEP = 0.16; // metres moved between wake rings
const WAKE_IDLE = 0.55; // seconds between rings for a body standing still
const TRACKER_TIMEOUT = 0.4;

export class WaveField {
  /** layout: the room (layout.js); only its surgeFrom is used, as the place a surge starts from by default. */
  constructor(layout = null) {
    const from = layout?.surgeFrom || { x: 0, z: 0 };
    this.time = 0;
    this.bob = 0;
    this.slosh = new THREE.Vector2();
    /** Shader-ready uniforms (arrays are updated in place by upload()). */
    this.ripples = Array.from({ length: RIPPLE_COUNT }, () => new THREE.Vector4(0, 0, 0, 0));
    this.boils = Array.from({ length: BOIL_COUNT }, () => new THREE.Vector4(0, 0, 0, 0));
    this.bodies = Array.from({ length: BODY_COUNT }, () => new THREE.Vector4(0, 0, 0, -1));
    this.surgeVec = new THREE.Vector4(from.x, from.z, 0, 0);

    this._rings = []; // { x, z, age, strength, life }
    this._boilReq = [];
    this._trackers = []; // { x, z, lastX, lastZ, sinceDrop, sinceSeen }
    this._surge = { age: SURGE_SECONDS, strength: 0, ox: from.x, oz: from.z };
    /** Bodies pushing the water this frame: { x, z, speed } (read by the debris). */
    this.pushes = [];
  }

  /** Low-frequency surface height (world Y) at room-local (x, z) for a given still level. */
  heightAt(level, x, z) {
    let h = level + this.bob + this.slosh.x * x + this.slosh.y * z;
    const s = this.surgeVec;
    if (s.w > 0) {
      const u = (Math.hypot(x - s.x, z - s.y) - s.z) / SURGE_WIDTH;
      h += s.w * Math.exp(-u * u);
    }
    return h;
  }

  /** Current surge front: { active, x, z, radius, amp } in room-local units (for debris pushes). */
  get surgeFront() {
    const s = this.surgeVec;
    return { active: s.w > 0.002, x: s.x, z: s.y, radius: s.z, amp: s.w };
  }

  /** Add a ring source. strength ~0.1 (drip) .. 1 (body falling in). */
  ring(x, z, strength = 1) {
    if (!(strength > 0)) return;
    const life = 0.9 + 1.6 * Math.min(1, strength);
    let slot = this._rings.length < RIPPLE_COUNT ? null : this._oldestRing();
    if (!slot) {
      slot = {};
      this._rings.push(slot);
    }
    slot.x = x;
    slot.z = z;
    slot.age = 0;
    slot.strength = Math.min(1.5, strength);
    slot.life = life;
  }

  _oldestRing() {
    let best = this._rings[0];
    for (const r of this._rings) if (r.age / r.life > best.age / best.life) best = r;
    return best;
  }

  /** Churning foam this frame only (call every frame while it lasts). */
  boil(x, z, radius, amount) {
    if (amount > 0.01) this._boilReq.push({ x, z, radius, amount });
  }

  wake(x, z, speed) {
    speed = Math.max(0, speed || 0);
    let tr = null;
    let best = 0.8;
    for (const t of this._trackers) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < best) {
        best = d;
        tr = t;
      }
    }
    if (!tr) {
      if (this._trackers.length >= BODY_COUNT) this._trackers.shift();
      tr = { x, z, lastX: x, lastZ: z, sinceDrop: WAKE_IDLE, sinceSeen: 0, heading: Math.PI, smooth: 0 };
      this._trackers.push(tr);
    }
    // heading follows the actual motion (kept while standing still), so the bow wave leads and the V trails
    const mx = x - tr.x;
    const mz = z - tr.z;
    if (mx * mx + mz * mz > 1e-8 && speed > 0.05) tr.heading = Math.atan2(mx, mz);
    tr.x = x;
    tr.z = z;
    tr.speed = speed;
    tr.sinceSeen = 0;
    this.pushes.push({ x, z, speed });
  }

  /** A ridge spreads out from room-local (x, z); with no origin, from where the last one came (the doorway). */
  surge(strength = 1, x, z) {
    const s = this._surge;
    s.age = 0;
    s.strength = clamp(strength, 0, 2);
    if (Number.isFinite(x) && Number.isFinite(z)) {
      s.ox = x;
      s.oz = z;
    }
  }

  /** Advance time-based state. `wetAt(x, z)` tells whether there is water to ripple at a point. */
  update(dt, wetAt) {
    this.time += dt;
    const t = this.time;

    for (let i = this._rings.length - 1; i >= 0; i--) {
      const r = this._rings[i];
      r.age += dt;
      if (r.age >= r.life) this._rings.splice(i, 1);
    }

    for (let i = this._trackers.length - 1; i >= 0; i--) {
      const tr = this._trackers[i];
      tr.sinceSeen += dt;
      tr.sinceDrop += dt;
      // the drawn wake builds up and dies down over a fraction of a second instead of snapping with the speed
      tr.smooth += (tr.speed - tr.smooth) * Math.min(1, dt * 4);
      if (tr.sinceSeen > TRACKER_TIMEOUT) {
        this._trackers.splice(i, 1);
        continue;
      }
      const moved = Math.hypot(tr.x - tr.lastX, tr.z - tr.lastZ);
      if ((moved >= WAKE_STEP || tr.sinceDrop >= WAKE_IDLE) && wetAt(tr.x, tr.z)) {
        const strength = tr.speed > 0.1 ? clamp(0.18 + tr.speed * 0.16, 0.18, 0.6) : 0.1;
        this.ring(tr.x, tr.z, strength);
        tr.lastX = tr.x;
        tr.lastZ = tr.z;
        tr.sinceDrop = 0;
      }
    }

    // surge: ridge, heave and extra slosh along the room (door -> hull)
    const s = this._surge;
    if (s.age < SURGE_SECONDS) s.age += dt;
    const live = s.age < SURGE_SECONDS ? s.strength : 0;
    const onset = clamp(s.age / 0.15);
    this.surgeVec.set(s.ox, s.oz, s.age * SURGE_SPEED, live * 0.13 * onset * Math.exp(-s.age * 0.75));
    this.bob = live * 0.055 * Math.sin(s.age * 2.6) * Math.exp(-s.age * 0.9) * onset;
    const extra = live * 0.016 * Math.exp(-s.age * 0.55);
    // the idle slosh fades in over the first seconds so a freshly built flood starts perfectly flat
    const idle = SLOSH_AMP * clamp(t / 3);
    this.slosh.set(idle * Math.sin(t * 0.71), idle * Math.sin(t * 0.53) * 1.2 - extra * Math.sin(s.age * 2.1));
  }

  /** Copy ring / boil state into the uniform arrays and clear the per-frame requests. */
  upload() {
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      const r = this._rings[i];
      if (r) this.ripples[i].set(r.x, r.z, r.age, r.strength * (1 - smooth01(r.age / r.life)));
      else this.ripples[i].w = 0;
    }
    const req = this._boilReq;
    if (req.length > BOIL_COUNT) req.sort((a, b) => b.amount - a.amount);
    for (let i = 0; i < BOIL_COUNT; i++) {
      const b = req[i];
      if (b) this.boils[i].set(b.x, b.z, b.radius, Math.min(1.2, b.amount));
      else this.boils[i].w = 0;
    }
    req.length = 0;
    for (let i = 0; i < BODY_COUNT; i++) {
      const tr = this._trackers[i];
      if (tr) this.bodies[i].set(tr.x, tr.z, tr.heading, Math.max(0, tr.smooth));
      else this.bodies[i].w = -1;
    }
    this.pushes.length = 0;
  }

  get ringCount() {
    return this._rings.length;
  }
}

function smooth01(v) {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
}
