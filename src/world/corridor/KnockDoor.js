// KnockDoor - C-49, the working door of chapter 2 (beats 3 to 5): shut, a wooden wedge driven under its corridor
// side at the latch end, and the cabin behind it full of water to the ceiling. See the contract in Corridor.js.
//
// Built in its own frame: `group` is the hinge pivot on the aft edge of the leaf at the corridor face of the wall;
// the leaf spans local x 0..width (hinge -> latch, toward the bow), y 0..height, z 0..thickness (+Z = cabin side)
// and swings out into the corridor (positive rotation.y) until it lies back against the wall (LEAF.openDeg).
// Springs only, driven from update(dt); nothing here knows about the player or the level.

import * as THREE from 'three';
import { DEG, RNG, clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { atlasRect } from '../cabin/paint.js';
import { buildLeaf } from './build/leaf.js';
import { D, LEAF, STBD, leafPivot } from './layout.js';

const W = D.width;
const OPEN = LEAF.openDeg;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** A stout door wedge, 30 cm long, 7 cm at the thick end; local origin at the thick end on the floor, thin end +Z. */
function wedgeGeometry(len = 0.3, high = 0.07, wide = 0.055) {
  const g = new THREE.BufferGeometry();
  const x0 = -wide / 2;
  const x1 = wide / 2;
  const P = [
    [x0, 0, 0], [x1, 0, 0], [x1, high, 0], [x0, high, 0], // thick end
    [x0, 0, len], [x1, 0, len], [x1, 0.005, len], [x0, 0.005, len], // thin end
  ]; // prettier-ignore
  const faces = [
    [0, 3, 2, 1], // thick end (faces -Z)
    [3, 7, 6, 2], // slope
    [0, 1, 5, 4], // bottom
    [0, 4, 7, 3], // side -X
    [1, 2, 6, 5], // side +X
    [4, 5, 6, 7], // thin end
  ];
  const pos = [];
  const uv = [];
  for (const f of faces) {
    for (const i of [f[0], f[1], f[2], f[0], f[2], f[3]]) {
      pos.push(...P[i]);
      uv.push(P[i][2] / len, (P[i][0] - x0) / wide * 0.5 + P[i][1] / high * 0.5);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export class KnockDoor {
  /**
   * @param {{ group: THREE.Group }} owner   the corridor (its group is the parent)
   * @param {ReturnType<import('./materials.js').makeCorridorMaterials>} mats
   * @param {import('../../core/particles.js').ParticleSystem} fx   dust / chips
   * @param {{ x: number, n: number }} door
   * @param {{ shut: object, open: object }} boxes   colliders 'knockDoor' / 'knockDoorOpen'
   */
  constructor(owner, mats, fx, door, boxes) {
    this.n = door.n;
    this.x = door.x;
    this.side = 1;
    this.fx = fx;
    this._boxes = boxes;
    this._rng = new RNG(4949);
    this._angle = 0; // degrees, + = out into the corridor
    this._vel = 0;
    this._target = 0;
    this._burst = false;
    this._bow = 0;
    this._bowVel = 0;
    this._jud = 0; // judder envelope (rattle / thud)
    this._t = 0;
    this._bowU = mats.bow.uBow;
    this._geos = [];
    this.wedgeK = 0;
    this.wedgePulled = false;
    /** true once the set no longer moves the wedge (after pullWedge() or the burst): hide / reparent it freely. */
    this.wedgeFree = false;
    this._rock = 0;
    this._rockVel = 0;
    this._rockSign = 1;

    const pv = leafPivot(door.x);
    this.pivot = pv;
    this.group = new THREE.Group();
    this.group.name = `KnockDoor:C-${door.n}`;
    this.group.position.set(pv.x, 0, pv.z);
    const lb = new GeoBatch();
    buildLeaf(lb, door.n);
    this.leaf = this._keep(lb.build((k) => mats.leaf[k], this.group, 'knockLeaf'));
    for (const m of this.leaf) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    owner.group.add(this.group);

    // the latch jamb torn out when it goes (hidden until then)
    const raw = atlasRect('rawWood');
    const db = new GeoBatch();
    const x1 = door.x + W / 2;
    // (No splinters standing out of it: the owner saw them as "thorns attached to the doors" and asked for them
    // to go, 28 Nov 2026. The torn jamb is the raw-wood strip alone.)
    db.box('atlas', x1, 0.7, STBD - 0.03, x1 + 0.03, 1.4, STBD + 0.05, { uv: 'fit', rect: raw });
    this.damage = new THREE.Group();
    this.damage.name = `KnockDoor:C-${door.n}:damage`;
    this._keep(db.build((k) => mats.set[k], this.damage, 'knockDamage'));
    this.damage.visible = false;
    owner.group.add(this.damage);

    // the wedge, driven home under the latch end of the leaf
    this.wedge = new THREE.Group();
    this.wedge.name = `KnockDoor:C-${door.n}:wedge`;
    const wb = new GeoBatch();
    wb.geo('atlas', wedgeGeometry(), { rect: raw, tint: 0xe8d8b8 });
    for (const m of this._keep(wb.build((k) => mats.set[k], this.wedge, 'wedge'))) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    owner.group.add(this.wedge);
    this._wedgeHome = { x: pv.x + W - 0.07, z: STBD - 0.29 }; // thick end; the thin end is under the leaf
    /** Where a hand grips the wedge (its thick end), corridor-local. */
    this.wedgeSpot = { x: this._wedgeHome.x, y: 0.045, z: this._wedgeHome.z + 0.02 };
    /** The knob on the corridor side, corridor-local (door shut). */
    this.handle = { x: pv.x + LEAF.handleX, y: LEAF.handleY, z: pv.z - 0.058 };

    this._apply();
  }

  _keep(meshes) {
    for (const m of meshes) this._geos.push(m.geometry);
    return meshes;
  }

  /** true once the leaf has burst and swung (nearly) all the way open. */
  get isOpen() {
    return this._burst && this._angle > OPEN * 0.9;
  }

  /** Leaf angle in degrees (out into the corridor). */
  get angleDeg() {
    return this._angle;
  }

  get burst() {
    return this._burst;
  }

  /** Someone tries the handle: the leaf judders in its frame. */
  rattle(strength = 1) {
    const s = finite(strength) ? clamp(strength, 0, 2) : 1;
    if (this._burst) return;
    this._jud = Math.max(this._jud, 0.45 * s);
    this._vel += 5 * s;
    this._dust(2 + Math.round(2 * s), 0.4 * s);
  }

  /** Something heavy bumps it from inside: the leaf bows and shudders, dust puffs from the gaps, the wedge jumps. */
  thud(strength = 1) {
    const s = finite(strength) ? clamp(strength, 0, 2) : 1;
    if (this._burst) return;
    this._bowVel += 0.5 * s;
    this._vel += 26 * s;
    this._jud = Math.max(this._jud, 0.35 * s);
    if (!this.wedgeFree) this._rockVel += 3 * s * this._rockSign;
    this._rockSign = -this._rockSign;
    this._dust(4 + Math.round(6 * s), s);
    this._flakes(3 + Math.round(5 * s), s);
  }

  /** 0 = driven home .. 1 = worked loose: it rocks and backs out as k rises. NaN is ignored. */
  setWedge(k) {
    if (!finite(k) || this.wedgeFree) return;
    const v = clamp(k);
    const dk = v - this.wedgeK;
    this.wedgeK = v;
    if (Math.abs(dk) > 1e-4) {
      this._rockVel += Math.min(4, Math.abs(dk) * 30) * this._rockSign;
      this._rockSign = -this._rockSign;
    }
    // the sea behind the leaf pushes it out a hair as the wedge gives
    if (!this._burst) this._target = 0.9 * v;
    this._applyWedge();
  }

  /** Rock the wedge one way (A / D): a small kick of its spring, without moving it out. */
  rockWedge(dir = 1) {
    if (this.wedgeFree) return;
    const d = finite(dir) && dir < 0 ? -1 : 1;
    this._rockVel += 2.2 * d;
  }

  /** It comes out: it lies on the floor in front of the door, and from now on the set never moves it. */
  pullWedge() {
    if (this.wedgeFree) return;
    this.wedgePulled = true;
    this.wedgeFree = true;
    this.wedgeK = 1;
    this._rock = this._rockVel = 0;
    const w = this.wedge;
    w.position.set(this._wedgeHome.x - 0.04, 0, this._wedgeHome.z - 0.2);
    w.rotation.set(0, -0.35, 0);
    if (!this._burst) {
      this._target = 2.2; // nothing holds it now but the latch
      this._vel += 12;
    }
    this._dust(4, 0.5);
  }

  /** The leaf slams open outward under a cabin full of water and stays back against the wall. */
  burstOpen() {
    if (this._burst) return;
    this._burst = true;
    this._target = OPEN;
    this._vel = Math.max(this._vel, 0) + 620;
    this._bowVel -= 0.4;
    this.damage.visible = true;
    this._boxes.shut.enabled = false;
    if (!this.wedgeFree) {
      // flung across the corridor
      this.wedgeFree = true;
      this.wedge.position.set(this._wedgeHome.x - 0.5, 0, -0.35);
      this.wedge.rotation.set(0, 2.2, 0);
    }
    this._dust(30, 2);
    this._flakes(20, 2);
    this._splinters(40, 3);
  }

  // ------------------------------------------------------------------------------------------ effects

  _dust(n, s) {
    const r = this._rng;
    const x0 = this.pivot.x;
    for (let i = 0; i < n; i++) {
      const head = r.chance(0.3);
      const x = head ? x0 + r.range(0, W) : x0 + W + r.range(-0.06, 0.04);
      const y = head ? D.height + 0.01 : r.range(0.1, 1.9);
      this.fx.emit({
        position: [x, y, STBD - 0.03],
        velocity: [r.range(-0.2, 0.4) * s, r.range(-0.1, 0.2), -(0.2 + r.range(0, 0.5) * s)],
        life: r.range(1.1, 2.0),
        size: [0.08, 0.28 + 0.12 * s],
        color: 0x8a8274,
        alpha: 0.08,
        fadeIn: 0.1,
        fadeOut: 0.7,
        gravity: -0.12,
        drag: 1.6,
        spin: r.range(-0.8, 0.8),
      });
    }
  }

  _flakes(n, s) {
    const r = this._rng;
    for (let i = 0; i < n; i++) {
      this.fx.emit({
        position: [this.pivot.x + W + r.range(-0.03, 0.05), r.range(0.6, 2.0), STBD - 0.03],
        velocity: [r.range(-0.3, 0.3), r.range(0, 0.6), -(0.3 + r.range(0, 0.8) * s)],
        life: r.range(0.9, 1.5),
        size: r.range(0.012, 0.026),
        color: r.chance(0.6) ? 0xe4dcc8 : 0x5a2a18,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.25,
        gravity: -7,
        drag: 0.6,
        spin: r.range(-11, 11),
      });
    }
  }

  _splinters(n, s) {
    const r = this._rng;
    for (let i = 0; i < n; i++) {
      this.fx.emit({
        position: [this.pivot.x + W - r.range(0, 0.1), r.range(0.7, 1.4), STBD - r.range(0, 0.06)],
        velocity: [r.range(-0.4, 1.0) * s, r.range(-0.2, 1.0) * s, -r.range(0.3, 1.3) * s],
        life: r.range(0.8, 1.5),
        size: r.range(0.03, 0.08),
        color: r.chance(0.7) ? 0xd9b07a : 0x6a3420,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.2,
        gravity: -9.8,
        drag: 0.4,
        spin: r.range(-15, 15),
      });
    }
  }

  // ------------------------------------------------------------------------------------------ motion

  _applyWedge() {
    if (this.wedgeFree) return;
    const k = this.wedgeK;
    const w = this.wedge;
    w.position.set(this._wedgeHome.x, 0.002 * k, this._wedgeHome.z - 0.11 * k);
    // looser = sits askew; the rock spring wobbles it about its length and a little in yaw
    w.rotation.set(-0.01 * k, 0.05 * k + this._rock * 0.1, this._rock * 0.16 + 0.06 * k);
  }

  _apply() {
    const env = this._jud > 0 ? Math.min(1, this._jud / 0.3) : 0;
    const jitter = env * Math.sin(this._t * 57) * 0.35;
    this.group.rotation.y = (this._angle + jitter) * DEG;
    this._bowU.value = this._bow;
    this._applyWedge();
    const open = this._angle > OPEN * 0.85;
    if (open !== this._boxes.open.enabled) this._boxes.open.enabled = open;
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._t += h;
    const burst = this._burst;
    const k = burst ? 26 : 160;
    const c = burst ? 5 : 16;
    this._vel += (k * (this._target - this._angle) - c * this._vel) * h;
    this._angle += this._vel * h;
    // shut: the wedge and the latch allow a degree or two at most
    const max = burst ? OPEN : this.wedgeFree ? 3.2 : 0.8 + 0.8 * this.wedgeK;
    if (this._angle > max) {
      this._angle = max;
      if (this._vel > 0) this._vel *= burst ? -0.3 : -0.4;
    }
    if (this._angle < 0) {
      this._angle = 0;
      if (this._vel < 0) this._vel *= -0.25;
    }
    this._bowVel += (-420 * this._bow - 12 * this._bowVel) * h;
    this._bow += this._bowVel * h;
    this._rockVel += (-160 * this._rock - 7 * this._rockVel) * h;
    this._rock += this._rockVel * h;
    this._jud = Math.max(0, this._jud - h);
    this._apply();
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    this.group.removeFromParent();
    this.damage.removeFromParent();
    this.wedge.removeFromParent();
  }
}
