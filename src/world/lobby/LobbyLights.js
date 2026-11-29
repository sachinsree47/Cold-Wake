// LobbyLights - what light the set has of its own (Part 3): almost none. The lobby's main fittings are dead; one caged
// emergency lamp over the stairhead still burns, dim and warm red, and flickers by itself; in the lift well one red
// bulkhead lamp glows on the outboard wall (dim, shadowless: so the cut-away view is not pure black). The level brings
// the real light (the boy's torch, the hero's, shadow-casting SpotLights it owns and moves).
//
//   new LobbyLights(mats, parent)
//   lamp: {x, y, z}          the stairhead globe's centre, lobby-local (LOBBY.lamp)
//   wellLamp: {x, y, z}      the well lamp's globe (layout WELL_LAMP)
//   setEmergency(k)          0 dark .. 1 the lamps at their full (dim) strength; NaN ignored, clamped
//   setFlicker(k)            0 its own failing-battery flicker only .. 1 failing hard; NaN ignored, clamped
//   setWell(k)               0 .. 1 the well lamp's strength (default 1); NaN ignored, clamped
//   emergency, flicker, well   the values last set          level: the stairhead lamp's brightness now (0..1)
//   ambient: HemisphereLight a very low fill, so the dark room stays readable
//   point: PointLight        the stairhead lamp (no shadow)   wellPoint: PointLight   the well lamp (no shadow)
//   globe, wellGlobe: Mesh, halo: Sprite
//   update(dt, time), dispose()
// Lights are never hidden: a light switched off has intensity 0 (toggling `visible` recompiles every material).

import * as THREE from 'three';
import { clamp, valueNoise2 } from '../../core/mathx.js';
import { spriteTexture } from '../../core/textures.js';
import { LAMP, WELL_LAMP } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const LAMP_COLOR = new THREE.Color(1.0, 0.3, 0.17);
const POINT_I = 2.6; // candela at full strength
const WELL_I = 2.4; // a gentle falloff (decay 1) so one lamp reaches the pit and the headgear
const AMBIENT_I = 0.32;
const SELF_FLICKER = 0.22;
const DARK = new THREE.Color(0.06, 0.02, 0.015);
const BRIGHT = new THREE.Color(LAMP_COLOR.r * 1.8, LAMP_COLOR.g * 1.5, LAMP_COLOR.b * 1.4);

export class LobbyLights {
  constructor(mats, parent) {
    this._mats = mats;
    this.lamp = { ...LAMP };
    this.wellLamp = { ...WELL_LAMP };
    this.emergency = 1;
    this.flicker = 0;
    this.well = 1;
    this.level = 1;
    this._t = 0;
    this.group = new THREE.Group();
    this.group.name = 'LobbyLights';
    parent.add(this.group);

    this.ambient = new THREE.HemisphereLight(0x3a1612, 0x0a0505, AMBIENT_I);
    this.ambient.position.set(0, 1, 0);
    this.group.add(this.ambient);
    this.point = new THREE.PointLight(LAMP_COLOR, POINT_I, 10, 2);
    this.point.name = 'LobbyLights:emergency';
    this.point.position.set(LAMP.x, LAMP.y - 0.1, LAMP.z);
    this.group.add(this.point);
    this.wellPoint = new THREE.PointLight(LAMP_COLOR, WELL_I, 15, 1);
    this.wellPoint.name = 'LobbyLights:well';
    this.wellPoint.position.set(WELL_LAMP.x + 0.14, WELL_LAMP.y, WELL_LAMP.z);
    this.group.add(this.wellPoint);

    this._globeGeo = new THREE.SphereGeometry(0.056, 12, 8);
    this.globe = new THREE.Mesh(this._globeGeo, mats.globe);
    this.globe.name = 'LobbyLights:globe';
    this.globe.position.set(LAMP.x, LAMP.y, LAMP.z);
    this.group.add(this.globe);
    this._wellGlobeMat = mats.track(new THREE.MeshBasicMaterial({ color: 0x000000 }));
    this._wellGlobeMat.name = 'lobby:wellGlobe';
    this.wellGlobe = new THREE.Mesh(this._globeGeo, this._wellGlobeMat);
    this.wellGlobe.name = 'LobbyLights:wellGlobe';
    this.wellGlobe.position.set(WELL_LAMP.x + 0.05, WELL_LAMP.y, WELL_LAMP.z);
    this.wellGlobe.scale.set(0.6, 0.9, 0.9);
    this.group.add(this.wellGlobe);
    this._haloMat = mats.track(new THREE.SpriteMaterial({ map: spriteTexture('soft'), color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this._haloMat.name = 'lobby:halo';
    this.halo = new THREE.Sprite(this._haloMat);
    this.halo.name = 'LobbyLights:halo';
    this.halo.position.set(LAMP.x, LAMP.y - 0.02, LAMP.z);
    this.halo.scale.set(0.55, 0.55, 1);
    this.halo.renderOrder = 8;
    this.group.add(this.halo);
    this._apply();
  }

  setEmergency(k) {
    if (!finite(k)) return;
    this.emergency = clamp(k);
    this._apply();
  }

  setFlicker(k) {
    if (!finite(k)) return;
    this.flicker = clamp(k);
  }

  setWell(k) {
    if (!finite(k)) return;
    this.well = clamp(k);
    this._apply();
  }

  _level(t) {
    const f = clamp(SELF_FLICKER + this.flicker * (1 - SELF_FLICKER));
    const base = 0.93 + 0.07 * valueNoise2(t * 1.6, 3.1, 5);
    const n1 = valueNoise2(t * (4.5 + 3 * f), 1.7, 91);
    const n2 = valueNoise2(t * 31, 2.9, 93);
    const drop = clamp((n1 - (1 - f * 0.8)) / 0.07);
    return clamp(base * (1 - drop * 0.92) * (1 - f * 0.25 * n2));
  }

  _apply() {
    const g = this.emergency * this.level;
    this.point.intensity = POINT_I * g;
    this.ambient.intensity = AMBIENT_I * (0.55 + 0.45 * this.emergency);
    this._mats.globe.color.copy(DARK).lerp(BRIGHT, clamp(g * 1.05));
    this._haloMat.color.setRGB(LAMP_COLOR.r * 0.55 * g, LAMP_COLOR.g * 0.4 * g, LAMP_COLOR.b * 0.38 * g);
    const w = this.emergency * this.well * (0.96 + 0.04 * Math.sin(this._t * 3.3));
    this.wellPoint.intensity = WELL_I * w;
    this._wellGlobeMat.color.copy(DARK).lerp(BRIGHT, clamp(w));
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    this._t = finite(time) ? time : this._t + Math.min(dt, 0.1);
    this.level = this._level(this._t);
    this._apply();
  }

  dispose() {
    this._globeGeo.dispose();
    this.halo.geometry.dispose(); // three's shared sprite quad: harmless, it is re-uploaded if used again
    this.group.removeFromParent();
  }
}
