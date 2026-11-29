// Chandeliers - the two great gilt chandeliers of the grand staircase (Part 4). The LANDING one hangs under the dome
// over the half landing: the main light of the scene, a SpotLight that casts the set's only shadow map (honouring
// QUALITY.shadows). The SWINGER (also `top`) has slipped on its chain: it hangs low over the middle of the second
// flight (STAIRCASE.swing), pivoting at the ceiling over swing.x, with a brass grip ring under its bottom finial
// exactly swing.length below the pivot (its body is above the ring). Slack links hang in a bight from its cracked
// ceiling rose. It carries a PointLight that moves with it. Both hang plumb in the world whatever the tilt of the room,
// glow (emissive bulbs, for the bloom) and flicker.
//
//   new Chandeliers(parent, mats, { shadows, env })
//                         env (optional, GrandStair): { floorAt(x) -> y under x, waterY() -> the pool's y,
//                         holeOpen() -> bool, splash(x, z, k), column(x, z, k) }  where the swinger comes down
//   setPower(k)           0 dark .. 1 full (both; NaN ignored, clamped)          power
//   setFlicker(k)         0 steady .. 1 failing hard                              flicker
//   swing(strength = 1)   a lurch: both start swinging (the swinger only while it is not driven); NaN ignored,
//                         clamped 0..3
//   landing               { group, pivot, light, level, angle: { x, z } }
//   swinger (= top)       pivot { x, y, z } (stair-local), length (pivot to the ring centre), angle (rad, fore and
//                         aft, + toward the bow), driven, grip (Object3D at the ring centre: read its world position
//                         for the hands), light, fallen, falling,
//                         drive(on)       true: the level sets the angle with setAngle; false: it swings freely
//                                         from where it is and settles into a sway of a few degrees with the ship
//                         setAngle(rad)   NaN ignored, clamped to +-SWING_MAX (only applied while driven)
//                         slip(strength)  the chain slips a link or two: it jerks down a few centimetres and
//                                         springs back, plaster falls from the rose (NaN ignored, clamped 0..2)
//                         fall() -> s     the chain parts under it: its lamps flare (FLARE s) and then stutter, the
//                                         end of chain on it whips over and the stub on the rose recoils and swings,
//                                         its drops fly about; it drops with the swing it had, arms rocking, sheds
//                                         glass. Over the open hole an arm strikes the nearer edge (it drifts to one
//                                         if neither is in reach): glass bursts there and stays on the step (shards),
//                                         it loses most of its fall, tips off the edge and goes down the hole; it
//                                         hits the pool with a great splash and a column of spray (env.column), its
//                                         light goes out (the hall's fill dims by a fifth), air comes up as it sinks
//                                         to the floor of the cavity. Returns the seconds until it hits, about (0 if
//                                         it has already gone). falling while it drops, fallen once it has hit;
//                                         onStrike(side) (optional) is called when it strikes an edge (-1 near,
//                                         1 far), onImpact (optional) once when it hits
//                         shards          InstancedMesh of the glass it leaves on the steps (count 0 until then)
//                         The crystal drops hang from their hooks and lag behind its motion (a vertex shader,
//                         one shared pendulum for all of them).
//   ambient               the HemisphereLight fill
//   fx (ParticleSystem)   dust, plaster and glass (normal blending); sparks (additive)
//   update(dt, time, matrixWorld), dispose()

import * as THREE from 'three';
import { QUALITY } from '../../config.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp, valueNoise2 } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { CHAND, SWING, GAP, RING_TO_BODY, stairHeightAt } from './layout.js';

const GOLD = new THREE.Color(1.0, 0.72, 0.4);
const SPOT_I = 120; // candela, the landing chandelier (it lights the whole hall)
const POINT_I = 55; // the swinger
const GRAV = 9.81;
const DAMP = 0.32;
export const SWING_MAX = 1.15; // rad
const RING_R = 0.1;
const DROP_L = 0.09; // the drops' pendulum length (hook to centre)
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const SHADOW = { bias: -0.0012, normalBias: 0.04, radius: 3 };
const SHARDS = 48; // pieces of glass left on the steps where the swinger strikes the edge of the gap
const ARMS_R = 0.8; // the reach of the swinger's arms (unit body; times its scale)
const FLARE = 0.22; // seconds its lamps flare when the chain parts

/**
 * Body of a chandelier (centre at the origin, unit scale) into the batch: frame (gilt + crystal) and bulbs.
 * drop(geometry, opts, hookXYZ): where the hanging crystal drops go (default: into 'frame' with the rest).
 */
function buildBody(b, drop = null) {
  const gilt = { tint: 0xd8aa58 };
  const crystal = { tint: 0xf4f0ea };
  const addDrop = drop || ((g, o) => b.geo('frame', g, o));
  b.lathe('frame', [[0.001, 0.86], [0.05, 0.84], [0.04, 0.7], [0.08, 0.62], [0.05, 0.5], [0.06, 0.3], [0.1, 0.18], [0.05, 0.05], [0.07, -0.1], [0.04, -0.24]], { seg: 10, ...gilt });
  b.lathe('frame', [[0.3, -0.24], [0.26, -0.33], [0.18, -0.42], [0.08, -0.5], [0.03, -0.6], [0.05, -0.68], [0.001, -0.82]], { seg: 12, ...crystal });
  b.geo('frame', new THREE.TorusGeometry(0.3, 0.018, 4, 18), { at: [0, -0.24, 0], rot: [Math.PI / 2, 0, 0], ...gilt });
  b.geo('frame', new THREE.TorusGeometry(0.34, 0.014, 4, 16), { at: [0, 0.58, 0], rot: [Math.PI / 2, 0, 0], ...gilt });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.cyl('frame', 0.008, [0, 0.66, 0], [Math.cos(a) * 0.34, 0.58, Math.sin(a) * 0.34], { seg: 3, ...gilt });
    addDrop(new THREE.OctahedronGeometry(0.03), { at: [Math.cos(a) * 0.34, 0.52, Math.sin(a) * 0.34], scale: [0.6, 1.4, 0.6], ...crystal }, [Math.cos(a) * 0.34, 0.575, Math.sin(a) * 0.34]);
  }
  const bulbs = [];
  for (const [n, R, y, rise] of [[12, 0.8, -0.04, 0.18], [8, 0.5, 0.3, 0.12]]) {
    b.geo('frame', new THREE.TorusGeometry(R, 0.02, 4, 28), { at: [0, y - 0.04, 0], rot: [Math.PI / 2, 0, 0], ...gilt });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (n === 8 ? 0.2 : 0);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const p0 = [c * 0.07, y + 0.12, s * 0.07];
      const p1 = [c * R * 0.55, y - 0.1, s * R * 0.55];
      const p2 = [c * R, y - 0.02, s * R];
      b.cyl('frame', 0.014, p0, p1, { seg: 5, ...gilt });
      b.cyl('frame', 0.014, p1, p2, { seg: 5, ...gilt });
      b.lathe('frame', [[0.012, 0], [0.045, 0.03], [0.05, 0.05], [0.025, 0.06], [0.02, rise * 0.6]], { at: [p2[0], y - 0.02, p2[2]], seg: 6, ...gilt });
      bulbs.push([p2[0], y - 0.02 + rise * 0.6 + 0.04, p2[2]]);
      // crystal drops hanging from the ring (a little string of them from one hook)
      const da = a + Math.PI / n;
      const hook = [Math.cos(da) * R, y - 0.06, Math.sin(da) * R];
      for (let k = 0; k < (n === 12 ? 3 : 2); k++) {
        addDrop(new THREE.OctahedronGeometry(0.026 - k * 0.003), { at: [Math.cos(da) * R, y - 0.1 - k * 0.075, Math.sin(da) * R], scale: [0.7, 1.5, 0.7], ...crystal }, hook);
      }
      if (n === 12) {
        for (let k = 1; k < 4; k++) {
          const r = R * (1 - k * 0.2);
          const yy = y - 0.12 - Math.sin((k / 4) * Math.PI) * 0.12;
          b.geo('frame', new THREE.OctahedronGeometry(0.014), { at: [Math.cos(da) * r, yy, Math.sin(da) * r], ...crystal });
        }
      }
    }
  }
  return bulbs;
}

/** A chain of links along -y from `from` down to -len. */
function buildChain(b, len, from = 0, x = 0, z = 0) {
  const pitch = 0.075;
  for (let y = from, i = 0; y > -len + 0.02; y -= pitch, i++) {
    b.geo('frame', new THREE.TorusGeometry(0.03, 0.008, 3, 7), { at: [x, y - pitch / 2, z], rot: [0, i % 2 ? Math.PI / 2 : 0, 0], scale: [0.7, 1.3, 1], tint: 0xc09048 });
  }
}

/** A bight of slack chain hanging from (x0, y) to (x1, y), sagging `sag` below, in the plane z. */
function buildBight(b, x0, x1, y, z, sag) {
  const pitch = 0.07;
  const pts = [];
  for (let u = 0; u <= 1.0001; u += 0.02) {
    const x = x0 + (x1 - x0) * u;
    pts.push([x, y - sag * Math.sin(Math.PI * u) - 0.02 * Math.sin(Math.PI * u * 3)]);
  }
  let acc = 0;
  let i = 0;
  for (let k = 1; k < pts.length; k++) {
    const dx = pts[k][0] - pts[k - 1][0];
    const dy = pts[k][1] - pts[k - 1][1];
    acc += Math.hypot(dx, dy);
    if (acc < pitch) continue;
    acc = 0;
    const a = Math.atan2(dy, dx) + Math.PI / 2;
    b.geo('frame', new THREE.TorusGeometry(0.03, 0.008, 3, 7), { at: [pts[k][0], pts[k][1], z], rot: [i % 2 ? 0 : Math.PI / 2, 0, a], scale: [0.7, 1.3, 1], tint: 0xc09048 });
    i++;
  }
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m4 = new THREE.Matrix4();

/** The landing chandelier: a pendulum on its chain from the dome's crown. */
class Chandelier {
  constructor(name, spec, parent, mats, bulbMat, light, rng) {
    this.name = name;
    this.spec = spec;
    this.level = 1;
    this.angle = { x: 0, z: 0 };
    this._w = { x: 0, z: 0 };
    this._rng = rng;
    this._bulbMat = bulbMat;
    this.light = light;
    const s = spec.scale;
    this.len = spec.hangY - spec.y;
    this.pivot = new THREE.Object3D();
    this.pivot.name = `Chandelier:${name}:pivot`;
    this.pivot.position.set(spec.x, spec.hangY, spec.z);
    parent.add(this.pivot);
    this.group = new THREE.Group();
    this.group.name = `Chandelier:${name}`;
    this.pivot.add(this.group);
    const bodyB = new GeoBatch();
    const bulbs = buildBody(bodyB).map((p) => p.map((v) => v * s));
    const chainB = new GeoBatch();
    buildChain(chainB, this.len - 0.86 * s);
    this.body = new THREE.Group();
    this.body.position.y = -this.len;
    this.body.scale.setScalar(s);
    this.group.add(this.body);
    this.meshes = [];
    for (const m of bodyB.build(() => mats.set.frame, this.body, `chandelier:${name}`)) this.meshes.push(m);
    for (const m of chainB.build(() => mats.set.frame, this.group, `chain:${name}`)) this.meshes.push(m);
    const bb = new GeoBatch();
    for (const p of bulbs) bb.geo('bulb', new THREE.SphereGeometry(0.032, 7, 5), { at: [p[0] / s, p[1] / s, p[2] / s], scale: [1, 1.35, 1] });
    for (const m of bb.build(() => bulbMat, this.body, `bulbs:${name}`)) this.meshes.push(m);
    this.light.position.set(spec.x, spec.y, spec.z);
  }

  bodyCentre(out) {
    _v.set(0, -this.len, 0).applyQuaternion(this.pivot.quaternion);
    return out.copy(this.pivot.position).add(_v);
  }

  kick(strength) {
    const r = this._rng;
    this._w.z += strength * r.range(0.22, 0.34) * r.sign();
    this._w.x += strength * r.range(-0.12, 0.12);
  }

  stepSwing(h, t) {
    const k = GRAV / this.len;
    for (const ax of ['x', 'z']) {
      const force = 0.004 * Math.sin(t * (ax === 'x' ? 0.53 : 0.41));
      this._w[ax] += (-k * this.angle[ax] - DAMP * this._w[ax] + force * k) * h;
      this.angle[ax] += this._w[ax] * h;
      this.angle[ax] = clamp(this.angle[ax], -0.6, 0.6);
    }
  }

  pose(parentWorldQuat) {
    _q.setFromEuler(_e.set(this.angle.x, 0, this.angle.z));
    if (parentWorldQuat) _q2.copy(parentWorldQuat).invert().multiply(_q);
    else _q2.copy(_q);
    this.pivot.quaternion.copy(_q2);
  }

  setGlow(level) {
    this.level = level;
    const g = Math.max(0, level);
    this._bulbMat.emissive.setRGB(GOLD.r * 2.4 * g, GOLD.g * 2.2 * g, GOLD.b * 2.0 * g);
  }
}

/** The crystal drops' material: the frame's, with every drop swung about its hook by uLag (x: about X, y: about Z). */
function dropMaterial(mats) {
  const src = mats.set.frame;
  const m = mats.track(new THREE.MeshPhongMaterial({ map: src.map, vertexColors: true, specular: src.specular, shininess: src.shininess }));
  m.name = 'stair:drops';
  const u = { uLag: { value: new THREE.Vector2() } };
  m.userData.uniforms = u;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLag = u.uLag;
    const rot = /* glsl */ `
      vec3 dropRot(vec3 d) {
        float cz = cos(uLag.y), sz = sin(uLag.y);
        d = vec3(d.x * cz - d.y * sz, d.x * sz + d.y * cz, d.z);
        float cx = cos(uLag.x), sx = sin(uLag.x);
        return vec3(d.x, d.y * cx - d.z * sx, d.y * sx + d.z * cx);
      }
    `;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 hook;\nuniform vec2 uLag;\n${rot}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = dropRot(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = hook + dropRot(transformed - hook);');
  };
  m.customProgramCacheKey = () => 'stair:drops';
  return m;
}

/** The chandelier on the slipped chain, swung on over the gap. */
class Swinger {
  constructor(host, mats, bulbMat, light, rng) {
    this._host = host;
    this._rng = rng;
    this._bulbMat = bulbMat;
    this.name = 'swinger';
    this.light = light;
    this.level = 1;
    this.length = SWING.length;
    this.pivot = { x: SWING.pivot.x, y: SWING.pivot.y, z: SWING.pivot.z };
    this.angle = 0;
    this.angleX = 0;
    this.driven = false;
    this.fallen = false;
    this.falling = false;
    this.onImpact = null;
    this._w = 0;
    this._wx = 0;
    this._alpha = 0;
    this._target = 0;
    this._prevW = 0;
    this._jerk = 0;
    this._jerkV = 0;
    this._dust = 0;
    this._lag = { z: 0, wz: 0, x: 0, wx: 0 };
    const s = CHAND.top.scale;
    this.scale = s;
    this.bodyY = -(SWING.length - RING_TO_BODY * s); // body centre below the pivot
    this.meshes = [];

    // the root swings about the pivot (plumb in the world); the assembly inside it can jerk and fall
    this.root = new THREE.Object3D();
    this.root.name = 'Swinger:pivot';
    this.root.position.set(this.pivot.x, this.pivot.y, this.pivot.z);
    host.group.add(this.root);
    this.group = new THREE.Group();
    this.group.name = 'Swinger';
    this.root.add(this.group);
    // the body, with its drops on their own lagging material
    const bodyB = new GeoBatch();
    const hooks = [];
    const drop = (g, o, hook) => {
      const bucket = bodyB._bucket('drops');
      const v0 = bucket.pos.length / 3;
      bodyB.geo('drops', g, o);
      hooks.push([v0, bucket.pos.length / 3 - v0, hook]);
    };
    const bulbs = buildBody(bodyB, drop).map((p) => p.map((v) => v * s));
    this.body = new THREE.Group();
    this.body.name = 'Swinger:body';
    this.body.position.y = this.bodyY;
    this.body.scale.setScalar(s);
    this.group.add(this.body);
    const dg = bodyB.geometry('drops');
    bodyB.buckets.delete('drops');
    const hk = new Float32Array(dg.attributes.position.count * 3);
    for (const [v0, n, p] of hooks) for (let k = v0; k < v0 + n; k++) hk.set(p, k * 3);
    dg.setAttribute('hook', new THREE.BufferAttribute(hk, 3));
    this.dropMat = dropMaterial(mats);
    this.drops = new THREE.Mesh(dg, this.dropMat);
    this.drops.name = 'swinger:drops';
    this.drops.frustumCulled = false; // its vertices move in the shader
    this.body.add(this.drops);
    this.meshes.push(this.drops);
    for (const m of bodyB.build(() => mats.set.frame, this.body, 'chandelier:swinger')) this.meshes.push(m);
    const bb = new GeoBatch();
    for (const p of bulbs) bb.geo('bulb', new THREE.SphereGeometry(0.032, 7, 5), { at: [p[0] / s, p[1] / s, p[2] / s], scale: [1, 1.35, 1] });
    for (const m of bb.build(() => bulbMat, this.body, 'bulbs:swinger')) this.meshes.push(m);
    // the chain from just under the break to the body (on its own pivot at the body's top, so that it can whip about
    // when the chain parts); the ring under the finial; the stub that stays at the rose
    const STUB = 0.24;
    const bodyTop = this.bodyY + 0.86 * s;
    const lb = new GeoBatch();
    buildChain(lb, -bodyTop, -STUB);
    this.chainPivot = new THREE.Object3D();
    this.chainPivot.name = 'Swinger:chainPivot';
    this.chainPivot.position.y = bodyTop;
    this.group.add(this.chainPivot);
    for (const m of lb.build(() => mats.set.frame, this.chainPivot, 'chain:swinger')) {
      m.position.y = -bodyTop;
      this.meshes.push(m);
    }
    const cb = new GeoBatch();
    const ringY = -SWING.length;
    const finial = this.bodyY - 0.82 * s;
    cb.cyl('frame', 0.012, [0, finial + 0.01, 0], [0, ringY + RING_R - 0.005, 0], { seg: 6, tint: 0xc8a050 });
    cb.geo('frame', new THREE.SphereGeometry(0.022, 8, 6), { at: [0, ringY + RING_R + 0.012, 0], tint: 0xc8a050 });
    cb.geo('frame', new THREE.TorusGeometry(RING_R, 0.019, 6, 20), { at: [0, ringY, 0], rot: [0, Math.PI / 2, 0], tint: 0xd8b060 });
    for (const m of cb.build(() => mats.set.frame, this.group, 'ring:swinger')) this.meshes.push(m);
    const sb = new GeoBatch();
    buildChain(sb, STUB, -0.02);
    this.stub = new THREE.Group();
    this.stub.name = 'Swinger:stub';
    this.root.add(this.stub);
    for (const m of sb.build(() => mats.set.frame, this.stub, 'chainStub:swinger')) this.meshes.push(m);
    // the glass it leaves on the steps where it strikes the edge of the gap (placed then; nothing drawn before)
    this.shardMat = mats.track(new THREE.MeshPhongMaterial({ color: 0xf2eee6, specular: 0xffffff, shininess: 160, emissive: 0x16140f }));
    this.shardMat.name = 'stair:shards';
    const sg = new THREE.OctahedronGeometry(0.03, 0);
    sg.scale(1, 0.32, 0.7);
    this.shards = new THREE.InstancedMesh(sg, this.shardMat, SHARDS);
    this.shards.name = 'swinger:shards';
    this.shards.count = 0;
    this.shards.frustumCulled = false;
    this.shards.receiveShadow = true;
    host.group.add(this.shards);
    this.meshes.push(this.shards);
    // the grip: the ring's centre
    this.grip = new THREE.Object3D();
    this.grip.name = 'Swinger:grip';
    this.grip.position.set(0, ringY, 0);
    this.group.add(this.grip);
    // the slack links: a bight hanging from the rose beside the chain, and a second shorter one (plumb, not swinging)
    const kb = new GeoBatch();
    buildBight(kb, this.pivot.x - 0.03, this.pivot.x + 0.2, this.pivot.y - 0.08, this.pivot.z + 0.05, 0.42);
    buildBight(kb, this.pivot.x - 0.04, this.pivot.x - 0.22, this.pivot.y - 0.08, this.pivot.z - 0.06, 0.22);
    for (const m of kb.build(() => mats.set.frame, host.group, 'chainSlack:swinger')) this.meshes.push(m);
    this.light.position.set(this.pivot.x, this.pivot.y + this.bodyY, this.pivot.z);
    this._fall = null;
  }

  drive(on) {
    const d = !!on;
    if (d === this.driven) return;
    this.driven = d;
    if (d) this._target = this.angle;
  }

  setAngle(rad) {
    if (!finite(rad)) return;
    this._target = clamp(rad, -SWING_MAX, SWING_MAX);
  }

  slip(strength = 1) {
    if (!finite(strength) || this.fallen || this.falling) return;
    const k = clamp(strength, 0, 2);
    this._jerkV -= 0.5 + 0.7 * k;
    if (!this.driven) this._w += this._rng.sign() * 0.04 * k;
    for (let i = 0; i < 10 + 18 * k; i++) this._host._dust(1 + 0.3 * k, this.pivot.x, this.pivot.y - 0.1, this.pivot.z);
    for (let i = 0; i < 4 * k; i++) this._host._spark(this.pivot.x, this.pivot.y - 0.18, this.pivot.z, 1.2);
  }

  kick(strength) {
    if (this.driven || this.fallen || this.falling) return;
    this._w += strength * this._rng.range(0.08, 0.14) * this._rng.sign();
    this._wx += strength * this._rng.range(-0.05, 0.05);
  }

  /** Body centre in the set's frame. */
  bodyCentre(out) {
    if (this.group.parent !== this.root) {
      // falling / fallen: the assembly is in the Chandeliers group's frame (= the set's)
      _v.set(0, this.bodyY, 0).applyQuaternion(this.group.quaternion);
      return out.copy(this.group.position).add(_v);
    }
    _v.set(0, this.bodyY + this.group.position.y, 0).applyQuaternion(this.root.quaternion);
    return out.copy(this.root.position).add(_v);
  }

  fall() {
    if (this.fallen) return 0;
    if (this.falling) return Math.max(0, this._fall.eta);
    const host = this._host;
    this.falling = true;
    this.driven = false;
    // the body's velocity now (tangential, from the swing) in the set's frame
    const r = -this.bodyY;
    const vx = this._w * r * Math.cos(this.angle);
    const vy = this._w * r * Math.sin(this.angle);
    host.group.updateMatrixWorld(true);
    host.group.attach(this.group);
    const c = this.bodyCentre(new THREE.Vector3());
    const bottom = c.y - 0.82 * this.scale;
    const hitY = this._hitY(c.x);
    const h = Math.max(0.05, bottom - hitY);
    const delay = 0.1;
    // time to fall h from rest with initial vertical speed vy (positive up)
    const tFall = (vy + Math.sqrt(vy * vy + 2 * GRAV * h)) / GRAV;
    // over the open hole it is not let fall clean through: drifting with the swing it had, an arm catches the edge
    // nearer to it (if neither is within reach of its arms on the way down, it drifts to the nearer one)
    let drift = vx;
    const reach = ARMS_R * this.scale;
    if (host.env.holeOpen && host.env.holeOpen()) {
      const toNear = c.x - reach - GAP.x0;
      const toFar = GAP.x1 - (c.x + reach);
      const tEdge = Math.max(0.25, tFall * 0.55);
      if (toNear > -0.05 && toFar > -0.05) drift = toNear < toFar ? -(toNear + 0.12) / tEdge : (toFar + 0.12) / tEdge;
    }
    this._fall = {
      vx: drift, vy, v: vy, delay, eta: delay + tFall, t: 0,
      spin: this._rng.range(-0.8, 0.8), tip: this._rng.range(-0.6, 0.6), hit: false, sinkV: 0,
      struck: false, tipZ: 0, tipW: 0, wobX: this._rng.range(-0.6, 0.6), whip: 0, whipW: this._rng.sign() * this._rng.range(7, 10),
      stubA: 0, stubW: this._rng.sign() * this._rng.range(5, 7),
    };
    this._fall.eta = delay + this._predict(c);
    for (let i = 0; i < 24; i++) host._spark(this.pivot.x, this.pivot.y - 0.26, this.pivot.z, 2.2);
    for (let i = 0; i < 26; i++) host._dust(1.4, this.pivot.x, this.pivot.y - 0.12, this.pivot.z);
    return this._fall.eta;
  }

  /** Seconds from the start of the drop until it hits, the knock on an edge included (the same steps as _stepFall). */
  _predict(c0) {
    const f = this._fall;
    const h = 1 / 120;
    let x = c0.x;
    let y = c0.y;
    let v = f.v;
    let vx = f.vx;
    let tip = 0;
    let tipW = 0;
    let struck = false;
    const reach = ARMS_R * this.scale;
    const open = !!(this._host.env.holeOpen && this._host.env.holeOpen());
    for (let t = 0; t < 5; t += h) {
      v -= GRAV * h;
      y += v * h;
      x += vx * h;
      vx *= 1 - Math.min(1, 1.2 * h);
      tip = clamp(tip + tipW * h, -1.1, 1.1);
      tipW *= 1 - Math.min(1, 0.8 * h);
      if (open && !struck) {
        const r = reach * Math.cos(tip);
        const armY = y - 0.05 * this.scale;
        let side = 0;
        if (x - r < GAP.x0 && x > GAP.x0 - 0.2 && armY <= GAP.yNear + 0.03) side = -1;
        else if (x + r > GAP.x1 && x < GAP.x1 + 0.2 && armY <= GAP.yFar + 0.03) side = 1;
        if (side) {
          struck = true;
          v *= 0.4;
          vx = -side * 1.5;
          tipW = side * 3.2;
        }
      }
      if (struck) x = clamp(x, GAP.x0 + 0.35, GAP.x1 - 0.35);
      if (y - 0.82 * this.scale * Math.cos(tip) <= this._hitY(x)) return t;
    }
    return 5;
  }

  /** Where it first hits coming down at x: the water standing there, or what is under it. */
  _hitY(x) {
    const env = this._host.env;
    const floor = typeof env.floorAt === 'function' ? env.floorAt(x) : stairHeightAt(x);
    const water = typeof env.waterY === 'function' ? env.waterY() : -10;
    return Math.max(floor, Number.isFinite(water) ? water : -10);
  }

  _floorY(x) {
    const env = this._host.env;
    return typeof env.floorAt === 'function' ? env.floorAt(x) : stairHeightAt(x);
  }

  step(h, t, parentQuat) {
    const host = this._host;
    if (this.falling || this.fallen) {
      // the stub of chain left on the rose swings back to hang plumb
      this.angle += (0 - this.angle) * Math.min(1, 2.5 * h);
      this.angleX += (0 - this.angleX) * Math.min(1, 2.5 * h);
      _q.setFromEuler(_e.set(this.angleX, 0, this.angle));
      if (parentQuat) this.root.quaternion.copy(_q2.copy(parentQuat).invert().multiply(_q));
      else this.root.quaternion.copy(_q);
      if (this.falling) this._stepFall(h);
      return;
    }
    // ---- the swing
    const g = GRAV / Math.max(0.5, -this.bodyY);
    if (this.driven) {
      const prev = this.angle;
      this.angle = this._target;
      const w = (this.angle - prev) / h;
      this._alpha += ((w - this._w) / h - this._alpha) * Math.min(1, 12 * h);
      this._w = w;
      this.angleX += (0 - this.angleX) * Math.min(1, 3 * h);
      this._wx = 0;
    } else {
      const sway = 0.2 * Math.sin(t * 0.41 + 1.3) + 0.08 * Math.sin(t * 0.97 + 0.4);
      const a = -g * Math.sin(this.angle) - DAMP * this._w + sway;
      this._alpha = a;
      this._w += a * h;
      this.angle = clamp(this.angle + this._w * h, -SWING_MAX, SWING_MAX);
      const ax = -g * this.angleX - DAMP * this._wx + 0.08 * Math.sin(t * 0.53);
      this._wx += ax * h;
      this.angleX = clamp(this.angleX + this._wx * h, -0.3, 0.3);
    }
    _q.setFromEuler(_e.set(this.angleX, 0, this.angle));
    if (parentQuat) this.root.quaternion.copy(_q2.copy(parentQuat).invert().multiply(_q));
    else this.root.quaternion.copy(_q);
    // ---- the jerk of a slip: a spring that lets it drop by centimetres and springs back
    this._jerkV += (-70 * this._jerk - 8 * this._jerkV) * h;
    this._jerk = clamp(this._jerk + this._jerkV * h, -0.14, 0.03);
    this.group.position.y = this._jerk;
    // ---- the drops: pendulums on the body, hanging along the effective gravity it feels
    const rb = -this.bodyY;
    const gt = -GRAV * Math.sin(this.angle) - rb * this._alpha;
    const gd = GRAV * Math.cos(this.angle) + rb * this._w * this._w;
    const target = Math.atan2(gt, gd);
    const geff = Math.max(1, Math.hypot(gt, gd));
    const L = this._lag;
    const n = Math.ceil(h / 0.01);
    const hs = h / n;
    const om2 = geff / DROP_L;
    const om = Math.sqrt(om2);
    for (let i = 0; i < n; i++) {
      L.wz += (-om2 * (L.z - target) - 2 * 0.12 * om * L.wz) * hs;
      L.z += L.wz * hs;
      L.wx += (-om2 * (L.x + this.angleX * 0.5) - 2 * 0.12 * om * L.wx) * hs;
      L.x += L.wx * hs;
    }
    L.z = clamp(L.z, -1.2, 1.2);
    this.dropMat.userData.uniforms.uLag.value.set(L.x, L.z);
  }

  /** The parted chain: the end on the body whips over, the stub on the rose recoils and swings; the drops fly about. */
  _stepChain(h) {
    const f = this._fall;
    f.whipW += (-(f.whip - Math.sign(f.whipW || 1) * 2.4) * 38 - 3.2 * f.whipW) * h;
    f.whip += f.whipW * h;
    this.chainPivot.rotation.z = f.whip;
    this.chainPivot.rotation.x = 0.35 * Math.sin(f.t * 9) * Math.exp(-f.t * 2);
    this.chainPivot.scale.y = Math.max(0.55, 1 - 0.5 * Math.min(1, f.t * 3));
    f.stubW += (-f.stubA * 60 - 2.2 * f.stubW) * h;
    f.stubA += f.stubW * h;
    this.stub.rotation.z = f.stubA;
    this.stub.position.y = 0.06 * Math.exp(-f.t * 5) * Math.abs(Math.sin(f.t * 14));
    // the crystal drops: weightless in the fall, flung about at every knock
    const L = this._lag;
    const amp = f.hit ? 0.5 * Math.exp(-(f.t - f.hitT) * 3) : Math.min(1.1, f.t * 3 + (f.struck ? 0.4 : 0));
    L.z = amp * Math.sin(f.t * 13.0 + 0.4);
    L.x = amp * 0.7 * Math.sin(f.t * 9.3 + 1.7);
    this.dropMat.userData.uniforms.uLag.value.set(L.x, L.z);
  }

  /** Where the arms meet an edge of the hole on the way down: the edge's side (-1 near, 1 far) or 0. */
  _edgeUnder(c) {
    const env = this._host.env;
    if (!(env.holeOpen && env.holeOpen())) return 0;
    const reach = ARMS_R * this.scale * Math.cos(this._fall.tipZ);
    const armY = c.y - 0.05 * this.scale;
    if (c.x - reach < GAP.x0 && c.x > GAP.x0 - 0.2 && armY <= GAP.yNear + 0.03) return -1;
    if (c.x + reach > GAP.x1 && c.x < GAP.x1 + 0.2 && armY <= GAP.yFar + 0.03) return 1;
    return 0;
  }

  /** An arm strikes the edge of the hole: glass bursts there and lies on the step, the body tips off the edge. */
  _strike(c, side) {
    const host = this._host;
    const f = this._fall;
    const r = this._rng;
    f.struck = true;
    const ex = side < 0 ? GAP.x0 : GAP.x1;
    const ey = side < 0 ? GAP.yNear : GAP.yFar;
    const ez = c.z + r.range(-0.3, 0.3);
    for (let i = 0; i < 70; i++) host._glass(ex + side * 0.05, ey + 0.05, ez);
    for (let i = 0; i < 40; i++) host._spark(ex, ey + 0.04, ez + r.range(-0.4, 0.4), 3);
    for (let i = 0; i < 18; i++) host._dust(1, ex, ey + 0.1, ez);
    // what it leaves on the step beyond the edge (and a few pieces further up or down it)
    const mat = _m4;
    const q = _q;
    const e = _e;
    const sc = _s;
    const n = this.shards.count;
    for (let i = n; i < Math.min(SHARDS, n + 34); i++) {
      const d = Math.abs(r.range(0, 1) * r.range(0, 1)) * 1.4; // most near the edge
      const x = ex - side * (0.03 + d);
      const z = ez + r.range(-1.4, 1.4);
      const y = this._floorY(x) + 0.006;
      q.setFromEuler(e.set(r.range(-0.15, 0.15), r.range(0, 6.28), r.range(-0.15, 0.15)));
      const k = r.range(0.5, 1.4);
      mat.compose(_v.set(x, y, z), q, sc.set(k, k, k));
      this.shards.setMatrixAt(i, mat);
      this.shards.count = i + 1;
    }
    this.shards.instanceMatrix.needsUpdate = true;
    // it loses most of its fall to the knock, is thrown in toward the middle of the hole and tips off the edge
    f.v *= 0.4;
    f.vx = -side * 1.5;
    f.tipW = side * 3.2;
    f.spin += r.range(-1.5, 1.5);
    if (typeof this.onStrike === 'function') this.onStrike(side);
  }

  _stepFall(h) {
    const f = this._fall;
    const host = this._host;
    const g = this.group;
    f.t += h;
    this._stepChain(h);
    if (f.delay > 0) {
      f.delay -= h;
      f.eta -= h;
      g.position.y -= 0.04 * h;
      return;
    }
    f.eta -= h;
    const c = this.bodyCentre(_v2);
    if (!f.hit) {
      f.v -= GRAV * h;
      g.position.y += f.v * h;
      let dx = f.vx * h;
      if (f.struck) {
        // off the edge: kept inside the hole (it is going down it now)
        const lo = GAP.x0 + 0.35;
        const hi = GAP.x1 - 0.35;
        if (c.x + dx < lo) dx = (lo - c.x) * Math.min(1, 8 * h);
        if (c.x + dx > hi) dx = (hi - c.x) * Math.min(1, 8 * h);
      }
      g.position.x += dx;
      f.vx *= 1 - Math.min(1, 1.2 * h);
      // the arms rock as it drops; struck, it tips over
      f.tipZ = clamp(f.tipZ + f.tipW * h, -1.1, 1.1);
      f.tipW *= 1 - Math.min(1, 0.8 * h);
      this.body.rotation.y += f.spin * h;
      this.body.rotation.z = f.tipZ + 0.06 * Math.sin(f.t * 11);
      this.body.rotation.x = f.wobX * Math.min(1, f.t * 2) * 0.25 + 0.05 * Math.sin(f.t * 8);
      if (!f.struck) {
        const side = this._edgeUnder(c);
        if (side) this._strike(c, side);
      }
      // glass shed on the way down
      if (this._rng.chance(Math.min(1, h * (f.struck ? 40 : 14)))) host._glass(c.x, c.y - 0.3, c.z);
      const bottom = c.y - 0.82 * this.scale * Math.cos(f.tipZ);
      if (bottom <= this._hitY(c.x)) this._impact(c);
    } else {
      // sinking (or lying, if it hit a floor)
      const floor = this._floorY(c.x);
      const bottom = c.y - 0.6 * this.scale;
      if (bottom > floor + 0.01) {
        f.sinkV = Math.min(f.sinkV + 3 * h, 0.9);
        g.position.y -= f.sinkV * h;
        this.body.rotation.x += (f.tip - this.body.rotation.x) * Math.min(1, 1.2 * h);
        this.body.rotation.z += ((f.tipZ < 0 ? -0.9 : 0.9) - this.body.rotation.z) * Math.min(1, 1.0 * h);
        // air comes up out of it as it goes down
        if (this._rng.chance(Math.min(1, h * 6)) && typeof host.env.splash === 'function' && f.t - f.hitT < 2.5) host.env.splash(c.x + this._rng.range(-0.4, 0.4), c.z + this._rng.range(-0.4, 0.4), 0.35);
      } else {
        this.falling = false;
        this.fallen = true;
      }
    }
  }

  _impact(c) {
    const host = this._host;
    const f = this._fall;
    f.hit = true;
    f.hitT = f.t;
    f.eta = 0;
    this.level = 0;
    // glass and sparks everywhere, a great splash where it went in and a column of spray thrown up out of the hole
    for (let i = 0; i < 80; i++) host._glass(c.x, c.y - 0.5, c.z);
    for (let i = 0; i < 70; i++) host._spark(c.x + this._rng.range(-0.6, 0.6), c.y - 0.55, c.z + this._rng.range(-0.6, 0.6), 3.5);
    const speed = Math.min(2, Math.abs(f.v) / 6);
    if (typeof host.env.splash === 'function') {
      host.env.splash(c.x, c.z, 3);
      host.env.splash(c.x + 0.45, c.z - 0.35, 2.2);
      host.env.splash(c.x - 0.4, c.z + 0.4, 2.2);
    }
    if (typeof host.env.column === 'function') host.env.column(c.x, c.z, 0.8 + speed * 0.6);
    // it is not afloat: it stops being tilted by the swing and goes down
    if (typeof this.onImpact === 'function') this.onImpact();
    if (!(this._hitY(c.x) > this._floorY(c.x) + 0.05)) {
      // it hit a floor, not water: it lies where it fell
      this.falling = false;
      this.fallen = true;
      this.body.rotation.x = f.tip * 0.5;
      this.body.rotation.z = 0.35;
    }
  }

  setGlow(level) {
    this.level = level;
    const g = Math.max(0, level);
    this._bulbMat.emissive.setRGB(GOLD.r * 2.4 * g, GOLD.g * 2.2 * g, GOLD.b * 2.0 * g);
  }
}

export class Chandeliers {
  constructor(parent, mats, opts = {}) {
    this.power = 1;
    this.flicker = 0;
    this.env = opts.env || {};
    this._t = 0;
    this._rng = new RNG(7177);
    this.group = new THREE.Group();
    this.group.name = 'Chandeliers';
    parent.add(this.group);
    this._invParent = new THREE.Matrix4();
    this.fx = new ParticleSystem({ capacity: 500, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 11 });
    this.fx.mesh.name = 'Chandeliers:fx';
    this.group.add(this.fx.mesh);
    this.sparks = new ParticleSystem({ capacity: 200, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 12 });
    this.sparks.mesh.name = 'Chandeliers:sparks';
    this.group.add(this.sparks.mesh);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.1, 0.1], color: 0xffffff, colorEnd: 0xffffff, alpha: 1, fadeIn: 0, fadeOut: 0.5, gravity: 0, drag: 0, rotation: 0, spin: 0 };

    this.ambient = new THREE.HemisphereLight(0xffd8a0, 0x3a2414, 0.55);
    this.ambient.name = 'Chandeliers:ambient';
    this.ambient.position.set(0, 1, 0);
    this.group.add(this.ambient);
    const spot = new THREE.SpotLight(GOLD, SPOT_I, 0, 1.3, 0.65, 2);
    spot.name = 'Chandeliers:landingSpot';
    spot.target.position.set(CHAND.landing.x - 0.6, 0, 0);
    this.group.add(spot, spot.target);
    const shadows = opts.shadows ?? QUALITY.shadows;
    if (shadows) {
      spot.castShadow = true;
      const sh = spot.shadow;
      sh.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
      sh.camera.near = 0.4;
      sh.camera.far = 16;
      sh.focus = 1;
      sh.bias = SHADOW.bias;
      sh.normalBias = SHADOW.normalBias;
      sh.radius = SHADOW.radius;
    }
    const point = new THREE.PointLight(GOLD, POINT_I, 0, 2);
    point.name = 'Chandeliers:swingerLight';
    this.group.add(point);

    this.landing = new Chandelier('landing', CHAND.landing, this.group, mats, mats.bulb(), spot, this._rng);
    this.landing.I = SPOT_I;
    this.swinger = new Swinger(this, mats, mats.bulb(), point, this._rng);
    this.swinger.I = POINT_I;
    this.top = this.swinger;
    this.all = [this.landing, this.swinger];
    this._parentQuat = new THREE.Quaternion();
    this._apply();
  }

  setPower(k) {
    if (!finite(k)) return;
    this.power = clamp(k);
  }

  setFlicker(k) {
    if (!finite(k)) return;
    this.flicker = clamp(k);
  }

  swing(strength = 1) {
    if (!finite(strength)) return;
    const s = clamp(strength, 0, 3);
    this.landing.kick(s);
    this.swinger.kick(s);
  }

  _level(c, i, t) {
    if (c.fallen || (c._fall && c._fall.hit)) return 0;
    const f = this.flicker;
    let v = 0.95 + 0.05 * valueNoise2(t * 2.1, i * 7.3, 11);
    if (f > 0) {
      const n1 = valueNoise2(t * (4.5 + i * 1.3), i * 3.1, 21);
      const n2 = valueNoise2(t * 31, i * 5.7, 23);
      const drop = clamp((n1 - (1 - f * 0.8)) / 0.07);
      v *= (1 - drop * 0.85) * (1 - f * 0.2 * n2);
    }
    // a slipping chain makes its lamps stutter; falling, they fail
    if (c === this.swinger && c._jerk < -0.02) v *= valueNoise2(t * 30, 3, 29) > 0.45 ? 1 : 0.35;
    if (c.falling && c._fall) {
      // the chain parts: its lamps flare white-hot for a moment (the wires pulled taut), then stutter as it drops
      const ft = c._fall.t;
      if (ft < FLARE) return clamp((1.6 + 0.9 * Math.sin((ft / FLARE) * Math.PI)) * this.power, 0, 2.5);
      v *= valueNoise2(t * 40, 5, 31) > (c._fall.struck ? 0.62 : 0.45) ? 1 : 0.15;
    }
    return clamp(v * this.power, 0, 1);
  }

  _apply() {
    const t = this._t;
    this.all.forEach((c, i) => {
      const lv = this._level(c, i, t);
      c.setGlow(lv);
      c.light.intensity = c.I * lv;
      c.bodyCentre(_v);
      c.light.position.copy(_v);
      if (c.light.isSpotLight) c.light.target.position.set(_v.x - 0.6, 0, _v.z);
    });
    const sp = this.landing.light;
    if (sp.castShadow) sp.shadow.autoUpdate = sp.intensity > 0.01;
    // the hall is one chandelier darker once the swinger has gone
    const gone = this.swinger.fallen || (this.swinger._fall && this.swinger._fall.hit);
    this.ambient.intensity = (0.18 + 0.4 * this.power) * (gone ? 0.8 : 1);
  }

  _spark(x, y, z, speed) {
    const r = this._rng;
    const e = this._em;
    e.position[0] = x;
    e.position[1] = y;
    e.position[2] = z;
    e.velocity[0] = r.range(-1, 1) * speed;
    e.velocity[1] = r.range(0.3, 1.4) * speed;
    e.velocity[2] = r.range(-1, 1) * speed;
    e.life = r.range(0.25, 0.7);
    e.size[0] = r.range(0.03, 0.06);
    e.size[1] = 0.01;
    e.color = 0xffd890;
    e.colorEnd = 0xff6a20;
    e.alpha = 1;
    e.fadeIn = 0;
    e.fadeOut = 0.6;
    e.gravity = -9;
    e.drag = 0.8;
    e.rotation = 0;
    e.spin = 0;
    this.sparks.emit(e);
  }

  _glass(x, y, z) {
    const r = this._rng;
    const a = r.range(0, Math.PI * 2);
    const sp = r.range(1, 4.5);
    const e = this._em;
    e.position[0] = x + r.range(-0.4, 0.4);
    e.position[1] = y;
    e.position[2] = z + r.range(-0.4, 0.4);
    e.velocity[0] = Math.cos(a) * sp;
    e.velocity[1] = r.range(1, 3.5);
    e.velocity[2] = Math.sin(a) * sp;
    e.life = r.range(0.4, 0.9);
    e.size[0] = r.range(0.02, 0.05);
    e.size[1] = r.range(0.02, 0.04);
    e.color = 0xfff4e0;
    e.colorEnd = 0xfff4e0;
    e.alpha = 0.95;
    e.fadeIn = 0;
    e.fadeOut = 0.3;
    e.gravity = -9.8;
    e.drag = 0.3;
    e.rotation = r.range(0, 6.28);
    e.spin = r.range(-10, 10);
    this.fx.emit(e);
  }

  /** Plaster dust (and flakes) at (x, y, z) (default: the swinger's rose). */
  _dust(k = 1, x = SWING.pivot.x, y = SWING.pivot.y - 0.12, z = SWING.pivot.z) {
    const r = this._rng;
    const flake = r.chance(0.35);
    const e = this._em;
    e.position[0] = x + r.range(-0.35, 0.35);
    e.position[1] = y;
    e.position[2] = z + r.range(-0.35, 0.35);
    e.velocity[0] = flake ? r.range(-0.3, 0.3) : r.range(-0.3, 0.3) * k;
    e.velocity[1] = flake ? -r.range(0.5, 1.5) : -r.range(0.1, 0.5);
    e.velocity[2] = flake ? r.range(-0.3, 0.3) : r.range(-0.3, 0.3) * k;
    e.life = flake ? r.range(0.8, 1.4) : r.range(1.5, 2.8);
    e.size[0] = flake ? 0.03 : r.range(0.1, 0.2) * k;
    e.size[1] = flake ? 0.025 : r.range(0.5, 0.9) * k;
    e.color = 0xe8e0cc;
    e.colorEnd = 0xb8b0a0;
    e.alpha = flake ? 0.9 : 0.4 / Math.max(1, k);
    e.fadeIn = flake ? 0 : 0.15;
    e.fadeOut = 0.6;
    e.gravity = flake ? -9.8 : -0.25;
    e.drag = flake ? 0.4 : 1.6;
    e.rotation = r.range(0, 6.28);
    e.spin = flake ? r.range(-6, 6) : r.range(-0.5, 0.5);
    this.fx.emit(e);
  }

  update(dt, time, matrixWorld = null) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    if (matrixWorld) {
      matrixWorld.decompose(_v, this._parentQuat, _s);
      this._invParent.copy(matrixWorld).invert();
    }
    const L = this.landing;
    L.stepSwing(h, t);
    L.pose(matrixWorld ? this._parentQuat : null);
    this.swinger.step(h, t, matrixWorld ? this._parentQuat : null);
    this.fx.update(h);
    this.sparks.update(h);
    this.fx.mesh.visible = this.fx.count > 0;
    this.sparks.mesh.visible = this.sparks.count > 0;
    this._apply();
  }

  dispose() {
    this.fx.dispose();
    this.sparks.dispose();
    for (const c of this.all) for (const m of c.meshes) m.geometry.dispose();
    this.group.removeFromParent();
  }
}
