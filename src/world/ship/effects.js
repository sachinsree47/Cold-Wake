// Funnel smoke / steam and the water effects (bow wave, waterline foam, wake) built on core/particles.js.
//
// All particles live under ShipExterior.effects. While that object is a child of the ship group, the ship's motion
// is simulated: air and water stream aft at speed x cruise speed. After attachEffects(scene) the particles live in
// the scene and the real motion of the group is measured instead, so smoke and wake trail behind a moving ship. Both
// cases share one rule: the fluid velocity in effects space = measured ship velocity - commanded speed x forward.

import * as THREE from 'three';
import { SHIP } from '../../config.js';
import { damp, lerp } from '../../core/mathx.js';
import { ParticleSystem, Emitter } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { halfBeam } from './hull.js';
import { foamTexture } from './paint.js';

const SMOKE_DRAG = 0.45;
const _inv = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _c0 = new THREE.Color();
const _c1 = new THREE.Color();
const COAL = new THREE.Color(0x221f1d);
const COAL_END = new THREE.Color(0x45474b);
const STEAM = new THREE.Color(0xc9ced4);
const STEAM_END = new THREE.Color(0x8e98a2);

const RIBBON_VERT = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
    float a = (texture2D(map, vUv).a * 0.85 + 0.15 * edge) * vAlpha * edge;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const RIBBON_AGE = 38; // seconds a stretch of wake stays visible
const RIBBON_STEP = 0.35; // seconds between track points
const RIBBON_COLS = 7; // vertices across the ribbon (dense enough that the swell does not poke through)

/**
 * The churned wake as a flat foam ribbon laid on the water along the stern's track. Track points live in effects
 * space and drift with the water, widen and fade with age; texture v is fixed to the water so the foam does not slide.
 */
class WakeRibbon {
  constructor(root, max = Math.ceil(RIBBON_AGE / RIBBON_STEP) + 2) {
    this.max = max;
    this.points = []; // newest first: { p, age, k, v }
    this._acc = 0;
    this._v = 0;
    const n = max * RIBBON_COLS;
    this.pos = new Float32Array(n * 3);
    this.uvs = new Float32Array(n * 2);
    this.alpha = new Float32Array(n);
    const index = [];
    for (let i = 0; i < max - 1; i++) {
      for (let j = 0; j < RIBBON_COLS - 1; j++) {
        const a = i * RIBBON_COLS + j;
        const b = a + RIBBON_COLS;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, uColor: { value: new THREE.Color(0xc6d6e0) } }]),
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.material.uniforms.map.value = foamTexture();
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'ship:wake';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    root.add(this.mesh);
  }

  reset() {
    this.points.length = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  /** @param {ShipEffects} fx */
  update(dt, fx, sea) {
    fx.root.parent.updateWorldMatrix(true, false);
    const flow = _v.copy(fx.fluid).setY(0);
    for (const q of this.points) {
      q.p.addScaledVector(flow, dt);
      q.age += dt;
    }
    while (this.points.length && this.points[this.points.length - 1].age > RIBBON_AGE) this.points.pop();
    const stern = fx._toE(-91, 0, 0);
    this._acc += dt;
    if (this._acc >= RIBBON_STEP) {
      this._acc = 0;
      const last = this.points[0];
      if (last) this._v += last.p.distanceTo(stern) / 30;
      this.points.unshift({ p: stern.clone(), age: 0, k: fx.k, v: this._v });
      if (this.points.length > this.max - 1) this.points.pop();
    }
    const list = [{ p: stern, age: 0, k: fx.k, v: this._v + (this.points[0] ? this.points[0].p.distanceTo(stern) / 30 : 0) }, ...this.points];
    const count = list.length;
    const parent = fx.root.parent;
    const toWorld = parent.matrixWorld;
    const fromWorld = _inv.copy(toWorld).invert();
    const t = new THREE.Vector3();
    const side = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const q = list[i];
      t.subVectors(list[Math.max(0, i - 1)].p, list[Math.min(count - 1, i + 1)].p).setY(0);
      if (t.lengthSq() < 1e-6) t.copy(fx.fwd);
      side.set(-t.z, 0, t.x).normalize();
      const half = 4.5 + q.age * 1.1;
      const life = 1 - q.age / RIBBON_AGE;
      const a = q.k * 0.36 * life * life * life * Math.min(1, i / 2);
      for (let j = 0; j < RIBBON_COLS; j++) {
        const o = ((2 * j) / (RIBBON_COLS - 1) - 1) * half;
        w.copy(q.p).addScaledVector(side, o).applyMatrix4(toWorld);
        w.y = (sea ? sea.getHeightAt(w.x, w.z) : 0) + 0.3;
        w.applyMatrix4(fromWorld);
        const k = i * RIBBON_COLS + j;
        this.pos[k * 3] = w.x;
        this.pos[k * 3 + 1] = w.y;
        this.pos[k * 3 + 2] = w.z;
        this.uvs[k * 2] = j / (RIBBON_COLS - 1);
        this.uvs[k * 2 + 1] = q.v;
        this.alpha[k] = a;
      }
    }
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, Math.max(0, count - 1) * (RIBBON_COLS - 1) * 6);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.uniforms.map.value.dispose();
    this.material.dispose();
  }
}

export class ShipEffects {
  /**
   * @param {THREE.Group} group   the ship group
   * @param {THREE.Object3D} root the effects object (ShipExterior.effects)
   * @param {THREE.Vector3[]} funnels ship-local funnel-top centres, foremost first
   */
  constructor(group, root, funnels) {
    this.group = group;
    this.root = root;
    this.funnels = funnels;
    this.k = 0;
    this.toE = new THREE.Matrix4();
    this.fwd = new THREE.Vector3(1, 0, 0);
    this.vel = new THREE.Vector3();
    this.fluid = new THREE.Vector3();
    this._prev = new THREE.Vector3();
    this._hasPrev = false;

    this.smoke = new ParticleSystem({ capacity: 460, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 12 });
    this.foam = new ParticleSystem({ capacity: 1000, texture: spriteTexture('soft'), blending: 'normal', renderOrder: 11 });
    this.smoke.mesh.name = 'ship:smoke';
    this.foam.mesh.name = 'ship:foam';
    root.add(this.smoke.mesh, this.foam.mesh);

    // the third funnel mostly ventilates the galleys: it only breathes a little
    this.funnelEmitters = funnels.map((p, i) => new Emitter(this.smoke, 0, () => this._smoke(p, i === funnels.length - 1 ? 0.45 : 1)));
    this.bow = [1, -1].map((side) => new Emitter(this.foam, 0, () => this._bowWave(side)));
    this.waterline = new Emitter(this.foam, 0, () => this._waterline());
    this.wake = new Emitter(this.foam, 0, () => this._wake());
    this.ribbon = new WakeRibbon(root);
    /** Optional sea surface ({ getHeightAt(x, z) } in world space) the wake ribbon is laid on. */
    this.sea = null;
  }

  /** Forget the particles and the motion history (after re-parenting or a camera cut). */
  reset() {
    this.smoke.clear();
    this.foam.clear();
    this.ribbon.reset();
    this._hasPrev = false;
    this.vel.set(0, 0, 0);
  }

  _toE(x, y, z) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.toE);
  }

  /** A ship-local direction (with its length) rotated into effects space; reuses one vector. */
  _dir(x, y, z) {
    const len = Math.hypot(x, y, z);
    return len > 0 ? _v.set(x, y, z).transformDirection(this.toE).multiplyScalar(len) : _v.set(0, 0, 0);
  }

  _smoke(top, strength) {
    const k = this.k;
    const p = this._toE(top.x + (Math.random() - 0.5) * 3, top.y + 0.4, top.z + (Math.random() - 0.5) * 2);
    _c0.copy(STEAM).lerp(COAL, k);
    _c1.copy(STEAM_END).lerp(COAL_END, k);
    const rise = lerp(1.6, 3.6, k) * (0.8 + Math.random() * 0.4);
    this.smoke.emit({
      position: p,
      velocity: [this.vel.x + (Math.random() - 0.5) * 0.8, this.vel.y + rise, this.vel.z + (Math.random() - 0.5) * 0.8],
      life: lerp(6, 11, k) * (0.8 + Math.random() * 0.4),
      size: [lerp(1.6, 3.6, k) * strength + 0.6, lerp(7, 19, k) * (0.6 + 0.4 * strength)],
      color: _c0,
      colorEnd: _c1,
      alpha: lerp(0.22, 0.62, k) * (0.55 + 0.45 * strength),
      fadeIn: 0.08,
      fadeOut: 0.6,
      spin: (Math.random() - 0.5) * 0.4,
      gravity: lerp(0.15, 0.35, k),
      drag: SMOKE_DRAG,
      windFactor: 1,
    });
  }

  _bowWave(side) {
    const x = 94 - Math.random() * 9;
    const z = side * (halfBeam(x, 0) + 0.3);
    const out = 2 + Math.random() * 3;
    const p = this._toE(x, 0.2 + Math.random() * 0.6, z);
    this.foam.emit({
      position: p,
      velocity: this._dir(Math.random() * -1.5, 1.4 + Math.random() * 2.4, side * out).add(this.vel),
      life: 0.9 + Math.random() * 0.7,
      size: [0.5 + Math.random() * 0.5, 1.4 + Math.random() * 1.2],
      color: 0xd4e0e8,
      colorEnd: 0x9fb4c2,
      alpha: 0.2,
      fadeIn: 0.05,
      fadeOut: 0.6,
      gravity: -6,
    });
  }

  _waterline() {
    const side = Math.random() < 0.5 ? 1 : -1;
    const x = -84 + Math.random() * 172;
    const p = this._toE(x, 0.25, side * (halfBeam(x, 0.2) + 0.45));
    this.foam.emit({
      position: p,
      velocity: this._dir(0, 0, side * (0.2 + Math.random() * 0.4)).add(this.fluid),
      life: 1.8 + Math.random() * 1.2,
      size: [0.7 + Math.random() * 0.6, 1.8 + Math.random() * 1.2],
      color: 0xd8e4ea,
      colorEnd: 0x9fb4c0,
      alpha: 0.2,
      fadeIn: 0.15,
      fadeOut: 0.6,
    });
  }

  _wake() {
    const z = (Math.random() - 0.5) * 8;
    const p = this._toE(-89 - Math.random() * 6, 0.3, z);
    this.foam.emit({
      position: p,
      velocity: this._dir(0, 0, Math.sign(z) * (0.6 + Math.random() * 1.6)).add(this.fluid),
      life: 2.5 + Math.random() * 2,
      size: [2 + Math.random() * 1.5, 6 + Math.random() * 4],
      color: 0xc0d2dc,
      colorEnd: 0x5f7888,
      alpha: 0.085 + Math.random() * 0.06,
      fadeIn: 0.04,
      fadeOut: 0.85,
      rotation: Math.random() * Math.PI * 2,
    });
  }

  /** @param {number} speed commanded speed 0..1 */
  update(dt, speed) {
    const parent = this.root.parent;
    if (!parent) return;
    this.k = this._warm ? damp(this.k, speed, 0.9, dt) : speed;
    this._warm = true;
    const k = this.k;

    // ship-local -> effects space
    if (parent === this.group) {
      this.toE.identity();
      this.vel.set(0, 0, 0);
    } else {
      this.group.updateWorldMatrix(true, false);
      _inv.copy(parent.matrixWorld).invert();
      this.toE.multiplyMatrices(_inv, this.group.matrixWorld);
      _v.setFromMatrixPosition(this.toE);
      if (this._hasPrev && dt > 0) {
        const step = _v.clone().sub(this._prev).divideScalar(dt);
        // a cut or teleport: do not smear the effects across the jump
        if (step.length() > SHIP.cruiseSpeed * 4) this.reset();
        else this.vel.lerp(step, 1 - Math.exp(-6 * dt));
      }
      this._prev.copy(_v);
      this._hasPrev = true;
    }
    this.fwd.set(1, 0, 0).transformDirection(this.toE);
    this.fluid.copy(this.vel).addScaledVector(this.fwd, -k * SHIP.cruiseSpeed);
    // drag pulls smoke toward the moving air (plus a light breeze off the port bow)
    this.smoke.wind.copy(this.fluid).add(_v.set(0.4, 0, 0.7)).multiplyScalar(SMOKE_DRAG);

    this.funnelEmitters.forEach((e, i) => (e.rate = lerp(2.2, 11, k) * (i === this.funnelEmitters.length - 1 ? 0.5 : 1)));
    for (const e of this.bow) e.rate = 30 * k;
    this.waterline.rate = 40 * k;
    this.wake.rate = 30 * k;
    for (const e of [...this.funnelEmitters, ...this.bow, this.waterline, this.wake]) e.update(dt);
    this.smoke.update(dt);
    this.foam.update(dt);
    this.ribbon.update(dt, this, this.sea);
  }

  dispose() {
    this.smoke.dispose();
    this.foam.dispose();
    this.ribbon.dispose();
  }
}

