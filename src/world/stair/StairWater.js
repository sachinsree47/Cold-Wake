// StairWater - the sea pouring down the grand staircase (Part 4): a staircase of small waterfalls, wall to wall, from
// the top landing to the hall, plus two cascades gushing out of the arches in the side walls of the top landing
// (where the sea has come in on A deck), and when the second flight is broken, one free-falling sheet into the
// cavity under it. Geometry and shader in water/ribbon.js; a stock MeshPhongMaterial with a shader injection, so every
// scene light (the chandeliers, the boy's torch) lights it and glints on it:
//   over every nosing   a curved glassy sheet shot ~0.1 m out, stretching into vertical white streaks as it drops
//   on every tread      a white boiling roller where the sheet lands, then thin fast streaky water, clear enough to
//                       show the carpet, whitening again at the lip; piled up and foaming along the walls, round the
//                       newels and in wakes down the banister posts
//   a surge             a breaking bore: a churning white wall (SURGE_H) that fills the steps as it comes down, spray
//                       thrown ahead of it, a long foamy tail
//   the gap (setGap)    no running water over the missing treads; the water off the upper edge goes down as one sheet
//                       to the pool in the cavity (or its floor), heavy spray where it lands; a surge goes over as a
//                       thick white mass; below the gap the flow is thinner (GAP_PASS), fed only by what splashes over
// Spray and mist (water/Spray.js): lit particles (dull in the dark, glowing only where a light shines through them),
// droplets stretched along their motion: off every roller, at the shore, at the arches, off the free fall, ahead of a
// surge; mist hanging over the flights. All arrays are bounded; nothing is allocated per frame.
//
//   new StairWater(parent)
//   setFlow(k)            0 dry .. 1 the steady flow (NaN ignored, clamped); flow: number
//   surge(strength = 1)   -> id: a surge enters at the top (x = X1) and travels down at surgeSpeed (m/s); on the hall
//                         floor it spreads and dies within a few metres (at once where it meets the pool). Strength
//                         is clamped to 0.2 .. 2 (NaN = 1). At most SURGE_SLOTS at once: a new one replaces the
//                         oldest. (fromX, optional: start the front further down, for previews and tests.) With the gap
//                         open it goes over the edge into the cavity and only GAP_PASS of it runs on below.
//   surges                [{ id, x, strength }] the live fronts (x along the stairs now, strength as it is now there)
//   surgeSpeed            m/s (default 5); may be changed
//   depthAt(x)            metres of running water over the tread at x now (pool not included; 0 over the gap)
//   surfaceAt(x)          stair-local y of the water's surface at x (running water or pool, whichever is higher; over
//                         the open gap: the pool in the cavity, or its floor)
//   shoreX()              x where the pool meets the stairs (the first riser of a tread still there above it)
//   splash(x, z, strength = 1)   a burst of spray at (x, z) on the surface (rings on the pool if it lands in it)
//   column(x, z, strength = 1)   a tall column of spray thrown up where something heavy goes in (and rings)
//   setPool(level)        the pool's level (set by GrandStair from the pool): the running water is hidden under it
//   setGap(on)            the middle of the second flight is torn out (STAIRCASE.gap); gap: boolean. A StairPool built
//                         on the same parent follows it.
//   mesh, spray / mist (water/Spray.js: count, mesh), material, tex (owned textures)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { RNG, clamp } from '../../core/mathx.js';
import { HZ, X0, X1, RISE, TREADS, STAIR, ARCHES, stairHeightAt, stairSlopeAt } from './layout.js';
import { GAP, GAP_PASS, GAP_V, THROW, gapFall, treadMissing, linkOf, envUniforms, trackEnv } from './water/common.js';
import { buildRibbonGeometry, ribbonMaterial, SURGE_SLOTS } from './water/ribbon.js';
import { noiseTexture, rippleTexture, dropTexture, mistTexture } from './water/textures.js';
import { Spray } from './water/Spray.js';

export { ARCHES, SURGE_SLOTS, GAP, GAP_PASS };

export const SURGE_H = 0.68; // peak height of a strength-1 surge over the smooth slope line
const H_MIN = 0.012;
const H_MAX = 0.05;
const BIRTH = 1.2; // metres over which a new surge grows to full height after entering
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Steady thickness for a flow value. */
const thickness = (k) => (k > 0 ? H_MIN + (H_MAX - H_MIN) * k : 0);

/** Shape of a surge along x relative to its front (d = x - front: + is behind it, up the stairs). */
export function surgeProfile(d) {
  if (d < 0) return Math.exp(-(d * d) / 0.09);
  return 0.7 * Math.exp(-d / 1.8) + 0.3 * Math.exp(-(d * d) / 0.25);
}

const ARCH_MID = (ARCHES.x0 + ARCHES.x1) / 2;
const ARCH_HALF = (ARCHES.x1 - ARCHES.x0) / 2;
const ARCH_THROW = 0.68; // where the tongue out of an arch lands, from the wall

export class StairWater {
  constructor(parent) {
    this.flow = 0;
    this.surgeSpeed = 5;
    this.gap = false;
    this.surges = [];
    // fixed surge records, reused (nothing is allocated per frame)
    this._slots = Array.from({ length: SURGE_SLOTS }, () => ({ live: false, id: 0, x: 0, s0: 1, strength: 1, born: 0, acc: 0, pub: { id: 0, x: 0, strength: 0 } }));
    this._nextId = 1;
    this._pool = -10;
    this._t = 0;
    this._acc = { drops: 0, rollMist: 0, mist: 0, shore: 0, arch: 0, gap: 0, gapMist: 0, ring: 0 };
    this._rng = new RNG(4151);
    this._fall = {};
    this.tex = { noise: noiseTexture(), ripple: rippleTexture(), drop: dropTexture(), mist: mistTexture() };
    this._env = envUniforms();
    this.material = ribbonMaterial(this.tex, this._env);
    this._u = this.material.userData.uniforms;
    const { geometry, nosings } = buildRibbonGeometry();
    this._nosings = nosings;
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'StairWater:ribbon';
    this.mesh.renderOrder = 3;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    trackEnv(this.mesh, this._env);
    parent.add(this.mesh);
    this.spray = new Spray({ capacity: 1600, texture: this.tex.drop, stretch: 0.03, albedo: 0.8, maxOut: 0.7, renderOrder: 9, name: 'StairWater:spray' });
    parent.add(this.spray.mesh);
    this.mist = new Spray({ capacity: 240, texture: this.tex.mist, albedo: 0.75, maxOut: 0.62, renderOrder: 10, name: 'StairWater:mist' });
    parent.add(this.mist.mesh);
    this._link = linkOf(parent);
    this._link.water = this;
  }

  setFlow(k) {
    if (!finite(k)) return;
    this.flow = clamp(k);
  }

  setPool(level) {
    if (!finite(level)) return;
    this._pool = level;
  }

  setGap(on) {
    this.gap = !!on;
    if (this._link.pool) this._link.pool.setGap(this.gap);
  }

  surge(strength = 1, fromX = X1) {
    const s = finite(strength) ? clamp(strength, 0.2, 2) : 1;
    const x = finite(fromX) ? clamp(fromX, X0, X1) : X1;
    let slot = null;
    for (const sl of this._slots) if (!sl.live) slot = slot || sl;
    if (!slot) {
      // replace the oldest
      for (const sl of this._slots) if (!slot || sl.id < slot.id) slot = sl;
    }
    const id = this._nextId++;
    slot.live = true;
    slot.id = id;
    slot.x = x;
    slot.s0 = s;
    slot.strength = s;
    slot.born = 0;
    slot.acc = 0;
    this._syncSurges();
    // the arches burst
    for (let i = 0; i < 50 * s; i++) this._archDrop(true);
    return id;
  }

  /** The height factor of a live surge now (grows in over BIRTH m, dies on the hall floor / in the pool). */
  _effective(sg) {
    const birth = sg.x < X1 - BIRTH ? 1 : clamp((X1 - sg.x) / BIRTH, 0.25, 1);
    return sg.strength * birth;
  }

  /** What is left of the water at x when the gap is open: 1 above it, 0 over it, GAP_PASS below it. */
  _gapMul(x) {
    if (!this.gap || x >= GAP.x1) return 1;
    return x >= GAP.x0 ? 0 : GAP_PASS;
  }

  _syncSurges() {
    // live fronts in the order they came (oldest first); the public records are reused
    const out = this.surges;
    out.length = 0;
    for (let pass = 0; pass < SURGE_SLOTS; pass++) {
      let best = null;
      for (const sl of this._slots) if (sl.live && (!out.length || sl.id > out[out.length - 1].id) && (!best || sl.id < best.id)) best = sl;
      if (!best) break;
      best.pub.id = best.id;
      best.pub.x = best.x;
      best.pub.strength = this._effective(best) * (this.gap && best.x < GAP.x1 ? GAP_PASS : 1);
      out.push(best.pub);
    }
  }

  _bump(x) {
    let b = 0;
    for (const sg of this._slots) if (sg.live) b += SURGE_H * this._effective(sg) * surgeProfile(x - sg.x);
    return b * this._gapMul(x);
  }

  depthAt(x) {
    if (!finite(x)) return 0;
    if (this.gap && x >= GAP.x0 && x < GAP.x1) return 0;
    const bed = stairHeightAt(x);
    const h = thickness(this.flow) * (this.gap && x < GAP.x0 ? GAP_PASS : 1);
    const bump = this._bump(x);
    if (h <= 0 && bump <= 1e-4) return 0;
    const surf = Math.max(bed + h, stairSlopeAt(x) + bump + h * 0.5);
    return Math.max(0, surf - bed);
  }

  surfaceAt(x) {
    if (!finite(x)) return 0;
    if (this.gap && x >= GAP.x0 && x < GAP.x1) return Math.max(this._pool, 0);
    return Math.max(stairHeightAt(x) + this.depthAt(x), this._pool);
  }

  shoreX() {
    const lv = this._pool;
    if (lv <= 0) return X0;
    for (const t of TREADS) if (t.y > lv && !treadMissing(t, this.gap)) return t.x0;
    return X1;
  }

  splash(x, z, strength = 1) {
    if (!finite(x) || !finite(z)) return;
    const k = finite(strength) ? clamp(strength, 0, 3) : 1;
    const y = this.surfaceAt(x);
    const r = this._rng;
    const n = Math.round(14 + 46 * k);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.5, 2.2) * (0.6 + k * 0.5);
      this.spray.emit(
        x + Math.cos(a) * 0.12, y + 0.03, z + Math.sin(a) * 0.12,
        Math.cos(a) * sp * 0.6, r.range(1.5, 3.8) * (0.6 + 0.4 * k), Math.sin(a) * sp * 0.6,
        r.range(0.4, 0.9), r.range(0.03, 0.06), r.range(0.06, 0.12) * (0.7 + 0.3 * k), r.range(0.6, 0.9), -9.8, 0.5,
      );
    }
    for (let i = 0; i < 3 + 4 * k; i++) {
      this.mist.emit(
        x + r.range(-0.2, 0.2), y + 0.15, z + r.range(-0.2, 0.2),
        r.range(-0.4, 0.4), r.range(0.3, 0.9), r.range(-0.4, 0.4),
        r.range(0.9, 1.5), 0.3, r.range(0.9, 1.4) * (0.6 + 0.4 * k), 0.12, 0.1, 1.2, r.range(-0.4, 0.4),
      );
    }
    const pool = this._link.pool;
    if (pool && this._pool > 0 && Math.abs(y - this._pool) < 0.03) pool.kick(x, z, k);
  }

  /**
   * A column of spray thrown straight up where something heavy goes into the water at (x, z): a tall narrow plume of
   * drops falling back, a skirt of spray round its foot, a cloud of mist, rings on the pool.
   */
  column(x, z, strength = 1) {
    if (!finite(x) || !finite(z)) return;
    const k = finite(strength) ? clamp(strength, 0, 2.5) : 1;
    const y = this.surfaceAt(x);
    const r = this._rng;
    const n = Math.round(90 + 140 * k);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2);
      const rad = r.range(0, 0.35) * r.range(0.4, 1);
      const up = r.chance(0.7);
      const vy = up ? r.range(3.5, 7.5) * (0.65 + 0.35 * k) : r.range(1.2, 3);
      const out = up ? r.range(0.1, 0.7) : r.range(1, 2.6);
      this.spray.emit(
        x + Math.cos(a) * rad, y + 0.05, z + Math.sin(a) * rad,
        Math.cos(a) * out, vy, Math.sin(a) * out,
        r.range(0.7, 1.5), r.range(0.03, 0.07), r.range(0.08, 0.16), r.range(0.65, 0.95), -9.8, 0.25,
      );
    }
    for (let i = 0; i < 10 + 10 * k; i++) {
      this.mist.emit(
        x + r.range(-0.4, 0.4), y + r.range(0.2, 1.6) * k, z + r.range(-0.4, 0.4),
        r.range(-0.5, 0.5), r.range(0.4, 1.4), r.range(-0.5, 0.5),
        r.range(1.4, 2.4), 0.5, r.range(1.4, 2.4) * (0.6 + 0.4 * k), 0.16, 0.1, 0.8, r.range(-0.4, 0.4),
      );
    }
    const pool = this._link.pool;
    if (pool && this._pool > 0) for (let i = 0; i < 3; i++) pool.kick(x + r.range(-0.3, 0.3), z + r.range(-0.3, 0.3), 2.2 * k);
  }

  /** One droplet off an arch cascade (burst: a surge bursting through). */
  _archDrop(burst = false) {
    const r = this._rng;
    const s = r.sign();
    const x = ARCH_MID + r.range(-ARCH_HALF, ARCH_HALF) * 0.95;
    const top = STAIR.topY;
    const y0 = Math.max(top, this._pool);
    if (r.chance(burst ? 0.6 : 0.3)) {
      // off the sill and the tongue
      const ft = r.range(0, 1);
      this.spray.emit(
        x, top + ARCHES.sill + 0.2 - 0.47 * ft * ft, s * (HZ - ARCH_THROW * ft),
        r.range(-0.3, 0.3), r.range(-0.4, burst ? 2.5 : 0.8), -s * r.range(1.4, burst ? 3.5 : 2.4),
        r.range(0.25, 0.5), r.range(0.025, 0.05), r.range(0.05, 0.1), burst ? 0.8 : 0.55, -9.8, 0.4,
      );
    } else {
      // where the tongue lands
      this.spray.emit(
        x + r.range(-0.1, 0.1), y0 + 0.06, s * (HZ - ARCH_THROW - r.range(-0.1, 0.2)),
        r.range(-0.9, 0.9), r.range(0.8, burst ? 3.4 : 2.2), -s * r.range(0.2, burst ? 2.6 : 1.6),
        r.range(0.3, 0.6), r.range(0.03, 0.06), r.range(0.07, 0.14), burst ? 0.85 : 0.65, -9.8, 0.4,
      );
    }
  }

  _emit(h) {
    const r = this._rng;
    const k = this.flow;
    const pool = this._pool;
    const H = thickness(k);
    const sp = this.spray;
    const mi = this.mist;
    const N = this._nosings;
    // off every roller: droplets thrown up and on downstream, and a breath of mist
    this._acc.drops += (k > 0 ? 80 + 340 * k : 0) * h;
    let guard = 0;
    while (this._acc.drops >= 1 && guard++ < 200) {
      this._acc.drops -= 1;
      const n = N[r.int(0, N.length - 1)];
      if (n.yl + H < pool) continue;
      if (this.gap && n.region === 1) continue;
      if (this.gap && n.region === 2 && !r.chance(GAP_PASS)) continue;
      sp.emit(
        n.xl - r.range(-0.01, 0.06), n.yl + H + 0.015, r.range(-HZ + 0.05, HZ - 0.05),
        -r.range(1.0, 3.0), r.range(0.5, 1.9) * (0.6 + 0.4 * k), r.range(-0.35, 0.35),
        r.range(0.18, 0.4), r.range(0.015, 0.03), r.range(0.03, 0.055), r.range(0.5, 0.8), -9.8, 0.3,
      );
    }
    this._acc.rollMist += 28 * k * h;
    guard = 0;
    while (this._acc.rollMist >= 1 && guard++ < 20) {
      this._acc.rollMist -= 1;
      const n = N[r.int(0, N.length - 1)];
      if (n.yl < pool || (this.gap && n.region === 1)) continue;
      mi.emit(
        n.xl, n.yl + 0.08, r.range(-HZ + 0.2, HZ - 0.2),
        -r.range(0.8, 1.6), r.range(0.15, 0.45), r.range(-0.15, 0.15),
        r.range(0.8, 1.3), 0.3, r.range(0.7, 1.1), 0.045, 0.15, 1.0, r.range(-0.3, 0.3),
      );
    }
    // mist hanging over the flights
    this._acc.mist += 15 * k * h;
    guard = 0;
    while (this._acc.mist >= 1 && guard++ < 20) {
      this._acc.mist -= 1;
      const x = r.range(STAIR.f1x0, STAIR.f2x1);
      const y = stairSlopeAt(x) + r.range(0.1, 0.45);
      if (y < pool + 0.05 || (this.gap && x > GAP.x0 && x < GAP.x1)) continue;
      mi.emit(
        x, y, r.range(-HZ + 0.3, HZ - 0.3),
        -r.range(0.4, 0.9), r.range(0.02, 0.15), r.range(-0.1, 0.1),
        r.range(2.0, 3.0), 0.5, r.range(1.1, 1.8), 0.06, 0.03, 0.4, r.range(-0.2, 0.2),
      );
    }
    // where the falling water plunges into the pool: a boiling white zone throwing spray
    const sx = this.shoreX();
    const gapShore = this.gap && Math.abs(sx - GAP.x1) < 1e-6;
    if (pool > 0 && sx > X0 && sx < X1 && !gapShore) {
      const feed = this.gap && sx < GAP.x0 ? GAP_PASS : 1;
      const ix = sx - THROW;
      this._acc.shore += 110 * k * feed * h;
      guard = 0;
      while (this._acc.shore >= 1 && guard++ < 60) {
        this._acc.shore -= 1;
        if (r.chance(0.18)) {
          mi.emit(
            ix - r.range(0, 0.7), pool + 0.12, r.range(-HZ + 0.2, HZ - 0.2),
            -r.range(0.2, 0.7), r.range(0.15, 0.45), r.range(-0.2, 0.2),
            r.range(1.2, 2.0), 0.45, r.range(1.1, 1.8), 0.11, 0.06, 0.8, r.range(-0.3, 0.3),
          );
        } else {
          sp.emit(
            ix - r.range(-0.05, 0.45), pool + 0.02, r.range(-HZ + 0.05, HZ - 0.05),
            -r.range(-0.3, 1.4), r.range(0.8, 2.6), r.range(-0.5, 0.5),
            r.range(0.3, 0.6), r.range(0.03, 0.06), r.range(0.08, 0.15), r.range(0.55, 0.85), -9.8, 0.4,
          );
        }
      }
    }
    // the cascades out of the arches
    this._acc.arch += 90 * k * h;
    guard = 0;
    while (this._acc.arch >= 1 && guard++ < 40) {
      this._acc.arch -= 1;
      this._archDrop(false);
    }
    // the free fall at the gap: drops peeling off the sheet, heavy spray where it lands, mist out of the cavity
    if (this.gap && k > 0) {
      const gf = gapFall(pool, this._fall);
      const T = Math.sqrt((2 * gf.drop) / 9.81);
      const edge = this._bump(GAP.x1 + 1e-4) / SURGE_H;
      this._acc.gap += (340 * k + 500 * Math.min(edge, 1.5)) * h;
      // rings spreading over the pool from where it comes down
      this._acc.ring += 2.6 * k * h;
      if (this._acc.ring >= 1) {
        this._acc.ring -= 1;
        const lp = this._link.pool;
        if (lp && pool > 0.02 && gf.yl >= pool - 0.01) lp.kick(gf.xl + r.range(-0.3, 0.3), r.range(-HZ + 0.6, HZ - 0.6), 0.7 + 0.4 * k);
      }
      guard = 0;
      while (this._acc.gap >= 1 && guard++ < 160) {
        this._acc.gap -= 1;
        if (r.chance(0.45)) {
          const ft = r.range(0.15, 1);
          sp.emit(
            gf.x0 - gf.throw * ft, gf.y0 - gf.drop * ft * ft, r.range(-HZ + 0.05, HZ - 0.05),
            -GAP_V + r.range(-0.5, 0.6), -9.81 * T * ft + r.range(-0.2, 0.8), r.range(-0.4, 0.4),
            r.range(0.2, 0.45), r.range(0.02, 0.04), r.range(0.05, 0.1), r.range(0.45, 0.75), -9.8, 0.2,
          );
        } else {
          sp.emit(
            gf.xl + r.range(-0.35, 0.35), gf.yl + 0.04, r.range(-HZ + 0.05, HZ - 0.05),
            r.range(-2.2, 1.6), r.range(1.4, 4.2) * (1 + 0.3 * edge), r.range(-1.0, 1.0),
            r.range(0.35, 0.8), r.range(0.03, 0.06), r.range(0.08, 0.16), r.range(0.55, 0.85), -9.8, 0.35,
          );
        }
      }
      this._acc.gapMist += (30 * k + 30 * Math.min(edge, 1.5)) * h;
      guard = 0;
      while (this._acc.gapMist >= 1 && guard++ < 20) {
        this._acc.gapMist -= 1;
        mi.emit(
          gf.xl + r.range(-0.6, 0.6), gf.yl + r.range(0.1, 0.6), r.range(-HZ + 0.3, HZ - 0.3),
          r.range(-0.4, 0.3), r.range(0.4, 1.0), r.range(-0.2, 0.2),
          r.range(1.4, 2.4), 0.5, r.range(1.3, 2.2), 0.09, 0.15, 0.6, r.range(-0.3, 0.3),
        );
      }
    }
    // surge fronts: a breaking wall of white water throwing spray ahead of itself
    for (const sg of this._slots) {
      if (!sg.live) continue;
      const e = this._effective(sg) * this._gapMul(sg.x);
      if (e <= 0.01) continue;
      sg.acc += 560 * e * h;
      const base = stairSlopeAt(sg.x);
      guard = 0;
      while (sg.acc >= 1 && guard++ < 120) {
        sg.acc -= 1;
        if (base + 0.1 < pool) {
          sg.acc = 0;
          break;
        }
        const top = SURGE_H * e;
        if (r.chance(0.16)) {
          mi.emit(
            sg.x + r.range(-0.3, 0.4), base + top * r.range(0.5, 1.1) + RISE * 0.5, r.range(-HZ + 0.2, HZ - 0.2),
            -this.surgeSpeed * r.range(0.45, 0.8), r.range(0.3, 1.1), r.range(-0.4, 0.4),
            r.range(0.8, 1.3), 0.5, r.range(1.4, 2.4) * (0.6 + 0.4 * e), 0.16, -0.4, 1.0, r.range(-0.5, 0.5),
          );
        } else {
          sp.emit(
            sg.x + r.range(-0.2, 0.35), base + top * r.range(0.45, 1.15) + RISE * 0.5, r.range(-HZ + 0.05, HZ - 0.05),
            -this.surgeSpeed * r.range(0.7, 1.25), r.range(0.8, 3.6) * (0.6 + 0.4 * e), r.range(-0.9, 0.9),
            r.range(0.3, 0.6), r.range(0.02, 0.04), r.range(0.04, 0.09), r.range(0.45, 0.75), -9.8, 0.35,
          );
        }
      }
    }
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    // surges travel down, spread over the hall floor and die (at once where they meet the pool)
    const shore = this.shoreX();
    const speed = finite(this.surgeSpeed) && this.surgeSpeed > 0 ? this.surgeSpeed : 5;
    const r = this._rng;
    const lp = this._link.pool;
    for (const sg of this._slots) {
      if (!sg.live) continue;
      const was = sg.x;
      sg.x -= speed * h;
      sg.born += h;
      if (sg.x < STAIR.f1x0) sg.strength = sg.s0 * clamp(1 + (sg.x - STAIR.f1x0) / 3.2);
      // over the edge of the gap: a thick white mass into the cavity
      if (this.gap && was >= GAP.x1 && sg.x < GAP.x1) {
        const gf = gapFall(this._pool, this._fall);
        for (let i = 0; i < 5; i++) this.splash(gf.xl + r.range(-0.3, 0.3), r.range(-HZ + 0.5, HZ - 0.5), 1.8 * sg.s0);
        if (lp && this._pool > 0) for (let i = 0; i < 2; i++) lp.kick(gf.xl, r.range(-1.5, 1.5), 2 * sg.s0);
      }
      if (sg.x < shore && this._pool > 0) {
        if (was >= shore) {
          for (let i = 0; i < 4; i++) this.splash(shore - 0.2, r.range(-HZ + 0.4, HZ - 0.4), 1.6 * sg.s0);
          if (lp) for (let i = 0; i < 3; i++) lp.kick(shore - 0.4, -1.5 + i * 1.5, 2 * sg.s0);
        }
        sg.strength = Math.min(sg.strength, sg.s0 * Math.exp(-(shore - sg.x) / 0.5));
      }
      if (!(sg.strength > 0.03 && sg.x > X0 - 0.5)) sg.live = false;
    }
    this._syncSurges();
    this._emit(h);
    this.spray.update(h);
    this.mist.update(h);
    // shader state
    const u = this._u;
    u.uH.value = thickness(this.flow);
    u.uTime.value = this._t;
    u.uFlow.value = this.flow;
    u.uPool.value = this._pool;
    u.uGap.value = this.gap ? 1 : 0;
    const gf = gapFall(this._pool, this._fall);
    u.uGapDrop.value = gf.drop;
    u.uGapThrow.value = gf.throw;
    u.uGapSurge.value = this.gap ? Math.min(1.5, this._bump(GAP.x1 + 1e-4) / SURGE_H) : 0;
    let i = 0;
    for (const sg of this._slots) {
      const v = u.uSurge.value[i++];
      if (sg.live) v.set(sg.x, SURGE_H * this._effective(sg), 0, 0);
      else v.set(0, 0, 0, 0);
    }
    this.mesh.visible = this.flow > 0 || this.surges.length > 0;
  }

  dispose() {
    if (this._link.water === this) this._link.water = null;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.spray.dispose();
    this.mist.dispose();
    for (const t of Object.values(this.tex)) t.dispose();
  }
}
