// Vista - the night outside the starboard arch of the top landing (Part 4): the first sight of outside. The calm black
// sea with the moon's path on it, stars, three lifeboats with lanterns pulling slowly away, and far forward the ship's
// own bow going under, a few portholes still lit, their reflections trembling on the water. vista.rocket(): a distress
// rocket climbs from the bridge and bursts, and for a second lights the sea, the boats and the hull white (and the
// dome's glass, through `flash`).
//
// Everything is unlit (custom shaders and MeshBasic, no fog), in the VISTA frame: origin at the foot of the promenade
// rail outside the starboard arch (layout ARCHES, build/hall PROMENADE), +Z out to sea, +X toward the bow, +Y up from
// the A deck. The group is kept LEVEL in the world whatever the tilt of the room (the sea does not tilt with the ship).
// The sea surface stands SEA_Y below the deck and only outboard of the ship's side (z > 0), so it never shows inside.
// The composition is a film cheat: the bow is placed where it reads through the arch, not where the geometry of a
// ship would put it (that would be out of sight of any side arch).
//
//   new Vista(parent)
//   group               the VISTA frame (child of parent; re-levelled in update)
//   rocket() -> s       fires one (a second call restarts it); returns its length in seconds
//   flash               0..1 now (the rocket's burst)
//   rocketing           true while a rocket is in the air or burning
//   moonDir             THREE.Vector3 (vista frame), where the moon is
//   boats               [{ x, z }] (vista frame, live)
//   update(dt, time, parentMatrixWorld), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp } from '../../core/mathx.js';

export const SEA_Y = -2.4;
const SKY_R = 185;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const HORIZON = [0.02, 0.027, 0.045];
const ZENITH = [0.0015, 0.0025, 0.007];
const DEEP = [0.002, 0.004, 0.008];

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKY_FRAG = /* glsl */ `
  uniform vec3 uMoon;
  uniform vec3 uBurst;
  uniform float uFlash;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  varying vec3 vDir;
  #include <common>
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uZenith, pow(clamp(h * 2.2, 0.0, 1.0), 0.6));
    if (h < 0.0) col = uHorizon * 0.7;
    float m = max(dot(d, uMoon), 0.0);
    col += vec3(0.55, 0.6, 0.7) * (pow(m, 300.0) * 0.35 + pow(m, 30.0) * 0.05 + pow(m, 6.0) * 0.012);
    float b = max(dot(d, uBurst), 0.0);
    col += uFlash * vec3(0.5, 0.52, 0.58) * (0.025 + 0.3 * pow(b, 8.0) + 0.6 * pow(b, 200.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SEA_VERT = /* glsl */ `
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SEA_FRAG = /* glsl */ `
  uniform vec3 uCam;
  uniform vec3 uMoon;
  uniform vec3 uBurst;
  uniform float uFlash;
  uniform float uTime;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uDeep;
  varying vec3 vLocal;
  #include <common>
  vec2 wave(vec2 p, vec2 d, float k, float a, float w) {
    float ph = dot(p, d) * k + uTime * w;
    return d * (a * k * cos(ph));
  }
  void main() {
    vec3 V = normalize(vLocal - uCam);
    vec2 p = vLocal.xz;
    float dist = length(p - uCam.xz);
    vec2 g = vec2(0.0);
    g += wave(p, normalize(vec2(0.3, 1.0)), 0.35, 0.18, 0.9);
    g += wave(p, normalize(vec2(-0.6, 1.0)), 0.6, 0.08, 1.3);
    g += wave(p, normalize(vec2(1.0, 0.2)), 1.1, 0.035, 1.9);
    g += wave(p, normalize(vec2(-1.0, 0.5)), 1.9, 0.02, 2.6);
    g += wave(p, normalize(vec2(0.2, -1.0)), 3.3, 0.011, 3.4);
    g += wave(p, normalize(vec2(0.8, 0.9)), 5.7, 0.006, 4.4);
    g += wave(p, normalize(vec2(-0.9, -0.3)), 9.1, 0.0035, 5.7);
    // far off, the waves are finer than a pixel: rougher, so the moon's path widens and dims instead of mirroring
    float rough = 1.0 + dist * 0.012;
    vec3 n = normalize(vec3(-g.x * rough, 1.0, -g.y * rough));
    vec3 R = reflect(V, n);
    R.y = abs(R.y);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(-V, n), 0.0), 5.0);
    vec3 sky = mix(uHorizon, uZenith, clamp(R.y * 2.0, 0.0, 1.0));
    vec3 col = uDeep * (1.0 - fres) + sky * fres;
    float m = max(dot(R, uMoon), 0.0);
    float e = mix(1400.0, 260.0, smoothstep(5.0, 140.0, dist));
    col += vec3(0.8, 0.84, 0.95) * (pow(m, e) * e * 0.0035 + pow(m, 60.0) * 0.04 + pow(m, 10.0) * 0.008);
    float b = max(dot(R, uBurst), 0.0);
    col += uFlash * vec3(0.85, 0.88, 0.95) * (0.012 + 0.12 * fres + pow(b, e * 0.5) * e * 0.0016 + 0.03 * pow(b, 6.0));
    col = mix(col, uHorizon * 0.8 + uFlash * vec3(0.08), smoothstep(70.0, ${SKY_R - 5}.0, dist));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// stars, the moon, lamps and their streaks on the water: one Points object, sizes in metres
const PTS_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aKind;
  uniform float uViewH;
  uniform float uTime;
  uniform float uFlash;
  varying vec3 vColor;
  varying float vKind;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float px = aSize * projectionMatrix[1][1] * uViewH * 0.5 / max(0.1, -mv.z);
    vColor = aColor;
    vKind = aKind;
    if (aKind < 0.5) {
      px = max(px, 1.4);
      vColor *= (0.7 + 0.3 * sin(uTime * 2.7 + position.x * 13.1 + position.z * 7.3)) * (1.0 - 0.7 * uFlash);
    }
    gl_PointSize = clamp(px, 1.0, 160.0);
  }
`;
const PTS_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vColor;
  varying float vKind;
  #include <common>
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c);
    float a;
    if (vKind < 0.5) a = exp(-r2 * 40.0);
    else if (vKind < 1.5) a = exp(-r2 * 22.0) * 0.6 + exp(-r2 * 160.0);
    else if (vKind < 2.5) a = exp(-c.x * c.x * 700.0 - c.y * c.y * 7.0) * (0.55 + 0.45 * sin(c.y * 46.0 + uTime * 3.1));
    else { float r = sqrt(r2); a = smoothstep(0.17, 0.155, r) * (0.9 - 0.15 * smoothstep(0.0, 0.17, r)) + exp(-r2 * 18.0) * 0.28; }
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A lifeboat's silhouette: a tapered hull, people huddled in it, oars out (origin at its waterline centre). */
function boatGeometry() {
  const parts = [];
  const hull = new THREE.BoxGeometry(7.5, 0.9, 2.3, 10, 1, 2);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const u = Math.abs(x) / 3.75;
    p.setZ(i, p.getZ(i) * (1 - u * u * 0.85));
    p.setY(i, p.getY(i) + (u * u * 0.35) * (p.getY(i) > 0 ? 1 : 0));
  }
  hull.translate(0, 0.25, 0);
  parts.push(hull);
  const r = new RNG(611);
  for (let i = 0; i < 9; i++) {
    const head = new THREE.BoxGeometry(0.42, r.range(0.5, 0.85), 0.45);
    head.translate(-2.6 + i * 0.62 + r.range(-0.1, 0.1), 0.9, r.range(-0.4, 0.4));
    parts.push(head);
  }
  for (const s of [-1, 1]) {
    for (const x of [-1.2, 0.6, 2.0]) {
      const oar = new THREE.BoxGeometry(0.08, 0.06, 3.2);
      oar.rotateX(s * 0.35);
      oar.translate(x, 0.5, s * 1.9);
      parts.push(oar);
    }
  }
  return mergeSimple(parts);
}

/** The forward part of the ship, going under bow first (vista frame, absolute). */
function shipGeometry() {
  const parts = [];
  // the hull's flank from aft (C, high) to the bow (B, under): a vertical strip with a deck edge
  const C = new THREE.Vector3(42, 0, 44);
  const B = new THREE.Vector3(9, 0, 112);
  const pos = [];
  const idx = [];
  const n = 16;
  const top = (s) => SEA_Y + 7.5 * (1 - s) - 2.0 * s;
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const x = C.x + (B.x - C.x) * s;
    const z = C.z + (B.z - C.z) * s;
    pos.push(x, SEA_Y - 3, z, x, top(s), z);
    if (i > 0) {
      const k = (i - 1) * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3, k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const flank = new THREE.BufferGeometry();
  flank.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  flank.setIndex(idx);
  parts.push(flank);
  const at = (s, up = 0, inboard = 0) => {
    // inboard: away from the flank we see (the ship's middle is beyond it)
    const x = C.x + (B.x - C.x) * s + inboard * 0.75;
    const z = C.z + (B.z - C.z) * s + inboard * 0.66;
    return new THREE.Vector3(x, top(s) + up, z);
  };
  const dirA = Math.atan2(-(B.z - C.z), B.x - C.x); // yaw of the hull's axis
  const box = (s, w, h, d, up, inb, pitch = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateZ(pitch);
    g.rotateY(dirA);
    const c = at(s, up + h / 2, inb);
    g.translate(c.x, c.y, c.z);
    parts.push(g);
  };
  const pitch = Math.atan2(top(1) - top(0), C.distanceTo(B));
  // the superstructure aft (the bridge), a raked funnel, the foremast leaning forward with the ship
  box(0.08, 13, 4.2, 11, 0, 5, pitch);
  box(0.06, 8, 1.8, 13, 4.2, 5, pitch);
  {
    // the forward funnel, raked aft, an elliptical section
    const f = new THREE.CylinderGeometry(2.0, 2.3, 8.5, 14);
    f.scale(1.25, 1, 0.85);
    f.translate(0, 4.25, 0);
    f.rotateZ(0.2 + pitch);
    f.rotateY(dirA);
    const c = at(0.02, 4.0, 5);
    f.translate(c.x, c.y, c.z);
    parts.push(f);
  }
  {
    const m = new THREE.CylinderGeometry(0.18, 0.28, 14, 6);
    m.translate(0, 7, 0);
    m.rotateZ(-0.1 + pitch);
    m.rotateY(dirA);
    const c = at(0.5, 0, 5);
    m.translate(c.x, c.y, c.z);
    parts.push(m);
    const yard = new THREE.BoxGeometry(0.18, 0.18, 7);
    yard.rotateY(dirA);
    const cy = at(0.47, 10.5, 5);
    yard.translate(cy.x, cy.y, cy.z);
    parts.push(yard);
  }
  // two cranes forward, and the stays from the mast
  box(0.62, 1.0, 3.6, 1.0, 0, 3, pitch + 0.5);
  box(0.75, 0.9, 3.0, 0.9, 0, 3, pitch + 0.6);
  return { geo: mergeSimple(parts), C, B, top, at };
}

/** Merge position-only geometries (non-indexed or indexed) into one indexed geometry. */
function mergeSimple(parts) {
  const pos = [];
  const idx = [];
  for (const g of parts) {
    const base = pos.length / 3;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _vh = new THREE.Vector2();
const _e = new THREE.Euler();

const BOATS = [
  { x: -22, z: 58, v: 0.42, dir: -0.2, yaw: 0.25 },
  { x: 2, z: 84, v: 0.33, dir: -0.1, yaw: -0.4 },
  { x: -40, z: 92, v: 0.38, dir: -0.35, yaw: 0.7 },
  { x: -12, z: 140, v: 0.28, dir: -0.05, yaw: 1.4 },
];

export class Vista {
  constructor(parent, opts = {}) {
    this.flash = 0;
    this.rocketing = false;
    this._t = 0;
    this._rng = new RNG(9902);
    this.group = new THREE.Group();
    this.group.name = 'Vista';
    const o = opts.origin || { x: 0, y: 0, z: 0 };
    this.origin = new THREE.Vector3(o.x, o.y, o.z);
    this.group.position.copy(this.origin);
    parent.add(this.group);
    this._own = [];
    this.moonDir = new THREE.Vector3(-0.12, 0.11, 1).normalize();
    this.burstDir = new THREE.Vector3(0.24, 0.24, 1).normalize();
    const common = { uMoon: { value: this.moonDir }, uBurst: { value: this.burstDir }, uFlash: { value: 0 }, uHorizon: { value: new THREE.Vector3(...HORIZON) }, uZenith: { value: new THREE.Vector3(...ZENITH) } };
    this._u = common;

    // ---- sky
    const skyMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
    skyMat.name = 'vista:sky';
    this._own.push(skyMat);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 32, 16), skyMat);
    this.sky.name = 'vista:sky';
    this.sky.renderOrder = 50; // after the other opaque things: the depth test rejects all it would not show
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    // ---- sea (outboard only)
    this._seaU = { ...common, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uDeep: { value: new THREE.Vector3(...DEEP) } };
    const seaMat = new THREE.ShaderMaterial({ uniforms: this._seaU, vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, fog: false });
    seaMat.name = 'vista:sea';
    this._own.push(seaMat);
    const sg = new THREE.PlaneGeometry(SKY_R * 2, SKY_R, 1, 1).rotateX(-Math.PI / 2).translate(0, SEA_Y, SKY_R / 2 + 0.4);
    this.sea = new THREE.Mesh(sg, seaMat);
    this.sea.name = 'vista:sea';
    this.sea.frustumCulled = false;
    this.sea.onBeforeRender = (renderer, scene, camera) => {
      _m.copy(this.sea.matrixWorld).invert();
      this._seaU.uCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_m);
    };
    this.group.add(this.sea);

    // ---- the ship going under, and the lifeboats (silhouettes: lit only by the rocket)
    this.silMat = new THREE.MeshBasicMaterial({ color: 0x06080b, fog: false, side: THREE.DoubleSide });
    this.silMat.name = 'vista:silhouette';
    this._own.push(this.silMat);
    const ship = shipGeometry();
    this.ship = new THREE.Mesh(ship.geo, this.silMat);
    this.ship.name = 'vista:ship';
    this.ship.frustumCulled = false;
    this.group.add(this.ship);
    this.boatMesh = new THREE.InstancedMesh(boatGeometry(), this.silMat, BOATS.length);
    this.boatMesh.name = 'vista:boats';
    this.boatMesh.frustumCulled = false;
    this.group.add(this.boatMesh);
    this.boats = BOATS.map((b) => ({ ...b, x0: b.x, z0: b.z, phase: this._rng.range(0, 6.28) }));

    // ---- points: stars, the moon, portholes and lanterns, and their streaks on the water
    const r = this._rng;
    const P = [];
    const add = (x, y, z, size, c, kind) => P.push({ x, y, z, size, c, kind });
    for (let i = 0; i < 420; i++) {
      const az = r.range(-Math.PI * 0.95, Math.PI * 0.95);
      const el = Math.asin(r.range(0.015, 0.98));
      const d = SKY_R - 8;
      const b = r.range(0.35, 1.0) ** 2;
      add(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d + SEA_Y, Math.cos(az) * Math.cos(el) * d, d * 0.0028 * (0.7 + b), [0.8 * b + 0.1, 0.85 * b + 0.1, b + 0.12], 0);
    }
    const md = SKY_R - 12;
    add(this.moonDir.x * md, this.moonDir.y * md, this.moonDir.z * md, 12, [1.3, 1.32, 1.4], 3);
    // portholes along the hull: two rows, the ones still above the water lit (some), with streaks under them
    for (const row of [1.9, 3.9]) {
      for (let s = 0.02; s < 1; s += 0.028) {
        const y = SEA_Y + row + (ship.top(s) - ship.top(0)) * 0.95;
        if (y < SEA_Y + 0.4 || r.chance(0.42)) continue;
        const px = ship.C.x + (ship.B.x - ship.C.x) * s - 0.3;
        const pz = ship.C.z + (ship.B.z - ship.C.z) * s - 0.3;
        add(px, y, pz, 0.6, [2.2, 1.6, 0.75], 1);
        if (r.chance(0.7)) add(px, SEA_Y + 0.05, pz - 0.5, Math.min(7, 1.6 + (y - SEA_Y) * 0.9), [0.5, 0.36, 0.16], 2);
      }
    }
    // foam where the bow goes in
    for (let i = 0; i < 9; i++) {
      const s = r.range(0.7, 0.95);
      add(ship.C.x + (ship.B.x - ship.C.x) * s, SEA_Y + 0.1, ship.C.z + (ship.B.z - ship.C.z) * s - 0.6, r.range(1.2, 2.6), [0.14, 0.15, 0.17], 1);
    }
    this._staticPts = P.length;
    // lanterns (one per boat) and their streaks: updated every frame
    for (const b of this.boats) {
      add(b.x, SEA_Y + 1.6, b.z, 0.75, [2.0, 1.4, 0.6], 1);
      add(b.x, SEA_Y + 0.05, b.z, 4.5, [0.7, 0.45, 0.18], 2);
    }
    const n = P.length;
    const pos = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const col = new Float32Array(n * 3);
    const kind = new Float32Array(n);
    P.forEach((p, i) => {
      pos.set([p.x, p.y, p.z], i * 3);
      size[i] = p.size;
      col.set(p.c, i * 3);
      kind[i] = p.kind;
    });
    const pg = new THREE.BufferGeometry();
    this._ptsPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute('position', this._ptsPos);
    pg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    pg.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    pg.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    this._ptsU = { uViewH: { value: 720 }, uTime: { value: 0 }, uFlash: common.uFlash };
    const pm = new THREE.ShaderMaterial({ uniforms: this._ptsU, vertexShader: PTS_VERT, fragmentShader: PTS_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    pm.name = 'vista:points';
    this._own.push(pm);
    this.points = new THREE.Points(pg, pm);
    this.points.name = 'vista:points';
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(_vh);
      this._ptsU.uViewH.value = _vh.y;
    };
    this.group.add(this.points);

    // ---- the rocket: its trail and burst
    this.fx = new ParticleSystem({ capacity: 260, texture: spriteTexture('spark'), blending: 'additive', fog: false, renderOrder: 6 });
    this.fx.mesh.name = 'vista:rocket';
    this.group.add(this.fx.mesh);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [1, 1], color: 0xffffff, colorEnd: 0xffffff, alpha: 1, fadeIn: 0, fadeOut: 0.5, gravity: 0, drag: 0, rotation: 0, spin: 0 };
    this._rocket = null;
    this.launch = new THREE.Vector3(37, SEA_Y + 9, 50);
    this.burstAt = new THREE.Vector3(17, SEA_Y + 20, 86);
    this.burstDir.copy(this.burstAt).normalize();
    this._parentQuat = new THREE.Quaternion();
    this._pose(0);
  }

  rocket() {
    this._rocket = { t: 0, burst: false, acc: 0 };
    this.rocketing = true;
    return ROCKET_S;
  }

  _emit(x, y, z, vx, vy, vz, life, size, color, colorEnd, gravity, drag) {
    const e = this._em;
    e.position[0] = x;
    e.position[1] = y;
    e.position[2] = z;
    e.velocity[0] = vx;
    e.velocity[1] = vy;
    e.velocity[2] = vz;
    e.life = life;
    e.size[0] = size;
    e.size[1] = size * 0.4;
    e.color = color;
    e.colorEnd = colorEnd;
    e.gravity = gravity;
    e.drag = drag;
    this.fx.emit(e);
  }

  _stepRocket(h) {
    const R = this._rocket;
    if (!R) {
      this.flash = Math.max(0, this.flash - h * 2);
      return;
    }
    R.t += h;
    const r = this._rng;
    if (R.t < CLIMB_S) {
      // the climb: a spark trail, curving a little
      const k = R.t / CLIMB_S;
      const e = 1 - (1 - k) * (1 - k) * 0.4 - 0.6 * (1 - k);
      _v.lerpVectors(this.launch, this.burstAt, e);
      R.acc += h * 90;
      while (R.acc >= 1) {
        R.acc -= 1;
        this._emit(_v.x + r.range(-0.2, 0.2), _v.y, _v.z, r.range(-0.6, 0.6), r.range(-2.5, -0.5), r.range(-0.6, 0.6), r.range(0.35, 0.8), r.range(0.5, 0.9), 0xfff0d0, 0xff8040, -2, 0.6);
      }
      this._emit(_v.x, _v.y, _v.z, 0, 0, 0, 0.06, 1.6, 0xffffff, 0xffe0b0, 0, 0);
    } else if (!R.burst) {
      R.burst = true;
      const c = this.burstAt;
      for (let i = 0; i < 90; i++) {
        const a = r.range(0, Math.PI * 2);
        const el = Math.asin(r.range(-1, 1));
        const sp = r.range(9, 15);
        this._emit(c.x, c.y, c.z, Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp, r.range(1.6, 2.6), r.range(0.9, 1.5), 0xffffff, 0xd8e0ff, -2.2, 1.0);
      }
      this._emit(c.x, c.y, c.z, 0, 0, 0, 0.3, 6, 0xffffff, 0xc0c8ff, 0, 0);
    }
    const tb = R.t - CLIMB_S;
    if (tb >= 0) this.flash = clamp(tb < 0.06 ? tb / 0.06 : Math.exp(-(tb - 0.06) / 0.75) * (0.9 + 0.1 * Math.sin(tb * 37)));
    else this.flash = 0;
    if (R.t >= ROCKET_S) {
      this._rocket = null;
      this.rocketing = false;
      this.flash = 0;
    }
  }

  _pose(t) {
    // the boats pull away, bob and roll; their lanterns swing with them
    const arr = this._ptsPos.array;
    let k = this._staticPts * 3;
    this.boats.forEach((b, i) => {
      const d = Math.min(t, 600) * b.v;
      b.x = b.x0 + Math.sin(b.dir) * d;
      b.z = b.z0 + Math.cos(b.dir) * d;
      const bob = 0.18 * Math.sin(t * 0.9 + b.phase);
      _q.setFromEuler(_e.set(0.05 * Math.sin(t * 0.7 + b.phase), b.yaw + Math.PI / 2 - b.dir, 0.06 * Math.sin(t * 0.8 + b.phase * 2)));
      _m.compose(_v.set(b.x, SEA_Y + bob, b.z), _q, _s.set(1, 1, 1));
      this.boatMesh.setMatrixAt(i, _m);
      arr[k] = b.x + 0.4 * Math.sin(t * 0.8 + b.phase);
      arr[k + 1] = SEA_Y + 1.6 + bob;
      arr[k + 2] = b.z;
      arr[k + 3] = b.x;
      arr[k + 4] = SEA_Y + 0.05;
      arr[k + 5] = b.z - 0.6;
      k += 6;
    });
    this.boatMesh.instanceMatrix.needsUpdate = true;
    this._ptsPos.needsUpdate = true;
  }

  update(dt, time, parentMatrixWorld = null) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    // level in the world: undo the room's tilt (keep its heading)
    if (parentMatrixWorld) {
      parentMatrixWorld.decompose(_v, this._parentQuat, _s);
      _e.setFromQuaternion(this._parentQuat, 'YXZ');
      _q.setFromEuler(_e.set(0, _e.y, 0, 'YXZ'));
      this.group.quaternion.copy(this._parentQuat).invert().multiply(_q);
    }
    this._stepRocket(h);
    this._pose(t);
    this._u.uFlash.value = this.flash;
    this._seaU.uTime.value = t;
    this._ptsU.uTime.value = t;
    const f = this.flash;
    this.silMat.color.setRGB(0.006 + 0.11 * f, 0.008 + 0.115 * f, 0.011 + 0.13 * f);
    this.fx.update(h);
    this.fx.mesh.visible = this.fx.count > 0;
  }

  dispose() {
    this.fx.dispose();
    this.group.traverse((o) => o.geometry?.dispose());
    this.boatMesh.dispose();
    for (const m of this._own) m.dispose();
    this.group.removeFromParent();
  }
}

const CLIMB_S = 1.5;
const ROCKET_S = CLIMB_S + 2.8;
