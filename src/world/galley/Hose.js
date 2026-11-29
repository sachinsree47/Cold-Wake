// Hose - the fire hose of the Part 5 set: a red reel in the recess of the port wall wound with flat canvas hose, the
// brass branch-pipe nozzle on its hook beside it, and the jet.
//
// Not taken, the nozzle hangs tip down on its hook and a short end of hose loops from it up onto the reel. Taken, the
// level moves the nozzle every frame (setNozzle) and the hose lies the way a hose does: off the bottom of the drum,
// out of the recess, down to the floor by the wall, along the floor (with a little slack, never through a wall or the
// bulkhead), up from the floor behind the hand into the nozzle's coupling. The drawn hose is never longer than
// GALLEY.hoseLength: the reel pays it out (it turns, the coil on it shrinks); asked to go further, the nozzle end of
// the hose stops where the hose runs out (`clamped`, `end`) and `reach` / limit() tell the level where that is.
// Flat and limp at flow 0, round and stiff at flow 1 (wider curves, less slack).
// The jet: a solid stream leaving the nozzle along its direction at about 11 m/s at flow 1, falling in a ballistic
// arc, spreading and breaking into spray; it ends where it first meets the floor, a side wall, an end wall, the
// bulkhead plane or the ceiling (jetEnd, jetHit). Where it lands a wet sheen spreads (puddles that stay).
//
//   new Hose(parent, mats, smokeUniforms, { noise })
//   setTaken(bool), taken
//   setNozzle(position, direction)   passage-local; Vector3 / {x,y,z} / [x,y,z]; NaN ignored; direction normalised
//   setFlow(k), flow                 0..1
//   jetEnd: Vector3                  where the jet ends (the nozzle's tip while it is off); jetHit: 'floor' | 'wall' |
//                                    'end' | 'bulkhead' | 'ceiling' | null
//   hook {x,y,z}, reel {x,y,z}       the nozzle's hook; the reel's centre on the wall face
//   reach                            how far (horizontally, from `reel`) the nozzle can be held at the last hand height
//   limit(position, out?) -> bool    clamps a wanted nozzle position to what the hose reaches (true if it had to)
//   clamped, end: Vector3, length    the last layout: whether it was cut short, where the nozzle is drawn, the hose's
//                                    drawn length (from the drum to the coupling)
//   points: Vector3[]                the hose's centre line as drawn (tests)
//   nozzle (Group), reelGroup (Group), tube (Mesh), jet (Mesh), spray (ParticleSystem), puddles (InstancedMesh)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeFxMaterial } from './fxMaterial.js';
import { L, H, HZ, PORT, BH, REEL, HOOK, RECESS, G } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const HOSE_LEN = G.hoseLength;
const NS = 72; // rings along the hose
const NR = 8; // sides
const NJ = 40; // rings along the jet
const JR = 6;
const SPEED = 11; // m/s at flow 1
const GRAV = 9.81;
const NOZ_BACK = 0.2; // the coupling is this far behind the hand along the nozzle
const NOZ_TIP = 0.25; // the tip this far ahead of it
const FLAT = { a: 0.034, b: 0.0065 };
const ROUND = { a: 0.03, b: 0.03 };
const REST_LEN = 0.75; // about what the short end on the hook takes
const PUDDLES = 8;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _t = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

function vec(v, out) {
  if (!v) return null;
  if (Array.isArray(v)) return finite(v[0]) && finite(v[1]) && finite(v[2]) ? out.set(v[0], v[1], v[2]) : null;
  return finite(v.x) && finite(v.y) && finite(v.z) ? out.set(v.x, v.y, v.z) : null;
}

/** Centripetal Catmull-Rom through pts (Vector3[]), `per` samples per segment, into out (Vector3[]); returns count. */
function catmull(pts, per, out) {
  let n = 0;
  const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    const d01 = Math.max(1e-4, Math.sqrt(p0.distanceTo(p1)));
    const d12 = Math.max(1e-4, Math.sqrt(p1.distanceTo(p2)));
    const d23 = Math.max(1e-4, Math.sqrt(p2.distanceTo(p3)));
    for (let k = 0; k < per; k++) {
      const t = k / per;
      // Barry-Goldman (centripetal) via tangents
      const m1x = (p1.x - p0.x) / d01 - (p2.x - p0.x) / (d01 + d12) + (p2.x - p1.x) / d12;
      const m1y = (p1.y - p0.y) / d01 - (p2.y - p0.y) / (d01 + d12) + (p2.y - p1.y) / d12;
      const m1z = (p1.z - p0.z) / d01 - (p2.z - p0.z) / (d01 + d12) + (p2.z - p1.z) / d12;
      const m2x = (p2.x - p1.x) / d12 - (p3.x - p1.x) / (d12 + d23) + (p3.x - p2.x) / d23;
      const m2y = (p2.y - p1.y) / d12 - (p3.y - p1.y) / (d12 + d23) + (p3.y - p2.y) / d23;
      const m2z = (p2.z - p1.z) / d12 - (p3.z - p1.z) / (d12 + d23) + (p3.z - p2.z) / d23;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      const o = out[n++];
      o.set(
        h00 * p1.x + h10 * m1x * d12 + h01 * p2.x + h11 * m2x * d12,
        h00 * p1.y + h10 * m1y * d12 + h01 * p2.y + h11 * m2y * d12,
        h00 * p1.z + h10 * m1z * d12 + h01 * p2.z + h11 * m2z * d12,
      );
    }
  }
  out[n++].copy(pts[pts.length - 1]);
  return n;
}

const JET_VERT = /* glsl */ `
  attribute vec2 aJet; // s along the jet 0..1, the ring angle
  varying vec2 vJet;
  varying vec3 vN;
  varying vec3 vVw;
  void main() {
    vJet = aJet;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vSmW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vVw = normalize(wp.xyz - cameraPosition);
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const JET_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uFlow;
  uniform float uDrawn;
  uniform vec3 uTint;
  varying vec2 vJet;
  varying vec3 vN;
  varying vec3 vVw;
  void main() {
    float s = vJet.x;
    if (s > uDrawn) discard;
    // streaks running out along the stream, breaking up toward its end
    float st = texture2D(uNoise, vec2(vJet.y * 0.6 + 0.3, s * 3.0 - uTime * 6.0)).b;
    float st2 = texture2D(uNoise, vec2(vJet.y * 0.9, s * 1.4 - uTime * 3.1)).g;
    float rim = 1.0 - abs(dot(vN, vVw));
    float brk = smoothstep(0.35, 1.0, s);
    float body = mix(0.75, 0.3, brk) + (st - 0.5) * (0.4 + brk * 0.9);
    body *= 1.0 - smoothstep(max(uDrawn - 0.08, 0.0), uDrawn, s);
    float a = clamp(body + rim * 0.25 * (1.0 - brk), 0.0, 1.0) * uFlow;
    a *= smoothstep(0.0, 0.02, s + 0.01);
    if (a < 0.01) discard;
    vec3 col = vec3(0.78, 0.86, 0.9) * (0.75 + 0.4 * st2) + uTint * (0.25 + rim * 0.5);
    gl_FragColor = vec4(col, a * 0.85);
    vec3 smC;
    float smT = smokeTrans(vSmW, smC);
    gl_FragColor.rgb = mix(smC, gl_FragColor.rgb, smT);
    fxFinish();
  }
`;

export class Hose {
  constructor(parent, mats, smokeU, opts = {}) {
    this.taken = false;
    this.flow = 0;
    this.clamped = false;
    this.length = 0;
    this.reach = 0;
    this.jetHit = null;
    this.jetEnd = new THREE.Vector3();
    this.end = new THREE.Vector3();
    this.hook = { x: HOOK.x, y: HOOK.y, z: HOOK.z };
    this.reel = { x: REEL.x, y: REEL.y, z: PORT };
    this._hand = new THREE.Vector3();
    this._dir = new THREE.Vector3(1, 0, 0);
    this._drawnJet = 0;
    this._t = 0;
    this._acc = { spray: 0, splash: 0 };
    this._rng = new RNG(7171);
    this._reachCache = new Map();
    this._coilR = REEL.coil;
    this._reelAngle = 0;
    this._paid = 0;
    this.group = new THREE.Group();
    this.group.name = 'Hose';
    parent.add(this.group);

    // ---- the reel: red drum and flanges with spokes, the wound coil (scaled to what is left on it)
    this.reelGroup = new THREE.Group();
    this.reelGroup.name = 'Hose:reel';
    this.reelGroup.position.set(REEL.x, REEL.y, REEL.z);
    this.group.add(this.reelGroup);
    {
      const b = new GeoBatch();
      const w = REEL.w;
      for (const s of [-1, 1]) {
        const z = (s * w) / 2;
        b.geo('red', new THREE.TorusGeometry(REEL.r - 0.012, 0.012, 5, 28), { at: [0, 0, z], tint: 0xb01c12 });
        if (s < 0) b.geo('red', new THREE.CylinderGeometry(REEL.r - 0.01, REEL.r - 0.01, 0.006, 28).rotateX(Math.PI / 2), { at: [0, 0, z], tint: 0x9a1a10 }); // a solid back, the front open
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          b.cyl('red', 0.009, [Math.cos(a) * REEL.hub, Math.sin(a) * REEL.hub, z + s * 0.008], [Math.cos(a) * (REEL.r - 0.02), Math.sin(a) * (REEL.r - 0.02), z + s * 0.008], { seg: 5, tint: 0xc02a1a });
        }
      }
      b.cyl('red', REEL.hub, [0, 0, -w / 2], [0, 0, w / 2], { seg: 14, tint: 0x8a1810 });
      b.cyl('red', 0.03, [0, 0, w / 2], [0, 0, w / 2 + 0.035], { seg: 10, tint: 0x6a6460 }); // the swivel cap
      this._reelMeshes = b.build((k) => mats.set[k], this.reelGroup, 'reel');
      // the coil: a drum of wound flat hose, its spiral drawn by the texture's seam stripes
      const cg = new THREE.CylinderGeometry(1, 1, w - 0.016, 32, 1, false).rotateX(Math.PI / 2);
      const uv = cg.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i));
      cg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(uv.count * 3).fill(0.85), 3));
      this.coil = new THREE.Mesh(cg, mats.set.hose);
      this.coil.name = 'Hose:coil';
      this.reelGroup.add(this.coil);
    }

    // ---- the nozzle: a brass branch pipe, its coupling, the shut-off lever (built along +Y, the hand at the origin)
    this.nozzle = new THREE.Group();
    this.nozzle.name = 'Hose:nozzle';
    this.group.add(this.nozzle);
    {
      const b = new GeoBatch();
      const brass = { tint: 0xd8b060 };
      b.lathe('brass', [[0.001, -NOZ_BACK - 0.03], [0.038, -NOZ_BACK - 0.03], [0.04, -NOZ_BACK + 0.03], [0.034, -NOZ_BACK + 0.04], [0.028, -0.1], [0.026, 0.05], [0.02, 0.18], [0.013, NOZ_TIP - 0.01], [0.016, NOZ_TIP], [0.001, NOZ_TIP]], { seg: 14, ...brass });
      for (let i = 0; i < 3; i++) b.cyl('brass', 0.008, [0, -NOZ_BACK, 0], [Math.cos((i * Math.PI * 2) / 3) * 0.05, -NOZ_BACK + 0.005, Math.sin((i * Math.PI * 2) / 3) * 0.05], { seg: 4, ...brass }); // coupling lugs
      b.cyl('brass', 0.03, [0, -0.08, 0], [0, 0.04, 0], { seg: 10, tint: 0x3a2414 }); // the leather-bound grip
      b.box('brass', -0.008, 0.06, 0.02, 0.008, 0.075, 0.12, brass); // the shut-off lever
      this._nozzleMeshes = b.build((k) => mats.set[k], this.nozzle, 'nozzle');
    }

    // ---- the hose: a tube rebuilt in place every frame
    {
      const g = new THREE.BufferGeometry();
      const nv = NS * (NR + 1);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2).setUsage(THREE.DynamicDrawUsage));
      const col = new Float32Array(nv * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const idx = [];
      for (let i = 0; i < NS - 1; i++) {
        for (let j = 0; j < NR; j++) {
          const a = i * (NR + 1) + j;
          const c = a + NR + 1;
          idx.push(a, c, a + 1, a + 1, c, c + 1);
        }
      }
      g.setIndex(idx);
      this._tubeGeo = g;
      this.tube = new THREE.Mesh(g, mats.set.hose);
      this.tube.name = 'Hose:tube';
      this.tube.frustumCulled = false;
      this.group.add(this.tube);
    }
    this.points = Array.from({ length: NS }, () => new THREE.Vector3());
    this._ctrl = Array.from({ length: 24 }, () => new THREE.Vector3());
    this._dense = Array.from({ length: 24 * 14 + 2 }, () => new THREE.Vector3());
    this._cum = new Float32Array(this._dense.length);

    // ---- the jet
    {
      const g = new THREE.BufferGeometry();
      const nv = NJ * (JR + 1);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const aj = new Float32Array(nv * 2);
      for (let i = 0; i < NJ; i++) for (let j = 0; j <= JR; j++) aj.set([i / (NJ - 1), j / JR], (i * (JR + 1) + j) * 2);
      g.setAttribute('aJet', new THREE.BufferAttribute(aj, 2));
      const idx = [];
      for (let i = 0; i < NJ - 1; i++) {
        for (let j = 0; j < JR; j++) {
          const a = i * (JR + 1) + j;
          const c = a + JR + 1;
          idx.push(a, c, a + 1, a + 1, c, c + 1);
        }
      }
      g.setIndex(idx);
      this._jetGeo = g;
      this.jetMaterial = makeFxMaterial({
        name: 'galley:jet',
        vertexShader: JET_VERT,
        fragmentShader: JET_FRAG,
        smoke: smokeU,
        uniforms: { uNoise: { value: opts.noise }, uTime: { value: 0 }, uFlow: { value: 0 }, uDrawn: { value: 0 }, uTint: { value: new THREE.Color(0.3, 0.12, 0.04) } },
      });
      this.jet = new THREE.Mesh(g, this.jetMaterial);
      this.jet.name = 'Hose:jet';
      this.jet.frustumCulled = false;
      this.jet.renderOrder = 9;
      this.jet.visible = false;
      this.group.add(this.jet);
    }
    this._traj = Array.from({ length: NJ }, () => new THREE.Vector3());
    this._trajV = Array.from({ length: NJ }, () => new THREE.Vector3());
    this._tHit = 0;

    // ---- spray and the wet sheen where it lands
    this.spray = new ParticleSystem({ capacity: 420, texture: spriteTexture('soft'), blending: 'normal', renderOrder: 10 });
    this.spray.mesh.name = 'Hose:spray';
    this.group.add(this.spray.mesh);
    this._puddleMat = mats.track(new THREE.MeshPhongMaterial({ color: 0x0c0f12, specular: 0xd0b890, shininess: 120, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    this._puddleMat.name = 'galley:wet';
    const pg = new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2);
    // an irregular rim
    const pp = pg.attributes.position;
    for (let i = 1; i < pp.count; i++) {
      const a = Math.atan2(pp.getZ(i), pp.getX(i));
      const k = 0.8 + 0.2 * Math.sin(a * 3 + 1.3) + 0.1 * Math.sin(a * 7);
      pp.setXYZ(i, pp.getX(i) * k, 0, pp.getZ(i) * k);
    }
    this.puddles = new THREE.InstancedMesh(pg, this._puddleMat, PUDDLES);
    this.puddles.name = 'Hose:wet';
    this.puddles.frustumCulled = false;
    this._pud = Array.from({ length: PUDDLES }, () => ({ x: 0, z: 0, r: 0, rot: 0 }));
    this._pudNext = 0;
    for (let i = 0; i < PUDDLES; i++) this.puddles.setMatrixAt(i, _m.makeScale(0, 0, 0));
    this.puddles.count = PUDDLES;
    this.group.add(this.puddles);

    this._layout();
  }

  // ------------------------------------------------------------------------------------------ setters

  setTaken(on) {
    this.taken = !!on;
    if (!this.taken) this._paid = 0;
    this._layout();
  }

  setNozzle(position, direction) {
    const p = vec(position, _v);
    if (p) this._hand.copy(p);
    const d = vec(direction, _w);
    if (d && d.lengthSq() > 1e-10) this._dir.copy(d).normalize();
    if (this.taken) this._layout();
  }

  setFlow(k) {
    if (!finite(k)) return;
    this.flow = clamp(k);
  }

  /** Clamp a wanted nozzle (hand) position to what the hose reaches; true if it had to. */
  limit(position, out = position) {
    const p = vec(position, new THREE.Vector3());
    if (!p) return false;
    const len = this._buildPath(p, this._dir, 0, true);
    const q = len <= HOSE_LEN ? p : this._searchEnd(p, this._dir);
    if (out.isVector3) out.copy(q);
    else {
      out.x = q.x;
      out.y = q.y;
      out.z = q.z;
    }
    return len > HOSE_LEN;
  }

  // ------------------------------------------------------------------------------------------ the hose's lie

  /** Where the hose leaves the drum, and which way along x it then runs. */
  _outlet(target, out) {
    return out.set(REEL.x + (target.x >= REEL.x ? 0.02 : -0.02), REEL.y - this._coilR, REEL.z);
  }

  /** Builds the control points for a hand at `hand` pointing `dir`; samples into this.points; returns the length. */
  _buildPath(hand, dir, slack, dry = false) {
    const c = this._ctrl;
    let n = 0;
    const put = (x, y, z) => c[n++].set(x, y, z);
    const f = this.flow;
    // the nozzle's coupling and which way the hose comes off it (behind the hand, sagging down)
    _t.copy(dir);
    const B = _s.copy(hand).addScaledVector(_t, -NOZ_BACK);
    _n.set(_t.x, 0, _t.z);
    if (_n.lengthSq() < 1e-4) _n.set(hand.x - REEL.x, 0, hand.z - PORT);
    if (_n.lengthSq() < 1e-4) _n.set(1, 0, 0);
    _n.normalize();
    const sx = hand.x >= REEL.x ? 1 : -1;
    // 1. off the drum, out of the recess, down to the floor by the wall
    const O = this._outlet(hand, new THREE.Vector3());
    put(O.x, O.y, O.z);
    put(O.x + sx * 0.03, O.y - 0.08, PORT - 0.06);
    put(O.x + sx * (0.08 + 0.06 * f), O.y * 0.55, PORT + 0.14 + 0.08 * f);
    const t1x = O.x + sx * (0.32 + 0.12 * f);
    const t1z = PORT + 0.3 + 0.1 * f;
    put(t1x, 0, t1z);
    // 2. along the floor to under the hand (through the doorway if the hand is beyond the bulkhead)
    const t2x = clamp(B.x - _n.x * (0.5 + 0.15 * f), 0.15, L - 0.15);
    const t2z = clamp(B.z - _n.z * (0.5 + 0.15 * f), PORT + 0.08, HZ - 0.08);
    const way = [];
    if ((t2x - BH.x) * (t1x - BH.x) < 0) way.push([BH.x, clamp((t1z + t2z) / 2, -BH.hz + 0.2, BH.hz - 0.2)]);
    way.push([t2x, t2z]);
    let px = t1x;
    let pz = t1z;
    let phase = 0.6;
    for (const [wx, wz] of way) {
      const dx = wx - px;
      const dz = wz - pz;
      const d = Math.hypot(dx, dz);
      const m = Math.max(1, Math.round(d / 0.7));
      const amp = slack * Math.min(0.22, 0.07 * d) * (1 - 0.45 * f);
      for (let i = 1; i <= m; i++) {
        const t = i / m;
        const off = i < m ? Math.sin(t * Math.PI * Math.max(1, d / 1.6) + phase) * amp : 0;
        put(px + dx * t - (dz / (d || 1)) * off, 0, clamp(pz + dz * t + (dx / (d || 1)) * off, PORT + 0.06, HZ - 0.06));
      }
      phase += 1.7;
      px = wx;
      pz = wz;
    }
    // 3. up from the floor into the coupling (a hanging loop: wider and stiffer when charged)
    const rise = Math.max(0, B.y);
    put(B.x - _n.x * (0.22 + 0.1 * f), Math.min(rise * 0.35, 0.3), B.z - _n.z * (0.22 + 0.1 * f));
    put(B.x - _n.x * (0.08 + 0.06 * f), B.y - 0.12 - 0.05 * (1 - f), B.z - _n.z * (0.08 + 0.06 * f));
    put(B.x, B.y, B.z);
    return this._sample(n, dry);
  }

  /** The short end from the nozzle on its hook up over onto the top of the coil. */
  _buildRest() {
    const c = this._ctrl;
    let n = 0;
    const put = (x, y, z) => c[n++].set(x, y, z);
    const B = { x: HOOK.x, y: HOOK.y - 0.07, z: HOOK.z + 0.03 };
    put(B.x, B.y, B.z);
    put(B.x + 0.01, B.y + 0.09, B.z + 0.03);
    put(B.x + 0.07, REEL.y + this._coilR + 0.05, REEL.z + 0.01);
    put(REEL.x - this._coilR * 0.5, REEL.y + this._coilR * 0.9 + 0.01, REEL.z);
    put(REEL.x, REEL.y + this._coilR + 0.004, REEL.z);
    // drawn from the coupling to the coil: reverse so points[0] is at the reel like the taken lie
    for (let i = 0; i < n / 2; i++) {
      const a = c[i].clone();
      c[i].copy(c[n - 1 - i]);
      c[n - 1 - i].copy(a);
    }
    return this._sample(n, false);
  }

  /** Smooth the control points, keep the line out of the floor and the walls, resample to NS points. */
  _sample(n, dry) {
    const ctrl = this._ctrl.slice(0, n);
    const m = catmull(ctrl, 12, this._dense);
    const D = this._dense;
    const b = this._halfB();
    const inRecess = (p) => p.x > RECESS.x0 + 0.03 && p.x < RECESS.x1 - 0.03 && p.y > RECESS.y0 + 0.02 && p.y < RECESS.y1 - 0.02;
    let len = 0;
    for (let i = 0; i < m; i++) {
      const p = D[i];
      if (p.y < b) p.y = b;
      const zMin = inRecess(p) ? PORT - RECESS.depth + 0.04 : PORT + 0.035;
      p.z = clamp(p.z, zMin, HZ - 0.035);
      p.x = clamp(p.x, 0.04, L - 0.04);
      // the bulkhead: only through the doorway
      if (Math.abs(p.x - BH.x) < BH.x1 - BH.x + 0.04 && p.y > 0.0) p.z = clamp(p.z, -BH.hz + 0.05, BH.hz - 0.05);
      if (i > 0) len += p.distanceTo(D[i - 1]);
      this._cum[i] = len;
    }
    if (dry) return len;
    // resample uniformly
    const P = this.points;
    let j = 0;
    for (let i = 0; i < NS; i++) {
      const s = (i / (NS - 1)) * len;
      while (j < m - 2 && this._cum[j + 1] < s) j++;
      const seg = this._cum[j + 1] - this._cum[j];
      const t = seg > 1e-6 ? (s - this._cum[j]) / seg : 0;
      P[i].lerpVectors(D[j], D[j + 1], clamp(t));
    }
    return len;
  }

  _halfB() {
    return FLAT.b + (ROUND.b - FLAT.b) * this.flow;
  }

  /** The furthest hand position toward `want` (from the reel's stand, at want's height) that the hose reaches. */
  _searchEnd(want, dir) {
    const from = new THREE.Vector3(REEL.x, want.y, PORT + 0.45);
    const q = new THREE.Vector3();
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < 14; it++) {
      const mid = (lo + hi) / 2;
      q.lerpVectors(from, want, mid);
      if (this._buildPath(q, dir, 0, true) <= HOSE_LEN) lo = mid;
      else hi = mid;
    }
    return q.lerpVectors(from, want, lo);
  }

  _reachAt(y) {
    const key = Math.round(y * 20);
    let r = this._reachCache.get(key);
    if (r === undefined) {
      const far = new THREE.Vector3(REEL.x + 12, key / 20, 0);
      const q = this._searchEnd(far, new THREE.Vector3(1, 0, 0));
      r = Math.hypot(q.x - REEL.x, q.z - PORT);
      this._reachCache.set(key, r);
    }
    return r;
  }

  _layout() {
    let len;
    if (!this.taken) {
      this.clamped = false;
      this._coilR = REEL.coil;
      len = this._buildRest();
      // the nozzle hangs tip down from its hook
      this.end.set(HOOK.x, HOOK.y - 0.07 - NOZ_BACK, HOOK.z + 0.03);
      this._poseNozzle(this.end, _w.set(0, -1, 0));
      this.reach = this._reachAt(1.0);
    } else {
      const want = this._hand;
      // coil radius from what is paid out (iterate once: the outlet moves with the coil)
      const full = this._buildPath(want, this._dir, 1, true);
      const minLen = this._buildPath(want, this._dir, 0, true);
      this.clamped = minLen > HOSE_LEN;
      const end = this.clamped ? this._searchEnd(want, this._dir) : want;
      this.end.copy(end);
      const slack = this.clamped ? 0 : clamp((HOSE_LEN - minLen) / Math.max(1e-3, full - minLen), 0, 1);
      len = this._buildPath(this.end, this._dir, slack);
      if (len > HOSE_LEN + 1e-3) len = this._buildPath(this.end, this._dir, 0);
      this._poseNozzle(this.end, this._dir);
      this.reach = this._reachAt(this.end.y);
    }
    this.length = len;
    // the reel pays out: the coil shrinks with what has left it, the reel turns
    const paid = this.taken ? Math.max(0, len - REST_LEN) : 0;
    const wound = clamp(1 - paid / (HOSE_LEN - REST_LEN));
    const r = Math.sqrt(REEL.hub * REEL.hub + (REEL.coil * REEL.coil - REEL.hub * REEL.hub) * wound);
    this._reelAngle -= (paid - this._paid) / Math.max(r, 0.05);
    this._paid = paid;
    this._coilR = r;
    this.coil.scale.set(r, r, 1);
    this.reelGroup.rotation.z = this._reelAngle;
    this._writeTube();
  }

  _poseNozzle(hand, dir) {
    this.nozzle.position.copy(hand);
    this.nozzle.quaternion.setFromUnitVectors(UP, _t.copy(dir).normalize());
  }

  _writeTube() {
    const g = this._tubeGeo;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const uv = g.attributes.uv.array;
    const P = this.points;
    const f = this.flow;
    const a = FLAT.a + (ROUND.a - FLAT.a) * f;
    const b = FLAT.b + (ROUND.b - FLAT.b) * f;
    let s0 = _s.set(0, 0, 1);
    let arc = 0;
    for (let i = 0; i < NS; i++) {
      const p = P[i];
      const pa = P[Math.max(0, i - 1)];
      const pb = P[Math.min(NS - 1, i + 1)];
      _t.subVectors(pb, pa);
      if (_t.lengthSq() < 1e-10) _t.set(1, 0, 0);
      _t.normalize();
      // the flat hose lies with its width horizontal: side = tangent x up (keep the last one when vertical)
      _v.crossVectors(_t, UP);
      if (_v.lengthSq() > 1e-4) s0 = _v.normalize();
      const S = _w.copy(s0);
      const N = _n.crossVectors(S, _t).normalize();
      if (i > 0) arc += p.distanceTo(P[i - 1]);
      for (let j = 0; j <= NR; j++) {
        const th = (j / NR) * Math.PI * 2;
        const c = Math.cos(th);
        const sn = Math.sin(th);
        const k = (i * (NR + 1) + j) * 3;
        pos[k] = p.x + S.x * c * a + N.x * sn * b;
        pos[k + 1] = p.y + S.y * c * a + N.y * sn * b;
        pos[k + 2] = p.z + S.z * c * a + N.z * sn * b;
        const nx = c / a;
        const ny = sn / b;
        const nl = Math.hypot(nx, ny);
        nor[k] = (S.x * nx + N.x * ny) / nl;
        nor[k + 1] = (S.y * nx + N.y * ny) / nl;
        nor[k + 2] = (S.z * nx + N.z * ny) / nl;
        const ku = (i * (NR + 1) + j) * 2;
        uv[ku] = arc / 0.5;
        uv[ku + 1] = j / NR;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
  }

  // ------------------------------------------------------------------------------------------ the jet

  /** Integrates the stream from the tip; fills the trajectory samples; returns { t: time to the hit }. */
  _trace() {
    const dir = this.taken ? this._dir : _w.set(0, -1, 0);
    const tip = _v.copy(this.end).addScaledVector(dir, NOZ_TIP);
    const sp = SPEED * Math.sqrt(Math.max(this.flow, 0.0001));
    const vx = dir.x * sp;
    const vy = dir.y * sp;
    const vz = dir.z * sp;
    const side = tip.x < BH.x ? -1 : 1;
    const dt = 0.002;
    let x = tip.x;
    let y = tip.y;
    let z = tip.z;
    let t = 0;
    let hit = null;
    while (t < 2.5) {
      const nt = t + dt;
      const nx = tip.x + vx * nt;
      const ny = tip.y + vy * nt - 0.5 * GRAV * nt * nt;
      const nz = tip.z + vz * nt;
      // the first surface crossed in this step (by the fraction along it)
      let best = 2;
      let kind = null;
      const cross = (a, b, plane, k) => {
        if ((a - plane) * (b - plane) <= 0 && a !== b) {
          const f = (plane - a) / (b - a);
          if (f >= 0 && f < best) {
            best = f;
            kind = k;
          }
        }
      };
      cross(y, ny, 0, 'floor');
      cross(y, ny, H, 'ceiling');
      cross(z, nz, HZ, 'wall');
      cross(z, nz, -HZ, 'wall');
      cross(x, nx, 0, 'end');
      cross(x, nx, L, 'end');
      cross(x, nx, side < 0 ? BH.x0 : BH.x1, 'bulkhead');
      if (kind) {
        t += dt * best;
        hit = kind;
        break;
      }
      x = nx;
      y = ny;
      z = nz;
      t = nt;
    }
    this._tHit = t;
    this.jetHit = hit;
    this.jetEnd.set(tip.x + vx * t, tip.y + vy * t - 0.5 * GRAV * t * t, tip.z + vz * t);
    // exactly on the surface it met
    const e = this.jetEnd;
    if (hit === 'floor') e.y = 0;
    else if (hit === 'ceiling') e.y = H;
    else if (hit === 'wall') e.z = Math.sign(e.z) * HZ;
    else if (hit === 'end') e.x = e.x < L / 2 ? 0 : L;
    else if (hit === 'bulkhead') e.x = side < 0 ? BH.x0 : BH.x1;
    // samples along the stream for drawing (and spraying)
    for (let i = 0; i < NJ; i++) {
      const ti = (i / (NJ - 1)) * t;
      this._traj[i].set(tip.x + vx * ti, tip.y + vy * ti - 0.5 * GRAV * ti * ti, tip.z + vz * ti);
      this._trajV[i].set(vx, vy - GRAV * ti, vz);
    }
    return t;
  }

  _writeJet() {
    const g = this._jetGeo;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    let s0 = _s.set(0, 0, 1);
    for (let i = 0; i < NJ; i++) {
      const p = this._traj[i];
      const s = i / (NJ - 1);
      _t.copy(this._trajV[i]).normalize();
      _v.crossVectors(_t, UP);
      if (_v.lengthSq() > 1e-4) s0 = _v.normalize();
      const S = _w.copy(s0);
      const N = _n.crossVectors(S, _t).normalize();
      const r = (0.011 + 0.075 * Math.pow(s, 1.7)) * (0.6 + 0.4 * Math.sqrt(this.flow));
      for (let j = 0; j <= JR; j++) {
        const th = (j / JR) * Math.PI * 2;
        const c = Math.cos(th);
        const sn = Math.sin(th);
        const k = (i * (JR + 1) + j) * 3;
        nor[k] = S.x * c + N.x * sn;
        nor[k + 1] = S.y * c + N.y * sn;
        nor[k + 2] = S.z * c + N.z * sn;
        pos[k] = p.x + nor[k] * r;
        pos[k + 1] = p.y + nor[k + 1] * r;
        pos[k + 2] = p.z + nor[k + 2] * r;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
  }

  _wet(x, z, h) {
    // grow the nearest puddle, or start a new one
    let best = null;
    let bd = 0.45;
    for (const p of this._pud) {
      if (p.r <= 0) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (!best) {
      best = this._pud[this._pudNext];
      this._pudNext = (this._pudNext + 1) % PUDDLES;
      best.x = x;
      best.z = clamp(z, PORT + 0.2, HZ - 0.2);
      best.r = 0.12;
      best.rot = this._rng.range(0, 6.28);
    }
    best.r = Math.min(0.9, best.r + 0.35 * h);
    best.x += (x - best.x) * 0.02;
    best.z += (clamp(z, PORT + 0.2, HZ - 0.2) - best.z) * 0.02;
  }

  _writePuddles() {
    for (let i = 0; i < PUDDLES; i++) {
      const p = this._pud[i];
      if (p.r <= 0) _m.makeScale(0, 0, 0);
      else _m.compose(_v.set(p.x, 0.006 + i * 0.0004, p.z), _q.setFromAxisAngle(UP, p.rot), _w.set(p.r * 1.3, 1, p.r));
      this.puddles.setMatrixAt(i, _m);
    }
    this.puddles.instanceMatrix.needsUpdate = true;
  }

  _emit(h) {
    const r = this._rng;
    const f = this.flow;
    const acc = this._acc;
    const drawn = this._drawnJet;
    // droplets off the breaking end of the stream
    acc.spray += 150 * f * h;
    while (acc.spray >= 1) {
      acc.spray -= 1;
      const s = r.range(0.35, Math.max(0.36, drawn));
      const i = Math.min(NJ - 1, Math.floor(s * (NJ - 1)));
      const p = this._traj[i];
      const v = this._trajV[i];
      this.spray.emit({
        position: [p.x + r.range(-0.04, 0.04), p.y + r.range(-0.04, 0.04), p.z + r.range(-0.04, 0.04)],
        velocity: [v.x * r.range(0.55, 0.95) + r.range(-0.5, 0.5), v.y * r.range(0.5, 0.9) + r.range(-0.3, 0.6), v.z * r.range(0.55, 0.95) + r.range(-0.5, 0.5)],
        life: r.range(0.25, 0.5),
        size: [r.range(0.015, 0.035), r.range(0.04, 0.09)],
        color: 0xdfe6e8,
        colorEnd: 0xb4bcc0,
        alpha: r.range(0.35, 0.6),
        fadeIn: 0.05,
        fadeOut: 0.5,
        gravity: -9,
        drag: 0.7,
      });
    }
    // the splash where it lands (once the stream has got there)
    if (drawn >= 0.999) {
      acc.splash += 110 * f * h;
      const e = this.jetEnd;
      const n = this.jetHit === 'floor' ? [0, 1, 0] : this.jetHit === 'ceiling' ? [0, -1, 0] : this.jetHit === 'wall' ? [0, 0, -Math.sign(e.z)] : [-Math.sign(this._dir.x || 1), 0, 0];
      while (acc.splash >= 1) {
        acc.splash -= 1;
        const sp = r.range(0.8, 2.6) * (0.5 + 0.5 * f);
        const mist = r.chance(0.18);
        this.spray.emit({
          position: [e.x + n[0] * 0.03 + r.range(-0.06, 0.06), e.y + n[1] * 0.03 + r.range(-0.06, 0.06), e.z + n[2] * 0.03 + r.range(-0.06, 0.06)],
          velocity: [n[0] * sp + r.range(-1.2, 1.2), n[1] * sp + r.range(0.3, 1.6), n[2] * sp + r.range(-1.2, 1.2)],
          life: mist ? r.range(0.7, 1.2) : r.range(0.3, 0.6),
          size: mist ? [0.12, r.range(0.4, 0.7)] : [r.range(0.025, 0.05), r.range(0.08, 0.16)],
          color: 0xe4eaec,
          colorEnd: 0xaab2b6,
          alpha: mist ? 0.16 : r.range(0.4, 0.65),
          fadeIn: 0.05,
          fadeOut: 0.55,
          gravity: mist ? -0.5 : -9,
          drag: mist ? 1.6 : 0.6,
          rotation: r.range(0, 6.28),
        });
      }
      // the wet sheen: on the floor where it lands, or at the foot of what it hits
      if (this.jetHit === 'floor') this._wet(e.x, e.z, h * f);
      else if (this.jetHit) this._wet(e.x - (this.jetHit === 'bulkhead' || this.jetHit === 'end' ? Math.sign(this._dir.x || 1) * 0.3 : 0), e.z - (this.jetHit === 'wall' ? Math.sign(e.z) * 0.3 : 0), h * f * 0.6);
    }
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    this._layout();
    const f = this.flow;
    if (f > 0.001) {
      const tHit = this._trace();
      // the front of the stream runs out at its own speed; it stops when the valve shuts
      const sp = SPEED * Math.sqrt(f);
      const len = Math.max(0.05, sp * tHit);
      this._drawnJet = Math.min(1, this._drawnJet + (sp * h) / len);
    } else {
      this._drawnJet = Math.max(0, this._drawnJet - h * 4);
      if (this._drawnJet <= 0) {
        this.jetHit = null;
        const dir = this.taken ? this._dir : _w.set(0, -1, 0);
        this.jetEnd.copy(this.end).addScaledVector(dir, NOZ_TIP);
      }
    }
    if (this._drawnJet > 0) this._writeJet();
    const u = this.jetMaterial.uniforms;
    u.uTime.value = this._t;
    u.uFlow.value = Math.max(f, this._drawnJet * 0.3);
    u.uDrawn.value = this._drawnJet;
    this.jet.visible = this._drawnJet > 0;
    this._emit(h);
    this.spray.update(h);
    this.spray.mesh.visible = this.spray.count > 0;
    // puddles dry very slowly
    for (const p of this._pud) if (p.r > 0) p.r = Math.max(0.0, p.r - h * 0.002);
    this._writePuddles();
  }

  dispose() {
    this.spray.dispose();
    this._tubeGeo.dispose();
    this._jetGeo.dispose();
    this.jetMaterial.dispose();
    this.coil.geometry.dispose();
    for (const m of [...this._reelMeshes, ...this._nozzleMeshes]) m.geometry.dispose();
    this.puddles.geometry.dispose();
    this.puddles.dispose?.();
    this.group.removeFromParent();
  }
}

export { HOSE_LEN };
