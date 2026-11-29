// Chairs (WP36) - the deck chairs as loose things on a sloping deck. Steamer chairs standing about, and folded ones in a
// lashed stack against the wall; when the deck tips they SLIDE, down the deck (+X, the bow) and toward the rail (+Z, the
// list), skittering round, banging off whatever is in their way, tipping over, and piling up where something stops
// them. Two instanced meshes (open, folded): two draw calls for all of them.
//
//   items: [{ kind: 'open' | 'folded', state, x, z, y, yaw, roll, vx, vz, spin, r, h }]
//            state: 'stand' (where it stands) | 'stack' (folded against the wall) | 'slide' | 'rest' | 'gone'
//            r: its footprint as a circle; h: how high it stands now (an open chair upright 0.98, tipped on its side
//            0.55; a folded one 0.14): what a jump has to clear
//   launch(i, vx = 0, vz = 0)        it starts to slide, with that push (m/s, deck-local)
//   place(i, x, z, yaw, kind?)       put it there, standing (the level brings chairs from up the deck out of the dark)
//   releaseStack(stagger = 0.35) -> number    the stack's lashing parts: its folded chairs come off it one after another
//                                    (returns how many); they then slide like the rest
//   bump(i, vx, vz)                  knocked by something (the hero, a boat): a push and a spin
//   update(dt, ax, az, mu = 0.32)    ax, az: the slope's pull along the deck (m/s^2: g sin(trim), g sin(list)); mu:
//                                    the wet teak's friction (as an acceleration share of g cos). A chair at rest only
//                                    moves again when the pull beats its grip by a margin, or it is launched / bumped.
//   moving(i) -> boolean            sliding faster than a crawl
//   positions() -> [{ x, z }]       where each is now
//   setSlide(k), slide              (kept for old callers) 0..1: launches every standing chair once k > 0
//   No chair passes through a wall, a rail, a davit, a prop or another chair: each is a circle against the set's
//   colliders and against the others, resolved every frame.

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { AFT, BOW, HZ, CHAIRS, PROPS } from './layout.js';

const G = 9.81;
const N_OPEN = 14;
const N_FOLDED = 12; // six in the lashed stack, six lying loose (the level places them)
const N_STACK = 6;
const R_OPEN = 0.46;
const R_FOLD = 0.4;

function chairGeometry(folded) {
  const b = new GeoBatch();
  const W = 0x8a6038;
  const D = 0x6a4428;
  if (folded) {
    for (const z of [-0.27, 0.27]) b.box('wood', -0.62, 0, z - 0.025, 0.62, 0.06, z + 0.025, { uv: 1, tint: D });
    for (let x = -0.55; x <= 0.56; x += 0.1) b.box('wood', x - 0.035, 0.06, -0.27, x + 0.035, 0.085, 0.27, { uv: 1, tint: W, skip: 'nz pz' });
    b.box('wood', -0.6, 0.085, -0.3, -0.5, 0.13, 0.3, { uv: 1, tint: D });
    b.box('cloth', -0.2, 0.085, -0.25, 0.4, 0.12, 0.25, { tint: 0x6a5040 });
    return mergeKeys(b, ['wood', 'cloth']);
  }
  // the side rails, sloping from the seat down to the foot, the back raised behind
  const seatY = 0.36;
  for (const z of [-0.29, 0.29]) {
    b.box('wood', -0.48, seatY - 0.06, z - 0.025, 0.78, seatY - 0.01, z + 0.025, { uv: 1, tint: D });
    b.cyl('wood', 0.022, [-0.46, seatY, z], [-0.82, 0.98, z], { seg: 4, tint: D });
    b.box('wood', -0.56, 0, z - 0.022, -0.51, seatY, z + 0.022, { uv: 1, tint: D, skip: 'ny' });
    b.box('wood', 0.72, 0, z - 0.022, 0.77, seatY - 0.03, z + 0.022, { uv: 1, tint: D, skip: 'ny' });
    b.box('wood', 0.05, 0, z - 0.02, 0.09, seatY - 0.04, z + 0.02, { uv: 1, tint: D, skip: 'ny' });
    b.box('wood', -0.56, 0.58, z - 0.035, 0.02, 0.61, z + 0.035, { uv: 1, tint: W });
    b.box('wood', -0.02, seatY, z - 0.018, 0.015, 0.58, z + 0.018, { uv: 1, tint: D });
  }
  for (let x = -0.42; x <= 0.76; x += 0.13) b.box('wood', x - 0.045, seatY - 0.01, -0.27, x + 0.045, seatY + 0.012, 0.27, { uv: 1, tint: W, skip: 'nz pz' });
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const x = -0.46 + (-0.82 + 0.46) * t;
    const y = seatY + (0.98 - seatY) * t;
    b.geo('wood', new THREE.BoxGeometry(0.09, 0.022, 0.55), { at: [x, y + 0.012, 0], rot: [0, 0, Math.atan2(0.98 - seatY, -0.36) - Math.PI / 2], tint: W });
  }
  b.geo('cloth', new THREE.BoxGeometry(0.75, 0.04, 0.58), { at: [0.1, seatY + 0.03, 0], rot: [0, 0, -0.04], tint: 0x5a3a30 });
  return mergeKeys(b, ['wood', 'cloth']);
}

/** One geometry from several GeoBatch buckets (the instanced chairs draw with the wood material only). */
function mergeKeys(b, keys) {
  const parts = keys.map((k) => b.geometry(k)).filter(Boolean);
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const total = parts.reduce((s, p) => s + p.attributes[name].array.length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const p of parts) {
      arr.set(p.attributes[name].array, o);
      o += p.attributes[name].array.length;
    }
    g.setAttribute(name, new THREE.BufferAttribute(arr, parts[0].attributes[name].itemSize));
  }
  const idx = [];
  let base = 0;
  for (const p of parts) {
    for (const i of p.index.array) idx.push(i + base);
    base += p.attributes.position.count;
  }
  g.setIndex(idx);
  for (const p of parts) p.dispose();
  b.buckets.clear();
  return g;
}

export class Chairs {
  constructor(parent, mats, collision, rng) {
    this.group = new THREE.Group();
    this.group.name = 'chairs';
    parent.add(this.group);
    this.rng = rng;
    this._geoOpen = chairGeometry(false);
    this._geoFolded = chairGeometry(true);
    this.open = new THREE.InstancedMesh(this._geoOpen, mats.set.wood, N_OPEN);
    this.open.name = 'chairs:open';
    this.folded = new THREE.InstancedMesh(this._geoFolded, mats.set.wood, N_FOLDED);
    this.folded.name = 'chairs:folded';
    this.open.frustumCulled = false;
    this.folded.frustumCulled = false;
    this.open.castShadow = this.folded.castShadow = false;
    this.group.add(this.open, this.folded);
    this.slide = 0;
    this._solid = collision.boxes.filter((bx) => ['prop', 'davit', 'wall', 'rail', 'stairDoor', 'startDoor', 'gap'].includes(bx.tag));
    this.items = [];
    for (let i = 0; i < N_OPEN; i++) {
      const c = CHAIRS[i];
      const it = this._make('open');
      if (c) Object.assign(it, { state: 'stand', x: c.x, z: c.z, yaw: c.ry });
      this.items.push(it);
    }
    // the lashed stack: folded chairs on edge against the wall, slats to the wall
    const s = PROPS.stack;
    for (let i = 0; i < N_FOLDED; i++) {
      const it = this._make('folded');
      if (i < N_STACK) Object.assign(it, { state: 'stack', x: s.x + (i - (N_STACK - 1) / 2) * 0.05, z: -HZ + 0.13 + i * 0.12, yaw: 0, stackI: i });
      this.items.push(it);
    }
    this._release = []; // stack chairs waiting to come off, with their delays
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._pose();
  }

  _make(kind) {
    return { kind, state: 'gone', x: 0, z: 0, y: 0, yaw: 0, roll: 0, rollTo: 0, vx: 0, vz: 0, spin: 0, r: kind === 'open' ? R_OPEN : R_FOLD, h: kind === 'open' ? 0.98 : 0.14, hits: 0 };
  }

  get count() {
    return this.items.length;
  }

  launch(i, vx = 0, vz = 0) {
    const it = this.items[i];
    if (!it || it.state === 'gone') return;
    if (it.state === 'stack') this._offStack(it);
    it.state = 'slide';
    it.vx += vx;
    it.vz += vz;
    it.spin += this.rng.range(-2.5, 2.5);
  }

  place(i, x, z, yaw = 0, kind) {
    const it = this.items[i];
    if (!it) return;
    if (kind && kind !== it.kind) return;
    Object.assign(it, { state: 'stand', x, z, y: 0, yaw, roll: 0, rollTo: 0, vx: 0, vz: 0, spin: 0 });
    it.h = it.kind === 'open' ? 0.98 : 0.14;
    this._pose();
  }

  releaseStack(stagger = 0.35) {
    let n = 0;
    for (const it of this.items) {
      if (it.state !== 'stack') continue;
      this._release.push({ it, t: n * stagger + this.rng.range(0, 0.08) });
      n++;
    }
    return n;
  }

  _offStack(it) {
    // it falls flat off the stack, on to the deck in front of it
    it.state = 'slide';
    it.z = Math.max(it.z, -HZ + 0.62);
    it.yaw = this.rng.range(-0.4, 0.4);
    it.vz += 0.6;
  }

  bump(i, vx, vz) {
    const it = this.items[i];
    if (!it || it.state === 'gone') return;
    if (it.state === 'stack') this._offStack(it);
    it.state = 'slide';
    it.vx += vx;
    it.vz += vz;
    it.spin += this.rng.range(-4, 4);
    if (it.kind === 'open' && it.rollTo === 0 && this.rng.chance(0.6)) this._tip(it);
  }

  _tip(it) {
    it.rollTo = this.rng.chance(0.5) ? 1.45 : -1.45;
    it.h = 0.55;
  }

  moving(i) {
    const it = this.items[i];
    return !!it && it.state === 'slide' && Math.hypot(it.vx, it.vz) > 0.25;
  }

  positions() {
    return this.items.filter((it) => it.kind === 'open').map((it) => ({ x: it.x, z: it.z }));
  }

  setSlide(k) {
    if (typeof k !== 'number' || Number.isNaN(k)) return;
    this.slide = clamp(k);
    if (this.slide > 0) this.items.forEach((it, i) => it.state === 'stand' && this.launch(i, 0.3, 0.1));
  }

  update(dt, ax = 0, az = 0, mu = 0.32) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    // stack chairs coming off in turn
    for (let k = this._release.length - 1; k >= 0; k--) {
      const r = this._release[k];
      r.t -= h;
      if (r.t <= 0) {
        this._release.splice(k, 1);
        if (r.it.state === 'stack') {
          this._offStack(r.it);
          r.it.vx += 0.8;
        }
      }
    }
    const pull = Math.hypot(ax, az);
    const grip = mu * G;
    for (const it of this.items) {
      if (it.state === 'gone' || it.state === 'stack') continue;
      if (it.state === 'stand' || it.state === 'rest') {
        // at rest it holds until the slope's pull beats its grip by a margin
        if (pull > grip * 1.15) it.state = 'slide';
        else continue;
      }
      // sliding: the slope's pull, less friction against the way it goes
      const sp = Math.hypot(it.vx, it.vz);
      it.vx += ax * h;
      it.vz += az * h;
      if (sp > 1e-4) {
        const f = Math.min(sp, grip * 0.55 * h);
        it.vx -= (it.vx / sp) * f;
        it.vz -= (it.vz / sp) * f;
      }
      it.x += it.vx * h;
      it.z += it.vz * h;
      it.yaw += it.spin * h;
      it.spin *= Math.exp(-1.2 * h);
      this._collide(it);
      if (Math.hypot(it.vx, it.vz) < 0.03 && pull < grip) {
        it.vx = it.vz = 0;
        it.state = 'rest';
      }
    }
    // the chairs against each other
    const L = this.items;
    for (let a = 0; a < L.length; a++) {
      const A = L[a];
      if (A.state === 'gone' || A.state === 'stack') continue;
      for (let b = a + 1; b < L.length; b++) {
        const B = L[b];
        if (B.state === 'gone' || B.state === 'stack') continue;
        const dx = B.x - A.x;
        const dz = B.z - A.z;
        const d = Math.hypot(dx, dz);
        const min = (A.r + B.r) * 0.85;
        if (d >= min || d < 1e-5) continue;
        const nx = dx / d;
        const nz = dz / d;
        const push = (min - d) / 2;
        A.x -= nx * push;
        A.z -= nz * push;
        B.x += nx * push;
        B.z += nz * push;
        const rel = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
        if (rel < 0) {
          const j = -rel * 0.65;
          A.vx -= nx * j;
          A.vz -= nz * j;
          B.vx += nx * j;
          B.vz += nz * j;
          if (-rel > 1.2) {
            A.spin += this.rng.range(-3, 3);
            B.spin += this.rng.range(-3, 3);
            if (A.kind === 'open' && A.rollTo === 0 && this.rng.chance(0.3)) this._tip(A);
            if (B.kind === 'open' && B.rollTo === 0 && this.rng.chance(0.3)) this._tip(B);
          }
        }
        if (A.state === 'rest' && Math.hypot(A.vx, A.vz) > 0.1) A.state = 'slide';
        if (B.state === 'rest' && Math.hypot(B.vx, B.vz) > 0.1) B.state = 'slide';
      }
    }
    for (const it of this.items) it.roll += (it.rollTo - it.roll) * Math.min(1, h * 7);
    this._pose();
  }

  /** A circle against the set's boxes and the deck's ends: pushed out, the speed into the box mostly lost. */
  _collide(it) {
    const r = it.r * 0.85;
    for (const bx of this._solid) {
      if (bx.enabled === false) continue;
      const cx = Math.max(bx.min.x, Math.min(it.x, bx.max.x));
      const cz = Math.max(bx.min.z, Math.min(it.z, bx.max.z));
      const dx = it.x - cx;
      const dz = it.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      let nx;
      let nz;
      let d = Math.sqrt(d2);
      if (d < 1e-5) {
        // the centre is inside the box: out by the nearest face
        const faces = [it.x - bx.min.x, bx.max.x - it.x, it.z - bx.min.z, bx.max.z - it.z];
        const m = faces.indexOf(Math.min(...faces));
        nx = m === 0 ? -1 : m === 1 ? 1 : 0;
        nz = m === 2 ? -1 : m === 3 ? 1 : 0;
        d = -faces[m];
      } else {
        nx = dx / d;
        nz = dz / d;
      }
      it.x += nx * (r - d);
      it.z += nz * (r - d);
      const vn = it.vx * nx + it.vz * nz;
      if (vn < 0) {
        it.vx -= (1.3 * vn) * nx;
        it.vz -= (1.3 * vn) * nz;
        it.vx *= 0.75;
        it.vz *= 0.75;
        if (vn < -1.2) {
          it.spin += this.rng.range(-4, 4);
          it.hits++;
          if (it.kind === 'open' && it.rollTo === 0 && this.rng.chance(0.5)) this._tip(it);
        }
      }
    }
    // the deck's ends and sides (the rail and the wall are colliders too: this is the last word)
    const lo = AFT + r;
    const hi = BOW - r;
    if (it.x < lo) {
      it.x = lo;
      it.vx = Math.abs(it.vx) * 0.3;
    }
    if (it.x > hi) {
      it.x = hi;
      it.vx = -Math.abs(it.vx) * 0.2;
    }
    it.z = clamp(it.z, -HZ + r, HZ - r);
  }

  _pose() {
    const m = this._m;
    let io = 0;
    let fo = 0;
    for (const it of this.items) {
      const mesh = it.kind === 'open' ? this.open : this.folded;
      const idx = it.kind === 'open' ? io++ : fo++;
      if (it.state === 'gone') {
        m.makeScale(0, 0, 0);
        mesh.setMatrixAt(idx, m);
        continue;
      }
      if (it.state === 'stack') {
        // on edge against the wall, each leant a little further out at the top than the one behind it
        this._e.set(-1.32 + (it.stackI || 0) * 0.03, 0, 0, 'XYZ');
        this._p.set(it.x, 0.3, it.z);
      } else {
        // on its side when tipped (the side rails are 0.29 out: lifted by that), a little skitter while it moves
        const sp = Math.hypot(it.vx, it.vz);
        const jig = it.state === 'slide' ? Math.min(0.08, sp * 0.02) * Math.sin(it.x * 9 + it.z * 7) : 0;
        this._e.set(it.roll + jig, it.yaw, jig * 0.5, 'YXZ');
        this._p.set(it.x, it.kind === 'open' ? 0.29 * Math.abs(Math.sin(it.roll)) : 0, it.z);
      }
      this._q.setFromEuler(this._e);
      m.compose(this._p, this._q, this._s);
      mesh.setMatrixAt(idx, m);
    }
    this.open.instanceMatrix.needsUpdate = true;
    this.folded.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this._geoOpen.dispose();
    this._geoFolded.dispose();
  }
}
