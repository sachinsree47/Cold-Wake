// Skeleton description and the pose maths shared by the body builder and the animation clips.
//
// RIG SPACE: the figure at reference height (1.78 m) standing on y = 0, facing +Z, left hand toward +X.
// In the bind pose every joint has identity rotation and every limb hangs straight down (-Y).
// A Humanoid scales rig space uniformly to its real height, so clips convert world measures with ctx.u.
//
// A Pose is the hips position plus one local quaternion per joint. Clips fill a Pose through the
// semantic setters below (angles in DEGREES) and the two-bone IK helpers; the animator blends Poses.
// foot() / hand() also record their goal; mix() keeps a goal only when both poses pin that limb, and
// solveGoals() re-runs the IK after a blend so planted feet and gripping hands do not slide.
// A Pose also carries three things that are not joints and blend like everything else: `eyes` (0 open .. 1
// closed), `mouth` (0 closed, 1 open in a gasp, 2 shouting) and the hands' grip (see grip()).

import * as THREE from 'three';

export const JOINTS = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'clavL', 'armL', 'foreL', 'handL',
  'clavR', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL',
  'thighR', 'shinR', 'footR',
];
/** Joint name -> index. */
export const J = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 0, 16, 17];

// CHAINS[j] = joint indices from the root down to j
const CHAINS = PARENT.map((_, j) => {
  const chain = [];
  for (let k = j; k >= 0; k = PARENT[k]) chain.unshift(k);
  return chain;
});

const D = Math.PI / 180;

/**
 * The child's skeleton ('c', Tom, nine years old), in the same rig units as the adults' (the figure is scaled by
 * height / CHILD_RIG.top, not by height / 1.78). Against the adult man's: shorter legs (leg = 0.81 instead of 0.85,
 * so the hip joint sits at just under half the height), a shorter neck, narrow shoulders and a woman's arm lengths.
 * `head` is the scale of his head on its joint (Humanoid applies it): only a little larger than an adult's in
 * proportion, and a touch wider than it is long (a soft, round child's face). `top` is the crown of the head in rig
 * units in the rest pose (measured on the built figure).
 */
export const CHILD_RIG = { leg: 0.405, neck: 0.222, headOff: 0.098, shoulderX: 0.142, hipX: 0.082, head: [1.29, 1.27, 1.25], top: 1.74, height: 1.32 };

/**
 * Rest skeleton for a man or a woman at the reference height, or a child ('c').
 * kind: false / 'm' = the man's, true / 'f' = the woman's, 'c' = the child's (see CHILD_RIG).
 * @returns {{ key: 'm' | 'f' | 'c', female: boolean, child: boolean, offsets: THREE.Vector3[], len: number[],
 *             hipsY: number, ankleY: number, hipX: number, shoulderX: number, shoulderY: number, legLen: number,
 *             armLen: number, top: number }}
 */
export function makeRig(kind = false) {
  const key = kind === 'c' ? 'c' : kind === true || kind === 'f' ? 'f' : 'm';
  const child = key === 'c';
  const female = key === 'f';
  const C = CHILD_RIG;
  const shoulderX = child ? C.shoulderX : female ? 0.158 : 0.186;
  const hipX = child ? C.hipX : female ? 0.09 : 0.092;
  const upper = female || child ? 0.285 : 0.3;
  const fore = female || child ? 0.25 : 0.265;
  const leg = child ? C.leg : 0.425;
  const hipsY = 0.075 + 2 * leg + 0.06;
  const neck = child ? C.neck : 0.235;
  const headOff = child ? C.headOff : 0.12;
  const raw = [
    [0, hipsY, 0], // hips (rest position in rig space)
    [0, 0.12, 0], // spine
    [0, 0.165, -0.005], // chest
    [0, neck, -0.012], // neck
    [0, headOff, 0.017], // head
    [0.035, neck - 0.04, 0.012], // clavL
    [shoulderX - 0.035, -0.012, -0.022], // armL
    [0, -upper, 0], // foreL
    [0, -fore, 0], // handL
    [-0.035, neck - 0.04, 0.012],
    [-(shoulderX - 0.035), -0.012, -0.022],
    [0, -upper, 0],
    [0, -fore, 0],
    [hipX, -0.06, 0], // thighL
    [0, -leg, 0], // shinL
    [0, -leg, 0], // footL
    [-hipX, -0.06, 0],
    [0, -leg, 0],
    [0, -leg, 0],
  ];
  const offsets = raw.map((o) => new THREE.Vector3(o[0], o[1], o[2]));
  // len[j] = length of the bone that starts at joint j (only meaningful for arm / fore / thigh / shin)
  const len = offsets.map((_, j) => {
    const child = PARENT.indexOf(j, j + 1);
    return child > 0 ? offsets[child].length() : 0;
  });
  return {
    key,
    female,
    child,
    offsets,
    len,
    hipsY,
    ankleY: 0.075,
    hipX,
    shoulderX,
    shoulderY: hipsY + 0.12 + 0.165 + neck - 0.04 - 0.012,
    legLen: 2 * leg,
    armLen: upper + fore,
    top: child ? C.top : 1.78,
  };
}

const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _wq = new THREE.Quaternion();
const _wp = new THREE.Vector3();
const _pq = new THREE.Quaternion();
const _pp = new THREE.Vector3();
const _qU = new THREE.Quaternion();
const _qL = new THREE.Quaternion();
const _qT = new THREE.Quaternion();
const _root = new THREE.Vector3();
const _n = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _h = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

function copyGoal(a, b) {
  a.on = b.on;
  a.v.set(b.v);
}

function mixGoal(a, b, w) {
  if (!a.on || !b.on) {
    a.on = false;
    return;
  }
  for (let k = 0; k < 8; k++) a.v[k] += (b.v[k] - a.v[k]) * w;
}

function setGoal(g, x, y, z, a, b, pole) {
  g.on = true;
  g.v[0] = x;
  g.v[1] = y;
  g.v[2] = z;
  g.v[3] = a;
  g.v[4] = b;
  g.v[5] = pole[0];
  g.v[6] = pole[1];
  g.v[7] = pole[2];
}

function basisQuat(xAxis, down, out) {
  _y.copy(down).negate();
  _z.crossVectors(xAxis, _y);
  return out.setFromRotationMatrix(_m.makeBasis(xAxis, _y, _z));
}

/**
 * An IK goal recorded by Pose.foot() / Pose.hand(): [x, y, z, a, b, px, py, pz] where (a, b) are the foot's
 * pitch / yaw (unused for hands) and p is the pole. `on` is false when the limb was posed by FK.
 */
class IKGoal {
  constructor() {
    this.on = false;
    this.v = new Float32Array(8);
  }
}

/** Grip of a hand nobody posed: the loose curl of a hanging hand. */
export const GRIP_RELAXED = 0.3;

export class Pose {
  constructor(rig) {
    this.rig = rig;
    this.pos = new THREE.Vector3();
    this.q = JOINTS.map(() => new THREE.Quaternion());
    /** 0 = eyes open, 1 = closed (clip-driven; blended like everything else) */
    this.eyes = 0;
    /** 0 = mouth closed, 1 = open (gasp), 2 = shout (clip-driven; blended like everything else) */
    this.mouth = 0;
    /** [left grip, right grip, left index finger, right index finger], each 0 (open) .. 1 (closed); see grip() */
    this.grips = new Float32Array(4);
    /** IK goals, index 0 = left, 1 = right. Blends between two poses that both pin a limb keep it pinned. */
    this.feet = [new IKGoal(), new IKGoal()];
    this.hands = [new IKGoal(), new IKGoal()];
    this.reset();
  }

  reset() {
    this.pos.set(0, this.rig.hipsY, 0);
    for (const q of this.q) q.identity();
    this.eyes = 0;
    this.mouth = 0;
    this.grips.fill(GRIP_RELAXED);
    for (const g of [...this.feet, ...this.hands]) g.on = false;
    return this;
  }

  copy(o) {
    this.pos.copy(o.pos);
    for (let i = 0; i < this.q.length; i++) this.q[i].copy(o.q[i]);
    this.eyes = o.eyes;
    this.mouth = o.mouth;
    this.grips.set(o.grips);
    for (let i = 0; i < 2; i++) {
      copyGoal(this.feet[i], o.feet[i]);
      copyGoal(this.hands[i], o.hands[i]);
    }
    return this;
  }

  /** Blend this pose toward `o` by weight w (0 = unchanged, 1 = o). */
  mix(o, w) {
    if (w <= 0) return this;
    if (w >= 1) return this.copy(o);
    this.pos.lerp(o.pos, w);
    for (let i = 0; i < this.q.length; i++) this.q[i].slerp(o.q[i], w);
    this.eyes += (o.eyes - this.eyes) * w;
    this.mouth += (o.mouth - this.mouth) * w;
    for (let i = 0; i < 4; i++) this.grips[i] += (o.grips[i] - this.grips[i]) * w;
    for (let i = 0; i < 2; i++) {
      mixGoal(this.feet[i], o.feet[i], w);
      mixGoal(this.hands[i], o.hands[i], w);
    }
    return this;
  }

  /**
   * How far a hand is closed: 0 = flat open hand, about 0.3 = hanging relaxed (the default), 0.6 - 0.8 = closed
   * round a handle, rope or rung, 1 = fist. s = +1 left, -1 right, 0 both. `index` (default: the same) curls the
   * index finger on its own, so grip(s, 0.9, 0) is a pointing hand.
   */
  grip(s, amount, index = amount) {
    if (s >= 0) {
      this.grips[0] = amount;
      this.grips[2] = index;
    }
    if (s <= 0) {
      this.grips[1] = amount;
      this.grips[3] = index;
    }
    return this;
  }

  /** Re-run IK for every pinned limb (call after mix() so blended feet / hands stay on their goals). */
  solveGoals() {
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const f = this.feet[i];
      if (f.on) {
        const v = f.v;
        this.foot(s, v[0], v[1], v[2], v[3], v[4], [v[5], v[6], v[7]]);
      }
      const h = this.hands[i];
      if (h.on) {
        const a = s > 0 ? J.handL : J.handR;
        _qT.copy(this.q[a]);
        const v = h.v;
        this.hand(s, v[0], v[1], v[2], [v[5], v[6], v[7]]);
        this.q[a].copy(_qT);
      }
    }
    return this;
  }

  // ------------------------------------------------------------------------------------ forward kinematics

  /** Rig-space transform of joint j for the pose as it stands. Either output may be null. */
  world(j, outPos, outQuat) {
    const chain = CHAINS[j];
    const off = this.rig.offsets;
    _wq.copy(this.q[0]);
    _wp.copy(this.pos);
    for (let i = 1; i < chain.length; i++) {
      const k = chain[i];
      _wp.add(_v.copy(off[k]).applyQuaternion(_wq));
      _wq.multiply(this.q[k]);
    }
    if (outPos) outPos.copy(_wp);
    if (outQuat) outQuat.copy(_wq);
    return outPos;
  }

  /** Rig-space position of the point (x, y, z) given in joint j's local frame. */
  point(j, x, y, z, out) {
    this.world(j, _pp, _pq);
    return out.set(x, y, z).applyQuaternion(_pq).add(_pp);
  }

  // ------------------------------------------------------------------------------------------ FK setters
  // Sign conventions (figure facing +Z): pitch + = forward / down, yaw + = toward the figure's left (+X),
  // roll + = tilting toward the figure's right (-X).

  set(j, x, y, z, order = 'YXZ') {
    this.q[j].setFromEuler(_e.set(x * D, y * D, z * D, order));
    return this;
  }

  hips(x, y, z) {
    this.pos.set(x, y, z);
    return this;
  }

  pelvis(pitch, yaw = 0, roll = 0) {
    return this.set(J.hips, pitch, yaw, roll);
  }

  /** Bend the trunk; `share` is the part taken by the lower (lumbar) joint. */
  spine(pitch, yaw = 0, roll = 0, share = 0.5) {
    this.set(J.spine, pitch * share, yaw * share, roll * share);
    return this.set(J.chest, pitch * (1 - share), yaw * (1 - share), roll * (1 - share));
  }

  /** Head direction relative to the chest, split between neck and head. */
  look(pitch, yaw = 0, roll = 0) {
    this.set(J.neck, pitch * 0.4, yaw * 0.4, roll * 0.4);
    return this.set(J.head, pitch * 0.6, yaw * 0.6, roll * 0.6);
  }

  /** Shoulder girdle: up = shrug, fwd = hunch forward. s = +1 left, -1 right. */
  clav(s, up, fwd = 0) {
    return this.set(s > 0 ? J.clavL : J.clavR, 0, -s * fwd, s * up, 'XYZ');
  }

  /**
   * FK arm. flex + = forward, abd + = away from the body, twist + = rotated inward,
   * elbow + = bent, fore + = forearm pronated.
   */
  arm(s, flex, abd = 0, twist = 0, elbow = 0, fore = 0) {
    const a = s > 0 ? J.armL : J.armR;
    this.hands[s > 0 ? 0 : 1].on = false;
    this.set(a, -flex, -s * twist, s * abd, 'XZY');
    this.set(a + 1, -elbow, -s * fore, 0, 'XZY');
    this.q[a + 2].identity();
    return this;
  }

  /** Wrist relative to the forearm: flex + = toward the palm, dev + = toward the thumb, twist + = pronation. */
  wrist(s, flex, dev = 0, twist = 0) {
    return this.set(s > 0 ? J.handL : J.handR, -dev, -s * twist, -s * flex, 'YXZ');
  }

  /** FK leg. flex + = thigh forward, abd + = outward, twist + = toes out, knee + = bent, ankle + = toes down. */
  leg(s, flex, abd = 0, twist = 0, knee = 0, ankle = 0) {
    const t = s > 0 ? J.thighL : J.thighR;
    this.feet[s > 0 ? 0 : 1].on = false;
    this.set(t, -flex, s * twist, s * abd, 'XZY');
    this.set(t + 1, knee, 0, 0);
    return this.set(t + 2, ankle, 0, 0);
  }

  // ------------------------------------------------------------------------------------------------- IK

  /**
   * Analytic two-bone IK from joint a (thigh / upper arm) so that its grandchild lands on the target.
   * The pole is the rig-space direction the knee / elbow points to. sign: +1 legs, -1 arms (hinge direction).
   * Leaves the lower bone's rig-space orientation in _qL.
   */
  _ik(a, tx, ty, tz, px, py, pz, sign) {
    const rig = this.rig;
    this.world(PARENT[a], _pp, _pq);
    _root.copy(rig.offsets[a]).applyQuaternion(_pq).add(_pp);
    const l1 = rig.len[a];
    const l2 = rig.len[a + 1];
    _n.set(tx, ty, tz).sub(_root);
    let d = _n.length();
    if (d < 1e-5) _n.set(0, -1, 0);
    else _n.divideScalar(d);
    d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.03), (l1 + l2) * 0.9995);
    _pole.set(px, py, pz).addScaledVector(_n, -(px * _n.x + py * _n.y + pz * _n.z));
    if (_pole.lengthSq() < 1e-8) {
      _pole.set(0, 0, sign).addScaledVector(_n, -sign * _n.z);
      if (_pole.lengthSq() < 1e-8) _pole.set(1, 0, 0);
    }
    _pole.normalize();
    const cosA = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const sinA = Math.sqrt(1 - cosA * cosA);
    _u.copy(_n).multiplyScalar(cosA).addScaledVector(_pole, sinA);
    _v.copy(_n).multiplyScalar(d).addScaledVector(_u, -l1).normalize();
    _h.crossVectors(_pole, _n).multiplyScalar(sign);
    basisQuat(_h, _u, _qU);
    basisQuat(_h, _v, _qL);
    this.q[a].copy(_pq).invert().multiply(_qU);
    this.q[a + 1].copy(_qU).invert().multiply(_qL);
  }

  /**
   * IK leg: ankle joint to the rig-space point. The foot is then oriented in rig space: yaw (toes toward +X),
   * pitch (+ = toes down). `pole` = knee direction [x, y, z]; default: where the toes point.
   */
  foot(s, x, y, z, pitch = 0, yaw = 0, pole = null) {
    const t = s > 0 ? J.thighL : J.thighR;
    const P = pole || [Math.sin(yaw * D), 0, Math.cos(yaw * D)];
    setGoal(this.feet[s > 0 ? 0 : 1], x, y, z, pitch, yaw, P);
    this._ik(t, x, y, z, P[0], P[1], P[2], 1);
    this.q[t + 2].copy(_qL).invert().multiply(_qT.setFromEuler(_e.set(pitch * D, yaw * D, 0, 'YXZ')));
    return this;
  }

  /** After foot(): replace the foot's rig-space orientation by one relative to the shin (+ = toes down). */
  ankle(s, pitch) {
    return this.set((s > 0 ? J.thighL : J.thighR) + 2, pitch, 0, 0);
  }

  /**
   * IK arm: wrist joint to the rig-space point. `pole` = direction the elbow points [x, y, z]
   * (default: down, back and slightly out). The hand continues the forearm until wrist() / palm() is called.
   */
  hand(s, x, y, z, pole = null) {
    const a = s > 0 ? J.armL : J.armR;
    const P = pole || [s * 0.35, -0.6, -0.75];
    setGoal(this.hands[s > 0 ? 0 : 1], x, y, z, 0, 0, P);
    this._ik(a, x, y, z, P[0], P[1], P[2], -1);
    this.q[a + 2].identity();
    return this;
  }

  /** After hand(): orient the hand in rig space - fingers along f, palm facing n. */
  palm(s, fx, fy, fz, nx, ny, nz) {
    const a = s > 0 ? J.armL : J.armR;
    this.world(a + 1, null, _pq);
    _y.set(-fx, -fy, -fz).normalize();
    _x.set(-s * nx, -s * ny, -s * nz);
    _x.addScaledVector(_y, -_x.dot(_y)).normalize();
    _z.crossVectors(_x, _y);
    _qT.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    this.q[a + 2].copy(_pq).invert().multiply(_qT);
    return this;
  }
}
