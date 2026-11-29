// Hands: a palm, four fingers that curl at their own knuckles, and a separate thumb that closes across them.
//
// Both hands of a figure are ONE smoothly skinned mesh (one draw call). Its bones are small Object3Ds hanging under
// the two hand joints of the rig: per finger a chain of 3 (hero) or 2 (crowd) hinges, per thumb a chain of 2. The
// geometry is authored in RIG SPACE in the bind pose, so it is shared between all figures on the same rig.
// A hand is driven by one number, the grip (0 = flat open hand .. 1 = fist), plus an optional separate value for
// the index finger (pointing). Clips set them through Pose.grip(); Humanoid applies them with applyGrip().
//
// Hand joint frame (bind pose, arm hanging): fingers along -Y, palm facing the body (-X for the left hand), thumb
// toward +Z. The right hand is the mirror image in X.

import * as THREE from 'three';
import { hexCss } from '../core/textures.js';
import { clamp } from '../core/mathx.js';
import { J, PARENT } from './rig.js';
import { TAU, DEG, grid, loft, merge } from './geo.js';
import { tileGrain } from './head.js';

// man's hand, metres; [z across the palm, y of the knuckle, length, half-width, spread (degrees toward the thumb)]
const FINGERS = [
  [0.0295, -0.1, 0.074, 0.009, 3.5],
  [0.01, -0.104, 0.082, 0.0092, 0.5],
  [-0.0095, -0.101, 0.076, 0.0088, -2.5],
  [-0.028, -0.094, 0.06, 0.0078, -6],
];
const PALM = [
  [0.022, 0.006, 0.008, 0, 0],
  [0.014, 0.014, 0.02, 0, 0],
  [0.0, 0.0175, 0.026, 0, 0],
  [-0.022, 0.0175, 0.0345, -0.002, 0.002],
  [-0.052, 0.0155, 0.041, -0.003, 0.002],
  [-0.082, 0.0135, 0.043, -0.002, 0.0],
  [-0.1, 0.0115, 0.042, 0, -0.001],
  [-0.109, 0.006, 0.039, 0, -0.001],
];
const PALM_V = [0.022, -0.109];
const THUMB_BASE = [-0.008, -0.03, 0.027];
const THUMB_DIR = new THREE.Vector3(-0.22, -0.66, 0.72).normalize();
const THUMB_LEN = [0.048, 0.031];
// closed fist: the thumb's two bones lie across the middle phalanges of the first two fingers
const THUMB_CLOSED = [new THREE.Vector3(-0.52, -0.8, -0.12).normalize(), new THREE.Vector3(-0.62, -0.55, -0.56).normalize()];

// finger rings: [t along the finger, radius scale, bone a, weight a, bone b]; bones 0 = hand, 1.. = phalanges
const RINGS3 = [[-0.14, 0.95, 0, 1, 0], [0, 1.06, 0, 0.5, 1], [0.24, 0.96, 1, 1, 1], [0.45, 1.0, 1, 0.5, 2], [0.61, 0.9, 2, 1, 2], [0.75, 0.92, 2, 0.5, 3], [0.93, 0.8, 3, 1, 3], [1, 0, 3, 1, 3]];
const RINGS2 = [[-0.14, 0.95, 0, 1, 0], [0.02, 1.03, 0, 0.5, 1], [0.45, 0.97, 1, 0.5, 2], [0.9, 0.82, 2, 1, 2], [1, 0, 2, 1, 2]];
const JOINT_T = [0, 0.45, 0.75];
// thumb rings: [metres along the thumb, radius, bone a, weight a, bone b]; bones 0 = hand, 1, 2
const THUMB3 = [[-0.018, 0.0105, 0, 1, 0], [0, 0.0116, 0, 0.5, 1], [0.024, 0.0106, 1, 1, 1], [0.048, 0.0106, 1, 0.5, 2], [0.064, 0.0096, 2, 1, 2], [0.076, 0.006, 2, 1, 2], [0.0795, 0, 2, 1, 2]];
const THUMB2 = [[-0.018, 0.0105, 0, 1, 0], [0.004, 0.0114, 0, 0.5, 1], [0.048, 0.0104, 1, 0.5, 2], [0.073, 0.007, 2, 1, 2], [0.0795, 0, 2, 1, 2]];

/** Bones per hand at a detail level: the hand joint, then per finger its phalanges, then the thumb's two. */
export const handBoneCount = (detail) => 1 + 4 * (detail > 1 ? 3 : 2) + 2;

/** Left hand in the hand joint's frame, with per-vertex skin data (bone indices local to the hand). */
function buildHand(detail, k, kw) {
  const hi = detail > 1;
  const ph = hi ? 3 : 2;
  const parts = [];
  const skin = (g, fn) => {
    const n = g.attributes.position.count;
    const idx = new Uint16Array(n * 4);
    const wgt = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const [a, w, b] = fn(i);
      idx[i * 4] = a;
      wgt[i * 4] = w;
      idx[i * 4 + 1] = b;
      wgt[i * 4 + 1] = 1 - w;
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wgt, 4));
    parts.push(g);
  };

  // palm (rigid on the hand joint); texture v 1 at the wrist .. 0.4 at the knuckles
  const palm = loft(
    PALM.filter((_, i) => hi || (i !== 1 && i !== 4)).map(([y, rx, rz, cx, cz]) => [y * k, rx * k, rz * kw, cx * k, cz * kw]),
    { sides: hi ? 10 : 6, sq: 2.5, v0: PALM_V[0] * k, v1: PALM_V[1] * k },
  );
  const puv = palm.attributes.uv;
  for (let i = 0; i < puv.count; i++) puv.setY(i, 1 - 0.6 * puv.getY(i));
  skin(palm, () => [0, 1, 0]);

  // fingers
  const sides = hi ? 6 : 4;
  const off = sides <= 5 ? 0.5 : 0;
  const rings = hi ? RINGS3 : RINGS2;
  FINGERS.forEach(([z, y, len, r, spread], f) => {
    const sp = spread * DEG;
    const dy = -Math.cos(sp);
    const dz = Math.sin(sp);
    const g = grid(
      rings.length,
      sides,
      (i, j, P, UV) => {
        const [t, rs] = rings[i];
        const a = ((j + off) / sides) * TAU;
        const d = t * len * k;
        const rr = r * rs * k;
        // the across-the-finger axis (dz, -dy) is perpendicular to its direction in the palm plane
        const w = -rr * 1.04 * Math.cos(a);
        P[0] = -rr * 0.9 * Math.sin(a);
        P[1] = y * k + dy * d + dz * w;
        P[2] = z * kw + dz * d - dy * w;
        UV[0] = j / sides;
        UV[1] = 0.36 * (1 - clamp(t));
      },
      { poles: [rings.length - 1] },
    );
    const base = 1 + f * ph;
    skin(g, (i) => {
      const [, , a, w, b] = rings[Math.floor(i / (sides + 1))];
      return [a ? base + a - 1 : 0, w, b ? base + b - 1 : 0];
    });
  });

  // thumb
  const tr = hi ? THUMB3 : THUMB2;
  // e1 points to the palm side, so texture u = 0.25 is the pad of the thumb and u = 0.75 its nail
  const e1 = new THREE.Vector3(-1, 0, 0).addScaledVector(THUMB_DIR, THUMB_DIR.x).normalize();
  const e2 = new THREE.Vector3().crossVectors(e1, THUMB_DIR);
  const tb = 1 + 4 * ph;
  const thumb = grid(
    tr.length,
    sides,
    (i, j, P, UV) => {
      const [d, r] = tr[i];
      const a = ((j + off) / sides) * TAU;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r;
      P[0] = (THUMB_BASE[0] + THUMB_DIR.x * d + e1.x * sa + e2.x * ca) * k;
      P[1] = (THUMB_BASE[1] + THUMB_DIR.y * d + e1.y * sa + e2.y * ca) * k;
      P[2] = (THUMB_BASE[2] + THUMB_DIR.z * d + e1.z * sa + e2.z * ca) * kw;
      UV[0] = j / sides;
      UV[1] = 0.36 * (1 - clamp(d / 0.0795));
    },
    { poles: [tr.length - 1] },
  );
  skin(thumb, (i) => {
    const [, , a, w, b] = tr[Math.floor(i / (sides + 1))];
    return [a ? tb + a - 1 : 0, w, b ? tb + b - 1 : 0];
  });
  return merge(parts);
}

/** Bind position (rig space) of a joint: the sum of the rest offsets down its chain. */
function bindPosition(rig, j, out) {
  out.set(0, 0, 0);
  for (let k = j; k >= 0; k = PARENT[k]) {
    if (k === 0) out.y += rig.hipsY;
    else out.add(rig.offsets[k]);
  }
  return out;
}

/**
 * Geometry of both hands in rig space (bind pose). Skin indices address the skeleton made by makeHandBones():
 * [left hand joint, left finger bones.., left thumb bones, right hand joint, ...].
 * scale: hand length factor, slim: extra factor on the width (women's hands are narrower).
 */
export function buildHandsGeometry(rig, detail, scale = 1, slim = 1) {
  const n = handBoneCount(detail);
  const p = new THREE.Vector3();
  const out = [];
  for (const s of [1, -1]) {
    const g = buildHand(detail, scale, scale * slim);
    if (s < 0) {
      // mirror in X: positions and normals, winding, bone indices
      g.scale(-1, 1, 1);
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = t;
      }
      const si = g.attributes.skinIndex;
      for (let i = 0; i < si.count; i++) si.setXYZW(i, si.getX(i) + n, si.getY(i) + n, 0, 0);
    }
    bindPosition(rig, s > 0 ? J.handL : J.handR, p);
    g.translate(p.x, p.y, p.z);
    out.push(g);
  }
  const g = merge(out);
  g.computeBoundingSphere();
  return g;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

/**
 * The finger and thumb bones of one figure, parented under its two hand joints.
 * @returns {{ bones: THREE.Object3D[], hands: object[] }} bones: skeleton order; hands[0] = left, [1] = right
 */
export function makeHandBones(joints, detail, scale = 1, slim = 1) {
  const ph = detail > 1 ? 3 : 2;
  const bones = [];
  const hands = [];
  const k = scale;
  const kw = scale * slim;
  for (const s of [1, -1]) {
    const root = joints[s > 0 ? J.handL : J.handR];
    bones.push(root);
    const hand = { s, ph, fingers: [], axes: [], thumb: [], thumbQ: [], shown: [-1, -1] };
    FINGERS.forEach(([z, y, len, , spread], f) => {
      const sp = spread * DEG;
      const dir = new THREE.Vector3(0, -Math.cos(sp), Math.sin(sp));
      const chain = [];
      let parent = root;
      for (let i = 0; i < ph; i++) {
        const b = new THREE.Object3D();
        b.name = `finger${s > 0 ? 'L' : 'R'}${f}${i}`;
        if (i === 0) b.position.set(0, y * k, z * kw);
        else b.position.copy(dir).multiplyScalar((JOINT_T[i] - JOINT_T[i - 1]) * len * k);
        parent.add(b);
        parent = b;
        chain.push(b);
        bones.push(b);
      }
      hand.fingers.push(chain);
      // hinge axis: curls the finger toward the palm (left: -X). Mirrored for the right hand.
      hand.axes.push(new THREE.Vector3(0, -Math.sin(sp), -Math.cos(sp)).multiplyScalar(s));
    });
    const d0 = new THREE.Vector3(THUMB_DIR.x * s * k, THUMB_DIR.y * k, THUMB_DIR.z * kw);
    const t1 = new THREE.Object3D();
    t1.name = `thumb${s > 0 ? 'L' : 'R'}0`;
    t1.position.set(THUMB_BASE[0] * s * k, THUMB_BASE[1] * k, THUMB_BASE[2] * kw);
    root.add(t1);
    const t2 = new THREE.Object3D();
    t2.name = `thumb${s > 0 ? 'L' : 'R'}1`;
    t2.position.copy(d0).multiplyScalar(THUMB_LEN[0]);
    t1.add(t2);
    bones.push(t1, t2);
    hand.thumb.push(t1, t2);
    // closed-fist rotations of the two thumb bones
    const u0 = d0.clone().normalize();
    const c1 = THUMB_CLOSED[0].clone();
    const c2 = THUMB_CLOSED[1].clone();
    c1.x *= s;
    c2.x *= s;
    const q1 = new THREE.Quaternion().setFromUnitVectors(u0, c1);
    const q2 = new THREE.Quaternion().setFromUnitVectors(u0, _v.copy(c2).applyQuaternion(_q.copy(q1).invert()).normalize());
    hand.thumbQ.push(q1, q2);
    hands.push(hand);
  }
  return { bones, hands };
}

const MCP = 82 * DEG;
const PIP = 102 * DEG;
const DIP = 66 * DEG;
const _id = new THREE.Quaternion();

/**
 * Pose one hand's fingers. grip 0 = open .. 1 = fist; index (optional) curls the index finger on its own.
 * Cheap to call every frame: nothing is recomputed while the values stay the same.
 */
export function applyGrip(hand, grip, index = grip) {
  const g = clamp(grip);
  const gi = clamp(index);
  if (Math.abs(hand.shown[0] - g) < 0.002 && Math.abs(hand.shown[1] - gi) < 0.002) return;
  hand.shown[0] = g;
  hand.shown[1] = gi;
  for (let f = 0; f < 4; f++) {
    // the outer fingers lead a relaxed curl; all meet in the fist
    const c = f === 0 ? gi : clamp(g * (1 + 0.16 * f * (1 - g)));
    const chain = hand.fingers[f];
    const ax = hand.axes[f];
    chain[0].quaternion.setFromAxisAngle(ax, MCP * c * (1 + 0.05 * f));
    if (hand.ph === 3) {
      chain[1].quaternion.setFromAxisAngle(ax, PIP * c);
      chain[2].quaternion.setFromAxisAngle(ax, DIP * c);
    } else {
      chain[1].quaternion.setFromAxisAngle(ax, (PIP + DIP * 0.45) * c);
    }
  }
  // the thumb swings across the palm a little ahead of the fingers, its tip folding in last
  const t = clamp(Math.max(g, gi * 0.5));
  hand.thumb[0].quaternion.copy(_id).slerp(hand.thumbQ[0], Math.min(1, t * 1.15));
  hand.thumb[1].quaternion.copy(_id).slerp(hand.thumbQ[1], t * t * 0.5 + t * 0.5);
}

/** Skin texture for both hands: v 0.4 .. 1 the palm loft (wrist at the top), v 0 .. 0.36 one finger (tip at 0). */
export function paintHand(o) {
  return (ctx, W, H) => {
    const px = W / 128;
    ctx.fillStyle = hexCss(o.skin);
    ctx.fillRect(0, 0, W, H);
    const V = (v) => (1 - v) * H;
    const line = (pts, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(([u, v], i) => (i ? ctx.lineTo(u * W, V(v)) : ctx.moveTo(u * W, V(v))));
      ctx.stroke();
    };
    // u: 0.25 = palm side, 0.75 = back of the hand
    const pg = ctx.createLinearGradient(0, 0, W, 0);
    pg.addColorStop(0.0, 'rgba(120,60,50,0.14)');
    pg.addColorStop(0.25, 'rgba(255,214,200,0.2)');
    pg.addColorStop(0.5, 'rgba(120,60,50,0.14)');
    pg.addColorStop(0.75, 'rgba(120,60,50,0)');
    pg.addColorStop(1, 'rgba(120,60,50,0.14)');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, W, H);
    // palm creases
    line([[0.1, 0.62], [0.22, 0.6], [0.38, 0.66]], 'rgba(120,60,48,0.2)', 1.3 * px);
    line([[0.12, 0.7], [0.26, 0.72], [0.4, 0.82]], 'rgba(120,60,48,0.18)', 1.3 * px);
    line([[0.3, 0.6], [0.3, 0.74], [0.36, 0.9]], 'rgba(120,60,48,0.15)', 1.2 * px);
    // back of the hand: knuckles, tendons, a vein
    for (let i = 0; i < 4; i++) {
      const u = 0.6 + i * 0.1;
      const g = ctx.createRadialGradient(u * W, V(0.44), 0, u * W, V(0.44), 5 * px);
      g.addColorStop(0, 'rgba(120,58,46,0.4)');
      g.addColorStop(1, 'rgba(120,58,46,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      line([[u, 0.48], [0.68 + i * 0.045, 0.9]], 'rgba(255,232,216,0.14)', 2.2 * px);
    }
    line([[0.86, 0.55], [0.8, 0.7], [0.83, 0.92]], 'rgba(70,90,110,0.12)', 2 * px);
    // wrist crease
    line([[0, 0.93], [1, 0.93]], 'rgba(120,60,48,0.25)', 1.5 * px);
    // finger: creases at the joints, the nail
    for (const t of [0.45, 0.75]) {
      const v = 0.36 * (1 - t);
      line([[0.02, v], [0.48, v]], 'rgba(116,56,44,0.32)', 1.2 * px);
      for (const d of [-0.012, 0, 0.012]) line([[0.56, v + d], [0.94, v + d]], 'rgba(116,56,44,0.3)', 1.1 * px);
    }
    line([[0.02, 0.345], [0.48, 0.345]], 'rgba(116,56,44,0.45)', 1.6 * px);
    const nx = 0.61 * W;
    const nw = 0.28 * W;
    const ny = V(0.085);
    const nh = V(0.012) - V(0.085);
    ctx.fillStyle = 'rgba(226,176,160,0.9)';
    ctx.beginPath();
    ctx.moveTo(nx, ny + nh);
    ctx.lineTo(nx, ny + nh * 0.3);
    ctx.quadraticCurveTo(nx + nw / 2, ny - nh * 0.25, nx + nw, ny + nh * 0.3);
    ctx.lineTo(nx + nw, ny + nh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,56,46,0.5)';
    ctx.lineWidth = px;
    ctx.stroke();
    ctx.fillStyle = 'rgba(244,226,212,0.75)';
    ctx.fillRect(nx + px, ny + nh - 2 * px, nw - 2 * px, 2 * px);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(nx + nw * 0.3, ny + nh * 0.25, nw * 0.16, nh * 0.5);
    // fingertip warmth
    const tg = ctx.createLinearGradient(0, V(0.1), 0, H);
    tg.addColorStop(0, 'rgba(200,90,80,0)');
    tg.addColorStop(1, 'rgba(200,90,80,0.2)');
    ctx.fillStyle = tg;
    ctx.fillRect(0, V(0.1), W * 0.5, H - V(0.1));
    tileGrain(ctx, W, H, 81, 0.03);
  };
}
