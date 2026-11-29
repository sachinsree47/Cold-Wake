// Flight2 - the middle of the grand staircase's second flight, which a sideboard riding a great surge tears out
// (Part 4, the half landing beat). Its treads (STAIRCASE.gap: from <= index < to), their risers, the carpet and the
// brass on them and the balustrade over them are PIECES (build/flights.js), merged into one mesh per material whose
// vertices are moved on the CPU only while pieces are moving (no allocation per frame). Whole, it looks exactly like
// the rest of the flight. Broken, the pieces have gone into the cavity under the flight (build/flights.js
// buildCavity: always there, hidden under the stepped surface while the flight is whole): the timber and iron sink,
// a few short chunks float on the water standing in it. The splintered rail ends (`edges`) show only while broken.
//
//   new Flight2(parent, mats, collision, pieces, edges, env)
//                       env: { level() -> the pool's y, splash(x, z, k), onChange(broken) }  (GrandStair)
//   break() -> seconds  the collapse: from the top of the hole down, the steps break loose in pieces in about 0.8 s
//                       (the number returned), with splinters and dust; they fall into the cavity, splash into the
//                       water there and sink or float. A no-op returning 0 when already broken
//   setBroken(bool)     at once (retries, tests): the pieces where they end up, or all back in place
//   broken              boolean (true from the moment break() is called)
//   gap                 { x0, x1, yNear, yFar } (layout GAP): the riser faces bounding the hole, the tread tops either side
//   box                 the 'gap' collider: wall to wall from x0 - 0.1 to x1 + 0.1, enabled while broken (it stops
//                       walkers only: camera rays pass it)
//   meshes, fx (ParticleSystem: dust and splinters), update(dt, time), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp } from '../../core/mathx.js';
import { HZ, GAP, TREADS } from './layout.js';

export const BREAK_S = 0.8;
const GRAV = 9.81;
const SETTLE_S = 0.9;
const FLOAT_DY = 0.02; // a floating chunk's centre above the water (it rides high: half its depth shows)
const FLOAT_SLOTS = [];
for (const x of [GAP.x0 + 0.45, GAP.x1 - 0.45]) for (const z of [-1.9, -0.64, 0.64, 1.9]) FLOAT_SLOTS.push({ x, z });

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _e = new THREE.Euler();

/** Merge the pieces' batches: one geometry per material key, with every piece's vertex range in each. */
function mergePieces(pieces) {
  const keys = new Map(); // key -> { parts: [{ piece, geo }] }
  pieces.forEach((p, i) => {
    p.ranges = {};
    for (const key of p.batch.buckets.keys()) {
      const g = p.batch.geometry(key);
      if (!g) continue;
      if (!keys.has(key)) keys.set(key, []);
      keys.get(key).push({ i, g });
    }
    p.batch.buckets.clear();
    p.batch = null;
  });
  const out = new Map();
  for (const [key, parts] of keys) {
    let nv = 0;
    let ni = 0;
    for (const { g } of parts) {
      nv += g.attributes.position.count;
      ni += g.index.count;
    }
    const pos = new Float32Array(nv * 3);
    const nor = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2);
    const col = new Float32Array(nv * 3);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v0 = 0;
    let i0 = 0;
    for (const { i, g } of parts) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array, v0 * 3);
      nor.set(g.attributes.normal.array, v0 * 3);
      uv.set(g.attributes.uv.array, v0 * 2);
      col.set(g.attributes.color.array, v0 * 3);
      const src = g.index.array;
      for (let k = 0; k < src.length; k++) idx[i0 + k] = src[k] + v0;
      pieces[i].ranges[key] = [v0, n];
      v0 += n;
      i0 += src.length;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    out.set(key, { geo, restPos: pos.slice(), restNor: nor.slice() });
  }
  return out;
}

export class Flight2 {
  constructor(parent, mats, collision, pieces, edges, env = {}) {
    this.broken = false;
    this.gap = { x0: GAP.x0, x1: GAP.x1, yNear: GAP.yNear, yFar: GAP.yFar };
    this.env = env;
    this._t = 0;
    this._rng = new RNG(8123);
    this.group = new THREE.Group();
    this.group.name = 'Flight2';
    parent.add(this.group);

    // ---- the pieces: one mesh per material, CPU-moved
    this.pieces = pieces;
    this._geo = mergePieces(pieces);
    this.meshes = [];
    for (const [key, d] of this._geo) {
      const m = new THREE.Mesh(d.geo, mats.set[key]);
      m.name = `flight2:${key}`;
      m.frustumCulled = false; // its pieces move; its bounds are those of the whole flight
      m.castShadow = key === 'wood' || key === 'iron';
      m.receiveShadow = true;
      this.group.add(m);
      this.meshes.push(m);
    }
    // each piece's centre and plan size from its vertices
    for (const p of pieces) {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (const [key, [v0, n]] of Object.entries(p.ranges)) {
        const a = this._geo.get(key).restPos;
        for (let k = v0; k < v0 + n; k++) {
          for (let c = 0; c < 3; c++) {
            const v = a[k * 3 + c];
            if (v < lo[c]) lo[c] = v;
            if (v > hi[c]) hi[c] = v;
          }
        }
      }
      p.c = new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
      p.half = new THREE.Vector3((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2);
      p.off = new THREE.Vector3();
      p.q = new THREE.Quaternion();
      p.v = new THREE.Vector3();
      p.w = new THREE.Vector3();
      p.phase = 'rest';
      p.delay = 0;
      p.from = { off: new THREE.Vector3(), q: new THREE.Quaternion() };
      p.to = { off: new THREE.Vector3(), q: new THREE.Quaternion() };
      p.k = 0;
      p.bob = this._rng.range(0, 6.28);
    }
    // which pieces float when they come down (short chunks of tread), and where
    const cands = pieces.filter((p) => p.kind === 'tread' && !p.stay && p.len <= 1.24);
    const slots = FLOAT_SLOTS.slice();
    for (let i = 0; i < cands.length && slots.length && i < 6; i++) {
      const p = cands[(i * 5) % cands.length];
      if (p.slot) continue;
      p.slot = slots.splice((i * 3) % slots.length, 1)[0];
    }
    // the sunk ones: a heap on the B deck floor of the cavity (all well under the lowest water the set allows)
    for (const p of pieces) {
      if (p.stay || p.slot) continue;
      const r = this._rng;
      if (p.kind === 'rail') {
        // the balustrade lies over on its side, toward the middle
        p.sink = { x: p.c.x + r.range(-0.15, 0.15), y: 0.12 + r.range(0, 0.12), z: Math.sign(p.c.z) * (HZ - 0.75), rx: Math.sign(p.c.z) * (Math.PI / 2 - 0.15), ry: r.range(-0.15, 0.15), rz: r.range(-0.1, 0.1) };
      } else {
        p.sink = { x: clamp(p.c.x + r.range(-0.5, 0.3), GAP.x0 + 0.3, GAP.x1 - 0.3), y: 0.1 + r.range(0, 0.28), z: clamp(p.c.z + r.range(-0.3, 0.3), -HZ + p.half.z * 0.5, HZ - p.half.z * 0.5), rx: r.range(-0.3, 0.3), ry: r.range(-0.4, 0.4), rz: r.range(-0.4, 0.4) };
      }
    }

    // ---- the splintered rail ends, shown only while broken
    this.edges = edges ? edges.build((k) => mats.set[k], this.group, 'flight2Edges') : [];
    for (const m of this.edges) {
      m.visible = false;
      m.castShadow = true;
    }

    // ---- dust and splinters
    this.fx = new ParticleSystem({ capacity: 360, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 11 });
    this.fx.mesh.name = 'Flight2:fx';
    this.fx.mesh.visible = false;
    this.group.add(this.fx.mesh);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.1, 0.1], color: 0xffffff, colorEnd: 0xffffff, alpha: 1, fadeIn: 0, fadeOut: 0.5, gravity: 0, drag: 0, rotation: 0, spin: 0 };

    // ---- colliders: the hole (while broken); camera-only boxes under the treads (while whole) or the cavity (broken)
    const Y0 = -1;
    // (camera rays pass it: a chase camera may hang out over the hole behind someone standing at either lip)
    this.box = collision.addBox({ min: [GAP.x0 - 0.1, Y0, -HZ], max: [GAP.x1 + 0.1, 10, HZ], tag: 'gap', enabled: false, blocksCamera: false });
    this._camWhole = TREADS.filter((t) => t.flight === 2 && t.index >= GAP.from && t.index < GAP.to).map((t) => collision.addBox({ min: [t.x0, Y0, -HZ], max: [t.x1, t.y, HZ], tag: 'stairs', blocksPlayer: false }));
    this._camBroken = collision.addBox({ min: [GAP.x0, Y0, -HZ], max: [GAP.x1, 0.9, HZ], tag: 'stairs', blocksPlayer: false, enabled: false });
    this._moving = 0;
  }

  _setState(broken) {
    this.broken = broken;
    this.box.enabled = broken;
    for (const b of this._camWhole) b.enabled = !broken;
    this._camBroken.enabled = broken;
    for (const m of this.edges) m.visible = broken;
    if (typeof this.env.onChange === 'function') this.env.onChange(broken);
  }

  break() {
    if (this.broken) return 0;
    this._setState(true);
    const r = this._rng;
    const span = GAP.x1 - GAP.x0;
    for (const p of this.pieces) {
      if (p.stay) continue;
      const fromTop = clamp((GAP.x1 - p.c.x) / span);
      p.delay = (p.kind === 'rail' ? 0.08 : 0) + 0.3 * fromTop + r.range(0, 0.1);
      p.phase = 'wait';
      p.v.set(-r.range(0.3, 1.2), r.range(-0.4, 0.7), r.range(-0.25, 0.25));
      if (p.kind === 'rail') p.v.set(-r.range(0.1, 0.5), r.range(0, 0.4), -Math.sign(p.c.z) * r.range(0.3, 0.8));
      p.w.set(r.range(-1.2, 1.2), r.range(-0.5, 0.5), r.sign() * r.range(2, 5));
      if (p.kind === 'rail') p.w.set(-Math.sign(p.c.z) * r.range(1.5, 3), r.range(-0.3, 0.3), r.range(-0.4, 0.4));
      p.splashed = false;
    }
    this._moving = this.pieces.length;
    return BREAK_S;
  }

  setBroken(on) {
    const broken = !!on;
    for (const p of this.pieces) {
      if (p.stay) continue;
      if (broken) {
        this._finalPose(p, p.to);
        p.off.copy(p.to.off);
        p.q.copy(p.to.q);
        p.phase = p.slot ? 'float' : 'sunk';
      } else {
        p.off.set(0, 0, 0);
        p.q.identity();
        p.phase = 'rest';
      }
      this._apply(p);
    }
    this._moving = 0;
    this.fx.clear();
    this._setState(broken);
    this._flush();
  }

  /** Where a piece ends up: afloat in its slot at the water (now), or on the heap. Writes { off, q }. */
  _finalPose(p, out) {
    if (p.slot) {
      const lv = this._level();
      const y = Math.max(lv + FLOAT_DY, 0.1);
      out.off.set(p.slot.x - p.c.x, y - p.c.y, p.slot.z - p.c.z);
      out.q.setFromEuler(_e.set(0.04 * Math.sin(p.bob), 0.18 * Math.sin(p.bob * 3.1), 0.03 * Math.cos(p.bob)));
    } else {
      const s = p.sink;
      out.off.set(s.x - p.c.x, s.y - p.c.y, s.z - p.c.z);
      out.q.setFromEuler(_e.set(s.rx, s.ry, s.rz));
    }
  }

  _level() {
    const lv = typeof this.env.level === 'function' ? this.env.level() : 0.95;
    return Number.isFinite(lv) ? lv : 0.95;
  }

  /** Write a piece's vertices from its rest copy: p' = q (p - c) + c + off. */
  _apply(p) {
    const cx = p.c.x + p.off.x;
    const cy = p.c.y + p.off.y;
    const cz = p.c.z + p.off.z;
    for (const [key, [v0, n]] of Object.entries(p.ranges)) {
      const d = this._geo.get(key);
      const P = d.geo.attributes.position.array;
      const N = d.geo.attributes.normal.array;
      for (let k = v0 * 3, e = (v0 + n) * 3; k < e; k += 3) {
        _v.set(d.restPos[k] - p.c.x, d.restPos[k + 1] - p.c.y, d.restPos[k + 2] - p.c.z).applyQuaternion(p.q);
        P[k] = _v.x + cx;
        P[k + 1] = _v.y + cy;
        P[k + 2] = _v.z + cz;
        _v.set(d.restNor[k], d.restNor[k + 1], d.restNor[k + 2]).applyQuaternion(p.q);
        N[k] = _v.x;
        N[k + 1] = _v.y;
        N[k + 2] = _v.z;
      }
    }
    this._dirty = true;
  }

  _flush() {
    if (!this._dirty) return;
    for (const d of this._geo.values()) {
      d.geo.attributes.position.needsUpdate = true;
      d.geo.attributes.normal.needsUpdate = true;
    }
    this._dirty = false;
  }

  _emit(x, y, z, kind) {
    const r = this._rng;
    const e = this._em;
    e.position[0] = x + r.range(-0.2, 0.2);
    e.position[1] = y;
    e.position[2] = z + r.range(-0.3, 0.3);
    if (kind === 'dust') {
      e.velocity[0] = r.range(-0.4, 0.4);
      e.velocity[1] = r.range(0.1, 0.6);
      e.velocity[2] = r.range(-0.4, 0.4);
      e.life = r.range(0.9, 1.7);
      e.size[0] = r.range(0.15, 0.3);
      e.size[1] = r.range(0.6, 1.1);
      e.color = 0x7a6a56;
      e.colorEnd = 0x5a4e40;
      e.alpha = 0.2;
      e.fadeIn = 0.1;
      e.gravity = -0.15;
      e.drag = 1.4;
      e.spin = r.range(-0.6, 0.6);
    } else {
      const sp = r.range(1, 3.2);
      e.velocity[0] = r.range(-1, 0.4) * sp;
      e.velocity[1] = r.range(0.2, 1.2) * sp;
      e.velocity[2] = r.range(-1, 1) * sp;
      e.life = r.range(0.6, 1.2);
      e.size[0] = r.range(0.02, 0.05);
      e.size[1] = e.size[0];
      e.color = r.chance(0.5) ? 0xb08458 : 0x5a3018;
      e.colorEnd = e.color;
      e.alpha = 1;
      e.fadeIn = 0;
      e.gravity = -9.8;
      e.drag = 0.3;
      e.spin = r.range(-12, 12);
    }
    e.rotation = r.range(0, 6.28);
    this.fx.emit(e);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = Number.isFinite(time) ? time : this._t + h;
    const lv = this._level();
    if (this._moving > 0) {
      let still = 0;
      for (const p of this.pieces) {
        if (p.stay || p.phase === 'rest' || p.phase === 'sunk' || p.phase === 'float') continue;
        still++;
        if (p.phase === 'wait') {
          p.delay -= h;
          if (p.delay > 0) continue;
          p.phase = 'fly';
          const cy = p.c.y;
          for (let i = 0; i < 3; i++) this._emit(p.c.x, cy, p.c.z, 'dust');
          for (let i = 0; i < 7; i++) this._emit(p.c.x, cy + 0.05, p.c.z, 'splinter');
        }
        if (p.phase === 'fly') {
          p.v.y -= GRAV * h;
          p.off.addScaledVector(p.v, h);
          // through the hole: the tread chunks keep inside it fore and aft (their long side lies across)
          const xmin = GAP.x0 + Math.min(p.half.x, 0.2) + 0.02;
          const xmax = GAP.x1 - Math.min(p.half.x, 0.2) - 0.02;
          const x = p.c.x + p.off.x;
          if (x < xmin) {
            p.off.x = xmin - p.c.x;
            p.v.x = Math.abs(p.v.x) * 0.3;
          } else if (x > xmax) {
            p.off.x = xmax - p.c.x;
            p.v.x = -Math.abs(p.v.x) * 0.3;
          }
          const wl = p.w.length();
          if (wl > 0) {
            _q.setFromAxisAngle(_v.copy(p.w).divideScalar(wl), wl * h);
            p.q.premultiply(_q);
          }
          if (p.c.y + p.off.y < lv) {
            if (!p.splashed && typeof this.env.splash === 'function') this.env.splash(p.c.x + p.off.x, p.c.z + p.off.z, p.kind === 'rail' ? 1.2 : 0.7);
            p.splashed = true;
            p.phase = 'settle';
            p.k = 0;
            p.from.off.copy(p.off);
            p.from.q.copy(p.q);
            this._finalPose(p, p.to);
          }
        }
        if (p.phase === 'settle') {
          p.k = Math.min(1, p.k + h / SETTLE_S);
          const e = 1 - (1 - p.k) * (1 - p.k);
          if (p.slot) this._finalPose(p, p.to); // the water may move under it
          p.off.lerpVectors(p.from.off, p.to.off, e);
          p.q.slerpQuaternions(p.from.q, p.to.q, e);
          if (p.k >= 1) {
            p.phase = p.slot ? 'float' : 'sunk';
            still--;
          }
        }
        this._apply(p);
      }
      this._moving = still;
    }
    // the chunks afloat ride the water and bob
    if (this.broken) {
      for (const p of this.pieces) {
        if (p.phase !== 'float') continue;
        const y = Math.max(lv + FLOAT_DY, 0.1) + 0.012 * Math.sin(this._t * 1.7 + p.bob);
        const ny = y - p.c.y;
        if (Math.abs(ny - p.off.y) < 1e-4) continue;
        p.off.y = ny;
        _q2.setFromEuler(_e.set(0.04 * Math.sin(this._t * 1.3 + p.bob), 0.18 * Math.sin(p.bob * 3.1), 0.03 * Math.cos(this._t * 1.1 + p.bob)));
        p.q.copy(_q2);
        this._apply(p);
      }
    }
    this._flush();
    this.fx.update(h);
    this.fx.mesh.visible = this.fx.count > 0;
  }

  dispose() {
    this.fx.dispose();
    for (const d of this._geo.values()) d.geo.dispose();
    for (const m of this.edges) m.geometry.dispose();
    this.group.removeFromParent();
  }
}
