// CabinLights - the light fittings of C-47 and the corridor outside, and the real lights behind them.
//
// Real lights (budget: 4 in the cabin, 2 in the corridor; one of them, the ceiling lamp, casts shadows):
//   cabin    main   wide downward SpotLight in the swinging ceiling pendant (the ceiling's pool of light is
//                   painted by its materials instead, so it never blows out). With QUALITY.shadows it carries the
//                   cabin's single shadow map: figures, furniture and the door leaf throw shadows on the floor,
//                   the walls and each other while the lamp has power.
//            bedside  downward SpotLight under the nightstand lamp shade
//            emergency  red PointLight in the caged lamp above the door
//            ambient    HemisphereLight: warm fill while powered, a faint cold "porthole" light that always remains
//   corridor two SpotLights aimed down from the caged wall lamps (spots so they cannot light the cabin ceiling
//            through the wall); the corridor's look comes mostly from the painted lamp light in its materials.
// Fittings are unlit MeshBasicMaterials whose colour follows their power; above ~0.82 they bloom.

import * as THREE from 'three';
import { CABIN, PALETTE, QUALITY } from '../../config.js';
import { clamp, valueNoise2 } from '../../core/mathx.js';
import { GeoBatch } from './build/GeoBatch.js';
import { emergencyLampPos } from './build/room.js';
import { nightLampPos } from './build/furniture.js';
import { HALL_LAMPS } from './build/corridor.js';

const MOODS = {
  calm: { main: 0xffbf6a, k: 1.0, sky: 0xffdcb0, ground: 0x7a5038, amb: 0.62 },
  flooding: { main: 0xffd2a0, k: 0.82, sky: 0xc8d2dc, ground: 0x4a4440, amb: 0.48 },
};
const COLD_SKY = new THREE.Color(0x86a4c8);
const COLD_GROUND = new THREE.Color(0x10151e);
// The ceiling lamp's shadow map. Tuned by eye on the tilted floor: no striping, no gap under the feet.
const SHADOW = { focus: 0.6, bias: -0.0012, normalBias: 0.035, radius: 2.5 };

const _c = new THREE.Color();

/** Glow colour of a fitting: dim glass when off, `on` scaled by `peak` (linear, > 1 blooms) when lit. */
function glowColor(target, on, off, level, peak) {
  _c.set(on).multiplyScalar(peak);
  return target.copy(off).lerp(_c, clamp(level, 0, 1.2));
}

export class CabinLights {
  /**
   * @param {THREE.Group} group   cabin.group
   * @param {ReturnType<import('./materials.js').makeMaterials>} mats
   */
  constructor(group, mats) {
    this.power = 1;
    this.flicker = 0;
    this.emergency = false;
    this.corridorPower = 1;
    this.mood = MOODS.calm;
    this._mats = mats;
    this._t = 0;
    this._geos = [];
    /** Pendant swing state: angles about X and Z (radians) and their rates. */
    this._swing = { ax: 0, az: 0, vx: 0, vz: 0 };

    this.group = new THREE.Group();
    this.group.name = 'CabinLights';
    group.add(this.group);
    this._buildPendant(mats);
    this._buildFittings(mats);

    this.ambient = new THREE.HemisphereLight(0xffdcb0, 0x4a2c1c, 0.6);
    this.ambient.position.set(0, CABIN.height, 0);
    this.group.add(this.ambient);
    this.update(0);
  }

  _mesh(geo, mat, parent = this.group) {
    this._geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    parent.add(m);
    return m;
  }

  _buildPendant(mats) {
    const a = CABIN.anchors.ceilingLamp;
    const H = CABIN.height;
    const p = (this.pendant = new THREE.Group());
    p.name = 'CeilingLamp';
    p.position.set(a.x, H - 0.03, a.z);
    this.group.add(p);
    const drop = H - 0.03 - a.y; // pivot -> lamp centre
    const b = new GeoBatch();
    const brass = { tint: 0xe0b25a };
    b.cyl('metal', 0.008, [0, 0, 0], [0, -drop + 0.06, 0], { ...brass, seg: 6 });
    b.geo('metal', new THREE.SphereGeometry(0.02, 8, 6), { at: [0, -drop + 0.07, 0], ...brass });
    b.lathe(
      'metal',
      [
        [0.02, 0.07],
        [0.05, 0.05],
        [0.13, 0.012],
        [0.165, 0.0],
        [0.165, -0.012],
        [0.15, -0.012],
      ],
      { at: [0, -drop, 0], seg: 18, ...brass },
    );
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      b.cyl('metal', 0.005, [Math.cos(ang) * 0.15, -drop - 0.01, Math.sin(ang) * 0.15], [Math.cos(ang) * 0.1, -drop - 0.12, Math.sin(ang) * 0.1], { ...brass, seg: 4 });
    }
    b.geo('metal', new THREE.SphereGeometry(0.018, 8, 6), { at: [0, -drop - 0.165, 0], ...brass });
    this._geos.push(...b.build((k) => mats.room[k], p, 'pendant').map((m) => m.geometry));
    // frosted bowl
    this.bowlMat = mats.glow(0xffffff);
    const bowl = new THREE.SphereGeometry(0.15, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    bowl.scale(1, 0.95, 1);
    this.bowl = this._mesh(bowl, this.bowlMat, p);
    this.bowl.position.y = -drop - 0.005;
    // a wide downward spot: the bowl shades the ceiling, which gets a painted glow instead (materials.ceil)
    this.main = new THREE.SpotLight(0xffbf6a, 9, 8, 1.5, 0.55, 2);
    this.main.position.set(0, -drop - 0.06, 0);
    this.main.target.position.set(0, -drop - 1, 0);
    p.add(this.main, this.main.target);
    // The one real shadow light of the cabin: people, furniture and the door leaf throw shaped shadows from the
    // ceiling lamp while it has power. (After the power fails the contact shadows under the figures are enough.)
    if (QUALITY.shadows) {
      const sh = this.main.shadow;
      this.main.castShadow = true;
      sh.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
      sh.focus = SHADOW.focus; // the cone is very wide: spend the map on the floor under the lamp
      sh.camera.near = 0.3;
      sh.bias = SHADOW.bias;
      sh.normalBias = SHADOW.normalBias;
      sh.radius = SHADOW.radius;
    }
    this._pendantGlowY = H - 0.03 - drop - 0.06;
  }

  _buildFittings(mats) {
    // nightstand lamp: silk shade and bulb glow, a small warm point light
    const n = nightLampPos();
    this.shadeMat = mats.glow(0xffffff);
    this.shadeMat.side = THREE.DoubleSide;
    const shade = new THREE.CylinderGeometry(0.075, 0.13, 0.15, 16, 1, true);
    this._mesh(shade, this.shadeMat).position.set(n.x, n.y, n.z);
    const rim = new THREE.TorusGeometry(0.13, 0.006, 4, 16);
    rim.rotateX(Math.PI / 2);
    this._mesh(rim, mats.room.metal).position.set(n.x, n.y - 0.075, n.z);
    // a downward spot: the shade hides the bulb from the wall right behind it
    this.bedside = new THREE.SpotLight(0xffb468, 2.2, 4, 1.25, 0.6, 2);
    this.bedside.position.set(n.x - 0.03, n.y - 0.03, n.z);
    this.bedside.target.position.set(n.x - 0.6, 0, n.z + 0.4);
    this.group.add(this.bedside, this.bedside.target);

    // emergency lamp: red globe in the cage above the door
    const e = emergencyLampPos();
    this.emGlobeMat = mats.glow(0xffffff);
    this._mesh(new THREE.SphereGeometry(0.05, 12, 8), this.emGlobeMat).position.set(e.x, e.y, e.z);
    this.emergencyLight = new THREE.PointLight(PALETTE.emergencyRed, 0, 6, 2);
    this.emergencyLight.position.set(e.x, e.y - 0.05, e.z + 0.12);
    this.group.add(this.emergencyLight);

    // corridor wall lamps (lamp B is the unreliable one)
    this.hallMats = [];
    this.hallLights = [];
    for (const L of HALL_LAMPS) {
      const m = mats.glow(0xffffff);
      this.hallMats.push(m);
      this._mesh(new THREE.SphereGeometry(0.065, 12, 8), m).position.set(L.x, L.y, L.z);
      const s = new THREE.SpotLight(0xffc888, 0, 3.6, 1.15, 0.7, 2);
      s.position.set(L.x, L.y - 0.04, L.z + 0.05);
      s.target.position.set(L.x, 0, L.z + 0.8);
      this.group.add(s, s.target);
      this.hallLights.push(s);
    }
  }

  /** Main electric lighting level: 1 normal .. 0 dead. */
  setPower(v) {
    this.power = clamp(v, 0, 1);
  }

  /** 0 steady .. 1 violently failing. */
  setFlicker(v) {
    this.flicker = clamp(v, 0, 1);
  }

  /** Red emergency lamp above the door. */
  setEmergency(on) {
    this.emergency = !!on;
  }

  /** Corridor lamp level 0..1 (independent of the cabin circuit; lamp B always misbehaves a little). */
  setCorridorPower(v) {
    this.corridorPower = clamp(v, 0, 1);
  }

  /** 'calm' = warm and generous; 'flooding' = a little colder and lower. Cabin.setState calls this. */
  setMood(state) {
    this.mood = MOODS[state] || MOODS.calm;
  }

  /** Give the hanging lamp a push (Cabin.jolt). */
  kick(strength = 1) {
    const s = this._swing;
    const a = this._t * 3.7 + strength;
    s.vx += Math.cos(a) * 1.1 * strength;
    s.vz += Math.sin(a) * 1.1 * strength + 0.5 * strength;
  }

  /** 1 = steady; dips toward 0 as the supply fails. */
  _flick(t, f, seed) {
    if (f <= 0) return 1;
    const n1 = valueNoise2(t * 7.3, 0.37, seed);
    const n2 = valueNoise2(t * 33, 2.1, seed + 3);
    const drop = clamp((n1 - (1 - f * 0.9)) / 0.07);
    return clamp(1 - drop * 0.93) * (1 - f * 0.28 * n2);
  }

  update(dt, time) {
    this._t = time ?? this._t + dt;
    const t = this._t;
    // pendant swing: damped pendulum
    const s = this._swing;
    if (dt > 0) {
      const w2 = 20;
      s.vx += (-w2 * s.ax - 0.9 * s.vx) * dt;
      s.vz += (-w2 * s.az - 0.9 * s.vz) * dt;
      s.ax += s.vx * dt;
      s.az += s.vz * dt;
    }
    this.pendant.rotation.set(s.ax, 0, s.az);

    const mood = this.mood;
    const f = this._flick(t, this.flicker, 5);
    const level = this.power * f;
    const lamp = level * mood.k;
    this.main.color.set(mood.main);
    this.main.intensity = 9 * lamp;
    // no light, no shadow pass (the map is simply left as it was; a dead lamp shows no shadow)
    if (this.main.castShadow) this.main.shadow.autoUpdate = lamp > 0.004;
    this.bedside.intensity = 2.2 * lamp;
    glowColor(this.bowlMat.color, mood.main, _off(0.016, 0.018, 0.022), lamp, 1.2);
    glowColor(this.shadeMat.color, 0xffcf8a, _off(0.035, 0.03, 0.025), lamp, 1.05);
    const cb = this._mats.ceilBake;
    const a = CABIN.anchors.ceilingLamp;
    cb.uLampA.value.set(a.x + s.az * 0.12, this._pendantGlowY, a.z - s.ax * 0.12, 0.6 * lamp);
    cb.uBakeTint.value.set(mood.main);

    // ambient: warm fill that fades with the power, over a cold floor that never goes away
    _c.set(mood.sky);
    this.ambient.color.copy(COLD_SKY).lerp(_c, clamp(level));
    _c.set(mood.ground);
    this.ambient.groundColor.copy(COLD_GROUND).lerp(_c, clamp(level));
    this.ambient.intensity = 0.3 + (mood.amb - 0.3) * level;

    // emergency lamp: steady, with a faint throb from its own battery circuit
    const em = this.emergency ? 0.94 + 0.06 * Math.sin(t * 2.3) : 0;
    this.emergencyLight.intensity = 4.5 * em;
    glowColor(this.emGlobeMat.color, PALETTE.emergencyRed, _off(0.08, 0.02, 0.015), em, 1.6);

    // corridor
    const cp = this.corridorPower;
    const lv = [cp * this._flick(t, this.flicker * 0.5, 11), cp * this._flick(t, Math.max(0.32, this.flicker), 17)];
    const bake = this._mats.bake;
    HALL_LAMPS.forEach((L, i) => {
      const u = i === 0 ? bake.uLampA : bake.uLampB;
      u.value.set(L.x, L.y, L.z, 0.8 * lv[i]);
      this.hallLights[i].intensity = 2.5 * lv[i];
      glowColor(this.hallMats[i].color, 0xffd29a, _off(0.06, 0.055, 0.05), lv[i], 1.35);
    });
    bake.uBakeAmb.value = 0.025 + 0.035 * cp;
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    this.group.removeFromParent();
  }
}

const _offs = new THREE.Color();
function _off(r, g, b) {
  return _offs.setRGB(r, g, b);
}
