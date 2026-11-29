// Foam laid on the moving sea: one instanced draw call for every patch of white water in the set - splashes and
// their rings, the swimmer's wake, the line of foam where the ship's hull cuts the sea, the foam a breaker leaves
// behind, the dome of the boil over the wreck. Each decal is a small grid displaced onto the SAME surface the ocean
// draws (OCEAN_HEIGHT_GLSL with the ocean's own wave phases), a few centimetres above it.
//
//   new FoamField(sea, { capacity })
//   add({ x, z, length, width, angle, alpha, kind, dome, life, grow, ring, ringTo, fadeIn, seed }) -> decal (transient)
//       kind: 'patch' (soft ellipse) | 'ring' (an expanding ring) | 'band' (a strip along `angle`) | 'dome' (dense)
//   frame(x, z, halfLength, halfWidth, angle, alpha, kind, seed, dome)   a decal for this frame only (the waterline)
//   update(dt)     age the transient decals, upload everything (call once per frame AFTER sea.update and the frame()s)
//   light          multiplier on the foam colour (night .. dawn)
//   mesh, dispose()

import * as THREE from 'three';
import { OCEAN_HEIGHT_GLSL } from '../seascape/Ocean.js';
import { WAVES } from '../seascape/waves.js';
import { foamTexture } from '../seascape/paint.js';

const KINDS = { patch: 0, ring: 1, band: 2, dome: 3 };
// (8 x 8: a coarser grid cannot follow a 1.5 m swell under a decal ten metres across - its middle then stands off the
// water as a flat pale sheet with straight edges)
const GRID = 8;

const VERT = /* glsl */ `
  uniform float uWavePhase[${WAVES.length}];
  uniform float uWaveScale;
  uniform vec2 uOrigin;
  attribute vec4 iRect;   // x, z, half length, half width
  attribute vec4 iParam;  // angle, alpha, kind, dome height
  attribute vec2 iExtra;  // seed, ring radius (in units of the decal)
  varying vec2 vQ;
  varying vec2 vW;
  varying vec4 vParam;
  varying vec2 vExtra;
  #include <common>
  #include <fog_pars_vertex>
  ${OCEAN_HEIGHT_GLSL}
  void main() {
    vec2 q = position.xy;
    float c = cos(iParam.x);
    float s = sin(iParam.x);
    vec2 l = q * iRect.zw;
    vec2 w = iRect.xy + vec2(c * l.x - s * l.y, s * l.x + c * l.y);
    float d = distance(w, cameraPosition.xz);
    float y = seaHeight(w - uOrigin, d) + 0.045 + 0.02 * iParam.z + iParam.w * max(0.0, 1.0 - dot(q, q));
    vQ = q;
    vW = w;
    vParam = iParam;
    vExtra = iExtra;
    vec4 mvPosition = viewMatrix * vec4(w.x, y, w.y, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uFoam;
  uniform vec3 uFoamColor;
  uniform float uTime;
  varying vec2 vQ;
  varying vec2 vW;
  varying vec4 vParam;
  varying vec2 vExtra;
  #include <common>
  #include <fog_pars_fragment>
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float r = length(vQ);
    float kind = vParam.z;
    float m;
    if (kind < 0.5) m = 1.0 - smoothstep(0.3, 1.0, r);
    else if (kind < 1.5) {
      float rr = vExtra.y;
      m = smoothstep(rr - 0.3, rr, r) * (1.0 - smoothstep(rr, rr + 0.1, r)) * (1.0 - smoothstep(0.92, 1.0, r));
    } else if (kind < 2.5) m = (1.0 - smoothstep(0.2, 1.0, abs(vQ.y))) * (1.0 - smoothstep(0.6, 1.0, abs(vQ.x)));
    else m = 1.0 - smoothstep(0.55, 1.0, r);
    float t = uTime;
    vec2 seed = vec2(vExtra.x * 0.371, vExtra.x * 0.613);
    vec3 a = texture2D(uFoam, vW * 0.27 + seed + vec2(0.013, -0.009) * t).rgb;
    vec3 b = texture2D(uFoam, vW * 0.71 - seed + vec2(-0.008, 0.012) * t).rgb;
    // TORN FOAM (29 Nov 2026, "make it real"): no milky wash and no net of cells. White only where two noise layers
    // and the decal's own fade agree, with a hard edge: crisp, broken scraps and streaks of white on dark water,
    // thinning out toward the decal's rim (the shape mask m eats into the scraps rather than fading them).
    // (procedural value noise, not the painted foam texture: thresholded, the texture's cells showed as a white net)
    vec2 P = vW * 4.2 + seed * 3.0 + vec2(0.11, -0.07) * t;
    float n = 0.55 * vnoise(P) + 0.3 * vnoise(P * 2.3 + 1.7) + 0.15 * vnoise(P * 5.1 - 3.1);
    n = n * 1.05 + 0.08 * a.g;
    // at the rim only the strongest scraps survive; as the decal ages (its alpha falls) the scraps break up and go
    float life = clamp(vParam.y, 0.0, 1.0);
    float cut = mix(1.0, 0.5, m * (0.35 + 0.65 * life));
    float torn = smoothstep(cut, cut + 0.05, n);
    // (a bubbly, broken inside to each scrap rather than a flat white fill)
    // (a broken, bubbly inside to each scrap - water shows through it - rather than a flat opaque white)
    float inner = 0.3 + 0.7 * smoothstep(cut + 0.02, cut + 0.3, n) * smoothstep(0.25, 0.75, vnoise(P * 7.0));
    float alpha = clamp(torn * inner, 0.0, 1.0) * min(1.0, life * 1.6) * smoothstep(0.0, 0.15, m) * 0.7;
    if (alpha < 0.004) discard;
    vec3 col = uFoamColor * (0.82 + 0.3 * a.g);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class FoamField {
  constructor(sea, { capacity = 320 } = {}) {
    this.sea = sea;
    this.capacity = capacity;
    /** at most this many per-frame decals (the waterline): the rest of the pool is for transient ones */
    this.frameCap = Math.floor(capacity * 0.36);
    this.decals = [];
    this._frame = [];
    this.time = 0;
    this.light = 1;

    const base = new THREE.PlaneGeometry(2, 2, GRID, GRID);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    this._rect = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this._param = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this._extra = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    for (const a of [this._rect, this._param, this._extra]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iRect', this._rect);
    geo.setAttribute('iParam', this._param);
    geo.setAttribute('iExtra', this._extra);
    geo.instanceCount = 0;
    this._base = base;
    this.geometry = geo;

    const ou = sea.ocean.uniforms;
    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uWavePhase: ou.uWavePhase,
      uWaveScale: ou.uWaveScale,
      uOrigin: { value: new THREE.Vector2() },
      uFoam: { value: foamTexture() },
      uFoamColor: { value: new THREE.Color(0.44, 0.49, 0.55) }, // (moonlit foam: grey, not white)
      uTime: { value: 0 },
    };
    this._foamBase = this.uniforms.uFoamColor.value.clone();
    this.material = new THREE.ShaderMaterial({
      name: 'OpenSeaFoam',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -6,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'opensea:foam';
    this.mesh.frustumCulled = false; // displaced on the GPU, spread over the whole set
    this.mesh.renderOrder = 3;
  }

  /** A transient decal. Returns it (its fields may be changed while it lives). */
  add(o) {
    const d = {
      x: o.x,
      z: o.z,
      length: o.length ?? 2,
      width: o.width ?? o.length ?? 2,
      angle: o.angle ?? 0,
      alpha: o.alpha ?? 0.8,
      kind: KINDS[o.kind] ?? 0,
      dome: o.dome ?? 0,
      life: o.life ?? 4,
      grow: o.grow ?? 1,
      ring: o.ring ?? 0.3,
      ringTo: o.ringTo ?? 0.9,
      fadeIn: o.fadeIn ?? 0.08,
      seed: o.seed ?? Math.abs(Math.sin(o.x * 12.9898 + o.z * 78.233)) * 7,
      age: 0,
    };
    if (!(Number.isFinite(d.x) && Number.isFinite(d.z))) return d;
    if (this.decals.length >= this.capacity - this.frameCap) this.decals.shift();
    this.decals.push(d);
    return d;
  }

  /** A decal drawn this frame only. */
  frame(x, z, halfLength, halfWidth, angle, alpha, kind = 'band', seed = 0, dome = 0) {
    if (this._frame.length >= this.frameCap * 9) return;
    this._frame.push(x, z, halfLength, halfWidth, angle, alpha, KINDS[kind] ?? 2, seed, dome);
  }

  clear() {
    this.decals.length = 0;
    this._frame.length = 0;
  }

  update(dt) {
    this.time += dt;
    const o = this.sea.ocean.mesh.position;
    this.uniforms.uOrigin.value.set(o.x, o.z);
    this.uniforms.uTime.value = this.time % 1000;
    this.uniforms.uFoamColor.value.copy(this._foamBase).multiplyScalar(this.light);
    const rect = this._rect.array;
    const param = this._param.array;
    const extra = this._extra.array;
    let n = 0;
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += dt;
      if (d.age >= d.life) this.decals.splice(i, 1);
    }
    for (const d of this.decals) {
      if (n >= this.capacity) break;
      const t = d.age / d.life;
      const grow = 1 + (d.grow - 1) * (1 - (1 - t) * (1 - t));
      const a = d.alpha * Math.min(1, t / Math.max(1e-3, d.fadeIn)) * Math.pow(1 - t, 1.3);
      rect[n * 4] = d.x;
      rect[n * 4 + 1] = d.z;
      rect[n * 4 + 2] = d.length * 0.5 * grow;
      rect[n * 4 + 3] = d.width * 0.5 * grow;
      param[n * 4] = d.angle;
      param[n * 4 + 1] = a;
      param[n * 4 + 2] = d.kind;
      param[n * 4 + 3] = d.dome * (1 - t);
      extra[n * 2] = d.seed;
      extra[n * 2 + 1] = d.ring + (d.ringTo - d.ring) * Math.sqrt(t);
      n++;
    }
    const f = this._frame;
    for (let i = 0; i < f.length && n < this.capacity; i += 9) {
      rect[n * 4] = f[i];
      rect[n * 4 + 1] = f[i + 1];
      rect[n * 4 + 2] = f[i + 2];
      rect[n * 4 + 3] = f[i + 3];
      param[n * 4] = f[i + 4];
      param[n * 4 + 1] = f[i + 5];
      param[n * 4 + 2] = f[i + 6];
      param[n * 4 + 3] = f[i + 8];
      extra[n * 2] = f[i + 7];
      extra[n * 2 + 1] = 0;
      n++;
    }
    f.length = 0;
    this.geometry.instanceCount = n;
    this.count = n;
    if (n) {
      this._rect.needsUpdate = true;
      this._param.needsUpdate = true;
      this._extra.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this._base.dispose();
    this.material.dispose();
  }
}
