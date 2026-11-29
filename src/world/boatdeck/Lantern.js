// Lantern - a seaman's hurricane lantern as its own object: origin at its bail handle (it is carried in a hand), the
// body hanging below: a tin fount, a glass globe with the flame in it, a guard of wires, a chimney cap. A warm
// PointLight goes with it. The level carries it, then floats it on the water.
//
//   object: Object3D        light: PointLight        setLit(k), lit (0 out .. 1 burning)
//   ADDITIONS: flameY (local y of the flame, negative: below the handle)

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { tubeGeo } from './build/geo.js';

const LIGHT_I = 0.7;

export class Lantern {
  constructor(parent, mats, rng) {
    this.object = new THREE.Group();
    this.object.name = 'lantern';
    parent.add(this.object);
    const b = new GeoBatch();
    const TIN = 0x8a2a20; // painted red, as ships' lanterns often were
    // the bail: a wire loop up from the cap; its top is the origin
    const bail = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (i / 10);
      bail.push([Math.cos(a) * 0.075, -0.08 + Math.sin(a) * 0.08, 0]);
    }
    b.geo('paint', tubeGeo(bail, 0.004, 4), { tint: 0x3a3a38 });
    const top = -0.08;
    // chimney cap, the globe in its guard, the fount
    b.lathe('paint', [[0.001, 0.0], [0.03, 0.0], [0.035, -0.02], [0.065, -0.05], [0.07, -0.065], [0.001, -0.066]], { at: [0, top, 0], seg: 10, tint: TIN });
    b.lathe('paint', [[0.001, -0.29], [0.08, -0.29], [0.085, -0.265], [0.07, -0.24], [0.001, -0.24]], { at: [0, top, 0], seg: 10, tint: TIN });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.3;
      const pts = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        const r = 0.06 + Math.sin(t * Math.PI) * 0.018;
        pts.push([Math.cos(a) * r, top - 0.065 - t * 0.175, Math.sin(a) * r]);
      }
      b.geo('paint', tubeGeo(pts, 0.0035, 3), { tint: 0x3a3a38 });
    }
    // side tubes (the air feed) either side
    for (const s of [-1, 1]) b.cyl('paint', 0.008, [s * 0.075, top - 0.25, 0], [s * 0.06, top - 0.04, 0], { seg: 5, tint: TIN });
    this._meshes = b.build((k) => mats.set[k], this.object, 'lantern');
    // the globe: its own material so its glow follows the flame
    this._globeMat = mats.track(new THREE.MeshLambertMaterial({ color: 0x302418, emissive: 0xffb45a, emissiveIntensity: 2.0, transparent: true, opacity: 0.92 }));
    const globe = new THREE.Mesh(new THREE.LatheGeometry([[0.03, 0], [0.05, 0.03], [0.055, 0.08], [0.045, 0.14], [0.028, 0.17]].map(([r, y]) => new THREE.Vector2(r, y)), 10), this._globeMat);
    globe.position.y = top - 0.24;
    globe.name = 'lantern:globe';
    this.object.add(globe);
    this.flameY = top - 0.15;
    // a small flame: a soft fall-off so the hand that holds it is not burnt white
    this.light = new THREE.PointLight(0xffb060, LIGHT_I, 7, 1.3);
    this.light.name = 'lantern:light';
    this.light.castShadow = false;
    this.light.position.set(0, this.flameY, 0);
    this.object.add(this.light);
    this.lit = 1;
    this._phase = rng.range(0, 10);
    this._t = 0;
    this.update(0);
  }

  setLit(k) {
    if (typeof k !== 'number' || Number.isNaN(k)) return;
    this.lit = clamp(k);
    this.update(0);
  }

  update(dt) {
    this._t += dt;
    const p = this._t + this._phase;
    const wobble = 0.9 + 0.06 * Math.sin(p * 13.1) + 0.04 * Math.sin(p * 29.7);
    this.light.intensity = LIGHT_I * this.lit * wobble;
    this._globeMat.emissiveIntensity = 2.0 * this.lit * wobble;
  }

  /** Releases its geometry and light wherever the level has put it (its materials belong to the set's list). */
  dispose() {
    this.object.traverse((o) => o.geometry && o.geometry.dispose());
    this.object.removeFromParent();
    this.light.dispose();
  }
}
