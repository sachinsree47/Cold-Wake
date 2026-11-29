// DeckLights - the deck lamps on the deckhouse wall (three of them still burning, real PointLights), the lit windows,
// the portholes and the gallery lamps (the 'lit' material's emissive), and the glows round every light source (one
// additive Points cloud). The dynamos are failing: setFlicker makes the circuit stutter and the live lamps gutter
// one by one. No light is ever hidden: off is intensity 0.
//
//   setPower(k), power      0 dark .. 1 every live lamp and window at full
//   setFlicker(k), flicker  0 steady .. 1 failing
//   ADDITIONS: lamps [{ light, x, y, z }], glows (the Points), addGlow(position, color, size) -> index, setGlow(i, k)

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { spriteTexture } from '../../core/textures.js';

const LAMP_I = 1.1;
const WIN_E = 0.85;
const MAX_GLOWS = 16;

export class DeckLights {
  constructor(parent, mats, lamps, rng) {
    this.mats = mats;
    this.power = 1;
    this.flicker = 0;
    this.lamps = [];
    for (const l of lamps) {
      if (!l.live) continue;
      // a gentler fall-off than the inverse square: the wall a hand's breadth away is not burnt out
      const light = new THREE.PointLight(0xffc27a, LAMP_I, 12, 1.3);
      light.name = 'deckLamp';
      light.castShadow = false;
      light.position.set(l.x, l.y - 0.15, l.z + 0.85);
      parent.add(light);
      this.lamps.push({ light, x: l.x, y: l.y, z: l.z, phase: rng.range(0, 100), level: 1 });
    }
    // glows: one Points cloud, additive, a colour per point (a point's brightness is its colour)
    this._pos = new Float32Array(MAX_GLOWS * 3);
    this._col = new Float32Array(MAX_GLOWS * 3);
    this._base = [];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this._pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this._col, 3));
    g.setDrawRange(0, 0);
    this._mat = mats.track(
      new THREE.PointsMaterial({ map: spriteTexture('flare'), size: 0.32, sizeAttenuation: true, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }),
    );
    this.glows = new THREE.Points(g, this._mat);
    this.glows.name = 'deckLights:glows';
    this.glows.frustumCulled = false;
    this.glows.renderOrder = 8;
    parent.add(this.glows);
    for (const L of this.lamps) L.glow = this.addGlow([L.x, L.y, L.z + 0.02], 0xffb860, 1);
    this._t = 0;
    this.update(0);
  }

  addGlow(p, color, k = 1) {
    const i = this._base.length;
    if (i >= MAX_GLOWS) return -1;
    this._pos.set(p, i * 3);
    this._base.push({ c: new THREE.Color(color), k });
    this.glows.geometry.setDrawRange(0, i + 1);
    this.glows.geometry.attributes.position.needsUpdate = true;
    this.setGlow(i, k);
    return i;
  }

  setGlowPosition(i, v) {
    if (i < 0) return;
    this._pos[i * 3] = v.x;
    this._pos[i * 3 + 1] = v.y;
    this._pos[i * 3 + 2] = v.z;
    this.glows.geometry.attributes.position.needsUpdate = true;
  }

  setGlow(i, k) {
    if (i < 0) return;
    const b = this._base[i];
    this._col[i * 3] = b.c.r * k;
    this._col[i * 3 + 1] = b.c.g * k;
    this._col[i * 3 + 2] = b.c.b * k;
    this.glows.geometry.attributes.color.needsUpdate = true;
  }

  setPower(k) {
    if (typeof k !== 'number' || Number.isNaN(k)) return;
    this.power = clamp(k);
    this.update(0);
  }

  setFlicker(k) {
    if (typeof k !== 'number' || Number.isNaN(k)) return;
    this.flicker = clamp(k);
    this.update(0);
  }

  update(dt) {
    this._t += dt;
    const t = this._t;
    const f = this.flicker;
    // the whole circuit sags and stutters together (the windows, the portholes)
    const sag = 1 - f * (0.25 + 0.25 * Math.sin(t * 2.3) * Math.sin(t * 0.71));
    const drop = f > 0 && Math.sin(t * 7.9) * Math.sin(t * 3.1 + 1) > 1 - f * 0.45 ? 0.15 : 1;
    const circuit = this.power * sag * drop;
    this.mats.set.lit.emissiveIntensity = WIN_E * circuit;
    for (const L of this.lamps) {
      // each lamp gutters on its own as well
      const p = L.phase + t;
      const gutter = f > 0 && Math.sin(p * 11.3) * Math.sin(p * 4.7) > 1 - f * 0.6 ? 0.05 + 0.3 * Math.abs(Math.sin(p * 31)) : 1;
      L.level = circuit * gutter * (1 - 0.06 * f * Math.sin(p * 23));
      L.light.intensity = LAMP_I * L.level;
      this.setGlow(L.glow, 0.6 * L.level);
    }
  }

  dispose() {
    for (const L of this.lamps) {
      L.light.removeFromParent();
      L.light.dispose();
    }
    this.glows.removeFromParent();
    this.glows.geometry.dispose();
  }
}
