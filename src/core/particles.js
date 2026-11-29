// Shared CPU-simulated particle system drawn as instanced camera-facing quads (no gl_PointSize limits).
//
//   const smoke = new ParticleSystem({ capacity: 400, texture: spriteTexture('smoke'), blending: 'normal' });
//   scene.add(smoke.mesh);
//   const emitter = new Emitter(smoke, 30, (ps) => ps.emit({ position: p, velocity: [0, 2, 0], life: 4,
//                                                          size: [1, 6], color: 0x888888, alpha: 0.5 }));
//   // every frame:
//   emitter.update(dt); smoke.update(dt);
//
// Particle positions are in the local space of `system.mesh` (add the mesh wherever you want that space to be).

import * as THREE from 'three';
import { spriteTexture } from './textures.js';

const VERT = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iColor;
  attribute vec2 iSizeRot;
  varying vec2 vUv;
  varying vec4 vColor;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vColor = iColor;
    vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
    float c = cos(iSizeRot.y);
    float s = sin(iSizeRot.y);
    vec2 corner = position.xy * iSizeRot.x;
    mvPosition.xy += vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform float fogDim;
  varying vec2 vUv;
  varying vec4 vColor;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec4 tex = texture2D(map, vUv);
    vec4 col = vec4(vColor.rgb * tex.rgb, vColor.a * tex.a);
    if (col.a < 0.004) discard;
    gl_FragColor = col;
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      // normal blending: fade toward the fog colour; additive (fogDim = 1): just fade out
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor * (1.0 - fogDim));
      gl_FragColor.a *= 1.0 - fogFactor * fogDim;
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const _c0 = new THREE.Color();
const _c1 = new THREE.Color();

function setColor(target, value) {
  if (value === undefined || value === null) return target.setRGB(1, 1, 1);
  if (value.isColor) return target.copy(value);
  if (Array.isArray(value)) return target.setRGB(value[0], value[1], value[2]);
  return target.set(value);
}

function vec3Of(v, out, fallback = 0) {
  if (!v) {
    out[0] = out[1] = out[2] = fallback;
  } else if (Array.isArray(v)) {
    out[0] = v[0];
    out[1] = v[1];
    out[2] = v[2];
  } else {
    out[0] = v.x;
    out[1] = v.y;
    out[2] = v.z;
  }
  return out;
}

const _p = [0, 0, 0];
const _v = [0, 0, 0];

export class ParticleSystem {
  /**
   * @param {{ capacity?: number, texture?: THREE.Texture, blending?: 'normal'|'additive', fog?: boolean,
   *           depthTest?: boolean, renderOrder?: number }} [opts]
   */
  constructor(opts = {}) {
    const capacity = (this.capacity = opts.capacity ?? 256);
    this.count = 0;
    /** Constant acceleration applied to every particle scaled by its `windFactor` (e.g. sea wind on smoke). */
    this.wind = new THREE.Vector3();

    // simulation state (structure of arrays)
    this._pos = new Float32Array(capacity * 3);
    this._vel = new Float32Array(capacity * 3);
    this._age = new Float32Array(capacity);
    this._life = new Float32Array(capacity);
    this._size = new Float32Array(capacity * 2); // start, end
    this._col = new Float32Array(capacity * 6); // rgb start, rgb end (linear)
    this._alpha = new Float32Array(capacity * 3); // peak alpha, fadeIn fraction, fadeOut fraction
    this._rot = new Float32Array(capacity * 2); // angle, spin
    this._phys = new Float32Array(capacity * 3); // gravity (y accel), drag, windFactor

    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    this._iPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this._iColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this._iSizeRot = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    for (const a of [this._iPos, this._iColor, this._iSizeRot]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this._iPos);
    geo.setAttribute('iColor', this._iColor);
    geo.setAttribute('iSizeRot', this._iSizeRot);
    geo.instanceCount = 0;

    const additive = opts.blending === 'additive';
    const useFog = opts.fog !== false;
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        { map: { value: null }, fogDim: { value: additive ? 1 : 0 } },
      ]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: opts.depthTest !== false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: useFog,
      side: THREE.DoubleSide,
    });
    this.material.uniforms.map.value = opts.texture || spriteTexture('soft');

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'ParticleSystem';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = opts.renderOrder ?? 10;
    this.geometry = geo;
  }

  /**
   * Spawn one particle. All fields optional except position.
   * @param {{
   *   position: THREE.Vector3|number[], velocity?: THREE.Vector3|number[], life?: number,
   *   size?: number|[number, number],            world units; [start, end]
   *   color?: number|string|THREE.Color|number[], colorEnd?: number|string|THREE.Color|number[],
   *   alpha?: number, fadeIn?: number, fadeOut?: number,   peak alpha; fade fractions of the lifetime (0..1)
   *   rotation?: number, spin?: number,          radians, radians/s
   *   gravity?: number,                          acceleration along Y in m/s^2 (-9.8 falls, small positive rises)
   *   drag?: number,                             velocity damping per second
   *   windFactor?: number                        how strongly system.wind accelerates it
   * }} o
   * @returns {boolean} false if the pool is full
   */
  emit(o) {
    if (this.count >= this.capacity) return false;
    const i = this.count++;
    vec3Of(o.position, _p);
    vec3Of(o.velocity, _v);
    this._pos.set(_p, i * 3);
    this._vel.set(_v, i * 3);
    this._age[i] = 0;
    this._life[i] = Math.max(0.01, o.life ?? 1);
    const size = o.size ?? 1;
    this._size[i * 2] = Array.isArray(size) ? size[0] : size;
    this._size[i * 2 + 1] = Array.isArray(size) ? size[1] : size;
    setColor(_c0, o.color);
    if (o.colorEnd !== undefined) setColor(_c1, o.colorEnd);
    else _c1.copy(_c0);
    this._col.set([_c0.r, _c0.g, _c0.b, _c1.r, _c1.g, _c1.b], i * 6);
    this._alpha[i * 3] = o.alpha ?? 1;
    this._alpha[i * 3 + 1] = o.fadeIn ?? 0.1;
    this._alpha[i * 3 + 2] = o.fadeOut ?? 0.5;
    this._rot[i * 2] = o.rotation ?? Math.random() * Math.PI * 2;
    this._rot[i * 2 + 1] = o.spin ?? 0;
    this._phys[i * 3] = o.gravity ?? 0;
    this._phys[i * 3 + 1] = o.drag ?? 0;
    this._phys[i * 3 + 2] = o.windFactor ?? 0;
    return true;
  }

  _kill(i) {
    const last = --this.count;
    if (i === last) return;
    this._pos.copyWithin(i * 3, last * 3, last * 3 + 3);
    this._vel.copyWithin(i * 3, last * 3, last * 3 + 3);
    this._age[i] = this._age[last];
    this._life[i] = this._life[last];
    this._size.copyWithin(i * 2, last * 2, last * 2 + 2);
    this._col.copyWithin(i * 6, last * 6, last * 6 + 6);
    this._alpha.copyWithin(i * 3, last * 3, last * 3 + 3);
    this._rot.copyWithin(i * 2, last * 2, last * 2 + 2);
    this._phys.copyWithin(i * 3, last * 3, last * 3 + 3);
  }

  /** Remove every live particle. */
  clear() {
    this.count = 0;
    this.geometry.instanceCount = 0;
  }

  update(dt) {
    const pos = this._pos;
    const vel = this._vel;
    const wx = this.wind.x;
    const wy = this.wind.y;
    const wz = this.wind.z;

    if (dt > 0) {
      for (let i = this.count - 1; i >= 0; i--) {
        this._age[i] += dt;
        if (this._age[i] >= this._life[i]) {
          this._kill(i);
          continue;
        }
        const i3 = i * 3;
        const g = this._phys[i3];
        const drag = this._phys[i3 + 1];
        const wf = this._phys[i3 + 2];
        vel[i3] += wx * wf * dt;
        vel[i3 + 1] += (g + wy * wf) * dt;
        vel[i3 + 2] += wz * wf * dt;
        if (drag > 0) {
          const k = Math.exp(-drag * dt);
          vel[i3] *= k;
          vel[i3 + 1] *= k;
          vel[i3 + 2] *= k;
        }
        pos[i3] += vel[i3] * dt;
        pos[i3 + 1] += vel[i3 + 1] * dt;
        pos[i3 + 2] += vel[i3 + 2] * dt;
        this._rot[i * 2] += this._rot[i * 2 + 1] * dt;
      }
    }

    const iPos = this._iPos.array;
    const iColor = this._iColor.array;
    const iSizeRot = this._iSizeRot.array;
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const t = this._age[i] / this._life[i];
      const i3 = i * 3;
      iPos[i3] = pos[i3];
      iPos[i3 + 1] = pos[i3 + 1];
      iPos[i3 + 2] = pos[i3 + 2];
      const c = i * 6;
      const k = i * 4;
      iColor[k] = this._col[c] + (this._col[c + 3] - this._col[c]) * t;
      iColor[k + 1] = this._col[c + 1] + (this._col[c + 4] - this._col[c + 1]) * t;
      iColor[k + 2] = this._col[c + 2] + (this._col[c + 5] - this._col[c + 2]) * t;
      const fadeIn = this._alpha[i3 + 1];
      const fadeOut = this._alpha[i3 + 2];
      let a = this._alpha[i3];
      if (fadeIn > 0 && t < fadeIn) a *= t / fadeIn;
      if (fadeOut > 0 && t > 1 - fadeOut) a *= (1 - t) / fadeOut;
      iColor[k + 3] = a;
      iSizeRot[i * 2] = this._size[i * 2] + (this._size[i * 2 + 1] - this._size[i * 2]) * t;
      iSizeRot[i * 2 + 1] = this._rot[i * 2];
    }
    this.geometry.instanceCount = n;
    if (n > 0) {
      this._iPos.needsUpdate = true;
      this._iColor.needsUpdate = true;
      this._iSizeRot.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Calls `spawn(system, emitter)` at a steady rate (particles per second).
 * Set `rate` / `enabled` at any time; call `burst(n)` for one-off puffs.
 */
export class Emitter {
  constructor(system, rate, spawn) {
    this.system = system;
    this.rate = rate;
    this.spawn = spawn;
    this.enabled = true;
    this._acc = 0;
  }

  burst(n) {
    for (let i = 0; i < n; i++) this.spawn(this.system, this);
  }

  update(dt) {
    if (!this.enabled || this.rate <= 0) return;
    this._acc += this.rate * dt;
    let n = Math.floor(this._acc);
    this._acc -= n;
    if (n > 64) n = 64; // never flood the pool after a long frame
    for (let i = 0; i < n; i++) this.spawn(this.system, this);
  }
}
