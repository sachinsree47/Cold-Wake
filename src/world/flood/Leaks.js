// Leaks - water forcing its way in: jets, sprays, drips and sheets.
//
// A leak is defined in ROOM-LOCAL space (position + direction) but falls under WORLD gravity, so every frame the
// origin and direction are taken through room.matrixWorld and the stream is simulated in world space under
// flood.group (which sits at the world origin). Each leak eases its strength toward the requested value, so
// setStrength() and a freshly added leak never pop.
//
//   jet    a pressurised ribbon arcing from a crack; droplets break off its far half; where it lands it churns foam,
//          throws spatter, rings the surface and hangs a faint mist
//   spray  a fan of fine mist and droplets
//   drip   single heavy drops at irregular intervals, each ringing the surface (or spattering the floor) on landing
//   sheet  a broad smooth pour (over a sill, under the door) with a scrolling flow texture; on dry floor it runs on
//          downhill as a thin film until it meets the water; foam, spatter and ripples at its foot

import * as THREE from 'three';
import { damp, clamp, mulberry32 } from '../../core/mathx.js';
import { flowTexture } from './floodTextures.js';

const G = 9.8;
const SEGMENTS = 22;
const RUN_SEGMENTS = 14;
const MAX_FLIGHT = 1.4; // seconds of trajectory considered

const STREAM_VERT = /* glsl */ `
  attribute vec3 aTangent;
  attribute vec3 aFixed;
  attribute float aSide;
  attribute float aWidth;
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vEdge;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vec4 c = modelMatrix * vec4(position, 1.0);
    vec3 side = aFixed;
    if (dot(side, side) < 1e-6) {
      // face the camera: widen across the view direction
      vec3 s = cross(aTangent, cameraPosition - c.xyz);
      side = s / max(length(s), 1e-5);
    }
    vec4 w = vec4(c.xyz + side * (aSide * aWidth * 0.5), 1.0);
    vUv = uv;
    vAlpha = aAlpha;
    vEdge = aSide;
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const STREAM_FRAG = /* glsl */ `
  uniform sampler2D uFlow;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vEdge;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    float f = texture2D(uFlow, vUv).r;
    float e = abs(vEdge);
    float body = 1.0 - smoothstep(0.3, 1.0, e);
    float core = pow(1.0 - e, 3.0);
    // glassy sea water: cool body, bright streaks and core where it catches the lamp
    vec3 col = uTint * vec3(0.62, 0.84, 0.82) * (0.3 + f * 0.8 + core * 0.6);
    float a = vAlpha * body * (0.25 + f * 0.6);
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _l = new THREE.Vector3();
const _side = new THREE.Vector3();
const _a = new THREE.Vector3();

/** A strip of SEGMENTS quads whose centre line, widths and alphas are rewritten every frame. */
class Ribbon {
  constructor(material, segments) {
    const n = (segments + 1) * 2;
    this.segments = segments;
    const geo = new THREE.BufferGeometry();
    const attr = (size) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    geo.setAttribute('position', attr(3));
    geo.setAttribute('aTangent', attr(3));
    geo.setAttribute('aFixed', attr(3));
    geo.setAttribute('aWidth', attr(1));
    geo.setAttribute('aAlpha', attr(1));
    geo.setAttribute('uv', attr(2));
    const side = new Float32Array(n);
    const index = [];
    for (let i = 0; i <= segments; i++) {
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
      if (i < segments) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setIndex(index);
    this.geometry = geo;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  /** Point i of the centre line. fixedSide null = camera-facing. */
  set(i, pos, tangent, width, alpha, u0, v, fixedSide) {
    const g = this.geometry.attributes;
    for (let k = 0; k < 2; k++) {
      const j = i * 2 + k;
      g.position.setXYZ(j, pos.x, pos.y, pos.z);
      g.aTangent.setXYZ(j, tangent.x, tangent.y, tangent.z);
      if (fixedSide) g.aFixed.setXYZ(j, fixedSide.x, fixedSide.y, fixedSide.z);
      else g.aFixed.setXYZ(j, 0, 0, 0);
      g.aWidth.setX(j, width);
      g.aAlpha.setX(j, alpha);
      g.uv.setXY(j, u0 + k * 0.5, v);
    }
  }

  commit() {
    const g = this.geometry.attributes;
    for (const name of ['position', 'aTangent', 'aFixed', 'aWidth', 'aAlpha', 'uv']) g[name].needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
  }
}

class Leak {
  constructor(system, def, id) {
    this.system = system;
    this.kind = ['jet', 'spray', 'drip', 'sheet'].includes(def.kind) ? def.kind : 'jet';
    this.position = (def.position || new THREE.Vector3()).clone();
    this.direction = (def.direction || new THREE.Vector3(0, 0, 1)).clone();
    if (this.direction.lengthSq() < 1e-8) this.direction.set(0, -1, 0);
    this.direction.normalize();
    this.width = Number.isFinite(def.width) ? def.width : this.kind === 'sheet' ? 0.75 : 0.06;
    this.target = clamp(Number.isFinite(def.strength) ? def.strength : 1, 0, 3);
    this.strength = 0;
    this.removed = false;
    this.rnd = mulberry32(5003 + id * 977);
    this._acc = { drop: 0, mist: 0, spat: 0, ring: 0 };
    this._nextDrip = 0.2 + this.rnd() * 0.6;
    this._u = this.rnd();
    this.ribbons = [];
    if (this.kind === 'jet') this.ribbons.push(system.ribbon(SEGMENTS));
    if (this.kind === 'sheet') this.ribbons.push(system.ribbon(SEGMENTS), system.ribbon(RUN_SEGMENTS));
  }

  handle() {
    return {
      setStrength: (v) => {
        if (Number.isFinite(v)) this.target = clamp(v, 0, 3);
      },
      remove: () => this.system.remove(this),
    };
  }

  /** Accumulate a rate (per second) into whole events. */
  _count(key, rate, dt) {
    this._acc[key] += rate * dt;
    const n = Math.floor(this._acc[key]);
    this._acc[key] -= n;
    return Math.min(n, 40);
  }

  update(dt, time) {
    this.strength = damp(this.strength, this.target, 2.5, dt);
    const s = this.strength;
    const sys = this.system;
    const origin = sys.toWorld(this.position, _p.clone());
    const dir = _v.copy(this.direction).transformDirection(sys.room.matrixWorld);
    for (const r of this.ribbons) r.mesh.visible = false;
    if (s < 0.01) return;
    if (this.kind === 'jet') this._jet(dt, time, s, origin, dir);
    else if (this.kind === 'spray') this._spray(dt, s, origin, dir);
    else if (this.kind === 'drip') this._drip(dt, s, origin);
    else this._sheet(dt, time, s, origin, dir);
  }

  _jet(dt, time, s, origin, dir) {
    const sys = this.system;
    const speed = 1.4 + 2.6 * Math.min(s, 1.6);
    const v0 = dir.clone().multiplyScalar(speed);
    const hit = sys.trace(origin, v0);
    if (hit.submerged) {
      sys.underwaterInflow(hit.local, s, dt);
      return;
    }
    const rib = this.ribbons[0];
    rib.mesh.visible = true;
    const T = hit.time;
    const w0 = this.width * (0.5 + 0.5 * Math.min(s, 1.5));
    let arc = 0;
    let prev = null;
    const tint = sys.tint;
    for (let i = 0; i <= SEGMENTS; i++) {
      const k = i / SEGMENTS;
      const t = k * T;
      const pos = _a.copy(origin).addScaledVector(v0, t);
      pos.y -= 0.5 * G * t * t;
      // flutter grows along the stream as it loses coherence
      pos.x += Math.sin(time * 31 + i * 1.7) * 0.006 * k;
      pos.z += Math.cos(time * 27 + i * 2.1) * 0.006 * k;
      const tan = _l.set(v0.x, v0.y - G * t, v0.z).normalize();
      if (prev) arc += pos.distanceTo(prev);
      prev = prev ? prev.copy(pos) : pos.clone();
      const alpha = Math.min(1, s * 1.4) * (1 - 0.55 * k * k) * (i === SEGMENTS ? 0.3 : 1);
      rib.set(i, pos, tan, w0 * (1 + 1.6 * k), alpha, this._u, arc * 1.6 - time * speed * 1.4, null);
    }
    rib.commit();

    // droplets breaking off the far half of the stream
    for (let n = this._count('drop', 70 * s, dt); n > 0; n--) {
      const t = T * (0.35 + this.rnd() * 0.55);
      const pos = _a.copy(origin).addScaledVector(v0, t);
      pos.y -= 0.5 * G * t * t;
      const spread = 0.35 + 0.4 * (t / T);
      sys.drops.emit({
        position: pos,
        velocity: [v0.x + (this.rnd() - 0.5) * spread, v0.y - G * t + (this.rnd() - 0.5) * spread, v0.z + (this.rnd() - 0.5) * spread],
        life: Math.max(0.05, (T - t) * 1.05 + 0.03),
        size: 0.012 + this.rnd() * 0.016,
        color: tint,
        alpha: 0.8,
        gravity: -G,
        rotation: 0,
      });
    }
    sys.impact(hit, s, dt, this, 1);
  }

  _spray(dt, s, origin, dir) {
    const sys = this.system;
    const tint = sys.tint;
    const right = _side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir);
    for (let n = this._count('drop', 200 * s, dt); n > 0; n--) {
      const a = (this.rnd() - 0.5) * 1.3; // wide fan, narrow in the other axis
      const b = (this.rnd() - 0.5) * 0.35;
      const sp = 1.2 + this.rnd() * 1.8 * Math.min(s, 1.5);
      const vel = dir.clone().addScaledVector(right, a).addScaledVector(up, b).normalize().multiplyScalar(sp);
      sys.drops.emit({
        position: origin,
        velocity: vel,
        life: 0.45 + this.rnd() * 0.5,
        size: [0.007 + this.rnd() * 0.008, 0.004],
        color: tint,
        alpha: 0.65,
        gravity: -G,
        drag: 0.8,
        rotation: 0,
      });
    }
    for (let n = this._count('mist', 12 * s, dt); n > 0; n--) {
      sys.mist.emit({
        position: origin,
        velocity: dir.clone().multiplyScalar(0.5 + this.rnd() * 0.5).add(new THREE.Vector3((this.rnd() - 0.5) * 0.3, -0.05, (this.rnd() - 0.5) * 0.3)),
        life: 1.1 + this.rnd() * 0.8,
        size: [0.06, 0.32 + this.rnd() * 0.2],
        color: tint,
        alpha: 0.08 + 0.04 * Math.min(s, 1),
        fadeIn: 0.15,
        fadeOut: 0.7,
        drag: 1.6,
        spin: (this.rnd() - 0.5) * 0.6,
      });
    }
  }

  _drip(dt, s, origin) {
    const sys = this.system;
    this._nextDrip -= dt;
    if (this._nextDrip > 0) return;
    this._nextDrip = (0.35 + this.rnd() * 1.4) / Math.max(0.25, s);
    const hit = sys.trace(origin, new THREE.Vector3(0, 0, 0));
    if (hit.submerged) return;
    sys.drops.emit({
      position: origin,
      velocity: [0, -0.2, 0],
      life: hit.time,
      size: [0.018, 0.032],
      color: sys.tint,
      alpha: 0.9,
      fadeIn: 0.05,
      fadeOut: 0.02,
      gravity: -G,
      rotation: 0,
    });
    sys.schedule(hit.time, () => sys.landing(hit, 0.35 + 0.15 * Math.min(s, 1), 6));
  }

  _sheet(dt, time, s, origin, dir) {
    const sys = this.system;
    const speed = 0.45 + 1.1 * Math.min(s, 1.6);
    const v0 = dir.clone().multiplyScalar(speed);
    const width = this.width * (0.75 + 0.25 * Math.min(s, 1));
    // the sheet's breadth lies horizontal, across its direction of travel
    const side = _side.set(-dir.z, 0, dir.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const hit = sys.trace(origin, v0);
    if (hit.submerged) {
      sys.underwaterInflow(hit.local, s, dt, width);
      return;
    }
    const fall = this.ribbons[0];
    const T = hit.time;
    fall.mesh.visible = T > 0.02;
    let arc = 0;
    let prev = null;
    for (let i = 0; i <= SEGMENTS; i++) {
      const k = i / SEGMENTS;
      const t = k * T;
      const pos = _a.copy(origin).addScaledVector(v0, t);
      pos.y -= 0.5 * G * t * t;
      if (prev) arc += pos.distanceTo(prev);
      prev = prev ? prev.copy(pos) : pos.clone();
      const tan = _l.set(v0.x, v0.y - G * t, v0.z).normalize();
      fall.set(i, pos, tan, width * (1 + 0.15 * k), Math.min(1, s * 1.3) * (1 - 0.25 * k), 0, arc * 1.2 - time * 1.8, side);
    }
    fall.commit();

    let foot = hit;
    if (!hit.wet) foot = this._runnel(time, s, hit, dir, width);
    else this.ribbons[1].mesh.visible = false;
    sys.impact(foot, s * 0.8, dt, this, width / 0.75);
  }

  /** Water landing on dry floor runs downhill as a thin film until it meets the flood. Returns where it ends. */
  _runnel(time, s, hit, dir, width) {
    const sys = this.system;
    const run = this.ribbons[1];
    const down = sys.downhill;
    // the film keeps a little of its momentum, then turns downhill
    let hx = dir.x;
    let hz = dir.z;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl;
    hz /= hl;
    let x = hit.local.x;
    let z = hit.local.z;
    const step = 0.09;
    let end = null;
    let arc = 0;
    for (let i = 0; i <= RUN_SEGMENTS; i++) {
      const k = i / RUN_SEGMENTS;
      const pos = sys.toWorld(_l.set(x, 0.006, z), _a);
      const dx = hx;
      const dz = hz;
      const tan = _p.set(dx, 0, dz).transformDirection(sys.room.matrixWorld);
      const sideW = _side.set(-tan.z, 0, tan.x).normalize();
      const alpha = Math.min(1, s * 1.2) * 0.42 * (1 - k * 0.6) * (end ? 0 : 1);
      run.set(i, pos, tan, width * (1 + 0.6 * k), alpha, 0, arc * 1.4 - time * 1.2, sideW);
      if (!end && sys.depthAt(x, z) > 0.004) end = { x, z };
      if (!end) {
        arc += step;
        x += dx * step;
        z += dz * step;
        // turn toward downhill and stay inside the cabin
        hx = hx * 0.75 + down.x * 0.25;
        hz = hz * 0.75 + down.y * 0.25;
        const l = Math.hypot(hx, hz) || 1;
        hx /= l;
        hz /= l;
        x = clamp(x, -sys.halfX + 0.05, sys.halfX - 0.05);
        z = clamp(z, -sys.halfZ + 0.05, sys.halfZ - 0.05);
      }
    }
    run.mesh.visible = true;
    run.commit();
    if (!end) return { ...hit, local: new THREE.Vector3(x, 0, z), world: sys.toWorld(new THREE.Vector3(x, 0, z)), wet: false };
    return { ...hit, local: new THREE.Vector3(end.x, 0, end.z), world: sys.toWorld(new THREE.Vector3(end.x, 0, end.z)), wet: true };
  }

  dispose() {
    for (const r of this.ribbons) r.dispose();
    this.ribbons.length = 0;
  }
}

export class LeakSystem {
  /**
   * @param {object} flood   FloodWater: room, group, depthAt, surfaceY(x, z), wave, drops, mist, bubbles, light
   */
  constructor(flood) {
    this.flood = flood;
    // the walls a stream stops at and a runnel stays inside: the box of the flood's layout (layout.js)
    const box = flood.layout?.box || { halfX: 1e6, halfZ: 1e6 };
    this.halfX = box.halfX;
    this.halfZ = box.halfZ;
    this.room = flood.room;
    this.leaks = [];
    this._events = [];
    this._ids = 0;
    this.downhill = new THREE.Vector2(0, 1);
    this.material = new THREE.ShaderMaterial({
      name: 'FloodStream',
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTint: { value: new THREE.Color() }, uFlow: { value: null } }]),
      vertexShader: STREAM_VERT,
      fragmentShader: STREAM_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.material.uniforms.uFlow.value = flowTexture();
    this._inv = new THREE.Matrix4();
  }

  get drops() {
    return this.flood.drops;
  }

  get mist() {
    return this.flood.mist;
  }

  get tint() {
    return this.flood.light.tint;
  }

  ribbon(segments) {
    const r = new Ribbon(this.material, segments);
    this.flood.group.add(r.mesh);
    return r;
  }

  add(def = {}) {
    const leak = new Leak(this, def, this._ids++);
    this.leaks.push(leak);
    return leak.handle();
  }

  remove(leak) {
    if (leak.removed) return;
    leak.removed = true;
    leak.dispose();
    const i = this.leaks.indexOf(leak);
    if (i >= 0) this.leaks.splice(i, 1);
  }

  toWorld(local, target = new THREE.Vector3()) {
    return target.copy(local).applyMatrix4(this.room.matrixWorld);
  }

  depthAt(x, z) {
    return this.flood.depthAt(x, z);
  }

  /**
   * Follow a ballistic path from a world origin with world velocity v0 until it meets the water or the floor (or a
   * cabin wall). Returns { time, world, local, wet, submerged } - submerged when the origin is already under water.
   */
  trace(origin, v0) {
    const inv = this._inv;
    const local = _l.copy(origin).applyMatrix4(inv);
    const surfaceAtOrigin = this.flood.surfaceY(local.x, local.z);
    if (origin.y < surfaceAtOrigin && this.flood.depthAt(local.x, local.z) > 0) {
      return { time: 0, world: origin.clone(), local: local.clone(), wet: true, submerged: true };
    }
    const step = 1 / 90;
    const p = new THREE.Vector3();
    let t = 0;
    for (; t < MAX_FLIGHT; t += step) {
      const tn = t + step;
      p.copy(origin).addScaledVector(v0, tn);
      p.y -= 0.5 * G * tn * tn;
      local.copy(p).applyMatrix4(inv);
      const wall = Math.abs(local.x) > this.halfX - 0.02 || Math.abs(local.z) > this.halfZ - 0.02;
      const floorY = this.flood.floorY(local.x, local.z);
      const surf = this.flood.surfaceY(local.x, local.z);
      const hitY = Math.max(floorY, surf);
      if (p.y <= hitY || wall) {
        // refine the crossing linearly within this step
        const prev = new THREE.Vector3().copy(origin).addScaledVector(v0, t);
        prev.y -= 0.5 * G * t * t;
        const k = wall ? 1 : clamp((prev.y - hitY) / Math.max(1e-5, prev.y - p.y));
        p.lerpVectors(prev, p, k);
        p.y = Math.max(p.y, hitY);
        local.copy(p).applyMatrix4(inv);
        local.x = clamp(local.x, -this.halfX + 0.03, this.halfX - 0.03);
        local.z = clamp(local.z, -this.halfZ + 0.03, this.halfZ - 0.03);
        return { time: t + step * k, world: p.clone(), local: local.clone(), wet: surf > floorY + 0.004, submerged: false };
      }
    }
    return { time: MAX_FLIGHT, world: p.clone(), local: local.clone(), wet: false, submerged: false };
  }

  /** Continuous effects where a stream lands. scale widens the footprint (sheets). */
  impact(hit, s, dt, leak, scale = 1) {
    const wave = this.flood.wave;
    const rnd = leak.rnd;
    const tint = this.tint;
    const { x, z } = hit.local;
    const pos = hit.world;
    if (hit.wet) {
      wave.boil(x, z, (0.1 + 0.08 * Math.min(s, 1.5)) * scale, 0.55 + 0.4 * Math.min(s, 1));
      if (leak._count('ring', (3.2 + 2 * s) / Math.max(1, scale * 0.8), dt) > 0) {
        wave.ring(x + (rnd() - 0.5) * 0.12 * scale, z + (rnd() - 0.5) * 0.12 * scale, 0.16 + 0.12 * Math.min(s, 1.5));
      }
      for (let n = leak._count('mist', 10 * s * scale, dt); n > 0; n--) {
        this.mist.emit({
          position: [pos.x + (rnd() - 0.5) * 0.15 * scale, pos.y + 0.03, pos.z + (rnd() - 0.5) * 0.15 * scale],
          velocity: [(rnd() - 0.5) * 0.25, 0.12 + rnd() * 0.2, (rnd() - 0.5) * 0.25],
          life: 1.2 + rnd() * 0.9,
          size: [0.12, 0.45 + rnd() * 0.25],
          color: tint,
          alpha: 0.07,
          fadeIn: 0.2,
          fadeOut: 0.7,
          drag: 1.2,
          spin: (rnd() - 0.5) * 0.5,
        });
      }
    }
    // spatter thrown back up (more off a hard floor)
    const spat = (hit.wet ? 45 : 70) * s * Math.sqrt(scale);
    for (let n = leak._count('spat', spat, dt); n > 0; n--) {
      const a = rnd() * Math.PI * 2;
      const r = 0.3 + rnd() * 0.7;
      this.drops.emit({
        position: [pos.x + (rnd() - 0.5) * 0.08 * scale, pos.y + 0.01, pos.z + (rnd() - 0.5) * 0.08 * scale],
        velocity: [Math.cos(a) * r, 0.7 + rnd() * 1.3 * Math.min(s, 1.4), Math.sin(a) * r],
        life: 0.22 + rnd() * 0.25,
        size: 0.008 + rnd() * 0.012,
        color: tint,
        alpha: 0.75,
        gravity: -G,
        rotation: 0,
      });
    }
  }

  /** A leak whose mouth is already under the surface: a boil and bubbles above it. */
  underwaterInflow(local, s, dt, width = 0.1) {
    const flood = this.flood;
    flood.wave.boil(local.x, local.z + 0.08, 0.12 + width * 0.35, 0.45 * Math.min(s, 1.5));
    flood.bubbleBurst(local, s * 18 * dt * (1 + width * 3), width);
  }

  /** A falling drop arrives: ring + crown on water, spatter on the floor. */
  landing(hit, strength, crown) {
    const flood = this.flood;
    const pos = hit.world;
    const wet = flood.depthAt(hit.local.x, hit.local.z) > 0.004;
    if (wet) flood.wave.ring(hit.local.x, hit.local.z, strength);
    for (let i = 0; i < crown; i++) {
      const a = (i / crown) * Math.PI * 2 + Math.random();
      const r = 0.25 + Math.random() * 0.35;
      flood.drops.emit({
        position: [pos.x, pos.y + 0.005, pos.z],
        velocity: [Math.cos(a) * r, 0.5 + Math.random() * (wet ? 0.7 : 0.4), Math.sin(a) * r],
        life: 0.18 + Math.random() * 0.14,
        size: 0.007 + Math.random() * 0.006,
        color: this.tint,
        alpha: 0.8,
        gravity: -G,
        rotation: 0,
      });
    }
  }

  schedule(delay, fn) {
    this._events.push({ at: delay, fn });
  }

  update(dt, time) {
    this._inv.copy(this.room.matrixWorld).invert();
    const e = this.room.matrixWorld.elements;
    // steepest descent of the floor in room-local x/z
    this.downhill.set(-e[1], -e[9]);
    if (this.downhill.lengthSq() < 1e-10) this.downhill.set(0, 1);
    this.downhill.normalize();
    this.material.uniforms.uTint.value.copy(this.tint);

    for (let i = this._events.length - 1; i >= 0; i--) {
      const ev = this._events[i];
      ev.at -= dt;
      if (ev.at <= 0) {
        this._events.splice(i, 1);
        ev.fn();
      }
    }
    for (const leak of this.leaks) leak.update(dt, time);
  }

  dispose() {
    for (const leak of [...this.leaks]) this.remove(leak);
    this._events.length = 0;
    this.material.uniforms.uFlow.value.dispose();
    this.material.dispose();
  }
}
