// Fire - the fire of the Part 5 set: the burning bulkhead doorway (its level is the game) and the galley behind the
// starboard wall (burns unchanged the whole time).
//
// Flames: one mesh of flame sheets drawn by one additive ShaderMaterial (scrolling, domain-warped noise carves the
// tongues; a colour ramp from deep red through orange to a yellow-white core; soft sides, so no sheet shows an edge).
// Vertical sheets stand in and round the doorway at several depths (parallax) and in the galley (on the range, the
// shelves, the floor by its door, in the door's upper half and licking out of its top); horizontal sheets under the
// ceiling carry the roll of flame along it (from the doorway aft, and out of the galley door's head across the
// passage). Flame particles (a flame-tongue sprite) give the fire its depth and motion, sparks rise from it.
// Light: two real flickering PointLights (warm orange, no shadows): `light` in front of the doorway follows the level,
// `galleyLight` inside the galley door burns on. Lights are never hidden: off = intensity 0.
//
//   new Fire(parent, mats, smokeUniforms, { noise, flameTex })
//   setLevel(k)            the doorway fire 0..1 (NaN ignored, clamped). 1 = flames fill the opening, lick up the
//                          bulkhead and along the ceiling; 0 = knocked down: charred, steaming, embers, a few small
//                          flames at the jambs. In between the flames go from the middle and the top first.
//   level                  number
//   flare(strength = 1)    the doorway fire lashes out aft: a roll of flame along the ceiling, a shower of sparks
//                          (0..2; NaN = 1; scaled by the level: a dead fire cannot flare)
//   douse(x, y, z, strength = 1)   water landing at this passage-local point: steam and spray burst there; near the
//                          doorway the embers hiss (and darken for a while). Nothing happens to the level: the level
//                          owner lowers it.
//   light, galleyLight     the PointLights           plane: number (the bulkhead x)
//   flames (Mesh), particles { flames, sparks, steam, spray } (ParticleSystems), wetness (0..1), flaring (0..1)
//   setShut(k)             0 the doorway open .. 1 the fire door shut on it (its light moves to the door's edges)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp, valueNoise2 } from '../../core/mathx.js';
import { makeFxMaterial } from './fxMaterial.js';
import { GALLEY_FURNITURE } from './build/galley.js';
import { H, BH, GAL, GDOOR, STBD, HATCH } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const FIRE_COLOR = new THREE.Color(1.0, 0.46, 0.16);
const DOOR_I = { base: 2, full: 13 }; // candela: the doorway light at level 0 (embers) and 1
const GALLEY_I = 9;
const ROLL_FULL = 1.9; // metres the roll of flame reaches along the ceiling at level 1 (a flare adds up to 4 more)

const VERT = /* glsl */ `
  attribute vec4 aInfo;   // group (0 doorway, 1 galley, 2 doorway roll, 3 galley roll), seed, zn (across the doorway), -
  attribute vec2 aSize;   // the sheet's width and height (m)
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vInfo;
  varying vec2 vSize;
  void main() {
    vUv = uv;
    vInfo = aInfo;
    vSize = aSize;
    vec3 p = position;
    if (aInfo.x < 1.5) {
      float h = uv.y / max(aSize.y, 0.01);
      float s = sin(uTime * 1.9 + aInfo.y * 12.0 + p.y * 2.3) * 0.045 + sin(uTime * 3.7 + aInfo.y * 5.0) * 0.02;
      p.x += s * h * 0.8;
      p.z += cos(uTime * 1.3 + aInfo.y * 9.0 + p.y * 1.7) * 0.05 * h;
    }
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vSmW = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uLevel;
  uniform float uRoll;
  uniform float uGalleyRoll;
  uniform float uFlick;
  uniform float uFlare;
  uniform float uShut;
  varying vec2 vUv;
  varying vec4 vInfo;
  varying vec2 vSize;
  vec3 ramp(float F) {
    vec3 c = mix(vec3(0.42, 0.04, 0.0), vec3(1.0, 0.32, 0.03), smoothstep(0.06, 0.42, F));
    c = mix(c, vec3(1.0, 0.72, 0.3), smoothstep(0.45, 0.82, F));
    return mix(c, vec3(1.0, 0.92, 0.72), smoothstep(0.93, 1.0, F));
  }
  void main() {
    float g = vInfo.x;
    float seed = vInfo.y;
    float F;
    float k = 1.0;
    if (g < 1.5) {
      float zn = clamp(vInfo.z, -1.0, 1.0);
      float life = g < 0.5 ? clamp(uLevel * 1.2 + 0.18 * zn * zn - 0.03, 0.0, 1.0) : 1.0;
      life *= 1.0 - uShut * vInfo.w; // the flames on the bow side are gone once the door is shut on them
      if (life < 0.01) discard;
      float u = vUv.x / vSize.x;
      float v = vUv.y / vSize.y;
      float vv = v / life;
      if (vv > 1.1) discard;
      // tongues: two octaves of noise rising at different speeds, the fine one warped by the coarse
      float n0 = texture2D(uNoise, vec2(vUv.x * 0.22 + seed * 0.31, vUv.y * 0.18 - uTime * 0.32)).r;
      float n1 = texture2D(uNoise, vec2(vUv.x * 0.5 + seed + n0 * 0.3, vUv.y * 0.4 - uTime * 0.78)).g;
      float n2 = texture2D(uNoise, vec2(vUv.x * 1.25 - seed * 1.7 + n1 * 0.25, vUv.y * 1.05 - uTime * 1.65)).b;
      float n = n0 * 0.4 + n1 * 0.5 + n2 * 0.32 - 0.11;
      float side = smoothstep(0.0, 0.2, u) * smoothstep(1.0, 0.8, u);
      F = clamp((1.0 - vv) * (g < 0.5 ? 2.0 : 1.35) + (n - 0.5) * 2.3 - 0.3, 0.0, 1.0) * side;
      F *= smoothstep(1.12, 0.82, vv); // no top edge: the tongues thin out to nothing
      F *= smoothstep(0.0, 0.04, v + 0.02);
      k = g < 0.5 ? 1.0 + uFlare * 0.6 : 1.0;
    } else {
      float d = vUv.x;
      float across = vUv.y / vSize.y;
      float reach = g < 2.5 ? uRoll : uGalleyRoll;
      if (d > reach + 0.6) discard;
      float n0 = texture2D(uNoise, vec2(vUv.x * 0.2 - uTime * 0.35, vUv.y * 0.3 + seed)).r;
      float n1 = texture2D(uNoise, vec2(vUv.x * 0.45 - uTime * 0.9 + n0 * 0.3, vUv.y * 0.55 + seed * 2.0)).g;
      float n2 = texture2D(uNoise, vec2(vUv.x * 1.1 - uTime * 1.9, vUv.y * 1.2 - seed + n1 * 0.2)).b;
      float n = n0 * 0.4 + n1 * 0.5 + n2 * 0.32 - 0.11;
      float side = smoothstep(0.0, 0.3, across) * smoothstep(1.0, 0.7, across);
      F = clamp((1.0 - d / max(reach, 0.05)) * 1.25 + (n - 0.5) * 1.8 - 0.1, 0.0, 1.0) * side;
      F *= smoothstep(reach + 0.55, reach * 0.6, d) * smoothstep(0.0, 0.35, d + 0.05);
      k = g < 2.5 ? 1.0 + uFlare * 0.8 : 1.0;
    }
    // a sheet seen edge-on fades out (no bright lines where a sheet turns its edge to the eye)
    vec3 fn = normalize(cross(dFdx(vSmW), dFdy(vSmW)));
    F *= smoothstep(0.08, 0.4, abs(dot(fn, normalize(cameraPosition - vSmW))));
    F = F * F * (3.0 - 2.0 * F);
    if (F < 0.003) discard;
    gl_FragColor = vec4(ramp(F) * F * 0.42 * k * uFlick, 1.0);
    vec3 smC;
    float smT = smokeTrans(vSmW, smC);
    gl_FragColor.rgb *= mix(1.0, smT, 0.55);
    fxFinish();
  }
`;

/** Collects flame sheets into one BufferGeometry. */
class SheetBuilder {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.info = [];
    this.size = [];
    this.idx = [];
  }

  /** A sheet: origin (bottom-left corner), u axis (unit, along the width), v axis (unit, up the height). */
  sheet(o, ua, va, w, h, group, seed, zn = 0, nv = 4) {
    const base = this.pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= 1; i++) {
        const uu = i * w;
        const vv = (j / nv) * h;
        this.pos.push(o[0] + ua[0] * uu + va[0] * vv, o[1] + ua[1] * uu + va[1] * vv, o[2] + ua[2] * uu + va[2] * vv);
        this.uv.push(uu, vv);
        // zn: the doorway-relative z of this column (for the "middle and top go first" rule)
        const zz = o[2] + ua[2] * uu;
        this.info.push(group, seed, zn === null ? zz / BH.hz : zn, group === 0 && o[0] > BH.x1 ? 1 : 0);
        this.size.push(w, h);
      }
    }
    for (let j = 0; j < nv; j++) {
      const a = base + j * 2;
      this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }

  /** A vertical sheet standing at (x, z) facing along x (spanning z), yawed by `yaw`. */
  facingX(x, zc, w, y0, h, group, seed, yaw = 0) {
    const ua = [Math.sin(yaw), 0, Math.cos(yaw)];
    this.sheet([x - ua[0] * w * 0.5, y0, zc - ua[2] * w * 0.5], ua, [0, 1, 0], w, h, group, seed, group === 0 ? null : 0);
  }

  /** A vertical sheet facing along z (spanning x). */
  facingZ(xc, z, w, y0, h, group, seed) {
    this.sheet([xc - w / 2, y0, z], [1, 0, 0], [0, 1, 0], w, h, group, seed, 0);
  }

  /** A horizontal sheet under the ceiling: u runs from the source along `dir` (unit, horizontal) for `len`. */
  roll(src, dir, len, width, y, group, seed) {
    const side = [-dir[2], 0, dir[0]];
    const o = [src[0] - side[0] * width / 2, y, src[2] - side[2] * width / 2];
    // u along dir (distance from the source), v across: the uv space is (distance, across) in metres
    this.sheet(o, dir, side, len, width, group, seed, 0, 6);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 4));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(this.size, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.boundingSphere.radius += 0.5;
    return g;
  }
}

export class Fire {
  constructor(parent, mats, smokeU, opts = {}) {
    this.level = 1;
    this.plane = BH.x;
    this.wetness = 0;
    this.flaring = 0;
    this.shut = 0;
    this._flareReach = 0;
    this._flareV = 0;
    this._t = 0;
    this._acc = { door: 0, edge: 0, gdoor: 0, gal: 0, sparks: 0, steam: 0 };
    this._rng = new RNG(5151);
    this._emberMat = mats.set.char;
    this.group = new THREE.Group();
    this.group.name = 'Fire';
    parent.add(this.group);

    // ---- the flame sheets
    const sb = new SheetBuilder();
    const x0 = BH.x0;
    // in and round the doorway, aft to bow (group 0: they follow the level)
    sb.facingX(x0 - 0.16, 0, 1.75, 0, H, 0, 0.11);
    sb.facingX(BH.x, 0.05, 1.05, 0, 2.05, 0, 0.71);
    sb.facingX(BH.x1 + 0.28, 0.12, 1.15, 0, 1.75, 0, 0.97, -0.2);
    sb.facingX(BH.x1 + 0.5, BH.hz + 0.25, 0.9, 0, 1.3, 0, 0.23, -0.5); // the dresser beyond
    sb.facingX(x0 - 0.26, -BH.hz - 0.42, 0.7, 0, 1.75, 0, 0.61, 0.3); // the leaning door to port
    sb.facingX(x0 - 0.3, BH.hz + 0.35, 0.75, 0, 1.45, 0, 0.47, -0.35); // the heap to starboard
    // the galley (group 1: burns on)
    const R = GALLEY_FURNITURE.range;
    const S = GALLEY_FURNITURE.shelves;
    for (let i = 0; i < 3; i++) {
      const w = (R.x1 - R.x0) / 3 + 0.3;
      sb.facingZ(R.x0 + (i + 0.5) * ((R.x1 - R.x0) / 3), R.z0 + 0.25 + i * 0.08, w, R.top - 0.05, 1.15, 1, 0.13 + i * 0.29);
    }
    sb.facingX(S.x + 0.2, (S.z0 + S.z1) / 2, S.z1 - S.z0, S.ys[0] - 0.1, 1.45, 1, 0.77);
    sb.facingZ((HATCH.x0 + HATCH.x1) / 2, GAL.z0 + 1.2, 2.1, 0.0, 1.6, 1, 0.41); // through the hatch: the table, the floor
    sb.facingZ((HATCH.x0 + HATCH.x1) / 2 - 0.4, GAL.z0 + 0.7, 1.2, 0.0, 1.0, 1, 0.91); // the spilled pot
    sb.facingZ((GDOOR.x0 + GDOOR.x1) / 2, GAL.z0 + 0.5, 1.2, 0, 1.9, 1, 0.19); // inside the door
    sb.facingZ((GDOOR.x0 + GDOOR.x1) / 2, STBD + 0.06, GDOOR.x1 - GDOOR.x0 + 0.1, 0.85, 1.35, 1, 0.67); // in the doorway's head
    sb.facingZ((GDOOR.x0 + GDOOR.x1) / 2, STBD - 0.06, GDOOR.x1 - GDOOR.x0 + 0.3, 1.45, 0.95, 1, 0.31); // licking out over it
    // rolls under the ceiling
    sb.roll([x0 - 0.02, 0, 0], [-1, 0, 0], 6.2, 1.9, H - 0.16, 2, 0.17);
    sb.roll([(GDOOR.x0 + GDOOR.x1) / 2, 0, STBD - 0.02], [0, 0, -1], 1.9, 1.5, H - 0.165, 3, 0.59);
    this._sheetGeo = sb.build();

    this._noise = opts.noise;
    this.material = makeFxMaterial({
      name: 'galley:flames',
      vertexShader: VERT,
      fragmentShader: FRAG,
      additive: true,
      smoke: smokeU,
      uniforms: {
        uNoise: { value: opts.noise },
        uTime: { value: 0 },
        uLevel: { value: 1 },
        uRoll: { value: ROLL_FULL },
        uGalleyRoll: { value: 1.1 },
        uFlick: { value: 1 },
        uFlare: { value: 0 },
        uShut: { value: 0 },
      },
    });
    this._u = this.material.uniforms;
    this.flames = new THREE.Mesh(this._sheetGeo, this.material);
    this.flames.name = 'Fire:flames';
    this.flames.renderOrder = 12;
    this.group.add(this.flames);

    // ---- particles: flame tongues (additive), sparks (additive), steam (normal, cloudy), spray (normal)
    this.particles = {
      flames: new ParticleSystem({ capacity: 320, texture: opts.flameTex, blending: 'additive', renderOrder: 13 }),
      sparks: new ParticleSystem({ capacity: 220, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 14 }),
      steam: new ParticleSystem({ capacity: 180, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 11 }),
      spray: new ParticleSystem({ capacity: 160, texture: spriteTexture('soft'), blending: 'normal', renderOrder: 10 }),
    };
    for (const [k, ps] of Object.entries(this.particles)) {
      ps.mesh.name = `Fire:${k}`;
      this.group.add(ps.mesh);
    }

    // ---- the lights
    this.light = new THREE.PointLight(FIRE_COLOR, DOOR_I.full, 9, 2);
    this.light.name = 'Fire:doorway';
    this.light.position.set(x0 - 0.95, 1.2, 0);
    this.galleyLight = new THREE.PointLight(new THREE.Color(1.0, 0.5, 0.2), GALLEY_I, 6.5, 2);
    this.galleyLight.name = 'Fire:galley';
    this.galleyLight.position.set((GDOOR.x0 + GDOOR.x1) / 2 - 0.4, 1.45, STBD + 0.55);
    this.group.add(this.light, this.galleyLight);
    this._lightHome = this.light.position.clone();
    this._apply(0);
  }

  setLevel(k) {
    if (!finite(k)) return;
    this.level = clamp(k);
    if (typeof this.onLevel === 'function') this.onLevel(this.level);
  }

  setShut(k) {
    if (!finite(k)) return;
    this.shut = clamp(k);
  }

  flare(strength = 1) {
    const s = finite(strength) ? clamp(strength, 0, 2) : 1;
    const k = s * (0.25 + 0.75 * this.level);
    if (k <= 0.01) return;
    this.flaring = Math.max(this.flaring, Math.min(1, k));
    this._flareV = 4.5 + 2.5 * k; // m/s the roll runs aft
    this._flareMax = 1.2 + 3.2 * k;
    const r = this._rng;
    for (let i = 0; i < 60 * k; i++) this._spark(BH.x0 - r.range(0, 0.4), r.range(1.2, 2.2), r.range(-0.5, 0.5), 2.2 + 1.5 * k, -1);
    for (let i = 0; i < 26 * k; i++) {
      this.particles.flames.emit({
        position: [BH.x0 - r.range(0.05, 0.4), r.range(1.6, 2.2), r.range(-0.6, 0.6)],
        velocity: [-r.range(2.5, 5.5) * k, r.range(0.2, 0.9), r.range(-0.6, 0.6)],
        life: r.range(0.5, 0.9),
        size: [r.range(0.5, 0.9), r.range(0.2, 0.35)],
        color: 0xffd48a,
        colorEnd: 0xff3a0a,
        alpha: 0.4,
        fadeIn: 0.05,
        fadeOut: 0.6,
        gravity: 1.5,
        drag: 1.4,
        rotation: r.range(-0.4, 0.4),
      });
    }
  }

  douse(x, y, z, strength = 1) {
    if (!finite(x) || !finite(y) || !finite(z)) return;
    const k = finite(strength) ? clamp(strength, 0, 3) : 1;
    if (k <= 0) return;
    const r = this._rng;
    const nearDoor = Math.abs(x - BH.x) < 0.8 && Math.abs(z) < BH.hz + 0.6;
    const hot = nearDoor ? 0.4 + 0.6 * Math.max(this.level, 0.35) : 0.15;
    for (let i = 0; i < Math.round((3 + 7 * k) * hot + 1); i++) this._steamPuff(x, y, z, 0.7 + 0.6 * k, nearDoor);
    for (let i = 0; i < Math.round(6 + 10 * k); i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.8, 2.6) * (0.6 + 0.4 * k);
      this.particles.spray.emit({
        position: [x + r.range(-0.08, 0.08), y + r.range(-0.05, 0.05), z + r.range(-0.08, 0.08)],
        velocity: [Math.cos(a) * sp * 0.8 - 0.8, r.range(0.6, 2.4), Math.sin(a) * sp * 0.8],
        life: r.range(0.35, 0.7),
        size: [r.range(0.02, 0.04), r.range(0.06, 0.12)],
        color: 0xe8ecec,
        colorEnd: 0xb8bcbc,
        alpha: r.range(0.4, 0.7),
        fadeIn: 0.05,
        fadeOut: 0.5,
        gravity: -8,
        drag: 0.8,
      });
    }
    if (nearDoor) {
      this.wetness = Math.min(1, this.wetness + 0.03 * k);
      this._hiss = Math.min(1.5, (this._hiss || 0) + 0.12 * k);
    }
  }

  _steamPuff(x, y, z, k = 1, hot = true) {
    const r = this._rng;
    this.particles.steam.emit({
      position: [x + r.range(-0.1, 0.1), y + r.range(-0.05, 0.15), z + r.range(-0.15, 0.15)],
      velocity: [-r.range(0.2, 0.9), r.range(0.25, 0.75) * k, r.range(-0.45, 0.45)],
      life: r.range(1.0, 2.0),
      size: [r.range(0.15, 0.3) * k, r.range(0.6, 1.0) * k],
      color: hot ? 0xc8c0b6 : 0xd8d8d4,
      colorEnd: 0x6a625a,
      alpha: hot ? 0.2 : 0.14,
      fadeIn: 0.08,
      fadeOut: 0.65,
      gravity: 0.5,
      drag: 1.1,
      rotation: r.range(0, 6.28),
      spin: r.range(-0.6, 0.6),
    });
  }

  _spark(x, y, z, speed = 1.2, dirX = 0) {
    const r = this._rng;
    this.particles.sparks.emit({
      position: [x, y, z],
      velocity: [r.range(-0.4, 0.4) * speed + dirX * speed * r.range(0.6, 1.4), r.range(0.4, 1.4) * speed, r.range(-0.4, 0.4) * speed],
      life: r.range(0.5, 1.4),
      size: [r.range(0.02, 0.04), 0.008],
      color: 0xffe0a0,
      colorEnd: 0xff5010,
      alpha: 1,
      fadeIn: 0,
      fadeOut: 0.5,
      gravity: r.range(-1.5, 1.2),
      drag: 0.9,
    });
  }

  /** A flame tongue rising from (x, y, z). */
  _tongue(x, y, z, size, life = 0.7, drift = -0.25) {
    const r = this._rng;
    this.particles.flames.emit({
      position: [x, y, z],
      velocity: [drift + r.range(-0.15, 0.15), r.range(0.6, 1.3), r.range(-0.15, 0.15)],
      life: life * r.range(0.7, 1.2),
      size: [size * r.range(0.8, 1.2), size * 0.3],
      color: 0xffd890,
      colorEnd: 0xff2c06,
      alpha: 0.16,
      fadeIn: 0.12,
      fadeOut: 0.6,
      gravity: 1.4,
      drag: 0.7,
      rotation: r.range(-0.25, 0.25),
    });
  }

  _emit(h) {
    const r = this._rng;
    const lv = this.level;
    const acc = this._acc;
    // the doorway: from the wreckage and the sill, up to a height that follows the level; the middle goes first
    acc.door += (34 * lv) * h;
    while (acc.door >= 1) {
      acc.door -= 1;
      const z = r.range(-BH.hz - 0.3, BH.hz + 0.3);
      const zn = Math.min(1, Math.abs(z) / BH.hz);
      const life = clamp(lv * 1.2 + 0.18 * zn * zn - 0.03);
      if (r.next() > life) continue;
      this._tongue(BH.x + r.range(-0.35, 0.3 - 0.65 * this.shut), r.range(0.02, 0.9) * life, z, 0.25 + 0.35 * life, 0.5 + 0.4 * life);
    }
    // the few small flames left at the jambs when it is down
    acc.edge += 7 * (1 - lv) * h;
    while (acc.edge >= 1) {
      acc.edge -= 1;
      const s = r.sign();
      this._tongue(BH.x + r.range(-0.3, 0.1), r.range(0.02, 0.2), s * r.range(BH.hz - 0.12, BH.hz + 0.35), 0.16, 0.45, -0.05);
    }
    // the galley: out of the top of its door, on the range and the floor seen through the hatch
    acc.gdoor += 26 * h;
    while (acc.gdoor >= 1) {
      acc.gdoor -= 1;
      const top = r.chance(0.55);
      const x = r.range(GDOOR.x0 + 0.05, GDOOR.x1 - 0.05);
      if (top) {
        this.particles.flames.emit({
          position: [x, GDOOR.height - r.range(0.0, 0.25), STBD - r.range(-0.05, 0.1)],
          velocity: [r.range(-0.4, 0.1), r.range(0.3, 0.8), -r.range(0.3, 0.9)],
          life: r.range(0.5, 0.8),
          size: [r.range(0.3, 0.5), 0.15],
          color: 0xffd080,
          colorEnd: 0xff3008,
          alpha: 0.16,
          fadeIn: 0.1,
          fadeOut: 0.6,
          gravity: 1.2,
          drag: 0.8,
          rotation: r.range(-0.6, 0.6),
        });
      } else this._tongue(x, r.range(0.05, 1.0), STBD + r.range(0.1, 0.6), 0.35);
    }
    acc.gal += 22 * h;
    while (acc.gal >= 1) {
      acc.gal -= 1;
      const R = GALLEY_FURNITURE.range;
      if (r.chance(0.5)) this._tongue(r.range(R.x0, R.x1), R.top + 0.02, R.z0 + r.range(0.1, 0.5), 0.45, 0.8, 0);
      else this._tongue(r.range(HATCH.x0, HATCH.x1), r.range(0, 0.5), GAL.z0 + r.range(0.6, 1.6), 0.5, 0.8, 0);
    }
    // sparks: a steady rise from the doorway and the galley door
    acc.sparks += (3 + 12 * lv) * h;
    while (acc.sparks >= 1) {
      acc.sparks -= 1;
      if (r.chance(0.65 * Math.max(lv, 0.15))) this._spark(BH.x + r.range(-0.3, 0.3), r.range(0.2, 1.2) * Math.max(lv, 0.3), r.range(-BH.hz, BH.hz));
      else this._spark(r.range(GDOOR.x0, GDOOR.x1), GDOOR.height - 0.1, STBD - 0.05, 1.0, -0.2);
    }
    // steam off the wet wreckage once the fire is going down (more when it has just been doused)
    const hiss = this._hiss || 0;
    acc.steam += (this.wetness * (1 - lv) * 6 + hiss * 10) * h;
    while (acc.steam >= 1) {
      acc.steam -= 1;
      this._steamPuff(BH.x + r.range(-0.45, 0.45), r.range(0.05, 0.5), r.range(-BH.hz, BH.hz), 0.8, true);
    }
  }

  _apply(h) {
    const t = this._t;
    const lv = this.level;
    // flicker: three frequencies of noise, a doorway and a galley one
    const fd = 0.78 + 0.16 * valueNoise2(t * 4.1, 1.3, 61) + 0.1 * valueNoise2(t * 13, 2.7, 63) - 0.06 * (valueNoise2(t * 29, 4.1, 65) > 0.7 ? 1 : 0);
    const fg = 0.8 + 0.14 * valueNoise2(t * 3.3, 5.1, 67) + 0.1 * valueNoise2(t * 11, 6.3, 69);
    const flare = this.flaring;
    const shut = this.shut;
    const open = 1 - shut;
    this.light.intensity = (DOOR_I.base + (DOOR_I.full - DOOR_I.base) * lv + 40 * flare) * fd * (0.15 + 0.85 * open);
    this.light.position.set(
      this._lightHome.x - flare * 0.8,
      this._lightHome.y + flare * 0.6,
      this._lightHome.z,
    );
    this.galleyLight.intensity = GALLEY_I * fg;
    const u = this._u;
    u.uTime.value = t;
    u.uLevel.value = lv;
    u.uFlick.value = 0.85 + 0.15 * fd;
    u.uFlare.value = flare;
    u.uShut.value = shut;
    u.uRoll.value = (0.15 + ROLL_FULL * Math.max(0, (lv - 0.25) / 0.75)) + this._flareReach;
    // the embers: glow in the cracks, flickering; dulled by water for a while
    const n = valueNoise2(t * 1.7, 9.1, 71);
    this._emberMat.emissiveIntensity = (0.75 + 0.45 * n) * (1 - 0.5 * this.wetness) * (1 - 0.35 * Math.min(1, this._hiss || 0));
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    // the flare: the roll runs aft, then draws back; the fire's light flares with it
    if (this.flaring > 0) {
      if (this._flareV > 0) {
        this._flareReach += this._flareV * h;
        if (this._flareReach >= this._flareMax) this._flareV = -1.6;
      } else {
        this._flareReach = Math.max(0, this._flareReach + this._flareV * h);
        this.flaring = Math.max(0, this.flaring - h * 0.9);
        if (this._flareReach <= 0) this.flaring = 0;
      }
    } else this._flareReach = 0;
    this.wetness = Math.max(0, this.wetness - h / 45);
    this._hiss = Math.max(0, (this._hiss || 0) - h * 0.8);
    this._emit(h);
    for (const ps of Object.values(this.particles)) {
      ps.update(h);
      ps.mesh.visible = ps.count > 0;
    }
    this._apply(h);
  }

  dispose() {
    for (const ps of Object.values(this.particles)) ps.dispose();
    this._sheetGeo.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
