// Hatch - the skylight's steel hatch cover (Part 6), torn off its hinges and come down across the starboard end of the
// operating desk on the operator's keying hand (layout HATCH, HALE_HAND). A heavy framed plate a little bigger than the
// opening: a flat-bar rim and a cross stiffener on top, a round glass port in a brass ring in the middle, two dogs
// (swing bolts with wing nuts) on its sides, and the torn hinge knuckles on its far edge.
//
//   new Hatch(mats, parent, fx, collision, opts)    opts.onLand(x, y, z): called when it hits the floor (papers)
//   setLift(k)       0 lying on the desk, propped on the forearm .. 1 its near edge at chest height, the plate turned
//                    up about its far edge (which stays on the desk against the bow wall). Poses at once. Ignored
//                    (and NaN ignored, input clamped) once throwOff() has been called.
//   lift             the k last set
//   anchor           Object3D on the near edge, half way between where the two hands go (follows the plate)
//   throwOff() -> s  from wherever it is: heaved up on to its far edge, it goes over to starboard off the end of the
//                    desk, strikes the floor on an edge (0.95 s), falls flat with a clang (1.08 s: dust squeezed out,
//                    the loose forms blown about), rocks and lies still (1.3 s, returned). Idempotent (a second call
//                    returns what is left of it). Flat on the floor, its middle at landed, it is walked on: no collider.
//   throwing         true while it goes;  off: true from the moment it hits the floor
//   landed           { x, z } of its middle on the floor (0.95, 0.72)
//   collider         [] (kept for the old shape of the contract)
//   update(dt), dispose()

import * as THREE from 'three';
import { clamp, RNG, smoothstep } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { HATCH } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const DEG = Math.PI / 180;
const HEAVE = 0.32; // up on to its far edge
const LAND = 0.95; // strikes the floor on its edge
const FLAT = 1.08; // falls flat: the clang
const STILL = 1.3;
const ANCHOR_Z = 0.14; // the lifting edge's handhold, from the plate's middle toward starboard (room z ~ 0.5)

const _qa = new THREE.Quaternion();
const _e = new THREE.Euler();

/**
 * Where it ends up: flat on the floor, top face up, its middle at `mid`, turned a little; its far (hinge) edge is the
 * starboard one. `edge`: the pose it first strikes the floor in (resting on that edge, the plate still up at an angle),
 * from which it falls flat about the edge.
 */
const REST = (() => {
  const S = HATCH.S;
  const mid = new THREE.Vector3(0.95, 0.019, 0.7);
  const yaw = 0.06;
  const ax = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); // plate-local +X: near edge -> hinge edge
  const ay = new THREE.Vector3(0, 1, 0);
  const az = new THREE.Vector3().crossVectors(ax, ay);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, ay, az));
  const pos = mid.clone().addScaledVector(ax, S / 2); // the hinge edge's middle
  const edgeQ = new THREE.Quaternion().setFromAxisAngle(az, -38 * DEG).multiply(q);
  return { pos, q, edgeQ, az, mid };
})();

export class Hatch {
  constructor(mats, parent, fx, collision, opts = {}) {
    this.fx = fx;
    this.onLand = opts.onLand || null;
    this.lift = 0;
    this.off = false;
    this.throwing = false;
    this._t = 0;
    this._go = null;
    this._rng = new RNG(6203);
    this.group = new THREE.Group();
    this.group.name = 'Hatch';
    parent.add(this.group);
    this.pivot = new THREE.Group();
    this.pivot.name = 'Hatch:pivot';
    this.group.add(this.pivot);

    const S = HATCH.S;
    const T = HATCH.T;
    const b = new GeoBatch();
    const STEEL = 0x5e655e;
    const DARK = 0x3a3e3a;
    // the plate (its underside rust-streaked and darker), the rim, the cross stiffener
    b.box('paint', -S, 0, -S / 2, 0, T, S / 2, { uv: 0.5, tint: STEEL, grad: [0.55, 1] });
    const rim = 0.034;
    const fb = 0.012;
    b.box('paint', -S, T, -S / 2, 0, T + rim, -S / 2 + fb, { uv: 0.4, tint: STEEL, skip: 'ny' });
    b.box('paint', -S, T, S / 2 - fb, 0, T + rim, S / 2, { uv: 0.4, tint: STEEL, skip: 'ny' });
    b.box('paint', -S, T, -S / 2 + fb, -S + fb, T + rim, S / 2 - fb, { uv: 0.4, tint: STEEL, skip: 'ny' });
    b.box('paint', -fb, T, -S / 2 + fb, 0, T + rim, S / 2 - fb, { uv: 0.4, tint: STEEL, skip: 'ny' });
    // the stiffener across, stopping at the port's ring
    const pr = 0.085;
    const cx = -S / 2;
    b.box('paint', -S + fb, T, -0.008, cx - pr - 0.01, T + rim * 0.8, 0.008, { uv: 0.4, tint: DARK, skip: 'ny' });
    b.box('paint', cx + pr + 0.01, T, -0.008, -fb, T + rim * 0.8, 0.008, { uv: 0.4, tint: DARK, skip: 'ny' });
    // the glass port: a heavy brass ring, the glass (cracked: two panes at a slight angle), a dark ring under it
    b.geo('metal', new THREE.TorusGeometry(pr, 0.011, 6, 22), { at: [cx, T + 0.012, 0], rot: [Math.PI / 2, 0, 0], tint: 0x8a7038 });
    b.geo('metal', new THREE.CylinderGeometry(pr + 0.02, pr + 0.02, 0.006, 22, 1, true), { at: [cx, T + 0.003, 0], tint: 0x8a6a30 });
    b.geo('glass', new THREE.CircleGeometry(pr - 0.004, 20, 0, Math.PI), { at: [cx, T + 0.009, 0], rot: [-Math.PI / 2, 0, 0.3], tint: 0xffffff });
    b.geo('glass', new THREE.CircleGeometry(pr - 0.004, 20, Math.PI, Math.PI), { at: [cx, T + 0.006, 0], rot: [-Math.PI / 2 + 0.06, 0, 0.3], tint: 0xffffff });
    // the gasket channel on the underside, round the edge
    b.box('paint', -S + 0.04, -0.018, -S / 2 + 0.04, -0.04, 0, -S / 2 + 0.07, { uv: 0.3, tint: 0x1c1c1a });
    b.box('paint', -S + 0.04, -0.018, S / 2 - 0.07, -0.04, 0, S / 2 - 0.04, { uv: 0.3, tint: 0x1c1c1a });
    // two dogs on its sides, near the near edge: a lug, the swing bolt hanging, a wing nut
    for (const s of [-1, 1]) {
      const z = s * (S / 2 + 0.018);
      const x = -S + 0.2;
      b.box('metal', x - 0.025, 0, z - 0.018, x + 0.025, T + 0.02, z + 0.018, { uv: 0.1, tint: 0x6a6a64 });
      // the swing bolt, knocked back flat along the plate's side, its wing nut
      b.cyl('metal', 0.008, [x, T * 0.6, z + s * 0.012], [x + 0.11, T * 0.6, z + s * 0.03], { seg: 6, tint: 0x8a8a84 });
      b.box('metal', x + 0.1, T * 0.6 - 0.006, z + s * 0.012, x + 0.12, T * 0.6 + 0.006, z + s * 0.055, { uv: 0.1, tint: 0x8a8a84 });
    }
    // the torn hinge knuckles on the far edge, one with its pin sheared
    for (const z of [-S * 0.3, S * 0.3]) {
      b.cyl('metal', 0.022, [0.012, T + 0.01, z - 0.06], [0.012, T + 0.01, z + 0.06], { seg: 8, tint: 0x5a5a54 });
      b.box('metal', -0.05, T, z - 0.055, 0.005, T + 0.018, z + 0.055, { uv: 0.1, tint: 0x5a5a54 });
    }
    b.cyl('metal', 0.007, [0.012, T + 0.01, -S * 0.3 - 0.075], [0.012, T + 0.01, -S * 0.3 - 0.06], { seg: 6, tint: 0xb0b0a8 });
    // rust and grime: darker toward the edges and on the underside
    b.shade((x, y, z) => {
      const e = Math.min(x + S, -x, S / 2 - Math.abs(z));
      return (y < 0.002 ? 0.6 : 1) * (0.72 + 0.28 * Math.min(1, Math.max(0, e) / 0.08));
    });
    this.meshes = b.build((k) => (k === 'glass' ? mats.glass : mats.set[k]), this.pivot, 'hatch');
    for (const m of this.meshes) {
      m.castShadow = m.material !== mats.glass;
      m.receiveShadow = true;
    }

    this.anchor = new THREE.Object3D();
    this.anchor.name = 'anchor:hatchEdge';
    // on the starboard half of the near edge (the operator's body is in front of the port half)
    this.anchor.position.set(-S, T + 0.012, ANCHOR_Z);
    this.pivot.add(this.anchor);

    // flat on the floor it is walked on and stood on: no collider
    this.collider = [];
    this.landed = { x: REST.mid.x, z: REST.mid.z };
    this._from = { pos: new THREE.Vector3(), q: new THREE.Quaternion() };
    this._A = { pos: new THREE.Vector3(HATCH.pivot.x, HATCH.pivot.y, HATCH.pivot.z), q: new THREE.Quaternion() };
    this._A.q.setFromEuler(_e.set(0, 0, -80 * DEG));
    this._C = new THREE.Vector3(1.62, 1.12, 0.6);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.1, 0.3], color: 0x9a9488, colorEnd: 0x6a665e, alpha: 0.35, fadeIn: 0.1, fadeOut: 0.6, gravity: -0.2, drag: 1.6, rotation: 0, spin: 0 };
    this._pose();
  }

  /** The angle (radians) the near edge is raised for lift k. */
  _angle(k) {
    return (HATCH.restDeg + (HATCH.liftDeg - HATCH.restDeg) * k) * DEG;
  }

  _pose() {
    this.pivot.position.set(HATCH.pivot.x, HATCH.pivot.y, HATCH.pivot.z);
    this.pivot.rotation.set(0, 0, -this._angle(this.lift));
  }

  setLift(k) {
    if (!finite(k) || this._go || this.off) return;
    this.lift = clamp(k);
    this._pose();
  }

  throwOff() {
    if (this._go) return Math.max(0, STILL - this._go.t);
    if (this.off) return 0;
    this._go = { t: 0, landed: false };
    this.throwing = true;
    this._from.pos.copy(this.pivot.position);
    this._from.q.copy(this.pivot.quaternion);
    return STILL;
  }

  /** Flat on the floor: dust and grit squeezed out from under it all round, the papers blown about. */
  _clang() {
    const r = this._rng;
    const e = this._em;
    for (let i = 0; i < 30; i++) {
      const a = r.range(0, Math.PI * 2);
      e.position[0] = REST.mid.x + Math.cos(a) * 0.45;
      e.position[1] = 0.04;
      e.position[2] = REST.mid.z + Math.sin(a) * 0.45;
      e.velocity[0] = Math.cos(a) * r.range(0.3, 0.9);
      e.velocity[1] = r.range(0.05, 0.4);
      e.velocity[2] = Math.sin(a) * r.range(0.3, 0.9);
      e.life = r.range(1.2, 2.4);
      e.size[0] = r.range(0.08, 0.15);
      e.size[1] = r.range(0.35, 0.6);
      e.rotation = r.range(0, 6.28);
      this.fx.smoke.emit(e);
    }
    if (this.onLand) this.onLand(REST.mid.x, 0.05, REST.mid.z);
  }

  update(dt) {
    if (!(dt > 0) || !this._go) return;
    const g = this._go;
    g.t += Math.min(dt, 0.1);
    const t = g.t;
    const P = this.pivot;
    if (t < HEAVE) {
      // heaved on up about its far edge, which stays on the desk
      const k = smoothstep(0, 1, t / HEAVE);
      P.position.lerpVectors(this._from.pos, this._A.pos, k);
      P.quaternion.slerpQuaternions(this._from.q, this._A.q, k);
    } else if (t < LAND) {
      // over it goes: off the end of the desk to starboard, turning as it falls (gravity: slow, then fast)
      const s = (t - HEAVE) / (LAND - HEAVE);
      const k = s * s * (1.35 - 0.35 * s);
      const a = this._A.pos;
      const c = this._C;
      const b = REST.pos;
      const u = 1 - k;
      P.position.set(u * u * a.x + 2 * u * k * c.x + k * k * b.x, u * u * a.y + 2 * u * k * c.y + k * k * b.y, u * u * a.z + 2 * u * k * c.z + k * k * b.z);
      P.quaternion.slerpQuaternions(this._A.q, REST.edgeQ, smoothstep(0, 1, Math.min(1, s * 1.15)));
    } else if (t < FLAT) {
      // down on its edge: it falls flat about it, faster and faster
      if (!g.landed) {
        g.landed = true;
        this.off = true;
      }
      const s = (t - LAND) / (FLAT - LAND);
      P.position.copy(REST.pos);
      _qa.setFromAxisAngle(REST.az, -38 * DEG * (1 - s * s));
      P.quaternion.copy(_qa).multiply(REST.q);
    } else {
      if (!g.flat) {
        g.flat = true;
        this._clang();
      }
      // it rocks and rings on the floor, and lies still
      const s = t - FLAT;
      const wob = -Math.abs(Math.exp(-s * 12) * Math.sin(s * 42)) * 0.035;
      P.position.copy(REST.pos);
      _qa.setFromAxisAngle(REST.az, wob);
      P.quaternion.copy(_qa).multiply(REST.q);
      if (t >= STILL) {
        P.position.copy(REST.pos);
        P.quaternion.copy(REST.q);
        this._go = null;
        this.throwing = false;
      }
    }
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this.group.removeFromParent();
  }
}

export { REST as HATCH_REST };
