// CorridorLights - the emergency lighting of the chapter 2 corridor. The main lights are dead; what is left are the
// caged emergency lamps on the ceiling (CORRIDOR.lamps, bow to stern) on their own battery circuit, dim and warm red,
// and one on the stair landing above (the B deck circuit, always on, so the stairs never end in black).
//
// Cheap by design:
//   * painted light   every lamp lights the set through its materials (materials.js, uLamps): no real lights
//   * glow            one InstancedMesh of globes (instance colours) and one Points cloud of soft halos: 2 draw calls
//   * real lights     a HemisphereLight fill, ONE SpotLight that casts the set's only shadow map (honouring
//                     QUALITY.shadows), hung at the lit lamp nearest setShadowNear(x), and two non-shadow PointLights
//                     at the next nearest lit lamps (fills[1] can be sent elsewhere with setFillNear(x)).
//                     A lamp that hosts a real light gives up most of its painted light to it, so the light does not
//                     double; the real lights cross-fade from lamp to lamp instead of jumping.
//
//   lamps: [{x, y, z}]    the CORRIDOR.lamps fittings (globe centres), bow first
//   lit: number           how many lamps still burn; they die from the BOW: setLit(5) leaves the last five (stern) lit
//   setLit(count)         (NaN ignored, clamped 0..lamps.length). A lamp that goes out sputters for half a second.
//   setDead(count)        the same, counted the other way: the first `count` lamps from the bow are dead
//   setFlicker(0..1)      0 steady .. 1 failing hard (every lamp, each with its own rhythm)
//   setShadowNear(x)      put the shadow light at the lit lamp nearest corridor x (the hero)
//   setFillNear(x)        put the second fill at the lit lamp nearest x (a second figure, e.g. Pell)
//   levels: number[]      current brightness of each lamp 0..1 (after flicker / sputter)
//   spot, fills, ambient  the real lights; globes, halos the glow meshes
//   update(dt, time, matrixWorld)

import * as THREE from 'three';
import { QUALITY } from '../../config.js';
import { clamp, valueNoise2 } from '../../core/mathx.js';
import { spriteTexture } from '../../core/textures.js';
import { LAMPS, LANDING_LAMP } from './layout.js';
import { LAMP_SLOTS } from './materials.js';

const BAKE_LEVEL = 1.15; // painted light of a lit lamp
const LANDING_LEVEL = 0.62;
const SPOT_I = 3.6; // candela
const FILL_I = 1.4;
const SPOT_TAKE = 0.7; // share of its painted light a lamp gives up to the spot it hosts
const FILL_TAKE = 0.35;
const FADE = 5; // real-light cross-fade rate (1/s)
const LAMP_COLOR = new THREE.Color(1.0, 0.3, 0.17);
const SHADOW = { bias: -0.0014, normalBias: 0.03, radius: 2.5 };
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Soft additive halos round the globes: world-sized points that fade out close to the camera (a chase camera passes
 * right under the lamps) and into the fog, and never grow past a quarter of the screen.
 */
function haloMaterial(map) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, uSize: { value: 0.62 }, uScale: { value: 360 } }]),
    vertexShader: /* glsl */ `
      uniform float uSize;
      uniform float uScale;
      attribute vec3 color;
      varying vec3 vColor;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mvPosition.z, 0.01);
        vColor = color * smoothstep(0.7, 2.6, dist);
        gl_PointSize = min(uSize * uScale / dist, uScale * 0.5);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec3 vColor;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float a = texture2D(map, gl_PointCoord).a;
        vec3 c = vColor * a;
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          c *= 1.0 - fogFactor * 0.85;
        #endif
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  m.name = 'corridor:halo';
  m.uniforms.map.value = map;
  return m;
}

const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();
const _m = new THREE.Matrix4();

export class CorridorLights {
  /**
   * @param {THREE.Group} parent   the corridor group
   * @param {ReturnType<import('./materials.js').makeCorridorMaterials>} mats
   * @param {{ shadows?: boolean }} [opts]
   */
  constructor(parent, mats, opts = {}) {
    this._mats = mats;
    this.lamps = LAMPS.map((L) => ({ x: L.x, y: L.y, z: L.z }));
    const n = this.lamps.length;
    this.lit = n;
    this.flicker = 0;
    this.levels = new Array(n).fill(1);
    this._on = new Array(n).fill(true);
    this._sputter = new Array(n).fill(0);
    this._t = 0;
    this._shadowX = this.lamps[0].x;
    this._fillX = null;
    this._geos = [];
    this.group = new THREE.Group();
    this.group.name = 'CorridorLights';
    parent.add(this.group);

    // glow: globes (instanced) and halos (points), lamps + the landing lamp
    const all = [...this.lamps, LANDING_LAMP];
    const globe = new THREE.SphereGeometry(0.058, 12, 8);
    this._geos.push(globe);
    this._globeMat = mats.glow(0xffffff);
    this.globes = new THREE.InstancedMesh(globe, this._globeMat, all.length);
    this.globes.name = 'CorridorLights:globes';
    all.forEach((L, i) => {
      _m.makeTranslation(L.x, L.y, L.z);
      this.globes.setMatrixAt(i, _m);
      this.globes.setColorAt(i, _c.setRGB(0, 0, 0));
    });
    this.group.add(this.globes);
    const hp = new THREE.BufferGeometry();
    hp.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap((L) => [L.x, L.y - 0.02, L.z]), 3));
    hp.setAttribute('color', new THREE.Float32BufferAttribute(new Array(all.length * 3).fill(0), 3));
    this._geos.push(hp);
    this._haloMat = mats.track(haloMaterial(spriteTexture('soft')));
    this.halos = new THREE.Points(hp, this._haloMat);
    this.halos.name = 'CorridorLights:halos';
    this.halos.renderOrder = 8;
    this.halos.frustumCulled = false;
    const hu = this._haloMat.uniforms;
    const _size = new THREE.Vector2();
    this.halos.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(_size);
      hu.uScale.value = _size.y / 2;
    };
    this.group.add(this.halos);

    // real lights
    this.ambient = new THREE.HemisphereLight(0x6a2018, 0x120606, 0.34);
    this.ambient.position.set(0, 1, 0);
    this.group.add(this.ambient);
    this.spot = new THREE.SpotLight(LAMP_COLOR, 0, 10, 1.22, 0.75, 2);
    this.spot.name = 'CorridorLights:shadowSpot';
    this.group.add(this.spot, this.spot.target);
    const shadows = opts.shadows ?? QUALITY.shadows;
    if (shadows) {
      const sh = this.spot.shadow;
      this.spot.castShadow = true;
      sh.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
      sh.camera.near = 0.15;
      sh.camera.far = 10;
      sh.focus = 0.9;
      sh.bias = SHADOW.bias;
      sh.normalBias = SHADOW.normalBias;
      sh.radius = SHADOW.radius;
    }
    this.fills = [0, 1].map((i) => {
      const p = new THREE.PointLight(LAMP_COLOR, 0, 7, 2);
      p.name = `CorridorLights:fill${i}`;
      this.group.add(p);
      return p;
    });
    // slots: which lamp each real light sits at, and its cross-fade weight
    this._slots = [
      { light: this.spot, at: -1, want: -1, w: 0, take: SPOT_TAKE, I: SPOT_I, spot: true },
      { light: this.fills[0], at: -1, want: -1, w: 0, take: FILL_TAKE, I: FILL_I },
      { light: this.fills[1], at: -1, want: -1, w: 0, take: FILL_TAKE, I: FILL_I },
    ];
    this._choose();
    for (const s of this._slots) {
      s.at = s.want;
      s.w = s.at >= 0 ? 1 : 0;
    }
    this._apply(null);
  }

  get dead() {
    return this.lamps.length - this.lit;
  }

  setLit(count) {
    if (!finite(count)) return;
    const n = this.lamps.length;
    this.lit = Math.round(clamp(count, 0, n));
    const firstLit = n - this.lit;
    for (let i = 0; i < n; i++) {
      const on = i >= firstLit;
      if (this._on[i] && !on) this._sputter[i] = 0.55;
      if (on) this._sputter[i] = 0;
      this._on[i] = on;
    }
    this._choose();
    this._apply(null);
  }

  setDead(count) {
    if (!finite(count)) return;
    this.setLit(this.lamps.length - count);
  }

  setFlicker(k) {
    if (!finite(k)) return;
    this.flicker = clamp(k);
  }

  setShadowNear(x) {
    if (!finite(x)) return;
    this._shadowX = x;
    this._choose();
  }

  setFillNear(x) {
    if (x === null) this._fillX = null;
    else if (finite(x)) this._fillX = x;
    this._choose();
  }

  /** Lit lamps sorted by distance to x. */
  _nearest(x) {
    const out = [];
    this.lamps.forEach((L, i) => {
      if (this._on[i]) out.push(i);
    });
    return out.sort((a, b) => Math.abs(this.lamps[a].x - x) - Math.abs(this.lamps[b].x - x));
  }

  _choose() {
    const near = this._nearest(this._shadowX);
    const spotAt = near.length ? near[0] : -1;
    this._slots[0].want = spotAt;
    const rest = near.filter((i) => i !== spotAt);
    this._slots[1].want = rest.length ? rest[0] : -1;
    if (this._fillX !== null) {
      const f = this._nearest(this._fillX).filter((i) => i !== spotAt && i !== this._slots[1].want);
      this._slots[2].want = f.length ? f[0] : -1;
    } else this._slots[2].want = rest.length > 1 ? rest[1] : -1;
  }

  _level(i, t) {
    if (!this._on[i]) {
      if (this._sputter[i] <= 0) return 0;
      // dying: violent flicker that fades out
      const n = valueNoise2(t * 31, i * 3.7, 77);
      return (n > 0.45 ? 1 : 0.08) * clamp(this._sputter[i] / 0.55);
    }
    const f = this.flicker;
    const base = 0.94 + 0.06 * valueNoise2(t * 1.7, i * 5.1, 3); // battery lamps breathe a little
    if (f <= 0) return base;
    const n1 = valueNoise2(t * (5 + i * 0.7), i * 1.37, 91);
    const n2 = valueNoise2(t * 29, i * 2.9, 93);
    const drop = clamp((n1 - (1 - f * 0.85)) / 0.08);
    return clamp(base * (1 - drop * 0.9) * (1 - f * 0.25 * n2));
  }

  _apply(matrixWorld) {
    const n = this.lamps.length;
    const t = this._t;
    for (let i = 0; i < n; i++) this.levels[i] = this._level(i, t);
    const u = this._mats.bake.uLamps.value;
    const col = this.halos.geometry.attributes.color;
    const lampWorld = (L, out) => {
      out.set(L.x, L.y, L.z);
      if (matrixWorld) out.applyMatrix4(matrixWorld);
      return out;
    };
    // painted light, minus what the real lights at a lamp take over
    for (let i = 0; i < n; i++) {
      let take = 0;
      for (const s of this._slots) if (s.at === i) take += s.w * s.take;
      lampWorld(this.lamps[i], _v);
      u[i].set(_v.x, _v.y - 0.05, _v.z, BAKE_LEVEL * this.levels[i] * (1 - Math.min(0.9, take)));
      const g = this.levels[i];
      _c.setRGB(0.07, 0.02, 0.015).lerp(_c2.setRGB(LAMP_COLOR.r * 1.7, LAMP_COLOR.g * 1.5, LAMP_COLOR.b * 1.4), clamp(g * 1.05));
      this.globes.setColorAt(i, _c);
      col.setXYZ(i, LAMP_COLOR.r * 0.6 * g, LAMP_COLOR.g * 0.42 * g, LAMP_COLOR.b * 0.4 * g);
    }
    // the landing lamp, B deck circuit: always on
    lampWorld(LANDING_LAMP, _v);
    u[n].set(_v.x + 0.15, _v.y, _v.z, LANDING_LEVEL);
    for (let i = n + 1; i < LAMP_SLOTS; i++) u[i].w = 0;
    this.globes.setColorAt(n, _c.setRGB(LAMP_COLOR.r * 1.3, LAMP_COLOR.g * 1.25, LAMP_COLOR.b * 1.2));
    col.setXYZ(n, LAMP_COLOR.r * 0.3, LAMP_COLOR.g * 0.22, LAMP_COLOR.b * 0.2);
    col.needsUpdate = true;
    this.globes.instanceColor.needsUpdate = true;
    // real lights
    for (const s of this._slots) {
      const L = s.at >= 0 ? this.lamps[s.at] : null;
      const lv = L ? this.levels[s.at] : 0;
      s.light.intensity = s.I * s.w * lv;
      // never toggle .visible: a change in the number of lights re-selects every material's program (and the
      // shadow spot's map) on the next frame, which while the lamps flicker and the slots move is every few frames
      if (L) {
        s.light.position.set(L.x, L.y - 0.09, L.z);
        if (s.spot) s.light.target.position.set(L.x, 0, L.z);
      }
    }
    if (this.spot.castShadow) this.spot.shadow.autoUpdate = this.spot.intensity > 0.01;
  }

  update(dt, time, matrixWorld = null) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    for (let i = 0; i < this._sputter.length; i++) if (this._sputter[i] > 0) this._sputter[i] = Math.max(0, this._sputter[i] - h);
    for (const s of this._slots) {
      if (s.at !== s.want) {
        s.w = Math.max(0, s.w - FADE * h);
        if (s.w <= 0) s.at = s.want;
      } else if (s.at >= 0) s.w = Math.min(1, s.w + FADE * h);
    }
    this._apply(matrixWorld);
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    this.globes.dispose();
    this.group.removeFromParent();
  }
}
