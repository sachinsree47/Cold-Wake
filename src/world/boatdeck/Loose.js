// Loose (WP36) - a collapsible boat lashed on the deckhouse roof by its edge, over the after deck (LOOSE in layout.js):
// a shallow wooden bottom with its canvas sides folded down flat, upright on two chocks, griped down with two wire
// gripes. At the end, as the deck becomes a hill, the gripes part, it slews off the roof's edge, comes down on the deck
// with a crash on its side lane (by the wall) and slides away down the deck, bow first, until something stops it.
//
//   group                    deck-local; body: the boat (its origin at the middle of its bottom, along +X)
//   release()                the gripes part (once). state: 'roof' | 'tip' | 'fall' | 'slide' | 'rest'
//   x, z, halfLen, halfBeam  where it is on the deck now (its footprint, for the level's hit test), y (its bottom),
//   vx                       how fast it is sliding (m/s, +X down the deck)
//   lane                     the z of the middle of the lane it slides down
//   update(dt, ax, stopX)    ax: the slope's pull along the deck; stopX: where it fetches up (the first thing in its
//                            lane forward of it): it stops there with a crash. onLand / onStop callbacks, once each.
//   dispose()

import * as THREE from 'three';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { LOOSE, WALL, WALL_H } from './layout.js';

export class Loose {
  constructor(parent, mats) {
    const L = LOOSE;
    this.group = new THREE.Group();
    this.group.name = 'loose';
    parent.add(this.group);
    this.body = new THREE.Group();
    this.body.name = 'loose:boat';
    this.group.add(this.body);
    this.halfLen = (L.x1 - L.x0) / 2;
    this.halfBeam = L.beam / 2;
    const hl = this.halfLen;
    const hb = this.halfBeam;
    const b = new GeoBatch();
    // the bottom: a flat wooden boat shape, pointed at both ends, in strakes
    const stations = 12;
    for (let i = 0; i < stations; i++) {
      const t0 = -1 + (2 * i) / stations;
      const t1 = -1 + (2 * (i + 1)) / stations;
      const w0 = hb * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t0), 2.4)));
      const w1 = hb * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t1), 2.4)));
      const w = Math.max(0.05, (w0 + w1) / 2);
      b.box('wood', t0 * hl, 0, -w, t1 * hl, 0.12, w, { uv: 1, tint: 0x9a7a52 });
      // the folded canvas sides lying along the top, and the gunwale over them
      b.box('cloth', t0 * hl, 0.12, -w, t1 * hl, 0.26, -w + 0.22, { tint: 0xb8b09a });
      b.box('cloth', t0 * hl, 0.12, w - 0.22, t1 * hl, 0.26, w, { tint: 0xb8b09a });
      b.box('wood', t0 * hl, 0.26, -w, t1 * hl, 0.3, -w + 0.06, { uv: 1, tint: 0x7a5a38 });
      b.box('wood', t0 * hl, 0.26, w - 0.06, t1 * hl, 0.3, w, { uv: 1, tint: 0x7a5a38 });
    }
    // thwarts lying in it, an oar or two, a number painted on the end
    for (const x of [-1.6, 0, 1.6]) b.box('wood', x - 0.12, 0.12, -hb + 0.25, x + 0.12, 0.18, hb - 0.25, { uv: 1, tint: 0x8a6a44 });
    b.cyl('wood', 0.03, [-2.6, 0.2, 0.3], [2.4, 0.2, 0.5], { seg: 5, tint: 0xa08060 });
    b.cyl('wood', 0.03, [-2.4, 0.22, -0.4], [2.6, 0.22, -0.25], { seg: 5, tint: 0xa08060 });
    this.meshes = b.build((k) => mats.set[k], this.body, 'loose');
    // the chocks and the gripes (static, they stay on the roof)
    const s = new GeoBatch();
    for (const x of [-hl * 0.55, hl * 0.55]) s.box('wood', x - 0.15, 0, -hb * 0.8, x + 0.15, 0.14, hb * 0.8, { uv: 1, tint: 0x6a4a2c });
    this.chocks = s.build((k) => mats.set[k], this.group, 'loose:chocks');
    for (const m of this.chocks) m.position.set((L.x0 + L.x1) / 2, L.y, L.z);
    this._gripes = [];
    const gm = mats.track(new THREE.MeshLambertMaterial({ color: 0x3a3a38 }));
    for (const x of [-hl * 0.4, hl * 0.4]) {
      const g = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2 * hb + 0.5, 4), gm);
      g.rotation.x = Math.PI / 2;
      g.position.set((L.x0 + L.x1) / 2 + x, L.y + 0.32, L.z);
      g.name = 'loose:gripe';
      this.group.add(g);
      this._gripes.push(g);
    }
    this.lane = WALL + hb + 0.15; // its slide is along the wall (clear of the roof's overhang): the middle of its lane
    this.state = 'roof';
    this.x = (L.x0 + L.x1) / 2;
    this.z = L.z;
    this.y = L.y + 0.14;
    this.vx = 0;
    this._vy = 0;
    this._t = 0;
    this._roll = 0;
    this._yaw = 0;
    this.onLand = null;
    this.onStop = null;
    this._pose();
  }

  release() {
    if (this.state !== 'roof') return;
    this.state = 'tip';
    this._t = 0;
    for (const g of this._gripes) g.visible = false;
  }

  update(dt, ax = 0, stopX = Infinity) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._t += h;
    const L = LOOSE;
    if (this.state === 'tip') {
      // slewed out over the roof's edge, the outboard side dipping as it goes: clear of the edge, it drops
      const k = Math.min(1, this._t / 0.9);
      this.z = L.z + (this.lane - L.z) * k * k;
      this._roll = 0.6 * Math.sin(Math.PI * 0.5 * k);
      this.x += ax * 0.15 * h;
      if (k >= 1) {
        this.state = 'fall';
        this._vy = 0;
      }
    } else if (this.state === 'fall') {
      // straight down its lane to the deck, rolling upright again as it comes
      this._vy -= 9.81 * h;
      this.y += this._vy * h;
      this._roll += (0.08 - this._roll) * Math.min(1, h * 5);
      this.vx += ax * h;
      this.x += this.vx * h;
      if (this.y <= 0) {
        this.y = 0;
        this.state = 'slide';
        this.vx = Math.max(this.vx, 1.2);
        this.onLand?.();
      }
    } else if (this.state === 'slide') {
      this.vx += (ax - 0.9) * h;
      this.vx = Math.max(0.4, this.vx);
      this.x += this.vx * h;
      this.z += (this.lane - this.z) * Math.min(1, h * 3);
      this._roll += (0.04 * Math.sin(this._t * 9) - this._roll) * Math.min(1, h * 6);
      this._yaw = 0.05 * Math.sin(this._t * 2.3);
      if (this.x + this.halfLen >= stopX) {
        this.x = stopX - this.halfLen;
        this.vx = 0;
        this.state = 'rest';
        this._yaw = 0.18;
        this.onStop?.();
      }
    }
    this._pose();
  }

  _pose() {
    this.body.position.set(this.x, this.y, this.z);
    this.body.rotation.set(this._roll, this._yaw, 0, 'YXZ');
    void WALL_H;
  }

  dispose() {
    this.group.removeFromParent();
    for (const g of this._gripes) g.geometry.dispose();
  }
}
