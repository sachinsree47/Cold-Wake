// PassageLights - the passage's own lamps (Part 5). Most of the ceiling fittings are dead; two still burn, dim and
// yellow in the smoke: one aft by the staircase doors, one beyond the bulkhead. Each a small PointLight (no shadow) and
// a frosted globe that glows with it; a very low warm hemisphere fill so nothing is pure black. The fire is the main
// light of the scene (Fire.js). Lights are never hidden: off = intensity 0.
//
//   new PassageLights(parent, mats)
//   setPower(k)        0 dark .. 1 the lamps at their (dim) full; NaN ignored, clamped     power
//   setFlicker(k)      0 their own slight flutter .. 1 failing hard                         flicker
//   lamps [{ light, globe, level }], ambient (HemisphereLight); update(dt, time), dispose()

import * as THREE from 'three';
import { clamp, valueNoise2 } from '../../core/mathx.js';
import { LAMPS, H } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const LAMP_COLOR = new THREE.Color(1.0, 0.78, 0.48);
const LAMP_I = 2.4;
const AMBIENT_I = 0.32;

export class PassageLights {
  constructor(parent, mats) {
    this.power = 1;
    this.flicker = 0;
    this._t = 0;
    this.group = new THREE.Group();
    this.group.name = 'PassageLights';
    parent.add(this.group);
    this.ambient = new THREE.HemisphereLight(0x5a3a24, 0x140a06, AMBIENT_I);
    this.ambient.name = 'PassageLights:fill';
    this.ambient.position.set(0, 1, 0);
    this.group.add(this.ambient);
    this._globeGeo = new THREE.SphereGeometry(0.15, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    this._globeGeo.scale(1, 0.55, 1);
    this.lamps = LAMPS.filter((l) => l.alive).map((l, i) => {
      const mat = mats.track(new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }), 'mix');
      mat.name = `galley:lampGlobe${i}`;
      const globe = new THREE.Mesh(this._globeGeo, mat);
      globe.name = `PassageLights:globe${i}`;
      globe.position.set(l.x, H - 0.035, 0);
      const light = new THREE.PointLight(LAMP_COLOR, LAMP_I, 7, 2);      light.name = `PassageLights:lamp${i}`;
      light.position.set(l.x, H - 0.22, 0);
      this.group.add(globe, light);
      return { light, globe, mat, level: 1, seed: i * 7.3 + 1.1 };
    });
    this._apply();
  }

  setPower(k) {
    if (!finite(k)) return;
    this.power = clamp(k);
    this._apply();
  }

  setFlicker(k) {
    if (!finite(k)) return;
    this.flicker = clamp(k);
  }

  _apply() {
    const t = this._t;
    for (const L of this.lamps) {
      const f = clamp(0.12 + this.flicker * 0.88);
      const n1 = valueNoise2(t * (3.5 + 4 * f), L.seed, 41);
      const drop = clamp((n1 - (1 - f * 0.75)) / 0.08);
      L.level = clamp((0.93 + 0.07 * valueNoise2(t * 1.3, L.seed, 43)) * (1 - drop * 0.9)) * this.power;
      L.light.intensity = LAMP_I * L.level;
      L.mat.color.setRGB(LAMP_COLOR.r * 1.6 * L.level, LAMP_COLOR.g * 1.45 * L.level, LAMP_COLOR.b * 1.3 * L.level);
    }
    this.ambient.intensity = AMBIENT_I * (0.6 + 0.4 * this.power);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    this._t = finite(time) ? time : this._t + Math.min(dt, 0.1);
    this._apply();
  }

  dispose() {
    this._globeGeo.dispose();
    this.group.removeFromParent();
  }
}
