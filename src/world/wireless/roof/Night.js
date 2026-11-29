// Night - the night round the wireless house's roof (Part 6): the sky with the moon and the stars, the black sea with
// the moon's path on it, four lifeboats with their lanterns pulling away, the lamps and portholes of the ship still
// alight (their glows, and their streaks on the water), foam where the forecastle goes under; the moonlight and the
// night's fill (real lights), and the distress rocket: it climbs from the bridge wing, bursts overhead and for a second
// lights the roof, the ship, the sea and the boats white.
//
// Everything here lives in the LEVEL frame: a group placed at a point of the ship (SHIP.sea, the waterline crossing the
// forecastle) and turned so that its y is the WORLD's up for the attitude given (trimDeg bow down, listDeg to
// starboard), so the sea is level in the world when the level tilts the room by that much. Unlit (custom shaders, no
// fog) except the ship, which the lights here light.
//
//   new Night(parent, opts)    parent: the roof group (ROOF frame); opts { trimDeg = 7, listDeg = 4, glows: [[x, y, z,
//                              size, r, g, b]] in the roof frame (the ship's lamps and portholes) }
//   group            the level frame (always visible: it carries the lights)
//   content          its meshes (hidden by setVisible(false))
//   lights           { moon: DirectionalLight, fill: HemisphereLight, burst: PointLight }
//   setAttitude(listDeg, trimDeg)     re-level
//   setVisible(on)   shows or hides the meshes; the lights go to 0 when hidden (never hidden themselves)
//   rocket() -> s    fires one (again restarts it); returns its length in seconds.  flash: 0..1 now;  rocketing
//   seaYAt(x, z)     the sea's height in the ROOF frame under roof-frame (x, z)
//   toLevel(v) / toRoof(v)   convert a Vector3 between the roof and level frames (in place)
//   boats            [{ x, z }] level frame (live)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../../core/particles.js';
import { spriteTexture } from '../../../core/textures.js';
import { RNG, clamp } from '../../../core/mathx.js';
import { SHIP } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const DEG = Math.PI / 180;
const SKY_R = 300;
const HORIZON = [0.021, 0.029, 0.047];
const ZENITH = [0.0018, 0.0028, 0.0075];
const DEEP = [0.002, 0.0042, 0.0085];
const MOON_I = 1.35;
const FILL_I = 0.55;
const BURST_I = 3.2;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w * 0.99999;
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
    // a band of torn cloud low down, lit from the moon's side
    float az = atan(d.z, d.x);
    float cl = smoothstep(0.02, 0.09, h) * smoothstep(0.26, 0.1, h) * (0.5 + 0.5 * sin(az * 7.0 + sin(az * 3.0) * 2.0)) * (0.5 + 0.5 * sin(az * 17.0 + 1.3));
    float mside = max(dot(normalize(d.xz + 1e-5), normalize(uMoon.xz)), 0.0);
    col += vec3(0.012, 0.014, 0.018) * cl * (0.15 + 0.85 * pow(mside, 3.0));
    float m = max(dot(d, uMoon), 0.0);
    col += vec3(0.55, 0.6, 0.7) * (pow(m, 300.0) * 0.35 + pow(m, 30.0) * 0.06 + pow(m, 6.0) * 0.016);
    float b = max(dot(d, uBurst), 0.0);
    col += uFlash * vec3(0.5, 0.52, 0.58) * (0.03 + 0.3 * pow(b, 8.0) + 0.6 * pow(b, 200.0));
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
  uniform float uGust;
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
    float rough0 = 1.0 + 0.6 * uGust;
    vec2 g = vec2(0.0);
    g += wave(p, normalize(vec2(-1.0, 0.3)), 0.3, 0.2, 0.85);
    g += wave(p, normalize(vec2(-1.0, -0.5)), 0.55, 0.09, 1.25);
    g += wave(p, normalize(vec2(0.2, 1.0)), 1.1, 0.04, 1.9);
    g += wave(p, normalize(vec2(-0.7, 0.6)), 1.9, 0.024, 2.6) * rough0;
    g += wave(p, normalize(vec2(-0.2, -1.0)), 3.3, 0.013, 3.4) * rough0;
    g += wave(p, normalize(vec2(-0.9, 0.2)), 5.7, 0.007, 4.4) * rough0;
    g += wave(p, normalize(vec2(-0.4, -0.8)), 9.1, 0.004, 5.7) * rough0;
    float rough = 1.0 + dist * 0.012;
    vec3 n = normalize(vec3(-g.x * rough, 1.0, -g.y * rough));
    vec3 R = reflect(V, n);
    R.y = abs(R.y);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(-V, n), 0.0), 5.0);
    vec3 sky = mix(uHorizon, uZenith, clamp(R.y * 2.0, 0.0, 1.0));
    vec3 col = uDeep * (1.0 - fres) + sky * fres;
    float m = max(dot(R, uMoon), 0.0);
    float e = mix(1400.0, 260.0, smoothstep(5.0, 140.0, dist));
    col += vec3(0.8, 0.84, 0.95) * (pow(m, e) * e * 0.0015 + pow(m, 60.0) * 0.04 + pow(m, 10.0) * 0.008);
    float b = max(dot(R, uBurst), 0.0);
    col += uFlash * vec3(0.85, 0.88, 0.95) * (0.012 + 0.12 * fres + pow(b, e * 0.5) * e * 0.0016 + 0.03 * pow(b, 6.0));
    col = mix(col, uHorizon * 0.8 + uFlash * vec3(0.08), smoothstep(90.0, ${SKY_R - 10}.0, dist));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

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

/** A lifeboat full of people seen from far off: a tapered hull, heads and shoulders, oars out (origin: waterline). */
function boatGeometry() {
  const parts = [];
  const hull = new THREE.BoxGeometry(7.5, 0.9, 2.3, 10, 1, 2);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = Math.abs(p.getX(i)) / 3.75;
    p.setZ(i, p.getZ(i) * (1 - u * u * 0.85));
    p.setY(i, p.getY(i) + u * u * 0.35 * (p.getY(i) > 0 ? 1 : 0));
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
  const pos = [];
  const idx = [];
  for (const g of parts) {
    const base = pos.length / 3;
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) pos.push(a.getX(i), a.getY(i), a.getZ(i));
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}

/** The boats pulling away (level frame, relative to SHIP.sea: -x aft, +z starboard): start, speed, heading. */
const BOATS = [
  { x: -36, z: 34, v: 0.45, dir: 0.25, yaw: 0.3 },
  { x: -18, z: 62, v: 0.36, dir: 0.1, yaw: -0.5 },
  { x: -58, z: 58, v: 0.4, dir: 0.4, yaw: 0.8 },
  { x: 8, z: -70, v: 0.34, dir: Math.PI - 0.1, yaw: 1.3 },
];

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _m = new THREE.Matrix4();
const _vh = new THREE.Vector2();
const _e = new THREE.Euler();

export const ROCKET_CLIMB = 1.6;
export const ROCKET_S = ROCKET_CLIMB + 3.2;

export class Night {
  constructor(parent, opts = {}) {
    this.flash = 0;
    this.rocketing = false;
    this.visible = true;
    this.gust = 0;
    this._t = 0;
    this._rng = new RNG(9917);
    this.group = new THREE.Group();
    this.group.name = 'Night';
    parent.add(this.group);
    this.content = new THREE.Group();
    this.content.name = 'Night:content';
    this.group.add(this.content);
    this._own = [];
    this._inv = new THREE.Matrix4();
    this._glowsRoof = (opts.glows || []).map((g) => g.slice());

    // the moon: high on the starboard bow; the burst: overhead (both directions are in the level frame)
    this.moonDir = new THREE.Vector3(0.5, 0.42, 0.76).normalize();
    this.burstDir = new THREE.Vector3(0, 1, 0);
    const common = {
      uMoon: { value: this.moonDir },
      uBurst: { value: this.burstDir },
      uFlash: { value: 0 },
      uHorizon: { value: new THREE.Vector3(...HORIZON) },
      uZenith: { value: new THREE.Vector3(...ZENITH) },
    };
    this._u = common;

    // ---- sky
    const skyMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
    skyMat.name = 'night:sky';
    this._own.push(skyMat);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 32, 16), skyMat);
    this.sky.name = 'night:sky';
    this.sky.renderOrder = 50;
    this.sky.frustumCulled = false;
    this.content.add(this.sky);

    // ---- sea
    this._seaU = { ...common, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uGust: { value: 0 }, uDeep: { value: new THREE.Vector3(...DEEP) } };
    const seaMat = new THREE.ShaderMaterial({ uniforms: this._seaU, vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, fog: false });
    seaMat.name = 'night:sea';
    this._own.push(seaMat);
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(SKY_R * 2, SKY_R * 2, 1, 1).rotateX(-Math.PI / 2), seaMat);
    this.sea.name = 'night:sea';
    this.sea.frustumCulled = false;
    this.sea.onBeforeRender = (renderer, scene, camera) => {
      _m.copy(this.sea.matrixWorld).invert();
      this._seaU.uCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_m);
    };
    this.content.add(this.sea);

    // ---- the boats (silhouettes, lit only by the rocket)
    this.silMat = new THREE.MeshBasicMaterial({ color: 0x06080b, fog: false, side: THREE.DoubleSide });
    this.silMat.name = 'night:silhouette';
    this._own.push(this.silMat);
    this.boatMesh = new THREE.InstancedMesh(boatGeometry(), this.silMat, BOATS.length);
    this.boatMesh.name = 'night:boats';
    this.boatMesh.frustumCulled = false;
    this.content.add(this.boatMesh);
    this.boats = BOATS.map((b) => ({ ...b, x0: b.x, z0: b.z, phase: this._rng.range(0, 6.28) }));

    // ---- points: stars, the moon, the ship's lamps and portholes (and their streaks), foam, the boats' lanterns
    const r = this._rng;
    const P = (this._P = []);
    const add = (x, y, z, size, c, kind) => P.push({ x, y, z, size, c, kind });
    for (let i = 0; i < 520; i++) {
      const az = r.range(-Math.PI, Math.PI);
      const el = Math.asin(r.range(0.02, 0.985));
      const d = SKY_R - 12;
      const b = r.range(0.35, 1.0) ** 2;
      add(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d, d * 0.0026 * (0.7 + b), [0.8 * b + 0.1, 0.85 * b + 0.1, b + 0.12], 0);
    }
    const md = SKY_R - 20;
    add(this.moonDir.x * md, this.moonDir.y * md, this.moonDir.z * md, 9.5, [1.3, 1.32, 1.4], 3);
    // foam where the forecastle goes under (level frame: the waterline crosses the ship about here; WP35: moved on to
    // the waterline wherever it is, _refreshSurf)
    this._foamStart = P.length;
    for (let i = 0; i < 16; i++) add(r.range(18, 44), 0.08, r.range(-6.5, 6.5) * (1 - i / 34), r.range(1.2, 2.8), [0.13, 0.14, 0.16], 1);
    this._glowStart = P.length;
    for (let i = 0; i < this._glowsRoof.length; i++) {
      add(0, 0, 0, 0.5, [1, 1, 1], 1);
      add(0, 0, 0, 1, [0.4, 0.3, 0.15], 2);
    }
    this._staticPts = P.length;
    for (const b of this.boats) {
      add(b.x, 1.6, b.z, 0.75, [2.0, 1.4, 0.6], 1);
      add(b.x, 0.05, b.z, 4.5, [0.7, 0.45, 0.18], 2);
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
    this._ptsSize = new THREE.BufferAttribute(size, 1);
    this._ptsCol = new THREE.BufferAttribute(col, 3);
    pg.setAttribute('position', this._ptsPos);
    pg.setAttribute('aSize', this._ptsSize);
    pg.setAttribute('aColor', this._ptsCol);
    pg.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    this._ptsU = { uViewH: { value: 720 }, uTime: { value: 0 }, uFlash: common.uFlash };
    const pm = new THREE.ShaderMaterial({ uniforms: this._ptsU, vertexShader: PTS_VERT, fragmentShader: PTS_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    pm.name = 'night:points';
    this._own.push(pm);
    this.points = new THREE.Points(pg, pm);
    this.points.name = 'night:points';
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(_vh);
      this._ptsU.uViewH.value = _vh.y;
    };
    this.content.add(this.points);

    // ---- the rocket's trail and stars
    this.fx = new ParticleSystem({ capacity: 260, texture: spriteTexture('spark'), blending: 'additive', fog: false, renderOrder: 6 });
    this.fx.mesh.name = 'night:rocket';
    this.fx.mesh.visible = false;
    this.content.add(this.fx.mesh);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [1, 1], color: 0xffffff, colorEnd: 0xffffff, alpha: 1, fadeIn: 0, fadeOut: 0.5, gravity: 0, drag: 0, rotation: 0, spin: 0 };
    this._rocket = null;
    this._launchRoof = new THREE.Vector3(SHIP.bridge.x0 + 1.2, SHIP.bridge.y0 + 1.2, SHIP.bridge.wing - 0.4); // the starboard wing
    this._burstRoof = new THREE.Vector3(9, 40, 13);
    this.launch = new THREE.Vector3();
    this.burstAt = new THREE.Vector3();

    // ---- lights (never hidden: off is intensity 0)
    const moon = new THREE.DirectionalLight(0xb8c8ec, MOON_I);
    moon.name = 'night:moon';
    moon.castShadow = false;
    moon.position.copy(this.moonDir).multiplyScalar(80);
    moon.target.position.set(-40, 0, 0); // about where the roof is
    const fill = new THREE.HemisphereLight(0x34507c, 0x0a1420, FILL_I);
    fill.name = 'night:fill';
    fill.position.set(0, 1, 0);
    const burst = new THREE.PointLight(0xeef0ff, 0, 0, 0);
    burst.name = 'night:burst';
    burst.castShadow = false;
    this.lights = { moon, fill, burst };
    this.group.add(moon, moon.target, fill, burst);

    // ---- (WP35) the sea breaking over her: spray off the waterline where it climbs the bridge front and the hull's
    //      sides forward, and now and then a sea bursting up the front
    this.surf = new ParticleSystem({ capacity: 900, texture: spriteTexture('drop'), blending: 'additive', fog: false, renderOrder: 7 });
    this.surf.mesh.name = 'night:surf';
    this.surf.mesh.visible = false;
    this.content.add(this.surf.mesh);
    this._surfEm = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.25, 0.1], color: 0xc8d4dc, colorEnd: 0x3a4650, alpha: 0.7, fadeIn: 0.02, fadeOut: 0.5, gravity: -7, drag: 0.3, rotation: 0, spin: 0 };
    this._surfLine = []; // level-frame points on the waterline (refreshed with the attitude and the rise)
    this._surfAcc = 0;
    this._burstIn = 1.5;
    this.rise = 0;
    this._att = { list: opts.listDeg ?? 4, trim: opts.trimDeg ?? 7 };

    this.setAttitude(opts.listDeg ?? 4, opts.trimDeg ?? 7);
    this._pose(0);
  }

  /**
   * (WP35) The sea climbs the ship: metres it has risen in the world since the start (moves the whole level frame up
   * its own y; the ship stays). The foam, the glows' streaks and the boats go with it.
   */
  setRise(m) {
    if (!finite(m)) return;
    this.rise = Math.max(0, m);
    this.setAttitude(this._att.list, this._att.trim);
  }

  /** The rise (metres, in the world) that puts the sea at roof-frame height y over roof-frame (x, z). */
  riseFor(x, z, y) {
    const r0 = this.rise;
    this.setRise(0);
    const s0 = this.seaYAt(x, z);
    _v.set(0, 1, 0).applyQuaternion(this.group.quaternion);
    const k = _v.y;
    this.setRise(r0);
    return Math.max(0, (y - s0) * k);
  }

  /** The waterline where the sea meets the ship now, in the level frame (the front of the bridge, the hull's sides). */
  _refreshSurf() {
    const L = this._surfLine;
    L.length = 0;
    const add = (x, z) => {
      _v.set(x, this.seaYAt(x, z), z).applyMatrix4(this._inv);
      L.push([_v.x, 0.05, _v.z, Math.abs(z) > 4.5 ? 1 : 0]);
    };
    // what stands highest at x (roof frame): the boat deck, the wheelhouse's roof over the bridge, the well deck
    const DECK = SHIP.hullTop + 5.2;
    const top = (x, z) => (x <= SHIP.fwdDeck ? DECK : x <= SHIP.front ? (Math.abs(z) < SHIP.bridge.hz ? SHIP.bridge.y0 + SHIP.bridge.h : SHIP.bridge.y0) : SHIP.well.y);
    // across her: where the sea climbing aft meets what is still above it
    let xs = SHIP.front;
    for (let i = 0; i <= 10; i++) {
      const z = -7.8 + (15.6 * i) / 10;
      let x = 40;
      while (x > -40 && this.seaYAt(x, z) > top(x, z)) x -= 0.25;
      if (i === 5) xs = x;
      add(x + 0.2, z);
    }
    // and along her sides forward of that, where the hull goes into it
    for (let x = xs; x < xs + 18; x += 1.5) {
      for (const s of [-1, 1]) add(x, s * 8.7);
    }
    // white water lying on the sea along the line (the foam points)
    if (this._ptsPos && this._foamStart !== undefined) {
      const arr = this._ptsPos.array;
      const sz = this._ptsSize.array;
      const cl = this._ptsCol.array;
      for (let i = 0; i < 16; i++) {
        const p = L[(i * 7) % L.length];
        const k = this._foamStart + i;
        arr[k * 3] = p[0] + ((i * 0.37) % 1) * 1.6 - 0.8;
        arr[k * 3 + 1] = 0.08;
        arr[k * 3 + 2] = p[2] + ((i * 0.61) % 1) * 1.6 - 0.8;
        sz[k] = 0.9 + ((i * 0.53) % 1) * 0.8;
        cl[k * 3] = 0.12;
        cl[k * 3 + 1] = 0.13;
        cl[k * 3 + 2] = 0.15;
      }
    }
  }

  _stepSurf(h) {
    const L = this._surfLine;
    if (!L.length) return;
    const r = this._rng;
    const e = this._surfEm;
    const g = this.gust;
    this._surfAcc += h * (160 + 120 * g);
    while (this._surfAcc >= 1) {
      this._surfAcc -= 1;
      const p = L[r.chance(0.7) ? Math.floor(r.range(0, Math.min(L.length, 11) - 1e-6)) : Math.floor(r.range(0, L.length - 1e-6))];
      e.position[0] = p[0] + r.range(-0.6, 0.6);
      e.position[1] = p[1];
      e.position[2] = p[2] + r.range(-0.6, 0.6);
      e.velocity[0] = r.range(-1.5, 0.6) - 2 * g;
      e.velocity[1] = r.range(1.2, 3.6) * (1 + 0.5 * g);
      e.velocity[2] = r.range(-0.8, 0.8) + (p[2] > 0 ? 0.6 : -0.6) * p[3];
      e.velocity[1] *= 2.2;
      e.life = r.range(0.6, 1.2);
      e.size[0] = r.range(0.18, 0.4);
      e.size[1] = r.range(0.06, 0.14);
      e.alpha = r.range(0.35, 0.7);
      e.rotation = r.range(0, 6.28);
      this.surf.emit(e);
    }
    // a sea bursts up the bridge front
    this._burstIn -= h;
    if (this._burstIn <= 0) {
      this._burstIn = r.range(2.6, 4.6) * (1 - 0.4 * g);
      const p = L[Math.floor(r.range(2, 9))];
      for (let i = 0; i < 120; i++) {
        e.position[0] = p[0] + r.range(-0.4, 0.4);
        e.position[1] = 0.2;
        e.position[2] = p[2] + r.range(-2.2, 2.2);
        e.velocity[0] = r.range(-2.5, 0.2);
        e.velocity[1] = r.range(4.5, 8.5);
        e.velocity[2] = r.range(-1.2, 1.2);
        e.life = r.range(0.9, 1.7);
        e.size[0] = r.range(0.2, 0.45);
        e.size[1] = r.range(0.08, 0.16);
        e.alpha = r.range(0.4, 0.8);
        e.rotation = r.range(0, 6.28);
        this.surf.emit(e);
      }
    }
  }

  /** Place and turn the level frame for this attitude; move the ship's glows and the rocket's points into it. */
  setAttitude(listDeg, trimDeg) {
    if (!finite(listDeg) || !finite(trimDeg)) return;
    if (this._att) this._att = { list: listDeg, trim: trimDeg };
    const R = _q.setFromEuler(_e.set(clamp(listDeg, -30, 30) * DEG, 0, -clamp(trimDeg, -30, 30) * DEG, 'XYZ'));
    this.group.quaternion.copy(R).invert();
    // (risen: up the level frame's own y, which is the world's up)
    _v.set(0, 1, 0).applyQuaternion(this.group.quaternion).multiplyScalar(this.rise || 0);
    this.group.position.set(SHIP.sea.x + _v.x, SHIP.sea.y + _v.y, SHIP.sea.z + _v.z);
    this.group.updateMatrix();
    this._inv.copy(this.group.matrix).invert();
    const arr = this._ptsPos.array;
    const sz = this._ptsSize.array;
    const cl = this._ptsCol.array;
    this._glowsRoof.forEach((g, i) => {
      const k = this._glowStart + i * 2;
      _v.set(g[0], g[1], g[2]).applyMatrix4(this._inv);
      arr[k * 3] = _v.x;
      arr[k * 3 + 1] = _v.y;
      arr[k * 3 + 2] = _v.z;
      sz[k] = g[3];
      cl[k * 3] = g[4];
      cl[k * 3 + 1] = g[5];
      cl[k * 3 + 2] = g[6];
      // its streak on the water below it (only if it is out over the water, which the caller decides: g[7])
      const s = k + 1;
      arr[s * 3] = _v.x;
      arr[s * 3 + 1] = 0.05;
      arr[s * 3 + 2] = _v.z + (g[2] > 0 ? 0.6 : -0.6);
      sz[s] = g[7] ? Math.min(9, 1.6 + Math.max(0, _v.y) * 0.5) : 0;
      cl[s * 3] = g[4] * 0.22;
      cl[s * 3 + 1] = g[5] * 0.2;
      cl[s * 3 + 2] = g[6] * 0.18;
    });
    this._ptsPos.needsUpdate = true;
    this._ptsSize.needsUpdate = true;
    this._ptsCol.needsUpdate = true;
    this.launch.copy(this._launchRoof).applyMatrix4(this._inv);
    this.burstAt.copy(this._burstRoof).applyMatrix4(this._inv);
    this.burstDir.copy(this.burstAt).normalize();
    this.lights.burst.position.copy(this.burstAt);
    if (this._surfLine) this._refreshSurf();
  }

  /** Roof-frame y of the sea under roof-frame (x, z). */
  seaYAt(x, z) {
    // the plane through the group's origin with normal = the group's +y, in the roof frame
    _v.set(0, 1, 0).applyQuaternion(this.group.quaternion);
    const o = this.group.position;
    return o.y - (_v.x * (x - o.x) + _v.z * (z - o.z)) / _v.y;
  }

  toLevel(v) {
    return v.applyMatrix4(this._inv);
  }

  toRoof(v) {
    return v.applyMatrix4(this.group.matrix);
  }

  setVisible(on) {
    this.visible = !!on;
    this.content.visible = this.visible;
    this._applyLights();
  }

  rocket() {
    this._rocket = { t: 0, burst: false, acc: 0 };
    this.rocketing = true;
    return ROCKET_S;
  }

  _applyLights() {
    const on = this.visible ? 1 : 0;
    this.lights.moon.intensity = MOON_I * on * (1 - 0.35 * this.flash);
    this.lights.fill.intensity = FILL_I * on;
    this.lights.burst.intensity = BURST_I * this.flash * on;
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
    if (R.t < ROCKET_CLIMB) {
      const k = R.t / ROCKET_CLIMB;
      const e = 1 - (1 - k) * (1 - k) * 0.4 - 0.6 * (1 - k);
      _v.lerpVectors(this.launch, this.burstAt, e);
      R.acc += h * 90;
      while (R.acc >= 1) {
        R.acc -= 1;
        this._emit(_v.x + r.range(-0.15, 0.15), _v.y, _v.z, r.range(-0.6, 0.6), r.range(-2.5, -0.5), r.range(-0.6, 0.6), r.range(0.35, 0.8), r.range(0.35, 0.6), 0xfff0d0, 0xff8040, -2, 0.6);
      }
      this._emit(_v.x, _v.y, _v.z, 0, 0, 0, 0.06, 1.2, 0xffffff, 0xffe0b0, 0, 0);
    } else if (!R.burst) {
      R.burst = true;
      const c = this.burstAt;
      for (let i = 0; i < 110; i++) {
        const a = r.range(0, Math.PI * 2);
        const el = Math.asin(r.range(-1, 1));
        const sp = r.range(9, 15);
        this._emit(c.x, c.y, c.z, Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp, r.range(1.8, 2.9), r.range(0.8, 1.3), 0xffffff, 0xd8e0ff, -2.2, 1.0);
      }
      this._emit(c.x, c.y, c.z, 0, 0, 0, 0.3, 6, 0xffffff, 0xc0c8ff, 0, 0);
    }
    const tb = R.t - ROCKET_CLIMB;
    if (tb >= 0) this.flash = clamp(tb < 0.06 ? tb / 0.06 : Math.exp(-(tb - 0.06) / 0.85) * (0.9 + 0.1 * Math.sin(tb * 37)));
    else this.flash = 0;
    if (R.t >= ROCKET_S) {
      this._rocket = null;
      this.rocketing = false;
    }
  }

  _pose(t) {
    const arr = this._ptsPos.array;
    let k = this._staticPts * 3;
    this.boats.forEach((b, i) => {
      const d = Math.min(t, 600) * b.v;
      b.x = b.x0 + Math.sin(b.dir) * d * (b.z0 < 0 ? -1 : 1) * 0.3;
      b.z = b.z0 + Math.cos(b.dir) * d * (b.z0 < 0 ? -1 : 1);
      const bob = 0.18 * Math.sin(t * 0.9 + b.phase);
      _q.setFromEuler(_e.set(0.05 * Math.sin(t * 0.7 + b.phase), b.yaw, 0.06 * Math.sin(t * 0.8 + b.phase * 2)));
      _m.compose(_v.set(b.x, bob, b.z), _q, _s);
      this.boatMesh.setMatrixAt(i, _m);
      arr[k] = b.x + 0.4 * Math.sin(t * 0.8 + b.phase);
      arr[k + 1] = 1.6 + bob;
      arr[k + 2] = b.z;
      arr[k + 3] = b.x;
      arr[k + 4] = 0.05;
      arr[k + 5] = b.z - 0.6;
      k += 6;
    });
    this.boatMesh.instanceMatrix.needsUpdate = true;
    this._ptsPos.needsUpdate = true;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    this._stepRocket(h);
    this._applyLights();
    if (!this.visible && !this._rocket) return;
    this._pose(t);
    this._u.uFlash.value = this.flash;
    this._seaU.uTime.value = t;
    this._seaU.uGust.value = this.gust;
    this._ptsU.uTime.value = t;
    const f = this.flash;
    this.silMat.color.setRGB(0.006 + 0.11 * f, 0.008 + 0.115 * f, 0.011 + 0.13 * f);
    this.fx.update(h);
    this.fx.mesh.visible = this.fx.count > 0;
    if (this.visible) this._stepSurf(h);
    this.surf.update(h);
    this.surf.mesh.visible = this.surf.count > 0;
  }

  dispose() {
    this.fx.dispose();
    this.surf.dispose();
    this.group.traverse((o) => o.geometry?.dispose());
    this.boatMesh.dispose();
    for (const m of this._own) m.dispose();
    for (const l of Object.values(this.lights)) l.dispose();
    this.group.removeFromParent();
  }
}
