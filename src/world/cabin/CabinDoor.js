// CabinDoor - the jammed mahogany door of C-47: the level's only puzzle.
// See the contract in Cabin.js. Built in its own frame: `group` is the hinge pivot on the corridor-side face of
// the leaf; the leaf spans local x 0..width, y 0..height, z 0..thickness (+Z = the cabin side) and swings
// out into the corridor (positive rotation.y). Damage is staged geometry (cracked casing, split panel,
// splinters) toggled per jam stage; dust, paint flakes and splinters come from the cabin's particle systems.

import * as THREE from 'three';
import { CABIN } from '../../config.js';
import { DEG, RNG, clamp } from '../../core/mathx.js';
import { GeoBatch } from './build/GeoBatch.js';
import { atlasRect } from './paint.js';
import { TINT } from './build/room.js';
import { spriteTexture } from '../../core/textures.js';

const D = CABIN.door;
const T = D.thickness;
const W = D.width;
const PIVOT_Z = D.wallZ - 0.06; // corridor-side face of the shut leaf
const AJAR_DEG = [0, 2.5, 7];
const HANDLE = { x: D.handleX - D.hingeX, y: D.handleY };
const A = (n) => atlasRect(n);

/** Bow displacement shape at a leaf-local point (matches the shader in materials.js). */
const bowShape = (x, y) => Math.sin(Math.PI * clamp(x / W)) * Math.sin(Math.PI * clamp(y / D.height));

export class CabinDoor {
  /**
   * @param {import('./Cabin.js').Cabin} cabin
   * @param {ReturnType<import('./materials.js').makeMaterials>} mats
   * @param {{ dust: import('../../core/particles.js').ParticleSystem, chips: import('../../core/particles.js').ParticleSystem }} fx
   */
  constructor(cabin, mats, fx) {
    this.cabin = cabin;
    this.fx = fx;
    this.openAmount = 0;
    /** Current jam stage: 0 intact, 1 cracked, 2 splintered, 3 burst. */
    this.jamStage = 0;
    this._angle = 0; // degrees, + = out into the corridor
    this._vel = 0;
    this._target = 0;
    this._burst = false;
    this._bow = 0;
    this._bowVel = 0;
    this._rattle = 0;
    this._t = 0;
    this._bowU = mats.bow.uBow;
    this._geos = [];
    this._openCol = false; // the 'doorOpen' collider (the leaf swung out into the corridor) is enabled

    this.group = new THREE.Group();
    this.group.name = 'CabinDoor';
    this.group.position.set(D.hingeX, 0, PIVOT_Z);
    this._buildLeaf(mats);
    this._buildHandle(mats);
    this._buildDamage(mats);
    this._buildLeak(mats);
    this._applyStage();
  }

  /** Corridor light spilling through the crack along the latch edge while the leaf stands ajar. */
  _buildLeak(mats) {
    const x1 = D.hingeX + D.width;
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
    this._leakMat = mats.track(new THREE.MeshBasicMaterial({ color: 0x000000, ...add }));
    const slit = new THREE.PlaneGeometry(0.012, D.height - 0.06);
    this.leak = new THREE.Mesh(slit, this._leakMat);
    this.leak.name = 'door:lightLeak';
    this.leak.position.set(x1 - 0.006, D.height / 2, D.wallZ + 0.002);
    this.leak.renderOrder = 3;
    this._spillMat = mats.track(new THREE.MeshBasicMaterial({ color: 0x000000, map: spriteTexture('soft'), ...add }));
    const spill = new THREE.PlaneGeometry(0.22, 0.9);
    spill.rotateX(-Math.PI / 2);
    this.spill = new THREE.Mesh(spill, this._spillMat);
    this.spill.name = 'door:lightSpill';
    this.spill.position.set(x1 - 0.06, 0.008, D.wallZ + 0.1);
    this.spill.renderOrder = 3;
    this._geos.push(slit, spill);
    this.cabin.group.add(this.leak, this.spill);
  }

  _keep(meshes) {
    for (const m of meshes) this._geos.push(m.geometry);
    return meshes;
  }

  _buildLeaf(mats) {
    const b = new GeoBatch();
    const cx = W / 2;
    const cy = D.height / 2;
    const lw = W - 0.008;
    const lh = D.height - 0.012;
    b.quad('door', '+z', cx, cy, T, lw, lh, { rect: [0, 0, 0.5, 1], seg: [6, 12] });
    b.quad('door', '-z', cx, cy, 0, lw, lh, { rect: [0.5, 0, 1, 1], seg: [6, 12] });
    const stile = [0.004, 0, 0.05, 1];
    b.quad('door', '+x', cx + lw / 2, cy, T / 2, T, lh, { rect: stile, seg: [1, 12] });
    b.quad('door', '-x', cx - lw / 2, cy, T / 2, T, lh, { rect: stile, seg: [1, 12] });
    b.quad('door', '+y', cx, cy + lh / 2, T / 2, lw, T, { rect: stile, seg: [6, 1] });
    b.quad('door', '-y', cx, cy - lh / 2, T / 2, lw, T, { rect: stile, seg: [6, 1] });
    // hinges (knuckles show on the corridor side), corridor knob and a brass kick plate
    for (const y of [0.28, 1.02, 1.78]) {
      b.cyl('metal', 0.011, [0, y - 0.055, -0.004], [0, y + 0.055, -0.004], { tint: TINT.brass, seg: 8 });
      b.box('metal', 0.004, y - 0.05, -0.002, 0.05, y + 0.05, 0, { tint: TINT.brass });
    }
    b.box('metal', HANDLE.x - 0.025, HANDLE.y - 0.16, -0.006, HANDLE.x + 0.025, HANDLE.y + 0.05, 0, { tint: TINT.brass });
    b.cyl('metal', 0.01, [HANDLE.x, HANDLE.y, -0.006], [HANDLE.x, HANDLE.y, -0.04], { tint: TINT.brass, seg: 6 });
    b.geo('metal', new THREE.SphereGeometry(0.03, 10, 8), { at: [HANDLE.x, HANDLE.y, -0.06], tint: TINT.brass });
    b.quad('atlas', '-z', HANDLE.x, HANDLE.y - 0.1, -0.0065, 0.012, 0.03, { rect: A('black') });
    b.quad('metal', '-z', cx, 0.13, -0.0015, lw - 0.1, 0.18, { tint: 0xd8aa50, seg: [4, 1] });
    // chalked on the corridor side while the hero slept: "C-47 CLEAR / A.P." (seen only once the door has burst)
    b.quad('atlas', '-z', cx + 0.02, 1.3, -0.002, 0.5, 0.22, { rect: A('chalk47'), seg: [3, 1] });
    this.leaf = this._keep(b.build((k) => mats.door[k], this.group, 'door'));
  }

  _buildHandle(mats) {
    const h = (this.handle = new THREE.Group());
    h.name = 'door:handle';
    h.position.set(HANDLE.x, HANDLE.y, T + 0.002);
    this.group.add(h);
    const b = new GeoBatch();
    b.box('metal', -0.026, -0.16, 0, 0.026, 0.05, 0.006, { tint: TINT.brass });
    b.box('metal', -0.02, -0.154, 0.006, 0.02, 0.044, 0.008, { tint: 0xc89a48 });
    b.quad('atlas', '+z', 0, -0.1, 0.0085, 0.012, 0.03, { rect: A('black') });
    this._keep(b.build((k) => (k === 'metal' ? mats.room.metal : mats.room.atlas), h, 'escutcheon'));
    const lever = (this.lever = new THREE.Group());
    lever.name = 'door:lever';
    lever.position.set(0, 0, 0.008);
    h.add(lever);
    const lb = new GeoBatch();
    lb.geo('metal', new THREE.CylinderGeometry(0.022, 0.024, 0.016, 12), { at: [0, 0, 0.008], rot: [Math.PI / 2, 0, 0], tint: TINT.brass });
    lb.cyl('metal', 0.009, [0, 0, 0.016], [0, 0, 0.036], { tint: TINT.brass, seg: 8 });
    lb.box('metal', -0.115, -0.009, 0.028, 0, 0.009, 0.042, { tint: TINT.brass });
    lb.geo('metal', new THREE.SphereGeometry(0.015, 8, 6), { at: [-0.115, 0, 0.035], scale: [1.3, 1, 1], tint: TINT.brass });
    this._keep(lb.build(() => mats.room.metal, lever, 'lever'));
  }

  /** Staged damage: cracked casing / splinters on the frame (cabin space) and a split panel on the leaf. */
  _buildDamage(mats) {
    const rng = new RNG(4711);
    const x1 = D.hingeX + D.width; // latch jamb
    const zIn = D.wallZ;
    const raw = A('rawWood');
    // Splinters standing out of the jamb and the leaf used to be modelled here as long thin cones. The owner saw
    // them as "thorns attached to the doors" and asked for them to go (28 Nov 2026): the damage is the cracks, the
    // raw wood where the casing is torn, and the chips on the floor. (The calls below still draw their random
    // numbers, so that everything placed after them stays where it was.)
    const splinter = () => {};
    const place = (x, y, z, rx, ry, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

    const frame = [new GeoBatch(), new GeoBatch(), new GeoBatch()];
    // stage 1: split casing beside the latch, splinters standing out of the jamb
    const f1 = frame[0];
    f1.quad('atlas', '+z', x1 + 0.04, 1.02, zIn + 0.0275, 0.075, 0.55, { rect: A('crackFrame') });
    f1.box('atlas', x1 + 0.001, 0.86, zIn + 0.004, x1 + 0.016, 1.24, zIn + 0.03, { uv: 'fit', rect: raw });
    for (let i = 0; i < 7; i++) {
      const y = 0.88 + rng.range(0, 0.34);
      splinter(f1, rng.range(0.05, 0.11), rng.range(0.004, 0.008), place(x1 + 0.002, y, zIn + rng.range(-0.02, 0.025), rng.range(0.6, 1.3), 0, Math.PI / 2 + rng.range(-0.4, 0.5)));
    }
    // stage 2: the crack runs up the casing and into the head, more and longer splinters
    const f2 = frame[1];
    f2.quad('atlas', '+z', x1 + 0.04, 1.55, zIn + 0.0275, 0.075, 0.6, { rect: A('crackFrame'), flipU: true });
    f2.quad('atlas', '+z', x1 + 0.035, 0.55, zIn + 0.0275, 0.07, 0.42, { rect: A('crackFrame'), spin: 0.1 });
    for (let i = 0; i < 8; i++) {
      const y = 0.75 + rng.range(0, 0.7);
      splinter(f2, rng.range(0.09, 0.18), rng.range(0.005, 0.01), place(x1 + 0.004, y, zIn + rng.range(0.0, 0.03), rng.range(0.9, 1.5), 0, Math.PI / 2 + rng.range(-0.3, 0.4)));
    }
    // chips of casing on the carpet
    for (let i = 0; i < 6; i++) {
      const cx = x1 + rng.range(-0.05, 0.2);
      const cz = zIn + rng.range(0.04, 0.3);
      const m = place(cx, 0.004, cz, 0, rng.range(0, Math.PI), 0);
      const chip = new THREE.BoxGeometry(rng.range(0.02, 0.06), 0.006, rng.range(0.008, 0.016));
      f2.geo('atlas', chip, { matrix: m, rect: raw });
    }
    // stage 3 (burst): the strike side of the jamb is torn away
    const f3 = frame[2];
    f3.box('atlas', x1, 0.82, zIn - 0.06, x1 + 0.018, 1.32, zIn + 0.001, { uv: 'fit', rect: raw });
    for (let i = 0; i < 9; i++) {
      const y = 0.8 + rng.range(0, 0.55);
      splinter(f3, rng.range(0.05, 0.12), rng.range(0.008, 0.014), place(x1 + 0.006, y, zIn - rng.range(0.0, 0.05), rng.range(-1.7, -0.9), 0, Math.PI / 2 + rng.range(-0.4, 0.4)));
    }
    this.frameDamage = frame.map((b, i) => {
      const g = new THREE.Group();
      g.name = `door:frameDamage${i + 1}`;
      this._keep(b.build(() => mats.room.atlas, g, 'frameDamage'));
      this.cabin.group.add(g);
      return g;
    });

    // leaf damage (bows with the leaf)
    const l2 = new GeoBatch();
    l2.quad('atlas', '+z', 0.66, 1.5, T + 0.0015, 0.26, 0.62, { rect: A('crackPanel') });
    l2.quad('atlas', '+z', 0.7, 0.62, T + 0.0015, 0.2, 0.44, { rect: A('crackPanel'), spin: 0.25, flipU: true });
    l2.quad('atlas', '-z', 0.66, 1.4, -0.0015, 0.24, 0.55, { rect: A('crackPanel'), flipU: true });
    // torn wood standing out of the latch edge, and a lifted sliver along the panel split
    for (let i = 0; i < 6; i++) {
      const y = 0.88 + rng.range(0, 0.36);
      splinter(l2, rng.range(0.03, 0.08), rng.range(0.008, 0.016), place(W - 0.004, y, T * rng.range(0.2, 0.9), rng.range(-0.6, 0.4), 0, -Math.PI / 2 + rng.range(-0.5, 0.5)));
    }
    for (let i = 0; i < 3; i++) {
      splinter(l2, rng.range(0.06, 0.12), rng.range(0.006, 0.01), place(0.64 + rng.range(-0.03, 0.05), 1.3 + rng.range(0, 0.3), T + 0.002, Math.PI / 2 - 0.12, 0, rng.range(-0.3, 0.3)));
    }
    const l3 = new GeoBatch();
    l3.quad('atlas', '+z', 0.45, 1.05, T + 0.0018, 0.3, 0.7, { rect: A('crackPanel'), spin: -0.4 });
    l3.quad('atlas', '-z', 0.5, 0.75, -0.0018, 0.26, 0.5, { rect: A('crackPanel'), spin: 0.3 });
    for (let i = 0; i < 5; i++) {
      splinter(l3, rng.range(0.05, 0.12), rng.range(0.01, 0.018), place(W - 0.004, 0.75 + rng.range(0, 0.6), T * 0.5, rng.range(-0.5, 0.5), 0, -Math.PI / 2 + rng.range(-0.5, 0.5)));
    }
    this.leafDamage = [l2, l3].map((b, i) => {
      const g = new THREE.Group();
      g.name = `door:leafDamage${i + 2}`;
      this._keep(b.build(() => mats.door.atlas, g, 'leafDamage'));
      this.group.add(g);
      return g;
    });
  }

  _applyStage() {
    const s = this.jamStage;
    this.frameDamage.forEach((g, i) => (g.visible = s >= i + 1));
    this.leafDamage.forEach((g, i) => (g.visible = s >= i + 2));
  }

  /** true once the door has burst fully open. */
  get isOpen() {
    return this._burst && this.openAmount > 0.98;
  }

  /** Leaf angle in degrees (out into the corridor). */
  get angleDeg() {
    return this._angle;
  }

  setOpen(amount) {
    const a = clamp(amount);
    this._angle = this._target = a * D.maxOpenDeg;
    this._vel = 0;
    this._burst = a >= 0.98;
    this.openAmount = a;
    this.cabin.collision.setEnabled('door', a <= 0.5);
    this._syncOpenCollider();
    this._apply();
  }

  /** The swung-open leaf blocks the player and the camera once it stands (nearly) fully open. */
  _syncOpenCollider() {
    const open = this._angle >= D.maxOpenDeg * 0.85;
    if (open !== this._openCol) {
      this._openCol = open;
      this.cabin.collision.setEnabled('doorOpen', open);
    }
  }

  rattle(strength = 1) {
    this._rattle = Math.max(this._rattle, 0.75 * strength);
    this._vel += (this._angle > 0.5 ? -6 : 6) * strength;
    this._dust(2 + Math.round(3 * strength), 0.5 * strength);
  }

  shove(strength = 1) {
    if (this._burst) return;
    const s = clamp(strength, 0, 2);
    this._vel += 48 * s;
    this._bowVel += 0.62 * s;
    this._rattle = Math.max(this._rattle, 0.25 * s);
    this._dust(5 + Math.round(7 * s), s);
    this._flakes(4 + Math.round(8 * s), s);
  }

  setJamStage(stage) {
    const s = Math.max(0, Math.min(2, Math.round(stage)));
    if (this._burst) return;
    if (s > this.jamStage) {
      this._vel += 40;
      this._bowVel += 0.4;
      this._dust(18, 1.3);
      this._flakes(14, 1.3);
      this._splinters(8 + s * 6, 1.6);
    }
    this.jamStage = s;
    this._target = AJAR_DEG[s];
    this._applyStage();
  }

  burstOpen() {
    if (this._burst) return;
    this._burst = true;
    this.jamStage = 3;
    this._applyStage();
    this._target = D.maxOpenDeg;
    this._vel = Math.max(this._vel, 0) + 460;
    this._bowVel -= 0.3;
    this.cabin.collision.setEnabled('door', false);
    this._dust(34, 2);
    this._flakes(24, 2);
    this._splinters(46, 3.2);
  }

  getHandlePosition(target = new THREE.Vector3()) {
    return this.lever.getWorldPosition(target);
  }

  // ------------------------------------------------------------------------------------------ effects

  /** Dust puffing out of the gap round the leaf, mostly along the latch jamb and the head. */
  _dust(n, s) {
    const ps = this.fx.dust;
    const x1 = D.hingeX + D.width;
    for (let i = 0; i < n; i++) {
      const head = Math.random() < 0.3;
      const x = head ? D.hingeX + Math.random() * D.width : x1 + (Math.random() - 0.5) * 0.12;
      const y = head ? D.height + 0.01 : 0.3 + Math.random() * 1.7;
      ps.emit({
        position: [x, y, D.wallZ + 0.03],
        velocity: [(Math.random() - 0.3) * 0.6 * s, (Math.random() - 0.3) * 0.25, 0.25 + Math.random() * 0.55 * s],
        life: 1.2 + Math.random() * 1.0,
        size: [0.08, 0.3 + 0.15 * s],
        color: 0x8a8274,
        alpha: 0.085,
        fadeIn: 0.1,
        fadeOut: 0.7,
        gravity: -0.12,
        drag: 1.6,
        spin: (Math.random() - 0.5) * 1.5,
      });
    }
  }

  /** Paint flakes and grit falling from the casing. */
  _flakes(n, s) {
    const ps = this.fx.chips;
    const x1 = D.hingeX + D.width;
    for (let i = 0; i < n; i++) {
      const c = Math.random();
      ps.emit({
        position: [x1 + 0.03 + (Math.random() - 0.5) * 0.08, 0.6 + Math.random() * 1.4, D.wallZ + 0.03],
        velocity: [(Math.random() - 0.5) * 0.6, Math.random() * 0.6, 0.3 + Math.random() * 0.8 * s],
        life: 0.9 + Math.random() * 0.6,
        size: 0.012 + Math.random() * 0.014,
        color: c < 0.5 ? 0xe4dcc8 : c < 0.8 ? 0xd8b080 : 0x5a2a18,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.25,
        gravity: -7,
        drag: 0.6,
        spin: (Math.random() - 0.5) * 22,
      });
    }
  }

  /** Long wooden splinters thrown off the latch side. */
  _splinters(n, s) {
    const ps = this.fx.chips;
    const x1 = D.hingeX + D.width;
    for (let i = 0; i < n; i++) {
      ps.emit({
        position: [x1 - Math.random() * 0.1, 0.75 + Math.random() * 0.6, D.wallZ - 0.05 + Math.random() * 0.08],
        velocity: [(Math.random() - 0.3) * 1.4 * s, (Math.random() - 0.2) * 1.2 * s, -(0.3 + Math.random()) * s * (Math.random() < 0.7 ? 1 : -0.5)],
        life: 0.8 + Math.random() * 0.7,
        size: 0.03 + Math.random() * 0.05,
        color: Math.random() < 0.7 ? 0xd9b07a : 0x6a3420,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.2,
        gravity: -9.8,
        drag: 0.4,
        spin: (Math.random() - 0.5) * 30,
      });
    }
  }

  // ------------------------------------------------------------------------------------------ motion

  _apply() {
    const env = this._rattle > 0 ? Math.min(1, this._rattle / 0.4) : 0;
    const jitter = env * Math.sin(this._t * 61) * 0.4;
    this.group.rotation.y = (this._angle + jitter) * DEG;
    this.openAmount = this._angle / D.maxOpenDeg;
    this._bowU.value = this._bow;
    // the handle rides the bowing face; it hangs loose once the panel has split
    this.handle.position.z = T + 0.002 - this._bow * bowShape(HANDLE.x, HANDLE.y);
    const loose = this.jamStage >= 2;
    this.handle.rotation.z = loose ? 0.22 : 0;
    this.handle.position.y = HANDLE.y - (loose ? 0.012 : 0);
    const work = env * 0.6 * (0.5 - 0.5 * Math.cos(this._t * 15));
    this.lever.rotation.z = (loose ? 1.05 + Math.sin(this._t * 3.1) * 0.05 * env : 0) + work;
    // light through the crack grows with the opening; gone once the door is properly open
    const lights = this.cabin.lights;
    const hall = lights ? lights.corridorPower : 1;
    const crack = this._burst ? 0 : Math.pow(clamp(this._angle / 7), 1.4) * hall;
    this._leakMat.color.setRGB(1.25, 0.95, 0.6).multiplyScalar(crack);
    this._spillMat.color.setRGB(0.2, 0.15, 0.09).multiplyScalar(crack);
    this.leak.visible = this.spill.visible = crack > 0.002;
  }

  update(dt) {
    this._t += dt;
    if (dt > 0) {
      const k = this._burst ? 30 : 170;
      const c = this._burst ? 4 : 15;
      this._vel += (k * (this._target - this._angle) - c * this._vel) * dt;
      this._angle += this._vel * dt;
      const max = D.maxOpenDeg;
      if (this._angle > max) {
        this._angle = max;
        if (this._vel > 0) this._vel *= -0.35;
      }
      if (this._angle < 0) {
        this._angle = 0;
        if (this._vel < 0) this._vel *= -0.25;
      }
      this._bowVel += (-420 * this._bow - 13 * this._bowVel) * dt;
      this._bow += this._bowVel * dt;
      this._rattle = Math.max(0, this._rattle - dt);
    }
    this._syncOpenCollider();
    this._apply();
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    for (const g of this.frameDamage) g.removeFromParent();
    this.leak.removeFromParent();
    this.spill.removeFromParent();
    this.group.removeFromParent();
  }
}
