// Procedural animation clips. Each clip is a pure function pose(p, t, c) that fills a Pose (see rig.js) for clip
// time t (seconds). Nothing here touches the scene graph; Humanoid evaluates, blends and applies the result.
//
// All positions are RIG SPACE (reference figure 1.78 m tall, standing on y = 0, facing +Z). World measures from
// config.js (door, mattress) are converted with c.u = rig units per world metre. Gaits are authored in rig space,
// so a figure's real ground speed for setSpeed(1) is GAIT[name].speed * height / 1.78 (exactly GAIT speed for the hero).
//
// c (per figure): { u, female, phase (0..1 variety offset), strollHands: 'behind' | 'front' | 'pockets' }
//
// Besides the joints a clip may set p.eyes (1 = closed), p.mouth (1 = open in a gasp, 2 = shouting) and the hands
// with p.grip(side, amount, index?) (0 = flat open hand, 0.3 = hanging relaxed, which is the default, 1 = fist).

import * as THREE from 'three';
import { J, makeRig, Pose, CHILD_RIG } from './rig.js';
import { PLAYER, SLEEP, DOOR_POSE, WARDROBE_POSE } from '../config.js';

const TAU = Math.PI * 2;
const D = Math.PI / 180;
/** Sole-to-ankle-joint height, heel and ball-of-foot distances from the ankle (rig units, match body.js). */
const A = 0.075;
const HB = 0.05;
const TF = 0.15;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (x) => {
  x = clamp01(x);
  return x * x * (3 - 2 * x);
};
/** Eased 0..1 ramp between times a and b. */
const win = (t, a, b) => ease((t - a) / (b - a));
const easeOut = (x) => 1 - (1 - clamp01(x)) ** 3;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _fa = { y: 0, z: 0, pitch: 0 };
const _fb = { y: 0, z: 0, pitch: 0 };
const _fc = { y: 0, z: 0, pitch: 0 };

// ------------------------------------------------------------------------------------------- gait tables
// speed / step are the game's numbers (PLAYER) for walk and run; stance travel follows from them so feet never skate.
// duty = stance share of the stride; center = where the stance window sits relative to the hips; strike / toeOff =
// foot pitch at heel strike and toe-off; lift = swing clearance; drop / bob = hip height loss and bounce.
export const GAIT = {
  walk: {
    speed: PLAYER.walkSpeed, step: PLAYER.stepLengthWalk, duty: 0.6, flat: 0.58, center: -0.07, width: 0.085, toeOut: 6,
    strike: 16, toeOff: 40, lift: 0.075, liftSkew: 0.75, swingPitch: -6, zLag: 1, tangent: 0.45,
    drop: 0.045, bob: 0.018, bobAt: 0.3, sway: 0.022, yaw: 6, roll: 3.5, pelvisPitch: 3, lean: 3, look: 2,
  },
  run: {
    speed: PLAYER.runSpeed, step: PLAYER.stepLengthRun, duty: 0.34, flat: 0.45, center: -0.12, width: 0.07, toeOut: 4,
    strike: 8, toeOff: 50, lift: 0.3, liftSkew: 0.55, swingPitch: 15, zLag: 1.5, tangent: 0.3,
    drop: 0.065, bob: 0.032, bobAt: 0.42, sway: 0.015, yaw: 9, roll: 4, pelvisPitch: 9, lean: 13, look: -6,
  },
  wade: {
    speed: 0.95, step: 0.5, duty: 0.62, flat: 0.6, center: -0.04, width: 0.11, toeOut: 9,
    strike: 4, toeOff: 24, lift: 0.2, liftSkew: 0.88, swingPitch: 14, zLag: 1.2, tangent: 0.25,
    drop: 0.068, bob: 0.024, bobAt: 0.31, sway: 0.034, yaw: 9, roll: 4.5, pelvisPitch: 6, lean: 9, look: -5,
  },
  stroll: {
    speed: 1.05, step: 0.58, duty: 0.63, flat: 0.6, center: -0.04, width: 0.08, toeOut: 8,
    strike: 13, toeOff: 30, lift: 0.05, liftSkew: 0.8, swingPitch: -5, zLag: 1, tangent: 0.4,
    drop: 0.03, bob: 0.012, bobAt: 0.315, sway: 0.02, yaw: 4, roll: 3, pelvisPitch: 1, lean: 1, look: 3,
  },
  // bent double under a layer of smoke: knees deep, the trunk nearly level, the head turned up to see ahead
  crouchWalk: {
    speed: 1.25, step: 0.44, duty: 0.64, flat: 0.62, center: 0.03, width: 0.125, toeOut: 11,
    strike: 5, toeOff: 24, lift: 0.07, liftSkew: 0.8, swingPitch: 6, zLag: 1, tangent: 0.35,
    drop: 0.34, bob: 0.012, bobAt: 0.3, sway: 0.03, yaw: 7, roll: 3, pelvisPitch: 24, lean: 40, look: -44,
  },
};
const strideTime = (G) => (2 * G.step) / G.speed;

/**
 * The walk in water. w = c.wade, 0 (dry) .. 1 (thigh-deep): the feet are pulled up clear of it and put down flat,
 * the stance widens, the trunk leans into it. Speed and step are untouched, so the timing of the stride is the same
 * and the gait thickens gradually as the water rises; the `wade` clip takes over from w = 1 without a jolt.
 */
const _gw = { ...GAIT.walk };
function walkIn(w) {
  const a = GAIT.walk;
  if (!(w > 0.001)) return a;
  _gw.lift = a.lift + 0.1 * w;
  _gw.liftSkew = a.liftSkew + 0.1 * w;
  _gw.swingPitch = a.swingPitch + 16 * w;
  _gw.strike = a.strike - 10 * w;
  _gw.toeOff = a.toeOff - 13 * w;
  _gw.width = a.width + 0.022 * w;
  _gw.toeOut = a.toeOut + 3 * w;
  _gw.drop = a.drop + 0.02 * w;
  _gw.bob = a.bob + 0.005 * w;
  _gw.sway = a.sway + 0.011 * w;
  _gw.yaw = a.yaw + 2.5 * w;
  _gw.roll = a.roll + 1 * w;
  _gw.pelvisPitch = a.pelvisPitch + 3 * w;
  _gw.lean = a.lean + 5.5 * w;
  _gw.look = a.look - 6 * w;
  return _gw;
}

// ---------------------------------------------------------------------------------------------- helpers

/** Ankle height / position when the foot rests on the ground: pitch <= 0 pivots on the heel, > 0 on the ball. */
function stanceAnkle(H, pitch, out) {
  const r = pitch * D;
  if (pitch <= 0) {
    out.y = A * Math.cos(r) - HB * Math.sin(r);
    out.z = H + A * Math.sin(r) + HB * Math.cos(r);
  } else {
    out.y = A * Math.cos(r) + TF * Math.sin(r);
    out.z = H + HB + TF + A * Math.sin(r) - TF * Math.cos(r);
  }
  out.pitch = pitch;
  return out;
}

/** One foot over the stride: f = 0 heel strike, f = duty toe-off. S = ankle travel during stance (rig units). */
function footCycle(f, G, S, out) {
  if (f < G.duty) {
    const q = f / G.duty;
    let pitch = 0;
    if (q < 0.14) pitch = -G.strike * (1 - ease(q / 0.14));
    else if (q > G.flat) pitch = G.toeOff * ((q - G.flat) / (1 - G.flat)) ** 1.6;
    return stanceAnkle(G.center + S * (0.5 - q) - HB, pitch, out);
  }
  const q = (f - G.duty) / (1 - G.duty);
  const a = stanceAnkle(G.center - S * 0.5 - HB, G.toeOff, _fa);
  const b = stanceAnkle(G.center + S * 0.5 - HB, -G.strike, _fb);
  // Hermite in z: leaves and lands with a little of the ground-relative velocity (no sudden stop at lift-off)
  const k = q ** G.zLag;
  const m = -S * ((1 - G.duty) / G.duty) * G.tangent;
  const k2 = k * k;
  const k3 = k2 * k;
  out.z = (2 * k3 - 3 * k2 + 1) * a.z + (k3 - 2 * k2 + k) * m + (-2 * k3 + 3 * k2) * b.z + (k3 - k2) * m;
  out.y = lerp(a.y, b.y, q) + G.lift * Math.sin(Math.PI * q ** G.liftSkew);
  out.pitch = q < 0.45 ? lerp(G.toeOff, G.swingPitch, ease(q / 0.45)) : lerp(G.swingPitch, -G.strike, ease((q - 0.45) / 0.55));
  return out;
}

function standFeet(p, spread = 1, zL = 0.015, zR = -0.01) {
  p.foot(1, 0.105 * spread, A, zL, 0, 9);
  p.foot(-1, -0.105 * spread, A, zR, 0, -9);
}

function hangArm(p, s, breath = 0, flex = 3, abd = 8) {
  p.arm(s, flex + breath * 0.6, abd, 8, 14 + breath);
  p.wrist(s, 8, 4, 0);
}

/** Rig-space position of the point (x, y, z) in joint j's frame, written to the shared scratch vector _v. */
function at(p, j, x, y, z) {
  p.point(j, x, y, z, _v);
  return _v;
}

// ----------------------------------------------------------------------------------------------- idle

function idle(p, t, c) {
  const ph = c.phase * TAU;
  const w = Math.sin((TAU * t) / 7.3 + ph);
  const b = Math.sin((TAU * t) / 4.1 + ph * 2);
  const yaw = 3 * Math.sin((TAU * t) / 11 + ph);
  p.hips(0.028 * w, p.rig.hipsY - 0.012 - 0.006 * Math.abs(w), 0.004 * b);
  p.pelvis(2, yaw, 2.6 * w);
  standFeet(p);
  // breathing: the chest lifts and the shoulders ride up with it, the head settles back a touch
  p.spine(1.5 + 1.3 * b, -yaw * 0.6, -2.8 * w, 0.35);
  p.clav(1, 1 + b * 1.8);
  p.clav(-1, 1 + b * 1.8);
  p.look(-2 - 0.7 * b + 2.5 * Math.sin((TAU * t) / 6.7 + ph), 9 * Math.sin((TAU * t) / 9.1 + ph * 3), -w);
  hangArm(p, 1, b);
  hangArm(p, -1, b);
  p.grip(0, 0.3 + 0.03 * b);
}

// ----------------------------------------------------------------------------------------------- gaits

function gait(p, t, c, G, upper) {
  const T = strideTime(G);
  const ph = (((t / T + c.phase) % 1) + 1) % 1;
  const S = G.speed * G.duty * T;
  const cyc = TAU * ph;
  const ms = cyc - Math.PI * G.duty; // 0 at the left foot's mid-stance
  const pelvisYaw = -G.yaw * Math.cos(cyc);
  p.hips(G.sway * Math.cos(ms), p.rig.hipsY - G.drop + G.bob * Math.cos(2 * (cyc - TAU * G.bobAt)), 0);
  p.pelvis(G.pelvisPitch, pelvisYaw, G.roll * Math.cos(ms));
  for (const s of [1, -1]) {
    const f = (ph + (s > 0 ? 0 : 0.5)) % 1;
    const st = footCycle(f, G, S, _fc);
    p.foot(s, s * G.width, st.y, st.z, st.pitch, s * G.toeOut);
  }
  upper(p, cyc, c, G, pelvisYaw, ms);
}

function walkUpper(p, cyc, c, G, pelvisYaw, ms) {
  const sw = Math.cos(cyc);
  const spineYaw = -pelvisYaw * 1.7;
  p.spine(G.lean + 1.2 * Math.cos(2 * cyc), spineYaw, -G.roll * 0.9 * Math.cos(ms));
  p.look(G.look, -(pelvisYaw + spineYaw) * 0.9, 0);
  // in water (w) the shoulders come up, the arms are carried out from the body for balance and swing less
  const w = c.wade || 0;
  const swing = 20 - 8 * w;
  p.clav(1, 1 + 5 * w, -3 * sw);
  p.clav(-1, 1 + 5 * w, 3 * sw);
  // the arm opposite the forward leg swings forward; elbows bend more on the forward swing
  p.arm(1, 2 + 8 * w - swing * sw, 8 + 14 * w, 8 - 20 * w, 16 + 14 * w + 14 * Math.max(0, -sw), 14 * w);
  p.arm(-1, 2 + 8 * w + swing * sw, 8 + 14 * w, 8 - 20 * w, 16 + 14 * w + 14 * Math.max(0, sw), 14 * w);
  p.wrist(1, 10 - 14 * w, 4, 0);
  p.wrist(-1, 10 - 14 * w, 4, 0);
  p.grip(0, 0.38 - 0.2 * w);
}

function runUpper(p, cyc, c, G, pelvisYaw, ms) {
  const sw = Math.cos(cyc);
  const spineYaw = -pelvisYaw * 1.8;
  p.spine(G.lean + 2 * Math.cos(2 * cyc), spineYaw, -G.roll * 0.8 * Math.cos(ms));
  p.look(G.look, -(pelvisYaw + spineYaw) * 0.85, 0);
  p.clav(1, 3, -6 * sw);
  p.clav(-1, 3, 6 * sw);
  // bent, pumping arms driven from the shoulder: the elbow closes as the arm comes forward (the fist rises to the chest,
  // never out at shoulder height) and opens as it drives back past the hip
  p.arm(1, 10 - 44 * sw, 14, 14, 84 - 22 * sw);
  p.arm(-1, 10 + 44 * sw, 14, 14, 84 + 22 * sw);
  p.wrist(1, 12, 0, 0);
  p.wrist(-1, 12, 0, 0);
  p.grip(0, 0.84); // loose fists
}

function wadeUpper(p, cyc, c, G, pelvisYaw, ms) {
  const sw = Math.cos(cyc);
  const s2 = Math.sin(cyc);
  // the shoulders twist against the hips: forcing each leg through the water
  const spineYaw = -pelvisYaw * 1.9;
  p.spine(G.lean + 2.2 * Math.cos(2 * cyc), spineYaw, -G.roll * 1.1 * Math.cos(ms));
  p.look(G.look, -(pelvisYaw + spineYaw) * 0.8, 1.5 * s2);
  p.clav(1, 6 + 2 * s2, 2);
  p.clav(-1, 6 - 2 * s2, 2);
  // arms carried out from the sides, elbows bent, palms down over the water: balance, not reaching
  p.arm(1, 12 - 11 * sw, 23 + 4 * s2, -13, 31 + 8 * Math.max(0, -sw), 16);
  p.arm(-1, 12 + 11 * sw, 23 - 4 * s2, -13, 31 + 8 * Math.max(0, sw), 16);
  p.wrist(1, -5, 0, 0);
  p.wrist(-1, -5, 0, 0);
  p.grip(0, 0.16); // open hands, feeling for balance
}

function strollUpper(p, cyc, c, G, pelvisYaw, ms) {
  const sw = Math.cos(cyc);
  const spineYaw = -pelvisYaw * 1.5;
  p.spine(G.lean, spineYaw, -G.roll * 0.8 * Math.cos(ms));
  p.look(G.look + 3 * Math.sin(cyc * 0.5), -(pelvisYaw + spineYaw) * 0.9 + 12 * Math.sin((cyc + c.phase * TAU) / 4), 0);
  p.clav(1, 0, -2);
  p.clav(-1, 0, -2);
  holdHands(p, c.strollHands, sw);
}

/** Hands behind the back, clasped in front, or in the coat / trouser pockets. */
function holdHands(p, style, sw = 0) {
  if (style === 'behind') {
    for (const s of [1, -1]) {
      at(p, J.hips, s * 0.05, 0.02, -0.17);
      p.hand(s, _v.x, _v.y, _v.z, [s * 0.8, -0.2, -0.6]);
      p.palm(s, -s, -0.4, -0.2, 0, 0, -1);
    }
    p.grip(0, 0.5);
  } else if (style === 'front') {
    for (const s of [1, -1]) {
      at(p, J.hips, s * 0.04, 0.04, 0.2);
      p.hand(s, _v.x, _v.y, _v.z, [s * 0.6, -0.6, -0.4]);
      p.palm(s, -s * 0.8, -0.6, 0.1, 0, 0, -1);
    }
    p.grip(0, 0.45);
  } else {
    for (const s of [1, -1]) {
      at(p, J.hips, s * 0.165, -0.06 + 0.01 * sw * s, 0.05);
      p.hand(s, _v.x, _v.y, _v.z, [s * 0.7, -0.3, -0.6]);
      p.wrist(s, 10, 0, 0);
    }
    p.grip(0, 0.7);
  }
}

// ---------------------------------------------------------------------------------------- standing loops

function wadeIdle(p, t, c) {
  const ph = c.phase * TAU;
  const w = Math.sin((TAU * t) / 3.6 + ph);
  const b = Math.sin((TAU * t) / 2.4 + ph);
  p.hips(0.03 * w, p.rig.hipsY - 0.05, 0.012 * b);
  p.pelvis(4.5, 3 * b, 3 * w);
  standFeet(p, 1.3, 0.05, -0.04);
  p.spine(6 + 1.6 * b, -4 * b, -4 * w);
  p.look(-4, 12 * Math.sin((TAU * t) / 5.3 + ph), 1.5 * w);
  p.clav(1, 6 + 2 * b);
  p.clav(-1, 6 - 2 * b);
  // arms carried out from the sides over the water, rocking with the swell
  p.arm(1, 11 + 4 * b, 22 + 4 * w, -13, 30, 16);
  p.arm(-1, 11 - 4 * b, 22 - 4 * w, -13, 30, 16);
  p.wrist(1, -7 + 4 * w, 4, 0);
  p.wrist(-1, -7 - 4 * w, 4, 0);
  p.grip(0, 0.18);
}

function talk(p, t, c) {
  idle(p, t * 0.8, c);
  const ph = c.phase * TAU;
  const g1 = Math.sin((TAU * t) / 2.3 + ph);
  const g2 = Math.sin((TAU * t) / 1.35 + ph * 2);
  const g3 = Math.max(0, Math.sin((TAU * t) / 4.7 + ph));
  p.look(-3 + 4 * Math.max(0, g2) * Math.max(0, g1), 10 * Math.sin((TAU * t) / 6 + ph), 3 * g1);
  // right hand does most of the talking; the left joins in now and then
  p.clav(-1, 2 + 2 * g1, 3);
  p.arm(-1, 28 + 14 * g1, 14 + 6 * g2, -10, 72 + 18 * g2, 40 + 25 * g1);
  p.wrist(-1, -12 + 10 * g2, 10, 0);
  p.arm(1, 6 + 30 * g3, 10 + 6 * g3, 4, 16 + 60 * g3, 40 * g3);
  p.wrist(1, 8 - 18 * g3, 4, 0);
  // an open, explaining hand; the other loosens as it comes up
  p.grip(-1, 0.2 + 0.1 * g2, 0.12);
  p.grip(1, lerp(0.32, 0.18, g3));
}

function lookout(p, t, c) {
  const ph = c.phase * TAU;
  const scan = Math.sin((TAU * t) / 9 + ph);
  const b = Math.sin((TAU * t) / 4.4 + ph);
  p.hips(0.02 * scan, p.rig.hipsY - 0.014, 0.01);
  p.pelvis(1, 8 * scan, 1.5 * scan);
  standFeet(p, 1.3, 0.05, -0.04);
  p.spine(-1 + 0.6 * b, 10 * scan, -1.5 * scan);
  p.look(-6 + 2 * Math.sin((TAU * t) / 3.1), 16 * scan, 0);
  p.clav(-1, 9, 4);
  // right hand shading the eyes, palm down, fingers across the brow
  at(p, J.head, -0.1, 0.075, 0.1);
  p.hand(-1, _v.x, _v.y, _v.z, [-1, -0.2, -0.3]);
  p.palm(-1, 0.85, -0.05, 0.5, 0, -1, 0.2);
  // left hand on the hip
  at(p, J.hips, 0.19, 0.06, 0.0);
  p.hand(1, _v.x, _v.y, _v.z, [1, 0.1, -0.5]);
  p.palm(1, -0.4, -0.9, 0.2, -1, 0, 0);
  p.grip(-1, 0.06);
  p.grip(1, 0.42);
}

function leanRail(p, t, c) {
  const u = c.u;
  const ph = c.phase * TAU;
  const b = Math.sin((TAU * t) / 5.2 + ph);
  const scan = Math.sin((TAU * t) / 13 + ph);
  p.hips(-0.035, p.rig.hipsY - 0.012, -0.05);
  p.pelvis(12, -6, -3);
  // weight on the right leg; the left knee relaxed and the heel lifted
  p.foot(-1, -0.1, A, -0.02, 0, -10);
  p.foot(1, 0.12, A + 0.035, 0.07, 24, 14);
  p.spine(30 + 1.2 * b, 4, 3);
  p.look(-34, 18 * scan, 0);
  p.clav(1, 6, 8);
  p.clav(-1, 6, 8);
  // forearms across the rail top (rail 1.1 m high, 0.35 m ahead)
  const y = 1.14 * u;
  p.hand(1, 0.07 * u, y, 0.5 * u, [0.6, -1, -0.15]);
  p.hand(-1, -0.04 * u, y + 0.005, 0.47 * u, [-0.6, -1, -0.15]);
  p.palm(1, -0.85, 0, 0.5, 0, -1, 0);
  p.palm(-1, 0.85, 0, 0.5, 0, -1, 0);
  p.grip(0, 0.4);
}

// ---------------------------------------------------------------------------------------------- one-shots

function point(p, t, c) {
  const k = easeOut((t - 0.22) / 0.26); // thrust
  const coil = win(t, 0, 0.22) * (1 - k);
  const tremor = k * 0.6 * Math.sin(t * 31);
  p.hips(0.01, p.rig.hipsY - 0.014 - 0.02 * k, 0.03 * k);
  p.pelvis(1 + 3 * k, -4 * k, 0);
  standFeet(p, 1.3, 0.05, -0.04);
  p.spine(-1 + 6 * k - 4 * coil, -10 * k + 6 * coil, 0);
  p.look(-4 + 4 * k, 6 * k, 0);
  p.clav(-1, 6 + 6 * coil - 2 * k, 10 * k);
  // right arm: drawn in, then thrust dead ahead and held
  p.arm(-1, lerp(30, 88, k) + tremor, lerp(12, 4, k), lerp(10, -6, k), lerp(95, 2, k), lerp(20, 60, k));
  p.wrist(-1, -8 * k, 4 * k, 0);
  p.clav(1, 3 + 4 * k);
  p.arm(1, 8 + 14 * k, 10 + 6 * k, 6, 20 + 30 * k);
  p.wrist(1, 6, 0, 0);
  // the index finger alone stretched out, the other hand clenched; he shouts as the arm goes out
  p.grip(-1, lerp(0.35, 0.95, k), lerp(0.35, 0, k));
  p.grip(1, lerp(0.3, 0.75, k));
  p.mouth = 2 * win(t, 0.2, 0.32) * (1 - win(t, 1.0, 1.18));
}

function flinch(p, t, c) {
  idle(p, t, c);
  const k = t < 0.08 ? easeOut(t / 0.08) : t < 0.3 ? 1 : 1 - ease((t - 0.3) / 0.6);
  p.hips(p.pos.x, p.pos.y - 0.09 * k, p.pos.z - 0.03 * k);
  p.pelvis(2 + 8 * k, 0, 0);
  standFeet(p, 1 + 0.15 * k);
  p.spine(1.5 + 14 * k, 0, 0);
  p.look(-2 + 12 * k, 8 * k * Math.sin(t * 9), 0);
  p.clav(1, 1 + 16 * k, 6 * k);
  p.clav(-1, 1 + 16 * k, 6 * k);
  p.arm(1, 3 + 26 * k, 8 + 40 * k, 8 - 20 * k, 14 + 56 * k);
  p.arm(-1, 3 + 30 * k, 8 + 36 * k, 8 - 20 * k, 14 + 60 * k);
  p.wrist(1, 8 - 30 * k, 4, 0);
  p.wrist(-1, 8 - 30 * k, 4, 0);
  p.grip(0, lerp(0.3, 0.04, k)); // fingers spread
  p.mouth = k; // a gasp
}

/**
 * A short hop, in place: the owner lifts the group along the real arc. Authored for 0.56 s in the air at speed 1
 * (PlayerController retimes it to the jump), then 0.24 s of landing: spring off the toes with the arms thrown
 * forward, knees drawn up, legs reaching down again, and the knees absorbing the touch-down.
 */
function jump(p, t, c) {
  const up = win(t, 0, 0.1);
  const air = up * (1 - win(t, 0.5, 0.58));
  const tuck = win(t, 0.06, 0.26) * (1 - win(t, 0.34, 0.54));
  const k = clamp01((t - 0.56) / 0.24);
  const land = t > 0.56 ? Math.sin(k * Math.PI) * (1 - 0.3 * k) : 0;
  const swing = up * (1 - win(t, 0.6, 0.8));
  p.hips(0, p.rig.hipsY - 0.012 - 0.03 * tuck - 0.115 * land, 0.02 * air - 0.035 * land);
  p.pelvis(2 + 9 * tuck + 10 * land, 0, 0);
  // toes pointed on the way up, feet drawn up under him at the top, flat again to meet the floor
  const point = 36 * up * (1 - win(t, 0.3, 0.52));
  // (both feet come up at least PLAYER.jumpTuck: movement.js counts that height as clearance over a low obstacle)
  p.foot(1, 0.105, A + 0.03 * air + (PLAYER.jumpTuck + 0.02) * tuck, 0.015 - 0.05 * tuck + 0.03 * land, point, 9 + 4 * land);
  p.foot(-1, -0.105, A + 0.03 * air + PLAYER.jumpTuck * tuck, -0.01 + 0.06 * tuck + 0.03 * land, point * 0.8, -9 - 4 * land);
  p.spine(1.5 + 5 * up - 3 * tuck + 15 * land, 0, 0);
  p.look(-2 - 5 * up + 9 * land, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 1 + 9 * swing, 0);
    p.arm(s, lerp(3, 52, swing) - 26 * land, lerp(8, 20, swing) + 20 * land, 8 - 10 * swing, lerp(14, 46, swing) + 14 * land);
    p.wrist(s, 8 - 14 * swing, 4, 0);
  }
  p.grip(0, 0.3 + 0.3 * swing - 0.2 * land);
}

function stepArc(t, a, b, x0, x1, z0, z1, lift) {
  const k = win(t, a, b);
  const r = clamp01((t - a) / (b - a));
  return [lerp(x0, x1, k), A + lift * Math.sin(Math.PI * r), lerp(z0, z1, k)];
}

function stumble(p, t, c) {
  idle(p, t, c);
  const thrown = win(t, 0.04, 0.5) * (1 - win(t, 0.95, 1.5));
  const jolt = t < 0.12 ? easeOut(t / 0.12) * (1 - win(t, 0.12, 0.6)) : 1 - win(t, 0.12, 0.6);
  p.hips(0.25 * thrown, p.rig.hipsY - 0.012 - 0.05 * thrown, -0.02 * thrown);
  p.pelvis(4 * thrown, 6 * thrown, -6 * thrown + 6 * jolt);
  // two staggering steps to his left, then two to get back over his feet
  let L = stepArc(t, 0.22, 0.48, 0.105, 0.38, 0.015, 0.06, 0.09);
  if (t > 1.0) L = stepArc(t, 1.0, 1.28, 0.38, 0.105, 0.06, 0.015, 0.06);
  let R = stepArc(t, 0.5, 0.8, -0.105, 0.13, -0.01, -0.07, 0.08);
  if (t > 1.2) R = stepArc(t, 1.2, 1.46, 0.13, -0.105, -0.07, -0.01, 0.06);
  p.foot(1, L[0], L[1], L[2], 0, 9 + 10 * thrown);
  p.foot(-1, R[0], R[1], R[2], 0, -9 + 12 * thrown);
  p.spine(6 * thrown, -8 * thrown, 14 * jolt - 10 * thrown);
  p.look(4 * jolt, -10 * thrown, -12 * jolt + 6 * thrown);
  p.clav(1, 2 + 10 * thrown, 0);
  p.clav(-1, 2 + 14 * jolt, 0);
  // arms fly out for balance
  p.arm(1, 10 + 16 * thrown, 8 + 55 * thrown, -10 * thrown, 14 + 30 * thrown);
  p.arm(-1, 3 + 40 * jolt + 10 * thrown, 8 + 30 * jolt + 15 * thrown, -10, 14 + 50 * jolt);
  p.wrist(1, -10 * thrown, 6, 0);
  p.wrist(-1, -10 * jolt, 6, 0);
  p.grip(1, lerp(0.3, 0.06, thrown));
  p.grip(-1, lerp(0.3, 0.06, Math.max(jolt, thrown)));
  p.mouth = Math.max(jolt, thrown * 0.9);
}

// ---------------------------------------------------------------------------------------------- the door
// Door frame (config DOOR_POSE, humanoid-local metres): inner face at z = planeZ, handle at (handleX, handleY).

/**
 * Wrist goal that closes the right hand round the handle knob (which stands ~6 cm proud of the door): the hand
 * comes at it from his right, palm against the knob, fingers hooked behind it.
 */
function handleGrip(c, out) {
  const u = c.u;
  return out.set((DOOR_POSE.handleX - 0.04) * u, (DOOR_POSE.handleY + 0.012) * u, (DOOR_POSE.planeZ - 0.143) * u);
}

function tryDoor(p, t, c) {
  const u = c.u;
  const step = win(t, 0.0, 0.32);
  const reach = win(t, 0.08, 0.42) * (1 - win(t, 1.08, 1.3));
  const r1 = t > 0.42 && t < 0.62 ? Math.sin(((t - 0.42) / 0.2) * TAU) : 0;
  const r2 = t > 0.62 && t < 0.84 ? Math.sin(((t - 0.62) / 0.22) * TAU) * 1.4 : 0;
  const rattle = r1 + r2;
  const yank = win(t, 0.86, 0.96) * (1 - win(t, 1.02, 1.2));
  p.hips(-0.02 * step, p.rig.hipsY - 0.02 * step + 0.004 * rattle, 0.07 * step - 0.07 * yank + 0.008 * rattle);
  p.pelvis(3 * step - 4 * yank, -10 * step, 0);
  p.foot(1, 0.11, A, lerp(0.015, -0.04, step), 0, 9);
  const rf = stepArc(t, 0.02, 0.3, -0.105, -0.12, -0.01, 0.16, 0.06);
  p.foot(-1, rf[0], rf[1], rf[2], 0, -4);
  p.spine(4 * step + 4 * reach - 9 * yank, -10 * step * reach, 2 * rattle - 3 * yank);
  p.look(10 * reach, -12 * reach, 0);
  p.clav(-1, 4 * reach + 2 * Math.abs(rattle), 6 * reach - 6 * yank);
  // right hand: from the side, up to the handle, twisting and shaking it, then dropping away
  at(p, J.hips, -0.2, -0.1, 0.03);
  handleGrip(c, _w);
  _w.z -= 0.012 * rattle * u + 0.02 * yank * u;
  _v.lerp(_w, reach);
  _v.y += Math.sin(reach * Math.PI) * 0.06;
  p.hand(-1, _v.x, _v.y, _v.z, [-0.7, -0.6, -0.2]);
  const tw = 0.45 * rattle * reach;
  p.palm(-1, 0.15 * reach, lerp(-1, -0.15, reach), lerp(0.1, 1, reach), Math.cos(tw), Math.sin(tw) * -1, 0);
  hangArm(p, 1, 0, 3 + 6 * step, 8 + 6 * yank);
  // the hand opens on the way up, closes round the knob for the rattling and the yank, then lets go
  const held = win(t, 0.34, 0.44) * (1 - win(t, 1.04, 1.18));
  const open = win(t, 0.06, 0.28) * (1 - win(t, 1.1, 1.3)) * (1 - held);
  p.grip(-1, 0.3 - 0.2 * open + 0.48 * held);
  p.grip(1, 0.3 + 0.25 * yank);
}

/** The braced stance; d = shove amount (0 brace, 1 shoulder hits the door, < 0 wind-up), br = breathing. */
function bracePose(p, c, d, br) {
  const u = c.u;
  const hit = Math.max(0, d);
  p.hips(0.06 * u, p.rig.hipsY - 0.09 + 0.03 * hit, (0.16 + 0.1 * d) * u);
  p.pelvis(6 + 4 * d, 70 - 2 * d, 3 + 3 * d);
  // split stance: the right (door-side) foot ahead, the left back and driving
  p.foot(-1, -0.02 * u, A, 0.26 * u, 0, 40);
  p.foot(1, 0.2 * u, A + 0.02 * hit, -0.18 * u, 14 * hit, 70);
  // the trunk leans into the door through his right side; the head tucks away from it on the hit
  p.spine(6 + 4 * d + br, 14 + 4 * d, 10 + 10 * d);
  p.look(10 + 14 * hit, -22 + 34 * hit, 10 * hit);
  p.clav(-1, 10 + 10 * d, 8 + 10 * d);
  p.clav(1, 4, 10);
  const lift = Math.max(0, -d) * 0.08 * u; // the hands come off the door on the wind-up
  const pz = (DOOR_POSE.planeZ - 0.035) * u - lift;
  p.hand(-1, 0.12 * u, 1.2 * u, pz, [-0.6, -1, -0.3]);
  p.palm(-1, 0.25, 1, 0, 0, 0, 1);
  p.hand(1, 0.36 * u, 1.25 * u, pz, [0.7, -1, -0.4]);
  p.palm(1, 0.3, 1, 0, 0, 0, 1);
  p.grip(0, 0.04 + 0.1 * Math.max(0, -d)); // flat palms on the door, easing as they come off it
}

function brace(p, t, c) {
  const b = Math.sin((TAU * t) / 1.3 + c.phase * TAU);
  bracePose(p, c, 0.04 * b, 1.5 * b);
}

/** Shove curve shared by ramDoor and burstThrough: wind-up, accelerating drive, impact, recoil. */
function shove(t, wind, hit, hold, back, depth) {
  if (t < wind) return -0.55 * easeOut(t / wind);
  if (t < hit) return lerp(-0.55, depth, ((t - wind) / (hit - wind)) ** 2);
  if (t < hold) return depth;
  return depth * (1 - easeOut((t - hold) / back)) - 0.12 * Math.sin(clamp01((t - hold) / back) * Math.PI);
}

function ramDoor(p, t, c) {
  const d = shove(t, 0.09, 0.17, 0.22, 0.28, 1);
  bracePose(p, c, d, 0);
  // head snaps on impact
  const jolt = t > 0.17 ? Math.exp(-(t - 0.17) * 14) * Math.sin((t - 0.17) * 40) : 0;
  const hit = Math.max(0, d);
  p.look(10 + 14 * hit + 8 * jolt, -22 + 34 * hit, 10 * hit + 5 * jolt);
  p.mouth = ease(hit * 1.3); // a grunt on the hit
}

function burstThrough(p, t, c) {
  const u = c.u;
  // 0 - 0.3: the last barge, deeper than a ram; then the door gives and he pitches through and recovers
  const d = t < 0.3 ? shove(t, 0.12, 0.26, 0.3, 1, 1.25) : 1.25;
  const out = win(t, 0.26, 0.62); // brace -> lurching forward
  const rec = win(t, 0.75, 1.4); // lurch -> upright
  bracePose(p, c, d, 0);
  // he shouts through the last barge and is still gasping as he comes out the other side
  p.mouth = 2 * win(t, 0.1, 0.22) * (1 - win(t, 0.55, 0.8)) + (1 - win(t, 1.0, 1.3)) * win(t, 0.55, 0.8);
  if (out <= 0) return;
  const pitch = 30 * out * (1 - rec);
  const yaw = lerp(60, 0, win(t, 0.26, 0.8));
  // the group stays put (the level carries him through); the hips swing back over the feet
  p.hips(lerp(0.05 * u, 0, out), p.rig.hipsY - lerp(0.085, 0.06, out) + 0.05 * rec, lerp(0.25 * u, 0.12 * u, out) * (1 - rec));
  p.pelvis(lerp(12, 10, out) * (1 - rec) + 2 * rec, yaw, lerp(8, 0, out));
  const R = stepArc(t, 0.3, 0.55, -0.02 * u, -0.1, 0.25 * u, 0.32, 0.12);
  const L = stepArc(t, 0.6, 0.88, 0.17 * u, 0.12, -0.17 * u, 0.1, 0.1);
  const R2 = stepArc(t, 0.95, 1.25, -0.1, -0.105, 0.32, -0.01, 0.05);
  const L2 = stepArc(t, 1.1, 1.38, 0.12, 0.105, 0.1, 0.015, 0.05);
  const rr = t < 0.95 ? R : R2;
  const ll = t < 1.1 ? L : L2;
  p.foot(-1, rr[0], rr[1], rr[2], 0, lerp(30, -9, out));
  p.foot(1, ll[0], ll[1], ll[2], 0, lerp(62, 9, win(t, 0.55, 0.9)));
  p.spine(pitch + 4, (12 - yaw * 0.2) * (1 - out), lerp(18, 0, out));
  p.look(lerp(20, -18, out) * (1 - rec), lerp(-32, 0, out), 0);
  // arms flung forward to catch himself, then settling
  const fl = out * (1 - rec);
  p.clav(1, 4 + 10 * fl, 10 * fl);
  p.clav(-1, 4 + 10 * fl, 10 * fl);
  p.arm(1, lerp(3, 55, fl), lerp(8, 30, fl), 0, lerp(14, 40, fl));
  p.arm(-1, lerp(3, 70, fl), lerp(8, 25, fl), 0, lerp(14, 30, fl));
  p.wrist(1, 8 - 20 * fl, 4, 0);
  p.wrist(-1, 8 - 20 * fl, 4, 0);
  p.grip(0, lerp(0.3, 0.08, fl));
}

// ---------------------------------------------------------------------------------------- sleep / wake up
// Humanoid-local frame (config SLEEP): mattress top y = mattressTopY, body line z = bodyLineZ, head toward -X.

const Q_LIE = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)),
);
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** Lying on his back (rolled `roll` degrees toward the room), trunk raised by `sit` degrees. */
function lying(p, c, roll, x, y) {
  p.hips(x * c.u, y * c.u, SLEEP.bodyLineZ * c.u);
  p.q[J.hips].copy(_q.setFromAxisAngle(X_AXIS, roll * D)).multiply(Q_LIE);
}

/** Pelvis upright, facing `heading` (0 = +Z, 90 = +X: along the bed toward its foot). */
function upright(p, c, x, y, z, heading, pitch = 0, roll = 0) {
  p.hips(x * c.u, y * c.u, z * c.u);
  p.q[J.hips].setFromEuler(_e.set(pitch * D, heading * D, roll * D, 'YXZ'));
}

const M = SLEEP.mattressTopY;

function kSleep(p, t, c) {
  const br = Math.sin((TAU * t) / 5.2);
  lying(p, c, 14, -0.05, M + 0.105);
  p.spine(4 + br * 1.5, 0, 0);
  p.look(18 + br, -16, -4);
  p.leg(1, 4, 5, 16, 8, 30);
  p.leg(-1, 12, 2, 20, 22, 26);
  p.clav(1, 2 * br, 0);
  p.arm(1, -6, 12, 0, 22, 20);
  p.wrist(1, 10, 0, 0);
  // right forearm across the chest, the elbow out toward the room
  at(p, J.chest, 0.07, 0.07, 0.16);
  p.hand(-1, _v.x, _v.y, _v.z, [0, -0.35, 1]);
  p.palm(-1, 0.2, 0, -1, 0, -1, 0);
  p.grip(1, 0.4);
  p.grip(-1, 0.24);
  p.eyes = 1;
}

function kStartle(p, t, c) {
  lying(p, c, 4, -0.05, M + 0.105);
  p.spine(12, 0, 0);
  p.look(40, -6, 0);
  p.leg(1, 6, 6, 10, 14, 12);
  p.leg(-1, 14, 4, 12, 26, 12);
  p.clav(1, 10, 6);
  p.clav(-1, 10, 6);
  p.arm(1, -10, 26, 0, 36, 10);
  p.arm(-1, -10, 26, 0, 36, 10);
  p.wrist(1, -10, 0, 0);
  p.wrist(-1, -10, 0, 0);
  p.grip(0, 0.06);
  p.mouth = 1.3; // woken with a gasp
}

function kElbows(p, t, c) {
  const u = c.u;
  lying(p, c, 0, -0.04, M + 0.105);
  p.spine(40, 0, 0);
  p.look(16, -10, 0);
  p.leg(1, 8, 6, 10, 16, 14);
  p.leg(-1, 22, 4, 12, 40, 12);
  p.clav(1, 12, -6);
  p.clav(-1, 12, -6);
  // propped on the elbows: forearms flat on the mattress beside him
  for (const s of [1, -1]) {
    p.hand(s, -0.24 * u, (M + 0.035) * u, (SLEEP.bodyLineZ - s * 0.24) * u, [-1, 0.7, -s * 0.4]);
    p.palm(s, 1, 0, -s * 0.2, 0, -1, 0);
  }
  p.grip(0, 0.14);
}

function kSit(p, t, c, look = 0) {
  const u = c.u;
  upright(p, c, 0.0, M + 0.145, SLEEP.bodyLineZ, 90, -6 + 4 * look);
  p.leg(1, 96, 6, 10, 14, 22);
  p.leg(-1, 100, 3, 8, 24, 18);
  p.spine(14 + 8 * look, -18 * look, 0);
  p.look(10 + 22 * look, -50 * look, 0);
  p.clav(1, 8, 0);
  p.clav(-1, 8, 0);
  for (const s of [1, -1]) {
    const z = SLEEP.bodyLineZ - s * (0.25 - 0.04 * look);
    p.hand(s, (-0.04 + 0.1 * look * (s < 0 ? 1 : 0)) * u, (M + 0.03) * u, z * u, [-0.5, 0.2, -s * 0.8]);
    p.palm(s, 0, -1, 0.1, 0, -1, 0);
    p.wrist(s, -55, 0, 0);
  }
  p.grip(0, 0.1);
}

function kSwing(p, t, c) {
  const u = c.u;
  upright(p, c, 0.0, M + 0.15, -0.58, 45, -12);
  p.leg(1, 112, 8, 6, 34, -4);
  p.leg(-1, 108, 4, 6, 40, -2);
  p.spine(18, -10, 0);
  p.look(28, -10, 0);
  p.clav(1, 10, 0);
  p.clav(-1, 10, 0);
  p.hand(1, -0.18 * u, (M + 0.03) * u, -0.86 * u, [-0.6, 0.2, -0.8]);
  // (the right elbow's pole on the same side as kSit's, so the blend between them never flips the elbow over)
  p.hand(-1, 0.2 * u, (M + 0.03) * u, -0.42 * u, [-0.3, 0.3, 0.3]);
  p.palm(1, 0, -1, 0, 0, -1, 0);
  p.palm(-1, 0, -1, 0, 0, -1, 0);
  p.grip(0, 0.12);
}

/** Sitting on the near edge facing the room, feet already on the idle footprints. */
function kEdge(p, t, c, rise = 0) {
  const u = c.u;
  upright(p, c, 0, lerp(M + 0.14, M + 0.2, rise), lerp(-0.42, -0.3, rise), 0, lerp(4, 22, rise));
  standFeet(p);
  p.spine(lerp(12, 28, rise), 0, 0);
  p.look(lerp(26, -10, rise), lerp(-8, 0, rise), 0);
  p.clav(1, lerp(10, 14, rise), lerp(0, -6, rise));
  p.clav(-1, lerp(10, 14, rise), lerp(0, -6, rise));
  for (const s of [1, -1]) {
    p.hand(s, s * 0.27 * u, (M + 0.03) * u, lerp(-0.44, -0.36, rise) * u, [s * 0.5, 0.4, -0.8]);
    p.palm(s, 0, -1, 0.15, 0, -1, 0);
    p.wrist(s, -60, 0, 0);
  }
  p.grip(0, 0.12);
}

function kStand(p, t, c) {
  p.hips(-0.01, p.rig.hipsY - 0.04, -0.02);
  p.pelvis(6, -3, -2);
  standFeet(p);
  p.spine(10, 4, 3);
  p.look(4, -6, 0);
  p.clav(1, 6, 0);
  p.clav(-1, 6, 0);
  // steadying himself: arms out a little
  p.arm(1, 18, 26, -10, 30);
  p.arm(-1, 10, 30, -10, 26);
  p.wrist(1, -10, 0, 0);
  p.wrist(-1, -10, 0, 0);
  p.grip(0, 0.2);
}

/**
 * The feet have just gone into freezing water: snatched back up, knees to the chest, hands clamped on the edge of
 * the mattress, the whole body shaking, staring down at what is on the floor.
 */
function kRecoil(p, t, c) {
  const u = c.u;
  const tr = Math.sin(t * 43); // the shakes
  upright(p, c, 0, M + 0.145, -0.47, 0, -12);
  p.foot(1, 0.11 * u, (A + 0.33 + 0.006 * tr) * u, 0.07 * u, -22, 8);
  p.foot(-1, -0.115 * u, (A + 0.28 - 0.006 * tr) * u, 0.03 * u, -18, -8);
  p.spine(4 + 0.8 * tr, 0, 0);
  p.look(38, 6 * Math.sin(t * 7), 0);
  p.clav(1, 20, 4);
  p.clav(-1, 20, 4);
  for (const s of [1, -1]) {
    p.hand(s, s * 0.29 * u, (M + 0.03) * u, -0.4 * u, [s * 0.5, 0.4, -0.8]);
    p.palm(s, 0, -1, 0.15, 0, -1, 0);
    p.wrist(s, -60, 0, 0);
  }
  p.grip(0, 0.85);
  p.mouth = 1.5;
}

/**
 * On the feet in the water, hands clapped to the sides of the head, elbows out, looking wildly from side to side
 * and trembling: what is happening?
 */
function kClutch(p, t, c) {
  const w = Math.sin(t * 4.6); // side to side
  const tr = Math.sin(t * 41);
  p.hips(0.014 * w, p.rig.hipsY - 0.075, -0.02);
  p.pelvis(7, 12 * w, 0);
  standFeet(p, 1.3, 0.03, -0.03);
  // the whole trunk swings with the look, so the arms stay beside the head instead of crossing the face
  p.spine(13 + 0.7 * tr, 20 * w, 0);
  p.look(6 - 5 * Math.abs(w), 14 * w, 0);
  for (const s of [1, -1]) {
    p.clav(s, 22, 4);
    // the wrist beside the jaw (the head joint is at eye level), the hand flat up the side of the head over the ear
    at(p, J.head, s * 0.1, -0.075 + 0.002 * tr, 0.03);
    p.hand(s, _v.x, _v.y, _v.z, [s, -0.4, -0.05]); // elbows out to the sides, clear of the face
    p.palm(s, -s * 0.12, 1, -0.05, -s, 0, 0);
  }
  p.grip(0, 0.22);
  p.mouth = 1.5;
}

// key poses and the time each is reached; consecutive keys are blended with an ease, IK goals included.
// The level times its cues to these (level/IntroCutscene.js): 3.65 s feet into the water, 3.95 s snatched back,
// 5.1 s down again, 6.2 s standing, 6.6 to 8.0 s hands to the head.
const WAKE_KEYS = [
  [0, kSleep],
  [0.32, kStartle],
  [1.1, kElbows],
  [1.9, (p, t, c) => kSit(p, t, c, 0)],
  [2.35, (p, t, c) => kSit(p, t, c, 1)],
  [2.75, (p, t, c) => kSit(p, t, c, 1)],
  [3.2, kSwing],
  [3.65, (p, t, c) => kEdge(p, t, c, 0)],
  [3.95, kRecoil],
  [4.6, kRecoil],
  [5.1, (p, t, c) => kEdge(p, t, c, 0)],
  [5.6, (p, t, c) => kEdge(p, t, c, 1)],
  [6.2, kStand],
  [6.6, kClutch],
  [8.0, kClutch],
  [8.6, (p, t, c) => idle(p, 0, c)],
];

function keyed(keys, p, t, c, tmp) {
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
  const [t0, f0] = keys[i];
  const [t1, f1] = keys[i + 1];
  f0(p.reset(), t, c);
  const w = ease((t - t0) / (t1 - t0));
  if (w > 0) {
    f1(tmp.reset(), t, c);
    p.mix(tmp, w).solveGoals();
  }
}

function wakeUp(p, t, c, tmp) {
  keyed(WAKE_KEYS, p, t, c, tmp);
  p.eyes = t < 0.12 ? 1 - t / 0.12 : 0;
}

function sleep(p, t, c) {
  kSleep(p, t, c);
}

// ------------------------------------------------------------------------------------------- chapter 1
// The wardrobe (config WARDROBE_POSE, humanoid-local metres): the hero stands facing it, the knob of the swollen
// door half a metre ahead and a hand's breadth to the left.

/** Both hands clasped on the wardrobe knob. pull: 0 = holding it, 1 = heaving back at full stretch. */
function gripPose(p, c, pull, br) {
  const u = c.u;
  const K = WARDROBE_POSE;
  p.hips(0.03 * u, p.rig.hipsY - 0.06 - 0.07 * pull, (0.02 - 0.15 * pull) * u);
  p.pelvis(5 - 12 * pull, 8, 0);
  // the left foot up near the wardrobe, the right one back: something to heave against
  p.foot(1, 0.16 * u, A, 0.17 * u, 0, 12);
  p.foot(-1, -0.13 * u, A + 0.012 * pull, -0.15 * u, 6 * pull, -16);
  p.spine(9 - 24 * pull + br, 7, 0);
  p.look(8 + 6 * pull, 9, 0);
  p.clav(1, 5 + 7 * pull, 12 - 10 * pull);
  p.clav(-1, 5 + 7 * pull, 12 - 10 * pull);
  // the door gives a finger's width under the heave and no more
  const kz = (K.knobZ - 0.085 - 0.03 * pull) * u;
  p.hand(-1, (K.knobX - 0.045) * u, K.knobY * u, kz, [-0.75, -0.6, -0.25]);
  p.palm(-1, 0.25, 0.05, 1, 1, 0.1, 0);
  p.hand(1, (K.knobX + 0.05) * u, (K.knobY + 0.02) * u, kz, [0.75, -0.6, -0.25]);
  p.palm(1, -0.25, 0.05, 1, -1, 0.1, 0);
  p.grip(0, 0.82);
}

function gripHandle(p, t, c) {
  const b = Math.sin((TAU * t) / 1.6 + c.phase * TAU);
  gripPose(p, c, 0.05 + 0.03 * b, 1.2 * b);
}

/** One heave on the knob: a sharp pull back with the whole body, held a moment, then eased off. */
function pullHandle(p, t, c) {
  const pull = t < 0.12 ? easeOut(t / 0.12) : t < 0.26 ? 1 : 1 - ease((t - 0.26) / 0.26);
  const judder = t > 0.1 && t < 0.3 ? Math.sin((t - 0.1) * 70) * 0.04 : 0;
  gripPose(p, c, 0.05 + 0.95 * pull + judder, 0);
  p.mouth = ease(pull * 1.2); // a grunt
}

/** Value of a quantity that passes through five keys v0..v4 as the four blend weights go from 0 to 1 in turn. */
const keys5 = (v0, v1, v2, v3, v4, a, b, d, e) => lerp(lerp(lerp(lerp(v0, v1, a), v2, b), v3, d), v4, e);

/**
 * The lifebelt goes on: both hands reach into the wardrobe for it, lift it over the head, pull it down onto the
 * chest and tie the tapes. (The level hides the one on the hook at about 0.42 s and shows the worn one at about
 * 0.8 s, as the hands come down past the head.)
 */
function donLifebelt(p, t, c) {
  idle(p, t, c);
  const u = c.u;
  const a = win(t, 0.0, 0.34); // rest -> reaching in
  const b = win(t, 0.4, 0.62); // -> over the head
  const d = win(t, 0.72, 0.98); // -> down onto the chest
  const e = win(t, 1.28, 1.5); // -> hands away
  const reach = a * (1 - b);
  const over = b * (1 - d);
  const tie = d * (1 - e);
  p.hips(0, p.rig.hipsY - 0.012 - 0.03 * reach, 0.05 * reach * u);
  p.pelvis(2 + 6 * reach, 0, 0);
  standFeet(p, 1.15);
  p.spine(1.5 + 14 * reach - 6 * over + 8 * tie, 0, 0);
  p.look(-2 + 6 * reach + 24 * over + 20 * tie, 0, 0); // the head ducks through, then looks down at the tapes
  const fiddle = tie * Math.sin(t * 24) * 0.018;
  for (const s of [1, -1]) {
    p.clav(s, 1 + 6 * reach + 22 * over, 6 * reach);
    const x = keys5(0.2, 0.15, 0.19, 0.075, 0.2, a, b, d, e) * s + (s > 0 ? fiddle : -fiddle);
    const y = keys5(0.84, WARDROBE_POSE.hookY - 0.2, 1.84, 1.14, 0.84, a, b, d, e) * u;
    const z = keys5(0.03, 0.44, 0.02, 0.2, 0.03, a, b, d, e) * u + (s > 0 ? fiddle : -fiddle);
    p.hand(s, x, y, z, [s * (0.5 + 0.4 * over), -0.7 + 0.5 * over, -0.5 + 0.3 * over]);
    p.palm(s, -s * 0.3 * (1 - over), lerp(0.2, 1, over) - 0.6 * tie, lerp(1, 0.2, over), -s, 0, 0.2);
  }
  p.grip(0, lerp(0.3, 0.75, a) - 0.45 * e - 0.2 * tie);
}

/** Set against a wave coming from in front: low, one foot back, leaning into it, forearms up before the face. */
function braceWave(p, t, c) {
  const b = Math.sin((TAU * t) / 1.4 + c.phase * TAU);
  p.hips(0, p.rig.hipsY - 0.17 + 0.008 * b, 0.05);
  p.pelvis(14, -16, 0);
  p.foot(1, 0.17, A, 0.2, 0, 2);
  p.foot(-1, -0.17, A, -0.27, 8, -32);
  p.spine(24 + 2 * b, -8, 0);
  p.look(12, 10, 0);
  p.clav(1, 16, 14);
  p.clav(-1, 16, 14);
  p.hand(1, 0.06, 1.44 + 0.006 * b, 0.36, [0.85, -0.5, -0.1]);
  p.palm(1, -0.45, 1, 0.15, 0, 0, 1);
  p.hand(-1, -0.11, 1.36 + 0.006 * b, 0.38, [-0.85, -0.5, -0.1]);
  p.palm(-1, 0.45, 1, 0.15, 0, 0, 1);
  p.grip(0, 0.9);
  p.eyes = 0.5;
  p.mouth = 0.5;
}

/**
 * Knocked down by a wave from in front: thrown back off the feet into the water (0.4 s), under and floundering,
 * then up on to the feet again, bent over and gasping. 2 s. (The level drags the group while it plays.)
 */
function knockdown(p, t, c) {
  const fall = win(t, 0.02, 0.4);
  const up = win(t, 1.1, 1.9);
  const k = fall * (1 - up); // how far down
  const jolt = t < 0.1 ? easeOut(t / 0.1) : 1 - win(t, 0.1, 0.5);
  const flounder = k * Math.sin(t * 9);
  const rise = Math.sin(up * Math.PI); // bent over on the way up
  p.hips(0.03 * flounder, p.rig.hipsY - 0.012 - 0.6 * k - 0.06 * rise, -0.3 * k);
  p.pelvis(-34 * k + 16 * rise, 5 * flounder, 4 * flounder);
  // sat down hard in the water: knees up, feet still out in front
  p.foot(1, 0.14, A + 0.02 * k, 0.015 + 0.22 * k, -12 * k, 9 + 6 * k);
  p.foot(-1, -0.14, A + 0.02 * k + 0.04 * k * Math.max(0, flounder), -0.01 + 0.3 * k, -12 * k, -9 - 6 * k);
  p.spine(-14 * jolt - 6 * k + 30 * rise, 0, 6 * flounder);
  p.look(-24 * jolt + 10 * k + 14 * rise, 10 * flounder, 0);
  for (const s of [1, -1]) {
    p.clav(s, 2 + 14 * jolt + 6 * k, 0);
    // arms flung up as the wave hits, then down behind to find the floor, then loose as the hero stands
    const flung = jolt * (1 - 0.6 * k);
    p.arm(s, 3 + 50 * flung - 46 * k * (1 - jolt) + 20 * rise, 8 + 46 * flung + 22 * k, 8 - 20 * flung, 14 + 30 * flung + 22 * k + 30 * rise);
    p.wrist(s, 8 - 26 * flung - 30 * k, 4, 0);
  }
  p.grip(0, lerp(0.3, 0.05, Math.max(jolt, k * 0.8)));
  p.eyes = win(t, 0.3, 0.45) * (1 - win(t, 1.0, 1.2)); // shut while under
  p.mouth = Math.max(jolt * 1.6, win(t, 1.15, 1.35) * (1 - win(t, 1.8, 2.0))); // a cry, then a gasp coming up
}

/**
 * A kick at the foot of the cabin door from the braced stance (see bracePose): the weight goes on to the back leg,
 * the door-side foot is drawn up and driven flat into the bottom rail, and comes back under the hero.
 */
function kick(p, t, c) {
  const u = c.u;
  const wind = win(t, 0, 0.14);
  const hit = win(t, 0.14, 0.23);
  const back = win(t, 0.3, 0.55);
  const w = wind * (1 - hit); // drawn back
  const k = hit * (1 - back); // out against the door
  const off = wind * (1 - back); // the weight off the kicking leg
  bracePose(p, c, -0.22 * off, 0);
  p.hips(p.pos.x + 0.06 * u * off, p.pos.y + 0.02 * off, p.pos.z - 0.05 * u * off);
  const fz = (0.26 - 0.2 * w + (DOOR_POSE.planeZ - 0.1 - 0.26) * k) * u;
  p.foot(-1, -0.04 * u, A + 0.2 * w + 0.11 * k, fz, -28 * k - 8 * w, 28);
  p.spine(6 - 8 * off, 14, 10 - 6 * off);
  p.look(22 * off + 10, -22 + 20 * off, 0); // looking down at where the door is caught
  p.mouth = ease(k * 1.3);
}

/** Treading water in a lifebelt (the owner lifts the group so the chin is at the surface): legs cycling, hands sculling. */
function tread(p, t, c) {
  const ph = (TAU * t) / 1.6 + c.phase * TAU;
  const s1 = Math.sin(ph);
  const c1 = Math.cos(ph);
  p.hips(0.012 * s1, p.rig.hipsY - 0.03 + 0.016 * Math.sin(ph * 2), -0.03);
  p.pelvis(9, 3 * s1, 2 * c1);
  p.leg(1, 18 + 26 * s1, 14, 8, 48 - 28 * c1, 34);
  p.leg(-1, 18 - 26 * s1, 14, 8, 48 + 28 * c1, 34);
  p.spine(-5, -3 * s1, 0);
  p.look(-12, 0, 0); // chin up, clear of the water
  for (const s of [1, -1]) {
    const a = s > 0 ? s1 : -s1;
    p.clav(s, 12, 0);
    p.arm(s, 26 + 14 * a, 60 + 10 * Math.cos(ph + s), 10, 60 - 16 * a, 30);
    p.wrist(s, -12 + 14 * a, 0, 0);
  }
  p.grip(0, 0.12);
  p.mouth = 0.25 + 0.2 * Math.max(0, Math.sin(ph * 0.5)); // breathing hard
}

// ------------------------------------------------------------------------------- chapter 3: smoke, hose, key

/** One sleeve across the nose and mouth, the other arm out low for balance (under the smoke). */
function smokeArms(p, sway, breath) {
  p.clav(1, 12, 10);
  p.clav(-1, 6, 6);
  // left: the forearm brought up across the face
  p.arm(1, 80, 2, 52, 138 + 2 * breath, 20);
  p.wrist(1, 12, 0, 0);
  // right: carried forward and out, feeling the way
  p.arm(-1, 34 + 10 * sway, 20, -8, 46, 20);
  p.wrist(-1, -8, 0, 0);
  p.grip(1, 0.55);
  p.grip(-1, 0.2);
}

function crouchUpper(p, cyc, c, G, pelvisYaw, ms) {
  const sw = Math.cos(cyc);
  const spineYaw = -pelvisYaw * 1.4;
  p.spine(G.lean + 1.5 * Math.cos(2 * cyc), spineYaw, -G.roll * 0.8 * Math.cos(ms));
  p.look(G.look, -(pelvisYaw + spineYaw) * 0.8, 0);
  smokeArms(p, sw, 0);
  p.eyes = 0.35; // narrowed against the smoke
}

/** Standing still under the smoke: down on the haunches, a sleeve over the mouth, looking about. */
function crouch(p, t, c) {
  const ph = c.phase * TAU;
  const b = Math.sin((TAU * t) / 2.6 + ph);
  const w = Math.sin((TAU * t) / 5.1 + ph);
  const G = GAIT.crouchWalk;
  p.hips(0.02 * w, p.rig.hipsY - G.drop - 0.04 + 0.006 * b, -0.02);
  p.pelvis(G.pelvisPitch + 2, 3 * w, 1.5 * w);
  standFeet(p, 1.45, 0.07, -0.06);
  p.spine(G.lean + 1.5 * b, -4 * w, -2 * w);
  p.look(G.look + 2, 16 * Math.sin((TAU * t) / 4.3 + ph), 0);
  smokeArms(p, 0.3 * w, b);
  p.eyes = 0.35;
}

/**
 * Playing a fire hose: a low braced stance (under the smoke), the nozzle held in both hands in front of the right
 * hip. c.aimYaw / c.aimPitch (degrees, set by Humanoid.setAim) swing the trunk and the hands with the jet; c.act
 * (0..1, Humanoid.setAct) is how hard the hose is kicking.
 */
function hose(p, t, c) {
  const b = Math.sin((TAU * t) / 0.9 + c.phase * TAU);
  const kick = c.act || 0;
  const yaw = Math.max(-40, Math.min(40, c.aimYaw || 0));
  const pitch = Math.max(-30, Math.min(40, c.aimPitch || 0));
  const j = kick * 0.012 * Math.sin(t * 31);
  p.hips(0, p.rig.hipsY - 0.31 + 0.006 * b, -0.05 - 0.03 * kick);
  p.pelvis(14, -18, 0);
  p.foot(1, 0.15, A, 0.27, 0, 6);
  p.foot(-1, -0.17, A, -0.3, 6, -34);
  p.spine(20 - 0.25 * pitch - 6 * kick, -10 + 0.5 * yaw, 0);
  p.look(-16, 14 + 0.3 * yaw, 0);
  p.clav(1, 8, 12);
  p.clav(-1, 8, 8);
  const sx = Math.sin(yaw * D) * 0.3;
  const dy = Math.sin(pitch * D) * 0.22;
  // right hand at the back of the nozzle by the hip, left hand forward along it
  p.hand(-1, -0.2 + sx * 0.5 + j, 0.72 + dy * 0.4 + j, 0.24, [-0.9, -0.3, -0.3]);
  p.palm(-1, sx, dy * 2, 1, 1, 0, 0);
  p.hand(1, -0.07 + sx + j, 0.76 + dy + j, 0.5, [0.8, -0.5, -0.2]);
  p.palm(1, sx, dy * 2, 1, -1, 0, 0);
  p.grip(0, 0.92);
  p.eyes = 0.3;
  p.mouth = 0.3 * kick;
}

/**
 * Sending on a Morse key at a desk: standing bent over it, the right hand on the knob (0.35 m to the right, 0.56 m
 * ahead, 0.84 m up: config WIRELESS.key from the keyStand anchor), the left braced on the desk's edge. c.act (0..1)
 * is the key going down.
 */
function keyDesk(p, t, c) {
  const b = Math.sin((TAU * t) / 3.4 + c.phase * TAU);
  const down = c.act || 0;
  const u = c.u;
  p.hips(0.015, p.rig.hipsY - 0.07, -0.04);
  p.pelvis(10, -3, 0);
  standFeet(p, 1.15, 0.03, -0.03);
  p.spine(24 + 1.2 * b, -5, 0);
  p.look(16, -10, 0); // eyes on the key
  p.clav(1, 4, 10);
  p.clav(-1, 6, 12);
  p.hand(-1, -0.35 * u, (0.87 - 0.028 * down) * u, 0.53 * u, [-0.75, -0.3, -0.6]);
  p.palm(-1, 0, -0.3, 1, 0, -1, -0.2);
  p.wrist(-1, 6 + 3 * down, 0, 0);
  p.hand(1, 0.21 * u, 0.83 * u, 0.4 * u, [0.8, -0.3, -0.5]);
  p.palm(1, -0.2, -0.1, 1, 0, -1, 0);
  p.grip(-1, 0.5);
  p.grip(1, 0.25);
}

// ------------------------------------------------------------------------------------------- chapter 4: the sea

/**
 * Swimming in a lifebelt: the body forward in the water, held up at the chest, the chin lifted clear, one arm
 * reaching as the other pulls (a head-up crawl), the legs trailing. c.act (0..1, Humanoid.setAct) is how hard the
 * legs kick. The owner places the group: the shoulders are about 1.1 m above its origin.
 */
function swim(p, t, c) {
  const ph = (TAU * t) / 1.4 + c.phase * TAU;
  const s1 = Math.sin(ph);
  const c1 = Math.cos(ph);
  const kick = 0.3 + 0.7 * (c.act || 0);
  p.hips(0.02 * s1, p.rig.hipsY - 0.05, -0.1);
  p.pelvis(58, 7 * s1, 5 * c1);
  p.spine(6, -9 * s1, 0);
  p.look(-54, 0, 0);
  p.leg(1, -8 + 17 * kick * s1, 8, 6, 12 + 16 * kick * Math.max(0, -c1), 40);
  p.leg(-1, -8 - 17 * kick * s1, 8, 6, 12 + 16 * kick * Math.max(0, c1), 40);
  for (const s of [1, -1]) {
    const a = s > 0 ? s1 : -s1; // +1 reaching forward .. -1 at the end of the pull
    const b = s > 0 ? c1 : -c1;
    p.clav(s, 10 + 6 * a, 8 * a);
    p.arm(s, 115 + 55 * a, 22 - 8 * b, 20, 26 + 44 * Math.max(0, -a), 40);
    p.wrist(s, -6, 0, 0);
  }
  p.grip(0, 0.12);
  p.eyes = 0.2;
  p.mouth = 0.3 + 0.2 * Math.max(0, Math.sin(ph * 0.5)); // breathing hard
}

/**
 * Lying on a piece of wreckage: face down along it, arms spread to its edges and gripping, the legs trailing in
 * the water, the head up to see. The owner places the group: the body lies about 0.9 m above its origin.
 */
function cling(p, t, c) {
  const b = Math.sin((TAU * t) / 3 + c.phase * TAU);
  p.hips(0, p.rig.hipsY - 0.02, -0.25);
  p.pelvis(84, 0, 2 * b);
  p.spine(-8 + b, 0, 0);
  p.look(-46, 14 * Math.sin((TAU * t) / 7), 0);
  p.leg(1, -4, 10, 8, 10 + 4 * b, 40);
  p.leg(-1, -4, 12, 8, 16 - 4 * b, 40);
  for (const s of [1, -1]) {
    p.clav(s, 12, 6);
    p.arm(s, 150, 34, 10, 40, 30);
    p.wrist(s, 10, 0, 0);
  }
  p.grip(0, 0.8);
  p.eyes = 0.3;
  p.mouth = 0.25;
}

// ================================================================================ contact, rescue and the boy
// Shared measures (metres, figure-local unless said otherwise). Every clip below states its origin in the header of
// Humanoid.js; these are the numbers the level places the figures by.

/** Wrist joint to the palm centre (rig units): getBonePosition('handL' / 'handR') and mount('handL' / 'handR'). */
export const PALM = 0.075;
/** ladder: the rungs' plane at z, the hand rung and the foot rungs (heights of their tops), hand / foot spacing. */
export const LADDER = { z: 0.3, hand: 1.55, footL: 0.3, footR: 0.0, handX: 0.2, footX: 0.13 };
/** axe: the right palm to the end of the haft (the left palm) and to the head, along mount('handR') +Y. */
export const AXE = { haft: 0.5, head: 0.25, strike: [0, 1.25, 0.75] };
/** elbowGlass: the pane's plane and the height the elbow goes through it. */
export const GLASS = { z: 0.45, y: 1.3 };
/** boltDraw: the bolt handle at the start and the end of the draw (0.25 m to the figure's right). */
export const BOLT = { x0: -0.05, x1: -0.3, y: 1.15, z: 0.5 };
/** gripReach: the handrail along Z on the figure's LEFT (x, top). */
export const RAIL = { x: 0.45, y: 0.9 };
/** catchHigh: the ring above the feet; hang: the hands 2 * half apart at the origin. landTuck: the ring above the floor. */
export const RING = { y: 2.3, half: 0.08 };
/** hugSide: where the child stands in the frame of the adult playing holdChild / gripReach (k = 1), and his yaw. */
export const HUG = { x: -0.34, z: 0.1, yaw: 80 };
/** rideBrace: where the crouching child (clip `crouch`) is in the adult's frame. */
export const RIDE = { x: 0.56, z: 0.18 };
/** liftChild / mountShoulders: the child stands this far in front of the adult, facing him. The group switch time. */
export const LIFT = { z: 0.45, mountAt: 0.5 };
/** kneelReach: knees on the floor this far behind the edge, the toes, the left hand. */
export const KNEEL = { knee: -0.25, toes: -0.75, handX: 0.35, handZ: -0.05 };

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const _pa = new THREE.Vector3();
const _pn = new THREE.Vector3();
const _pc = new THREE.Vector3();
const _pf = new THREE.Vector3();
const _pd = new THREE.Vector3();
const _pe = new THREE.Vector3();
const _pg = new THREE.Vector3();
const _ph = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qc = new THREE.Quaternion();
const smooth01 = ease;

/** Palm centre of hand s at the rig point (x, y, z), fingers along f, palm facing n; pole = elbow direction. */
function palmAt(p, s, x, y, z, fx, fy, fz, nx, ny, nz, pole) {
  _pf.set(fx, fy, fz).normalize();
  const fxn = _pf.x;
  const fyn = _pf.y;
  const fzn = _pf.z;
  p.hand(s, x - PALM * fxn, y - PALM * fyn, z - PALM * fzn, pole);
  p.palm(s, fxn, fyn, fzn, nx, ny, nz);
}

/**
 * A closed fist round a bar: palm centre at (x, y, z), the bar along a (from the little finger toward the thumb:
 * mount('handL' / 'handR') +Y), the palm facing about n.
 */
function fistAt(p, s, x, y, z, ax, ay, az, nx, ny, nz, pole) {
  _pa.set(ax, ay, az).normalize();
  _pn.set(nx, ny, nz).addScaledVector(_pa, -(nx * _pa.x + ny * _pa.y + nz * _pa.z));
  if (_pn.lengthSq() < 1e-6) _pn.set(0, 0, 1).addScaledVector(_pa, -_pa.z);
  if (_pn.lengthSq() < 1e-6) _pn.set(1, 0, 0);
  _pn.normalize();
  if (s > 0) _pc.crossVectors(_pa, _pn);
  else _pc.crossVectors(_pn, _pa);
  palmAt(p, s, x, y, z, _pc.x, _pc.y, _pc.z, _pn.x, _pn.y, _pn.z, pole);
}

/** Move the whole figure so that the point (lx, ly, lz) of joint j lands on (x, y, z). */
function placeAt(p, j, lx, ly, lz, x, y, z) {
  p.point(j, lx, ly, lz, _pd);
  p.pos.x += x - _pd.x;
  p.pos.y += y - _pd.y;
  p.pos.z += z - _pd.z;
}

/** Turn the whole figure by q about the point (x, y, z). IK goals no longer hold after this: they are dropped. */
function swingAbout(p, q, x, y, z) {
  p.pos.x -= x;
  p.pos.y -= y;
  p.pos.z -= z;
  p.pos.applyQuaternion(q);
  p.pos.x += x;
  p.pos.y += y;
  p.pos.z += z;
  p.q[J.hips].premultiply(q);
  p.hands[0].on = p.hands[1].on = p.feet[0].on = p.feet[1].on = false;
}

/** Lying on the front, head toward +Z; roll + = the right side down. */
function proneRoot(p, roll) {
  p.q[J.hips].setFromAxisAngle(Z_AXIS, roll * D).multiply(_qa.setFromAxisAngle(X_AXIS, Math.PI / 2));
}

/**
 * Kneeling: both knees on the floor at z = kneeZ, the thighs leaning `lean` degrees forward of vertical (negative:
 * sitting back toward the heels), shins and feet flat behind. Sets the root (hips, pelvis pitch / yaw) and the legs.
 */
function kneel(p, kneeZ, lean, pelvisPitch, yaw = 0, spread = 0.1) {
  const L = p.rig.len[J.thighL];
  const S = p.rig.len[J.shinL];
  const hy = 0.055 + L * Math.cos(lean * D);
  const hz = kneeZ + L * Math.sin(lean * D);
  p.pelvis(pelvisPitch, yaw, 0);
  // the hip joints sit 0.06 below the hips (rig.js): put their midpoint at (0, hy, hz)
  _pd.set(0, -0.06, 0).applyQuaternion(p.q[J.hips]);
  p.hips(-_pd.x, hy - _pd.y, hz - _pd.z);
  for (const s of [1, -1]) {
    p.foot(s, s * spread, A + 0.005, kneeZ - S * 0.97, 0, s * 4, [0, -1, 1.2]);
    p.ankle(s, 68);
  }
}

// --- contacts between the two figures, worked out once on a hero and the boy ---------------------------------
// head: the boy's palms on the adult's head (rideShoulders), 'shoulders' mount frame. shin: the boy's mid-shins in
// rideShoulders (the adult's carryShoulders hands), same frame. thigh: under the boy's mid-thighs in piggyback, 'back'
// mount frame. waist: the adult's waist (holdChild) in the hugSide child's frame. hugBack: the hugSide child's
// upper back in the adult's frame. brace: the crouching child's right shoulder (rideBrace). stand: the standing
// child's armpits (liftChild), adult frame. ride: the riding child's armpits, 'shoulders' mount frame.
let _contacts = null;
const MOUNT_SHOULDERS = [0.02, -0.045]; // above / behind the neck joint (Humanoid MOUNTS.shoulders)
const MOUNT_BACK = [0.1, -0.12]; // above the chest joint (rig units) / behind the spine (metres)

export function contacts() {
  if (_contacts) return _contacts;
  const hero = makeRig('m');
  const boy = makeRig('c');
  const HU = { u: 1, female: false, phase: 0, wade: 0, aimYaw: 0, aimPitch: 0, act: 0, strollHands: 'behind' };
  const BU = { ...HU, u: CHILD_RIG.top / CHILD_RIG.height };
  const bs = 1 / BU.u;
  const hp = new Pose(hero);
  const bp = new Pose(boy);
  const tmp = new Pose(boy);
  const V = () => new THREE.Vector3();
  const C = { HU, BU, heroPose: new Pose(hero), heroTmp: new Pose(hero), head: [V(), V()], shin: [V(), V()], thigh: [V(), V()], waist: [V(), V()], hugBack: null, brace: V(), stand: [V(), V()], ride: [V(), V()] };
  _contacts = C;
  const mS = V();
  const v = V();
  // the adult at rest: the top of the head in the 'shoulders' frame
  hp.reset();
  hp.point(J.chest, 0, hero.offsets[J.neck].y + MOUNT_SHOULDERS[0], hero.offsets[J.neck].z + MOUNT_SHOULDERS[1], mS);
  for (let i = 0; i < 2; i++) hp.point(J.head, (i ? -1 : 1) * 0.05, 0.14, 0.05, C.head[i]).sub(mS);
  // the boy riding: mid-shins (front of the shin) and armpits, in his seat frame = the mount frame, metres
  rideShoulders(bp.reset(), 0, BU, tmp);
  for (let i = 0; i < 2; i++) {
    const t = i ? J.thighR : J.thighL;
    bp.point(t + 1, 0, -0.5 * boy.len[t + 1], 0.045, v);
    C.shin[i].copy(v).multiplyScalar(bs);
    bp.point(J.chest, (i ? -1 : 1) * 0.15, 0.1, 0, v);
    C.ride[i].copy(v).multiplyScalar(bs);
  }
  // the boy on the back: under the mid-thighs, 'back' frame
  piggyback(bp.reset(), 0, BU, tmp);
  for (let i = 0; i < 2; i++) {
    const t = i ? J.thighL + 3 : J.thighL;
    bp.point(t, 0, -0.5 * boy.len[t], 0, v);
    C.thigh[i].copy(v).multiplyScalar(bs);
    C.thigh[i].y -= 0.065;
  }
  // the adult holding the child at the hip: the waist, front and back, in the child's frame
  holdChild(hp.reset(), 0, HU, null);
  const toChild = (w) => {
    // adult frame -> the hugSide child's frame (metres)
    w.x -= HUG.x;
    w.z -= HUG.z;
    const cy = Math.cos(-HUG.yaw * D);
    const sy = Math.sin(-HUG.yaw * D);
    const x = w.x * cy + w.z * sy;
    w.z = -w.x * sy + w.z * cy;
    w.x = x;
    return w;
  };
  hp.point(J.spine, -0.02, 0.0, 0.17, C.waist[1]); // front of the belly (his right hand goes here)
  hp.point(J.spine, -0.02, 0.0, -0.17, C.waist[0]); // the small of the back (his left hand)
  toChild(C.waist[0]);
  toChild(C.waist[1]);
  // the child at the hip: his upper back, in the adult's frame
  hugSide(bp.reset(), 0, BU, tmp);
  bp.point(J.chest, -0.02, 0.08, -0.11, v).multiplyScalar(bs);
  const cy = Math.cos(HUG.yaw * D);
  const sy = Math.sin(HUG.yaw * D);
  C.hugBack = new THREE.Vector3(v.x * cy + v.z * sy + HUG.x, v.y, -v.x * sy + v.z * cy + HUG.z);
  // the crouching child's right shoulder
  CLIPS.crouch.pose(bp.reset(), 0, BU, tmp);
  bp.point(J.armR, 0, 0.03, 0, v).multiplyScalar(bs);
  C.brace.set(v.x + RIDE.x, v.y, v.z + RIDE.z);
  // the standing child (idle) facing the adult: his armpits in the adult's frame
  idle(bp.reset(), 0, BU);
  for (let i = 0; i < 2; i++) {
    bp.point(J.chest, (i ? 1 : -1) * 0.155, 0.1, 0, v).multiplyScalar(bs); // (his left is the adult's right)
    C.stand[i].set(-v.x, v.y, LIFT.z - v.z);
  }
  return C;
}

// --- ladder -----------------------------------------------------------------------------------------------------

function ladder(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 3.2 + c.phase * TAU);
  const Z = LADDER.z * u;
  const fy = ((LADDER.footL + LADDER.footR) / 2) * u;
  p.hips(0, fy + p.rig.hipsY - 0.2 - 0.03 * k + 0.004 * b, Z - 0.31 + 0.08 * k);
  p.pelvis(4 + 6 * k, 0, 0);
  for (const s of [1, -1]) {
    const ry = (s > 0 ? LADDER.footL : LADDER.footR) * u;
    p.foot(s, s * LADDER.footX * u, ry + A + 0.01, Z - 0.14, 0, s * 12, [s * 0.75, 0.1, 0.65]);
  }
  p.spine(4 + 8 * k + 1.2 * b, 0, 0);
  p.look(-16 + 28 * k, 72 * k, -8 * k); // up the ladder .. the cheek pressed to the rungs
  for (const s of [1, -1]) {
    p.clav(s, 8 + 8 * k, 4 + 6 * k);
    fistAt(p, s, s * LADDER.handX * u, (LADDER.hand + 0.03) * u, Z - 0.035 * u, -s, 0, 0, 0, -0.35, 1, [s * (0.7 - 0.5 * k), -0.8, -0.1 - 0.1 * k]);
  }
  p.grip(0, 0.84 + 0.14 * k);
  p.eyes = 0.9 * win(k, 0.5, 0.9);
  p.mouth = 0.7 * k;
}

// --- lying at an edge: reachDown, haulUp ------------------------------------------------------------------------

function reachDownPose(p, c, k, b) {
  proneRoot(p, 6 + 14 * k);
  p.hips(0.186, 0.12, -0.46);
  p.spine(-10 + b, 0, 4 * k);
  p.look(-36 + 24 * k, -10 * k, 0);
  p.leg(1, 7, 9, 14, 5, 70);
  p.leg(-1, 7 - 7 * k, 12, 16, 7, 70); // (less as the body rolls on to its right side: the foot stays above the floor)
  p.clav(1, 6, 4);
  p.clav(-1, 8 + 22 * k, 10 + 20 * k);
  placeAt(p, J.armR, 0, 0, 0, 0, 0.095 - 0.035 * k, 0.03 + 0.1 * k);
  p.world(J.armR, _pe);
  const hx = _pe.x - 0.05 * (1 - k);
  const hy = _pe.y - lerp(0.55, 0.632, k);
  const hz = _pe.z + lerp(0.1, 0.05, k);
  palmAt(p, -1, hx, hy, hz, 0, -1, 0.08, lerp(1, 0.1, k), lerp(0, -0.2, k), lerp(0.3, 1, k), [-0.6, 0.15, -0.8]);
  // the left hand flat on the floor, its fingers over the edge
  palmAt(p, 1, _pe.x + 0.66, 0.025, -0.04, 0.1, -0.25, 1, 0, -1, 0.15, [0.5, 0.8, -0.3]);
  p.grip(-1, lerp(0.32, 0.12, k));
  p.grip(1, 0.55);
}

function reachDown(p, t, c) {
  const b = Math.sin((TAU * t) / 2.4 + c.phase * TAU);
  reachDownPose(p, c, c.act || 0, b);
  p.mouth = 0.6 * (c.act || 0);
}

function kHaul0(p, t, c) {
  reachDownPose(p, c, 1, 0);
}
function kHaul1(p, t, c) {
  // rolled on to the left hip, the right arm bent, the hand coming up to the edge
  proneRoot(p, -32);
  p.hips(0.186, 0.17, -0.5);
  p.spine(-14, 12, 0);
  p.look(-16, -16, 0);
  p.leg(1, 34, 10, 10, 70, 60);
  p.leg(-1, 12, 14, 10, 34, 60);
  p.clav(-1, 16, 4);
  p.clav(1, 6, 0);
  placeAt(p, J.armR, 0, 0, 0, -0.03, 0.2, -0.03);
  p.world(J.armR, _pe);
  palmAt(p, -1, _pe.x - 0.06, _pe.y + 0.02, _pe.z + 0.2, 0, 1, 0.4, 0.2, 0, 1, [-0.6, -0.6, -0.4]);
  palmAt(p, 1, _pe.x + 0.42, 0.025, -0.12, 0.2, -0.3, 1, 0, -1, 0.1, [0.8, 0.6, -0.3]);
  p.grip(-1, 0.7);
  p.grip(1, 0.55);
  p.mouth = 1.4;
}
function kHaul2(p, t, c) {
  // up on the knees, bent forward, drawing the load up and back
  kneel(p, -0.28, 8, 46, -10);
  p.spine(30, -10, 0);
  p.look(8, -10, 0);
  p.clav(-1, 10, 4);
  p.clav(1, 8, 6);
  palmAt(p, -1, -0.17, 0.42, 0.14, 0, 0.6, 1, 0.3, 0, 1, [-0.7, -0.6, -0.3]);
  palmAt(p, 1, 0.02, 0.4, 0.22, -0.2, 0.3, 1, -0.5, 0, 0.8, [0.7, -0.6, -0.3]);
  p.grip(0, 0.7);
  p.mouth = 1.2;
}
function kHaul3(p, t, c) {
  // kneeling upright, the load held up in front of the chest
  kneel(p, -0.3, 4, 3, -6);
  p.spine(2, -6, 0);
  p.look(-4, -10, 0);
  p.clav(-1, 8, 6);
  p.clav(1, 4, 4);
  palmAt(p, -1, -0.17, 0.98, 0.1, 0, 1, 0.2, 0.3, 0, 1, [-0.8, -0.5, -0.2]);
  palmAt(p, 1, 0.0, 0.86, 0.16, -0.6, 0.4, 0.6, -0.4, 0, 0.9, [0.8, -0.5, -0.3]);
  p.grip(0, 0.72);
  p.mouth = 0.8;
}
const HAUL_KEYS = [
  [0, kHaul0],
  [0.4, kHaul1],
  [0.85, kHaul2],
  [1.2, kHaul3],
  [1.4, kHaul3],
];

// --- kneeling at a hole: kneelReach, kneelHaul ------------------------------------------------------------------

function kneelReachPose(p, c, k, b) {
  const u = c.u;
  // sitting back toward the heels, the trunk folded down over the edge
  kneel(p, KNEEL.knee * u, lerp(-26, -4, k), lerp(60, 84, k) + b, 6 * k, 0.11);
  p.spine(lerp(38, 60, k), 6 * k, lerp(6, 16, k));
  p.look(lerp(-14, -30, k), -12 * k, 0); // into the hole
  p.clav(1, 6, 8);
  p.clav(-1, 10 + 20 * k, 14 + 22 * k);
  // the left hand flat on the floor beside the edge, taking the weight
  palmAt(p, 1, KNEEL.handX * u, 0.025, KNEEL.handZ * u, 0.1, 0, 1, 0, -1, 0, [0.7, 0.5, -0.5]);
  // the right arm hanging into the hole
  p.world(J.armR, _pe);
  palmAt(p, -1, _pe.x - 0.03 * (1 - k), _pe.y - lerp(0.56, 0.632, k), Math.max(_pe.z + 0.04, 0.06 * u), 0, -1, 0.08, lerp(1, 0.1, k), lerp(0, -0.2, k), lerp(0.3, 1, k), [-0.6, 0.2, -0.8]);
  p.grip(1, 0.2);
  p.grip(-1, lerp(0.32, 0.12, k));
}

function kneelReach(p, t, c) {
  const b = Math.sin((TAU * t) / 2.2 + c.phase * TAU);
  kneelReachPose(p, c, c.act || 0, b);
  p.mouth = 0.7 * (c.act || 0);
}

function kKH0(p, t, c) {
  kneelReachPose(p, c, 1, 0);
}
function kKH1(p, t, c) {
  // sitting back on the heels, the right arm hauling straight up, the hand at the edge
  const u = c.u;
  kneel(p, KNEEL.knee * u, -38, 22, -4, 0.11);
  p.spine(18, -6, 4);
  p.look(16, -8, 0);
  p.clav(-1, 18, 6);
  p.clav(1, 6, 4);
  palmAt(p, -1, -0.12, 0.2, 0.06 * u, 0, 1, 0.3, 0.3, 0, 1, [-0.7, -0.5, -0.4]);
  palmAt(p, 1, KNEEL.handX * u * 0.8, 0.03, KNEEL.handZ * u - 0.08, 0.1, 0, 1, 0, -1, 0, [0.7, 0.5, -0.5]);
  p.grip(-1, 0.75);
  p.grip(1, 0.25);
  p.mouth = 1.5;
}
function kKH2(p, t, c) {
  // rising on the knees, the load drawn up in front of the chest
  const u = c.u;
  kneel(p, KNEEL.knee * u, -4, 12, -4, 0.11);
  p.spine(8, -4, 0);
  p.look(10, -6, 0);
  p.clav(-1, 10, 6);
  p.clav(1, 8, 8);
  palmAt(p, -1, -0.12, 0.7, 0.0, 0, 1, 0.4, 0.4, 0, 1, [-0.8, -0.5, -0.2]);
  palmAt(p, 1, 0.06, 0.62, 0.1, -0.4, 0.3, 0.8, -0.4, 0, 0.9, [0.8, -0.5, -0.3]);
  p.grip(0, 0.72);
  p.mouth = 1;
}
function kKH3(p, t, c) {
  // kneeling upright, both arms forward at chest height holding the load
  const u = c.u;
  kneel(p, KNEEL.knee * u, 2, 3, 0, 0.11);
  p.spine(3, 0, 0);
  p.look(4, 0, 0);
  p.clav(-1, 6, 10);
  p.clav(1, 6, 10);
  palmAt(p, -1, -0.12, 1.0, 0.1, 0.2, 0.3, 1, 0.5, 0, 0.8, [-0.8, -0.6, -0.1]);
  palmAt(p, 1, 0.12, 0.98, 0.12, -0.2, 0.3, 1, -0.5, 0, 0.8, [0.8, -0.6, -0.1]);
  p.grip(0, 0.72);
  p.mouth = 0.5;
}
const KNEEL_HAUL_KEYS = [
  [0, kKH0],
  [0.4, kKH1],
  [0.85, kKH2],
  [1.15, kKH3],
  [1.3, kKH3],
];

// --- the axe ----------------------------------------------------------------------------------------------------

const _axA = new THREE.Vector3();

/** Both hands on the haft: right palm at (rx, ry, rz), the haft along a toward the head; the whole turned by yaw. */
function axeHands(p, c, rx, ry, rz, ax, ay, az, yaw) {
  const cy = Math.cos(yaw * D);
  const sy = Math.sin(yaw * D);
  const x = rx * cy + rz * sy;
  const z = -rx * sy + rz * cy;
  _axA.set(ax * cy + az * sy, ay, -ax * sy + az * cy).normalize();
  const ux = _axA.x;
  const uy = _axA.y;
  const uz = _axA.z;
  // the right fist, palm toward the head side and the front; the left fist at the end, palm the other way
  fistAt(p, -1, x, ry, z, ux, uy, uz, sy, -0.6, cy, [-0.6, -0.7, -0.3]);
  const L = AXE.haft * c.u;
  fistAt(p, 1, x - ux * L, ry - uy * L, z - uz * L, ux, uy, uz, -sy, 0.6, -cy, [0.6, -0.7, -0.3]);
  p.grip(0, 0.92);
}

/** The stance: k 0 at rest .. 1 wound up, lean 0 .. 1 the blow delivered (weight forward). */
function axeStance(p, c, k, lean, yaw, pitch, b) {
  p.hips(-0.03 * k + 0.02 * lean, p.rig.hipsY - 0.035 - 0.03 * k - 0.05 * lean + 0.004 * b, 0.01 - 0.06 * k + 0.02 * lean);
  const py = -12 - 16 * k + 18 * lean + 0.55 * yaw;
  p.pelvis(3 - 2 * k + 8 * lean, py, 0);
  p.foot(1, 0.14, A, 0.17, 0, 14);
  p.foot(-1, -0.17, A + 0.012 * lean, -0.19, 8 * lean, -34);
  const sy = -10 - 14 * k + 16 * lean + 0.45 * yaw;
  p.spine(4 - 9 * k + 18 * lean - 0.3 * pitch, sy, 0);
  p.look(4 + 6 * lean - 0.5 * pitch, yaw - py - sy, 0); // eyes stay on the spot the blow will fall
  p.clav(1, 6, 8 + 6 * lean);
  p.clav(-1, 6 + 10 * k, 6);
}

const AXE_REST = [-0.22, 0.86, 0.33, -0.45, -0.8, 0.35];
const AXE_WOUND = [-0.17, 1.6, 0.08, -0.25, 0.45, -0.86];
const AXE_OVER = [-0.1, 1.84, 0.26, -0.08, 0.97, 0.15];

function axeAt(p, c, P, yaw) {
  axeHands(p, c, P[0], P[1], P[2], P[3], P[4], P[5], yaw);
}
const _ax6 = [0, 0, 0, 0, 0, 0];
function lerp6(a, b, w, out = _ax6) {
  for (let i = 0; i < 6; i++) out[i] = a[i] + (b[i] - a[i]) * w;
  return out;
}

function axeReady(p, t, c) {
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 2.6 + c.phase * TAU);
  const yaw = Math.max(-60, Math.min(60, c.aimYaw || 0));
  const pitch = Math.max(-30, Math.min(30, c.aimPitch || 0));
  axeStance(p, c, k, 0, yaw, pitch, b);
  axeAt(p, c, lerp6(AXE_REST, AXE_WOUND, ease(k)), yaw);
  p.mouth = 0.3 * k;
}

const _axI = [0, 0, 0, 0, 0, 0];
function axeStrike(p, t, c) {
  const u = c.u;
  const yaw = Math.max(-60, Math.min(60, c.aimYaw || 0));
  const pitch = Math.max(-30, Math.min(30, c.aimPitch || 0));
  // the blow lands with the head at AXE.strike (raised or lowered by the pitch)
  // (the haft slopes up to the head, so its end comes in front of the belt, clear of the body)
  const ay = 0.55;
  const az = 0.835;
  const hy = (AXE.strike[1] + 0.5 * Math.sin(pitch * D)) * u;
  const hz = AXE.strike[2] * u;
  _axI[0] = 0;
  _axI[1] = hy - ay * AXE.head * u;
  _axI[2] = hz - az * AXE.head * u;
  _axI[3] = 0;
  _axI[4] = ay;
  _axI[5] = az;
  const a = win(t, 0, 0.08);
  const d = clamp01((t - 0.08) / 0.08);
  const judder = t > 0.16 && t < 0.24 ? Math.exp(-(t - 0.16) * 30) * Math.sin((t - 0.16) * 90) * 0.02 : 0;
  const recoil = win(t, 0.2, 0.26) * (1 - win(t, 0.26, 0.34));
  const rest = win(t, 0.27, 0.45);
  let P;
  if (t < 0.08) P = lerp6(AXE_WOUND, AXE_OVER, a * a);
  else if (t < 0.2) P = lerp6(AXE_OVER, _axI, d * d);
  else P = lerp6(_axI, AXE_REST, rest);
  P[1] += judder + 0.05 * recoil;
  P[2] -= 0.04 * recoil;
  const k = t < 0.08 ? 1 - 0.5 * a : t < 0.16 ? 0.5 * (1 - d) : 0;
  const lean = t < 0.16 ? (t < 0.08 ? 0 : d * d) : 1 - rest;
  axeStance(p, c, k, lean, yaw, pitch, 0);
  axeAt(p, c, P, yaw);
  p.mouth = 2 * win(t, 0.06, 0.12) * (1 - win(t, 0.24, 0.36));
}

// --- the glass, the bolt ----------------------------------------------------------------------------------------

function elbowGlass(p, t, c) {
  const wind = win(t, 0, 0.16);
  const thrust = win(t, 0.16, 0.25);
  const back = win(t, 0.36, 0.52);
  const k = thrust * (1 - back); // the elbow through the pane
  const w0 = wind * (1 - thrust); // drawn back
  const away = Math.max(k, w0 * 0.8, (1 - win(t, 0.5, 0.65)) * wind);
  const sh = win(t, 0.42, 0.5) * (1 - win(t, 0.64, 0.7));
  const shake = sh * Math.sin(t * 55);
  const step = win(t, 0.08, 0.24) * (1 - win(t, 0.5, 0.68));
  p.hips(0.0, p.rig.hipsY - 0.03 - 0.03 * k, 0.02 + 0.1 * step - 0.03 * w0);
  p.pelvis(2 + 3 * k, 10 + 14 * k - 12 * w0, 0);
  p.foot(1, 0.12, A, 0.0, 0, 12);
  p.foot(-1, -0.13, A + 0.04 * Math.sin(Math.PI * win(t, 0.06, 0.2)), lerp(-0.02, 0.2, step), 0, -8);
  p.spine(4 + 4 * k, 10 + 26 * k - 18 * w0, -4 * k);
  p.look(16 * away, 62 * away, 0); // the face turned away to the left and down
  p.clav(-1, 8 + 6 * k, 14 * k - 6 * w0);
  p.clav(1, 4, 4);
  // the right arm folded, the elbow leading; afterwards it hangs and is shaken
  const fold = Math.max(k, w0, 1 - back);
  const flex = lerp(lerp(20, 50, w0), 86, k) * fold + (1 - fold) * (22 + 6 * shake);
  const abd = lerp(lerp(14, 14, w0), 52, k) * fold + (1 - fold) * (14 + 10 * shake);
  const elbow = lerp(lerp(30, 150, w0), 142, k) * fold + (1 - fold) * (34 + 14 * shake);
  p.arm(-1, flex, abd, lerp(10, 30, fold), elbow, 20 * fold);
  p.wrist(-1, 20 * fold + 18 * shake, 0, 0);
  hangArm(p, 1, 0, 6 + 14 * k, 14 + 10 * k);
  p.grip(-1, 0.8 * fold + 0.3 * (1 - fold));
  p.grip(1, 0.3 + 0.3 * k);
  p.eyes = Math.max(win(t, 0.12, 0.18) * (1 - win(t, 0.4, 0.5)), 0.4 * sh);
  p.mouth = 1.6 * win(t, 0.2, 0.26) * (1 - win(t, 0.5, 0.62)) + 0.6 * sh;
}

function boltDraw(p, t, c) {
  const u = c.u;
  const reach = win(t, 0, 0.24);
  const h1 = win(t, 0.26, 0.48);
  const h2 = win(t, 0.62, 0.86);
  const let1 = win(t, 0.48, 0.6) * (1 - h2); // easing off between the heaves
  const heave = Math.max(Math.sin(Math.PI * clamp01((t - 0.26) / 0.22)), Math.sin(Math.PI * clamp01((t - 0.62) / 0.24)));
  const along = 0.5 * h1 + 0.5 * h2; // 0 .. 1 of the draw
  const bx = lerp(BOLT.x0, BOLT.x1, along) * u;
  p.hips(-0.04 * along - 0.03 * heave, p.rig.hipsY - 0.03 - 0.04 * heave, 0.04 * reach);
  p.pelvis(4 + 4 * reach, -8 - 16 * along, -4 * heave);
  p.foot(1, 0.13, A, 0.08, 0, 14);
  p.foot(-1, -0.16, A, -0.1, 0, -22);
  p.spine(6 * reach - 4 * heave, -10 * along - 6 * heave, -6 * heave);
  p.look(14, 6 - 14 * along, 0);
  p.clav(-1, 6 + 6 * heave, 10 * reach - 6 * heave);
  at(p, J.hips, -0.2, -0.1, 0.05);
  const hx = lerp(_v.x, bx, reach);
  const hy = lerp(_v.y, BOLT.y * u, reach) + Math.sin(reach * Math.PI) * 0.05;
  const hz = lerp(_v.z, (BOLT.z - 0.02) * u, reach);
  fistAt(p, -1, hx, hy, hz, 0, 1, 0, 1, 0, 0.2 + 0.2 * let1, [-0.8, -0.5, -0.3]);
  hangArm(p, 1, 0, 8 + 10 * heave, 12 + 12 * heave);
  p.grip(-1, lerp(0.3, 0.9, win(t, 0.2, 0.27)) - 0.25 * let1);
  p.grip(1, 0.3 + 0.4 * heave);
  p.mouth = 1.4 * heave;
}

// --- the rising platform, low under water -----------------------------------------------------------------------

function rideBrace(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const j = 0.004 * Math.sin(t * 37) + 0.003 * Math.sin(t * 23);
  p.hips(0.04, p.rig.hipsY - lerp(0.42, 0.6, k) + j, -0.08);
  p.pelvis(lerp(32, 52, k), 8, 0);
  p.foot(1, 0.27, A, 0.1, 0, 24, [0.7, 0, 1]);
  p.foot(-1, -0.29, A, -0.02, 0, -26, [-0.7, 0, 1]);
  p.spine(lerp(24, 30, k), 4, -3);
  p.look(lerp(-52, -66, k), -6, 0); // head up, watching what is coming
  p.clav(-1, 8, 8);
  p.clav(1, 10, 4);
  palmAt(p, -1, -0.36, 0.022, 0.3, 0.15, 0, 1, 0, -1, 0, [-0.6, 0.3, -0.7]);
  const C = contacts();
  palmAt(p, 1, C.brace.x * u, (C.brace.y + 0.05) * u, C.brace.z * u, -0.3, 0, 1, 0, -1, 0, [0.7, 0.2, -0.6]);
  p.grip(-1, 0.1);
  p.grip(1, 0.6);
  p.mouth = 0.5 * k;
}

function duck(p, t, c) {
  const b = Math.sin((TAU * t) / 1.2 + c.phase * TAU);
  kneel(p, 0.02, -58, 62 + b, 0, 0.13);
  p.spine(30, 0, 0);
  p.look(38, -6, 0); // head down between the shoulders
  p.clav(1, 18, 10);
  p.clav(-1, 14, 14);
  palmAt(p, -1, -0.17, 0.022, 0.42, 0.2, 0, 1, 0, -1, 0, [-0.8, 0.4, -0.3]);
  // the left arm over the back of the head, the palm on it
  p.point(J.head, 0.0, 0.11, -0.07, _pe);
  p.point(J.head, 0, 0.02, 0, _pg);
  _pg.sub(_pe);
  palmAt(p, 1, _pe.x, _pe.y, _pe.z, -1, 0, 0.3, _pg.x, _pg.y, _pg.z, [1, 0.5, -0.2]);
  p.grip(-1, 0.15);
  p.grip(1, 0.3);
  p.eyes = 0.8;
  p.mouth = 0.3;
}

// --- leap: dive and roll ------------------------------------------------------------------------------------------

function kLeap0(p, t, c) {
  p.hips(0, p.rig.hipsY - 0.36, -0.06);
  p.pelvis(30, 0, 0);
  standFeet(p, 1.3, 0.08, -0.08);
  p.spine(28, 0, 0);
  p.look(-30, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 4, 6);
    p.arm(s, -28, 14, 0, 30);
    p.wrist(s, 10, 0, 0);
  }
  p.grip(0, 0.4);
}
function kLeap1(p, t, c) {
  p.hips(0, p.rig.hipsY - 0.12, 0.14);
  p.pelvis(52, 0, 0);
  p.foot(1, 0.1, A + 0.06, -0.28, 55, 9);
  p.foot(-1, -0.1, A + 0.03, -0.2, 48, -9);
  p.spine(16, 0, 0);
  p.look(-46, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 12, 8);
    p.arm(s, 120, 22, 0, 16);
    p.wrist(s, -10, 0, 0);
  }
  p.grip(0, 0.15);
  p.mouth = 1;
}
function kLeap2(p, t, c) {
  // flat in the air, arms out ahead
  p.hips(0, p.rig.hipsY - 0.08, 0.1);
  p.pelvis(86, 0, 0);
  p.leg(1, -4, 6, 4, 6, 50);
  p.leg(-1, -6, 7, 4, 10, 50);
  p.spine(-4, 0, 0);
  p.look(-58, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 16, 6);
    p.arm(s, 156, 30, 0, 10);
    p.wrist(s, -10, 0, 0);
  }
  p.grip(0, 0.1);
  p.mouth = 0.6;
}
function kLeap3(p, t, c) {
  // tucked, going over the left shoulder
  p.pelvis(150, 10, -28);
  p.hips(0.05, 0.52, 0.1);
  p.leg(1, 112, 10, 0, 128, 30);
  p.leg(-1, 104, 10, 0, 122, 30);
  p.spine(40, 0, 0);
  p.look(40, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 10, 14);
    p.arm(s, 70, 30, 0, 100);
  }
  p.grip(0, 0.6);
  p.eyes = 0.7;
}
function kLeap4(p, t, c) {
  // on the back, rolling over
  p.pelvis(235, 6, -14);
  p.hips(0.02, 0.3, 0.05);
  p.leg(1, 118, 12, 0, 120, 30);
  p.leg(-1, 108, 10, 0, 118, 30);
  p.spine(42, 0, 0);
  p.look(36, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 10, 12);
    p.arm(s, 50, 34, 0, 96);
  }
  p.grip(0, 0.6);
}
function kLeap5(p, t, c) {
  // coming up over the feet
  p.pelvis(318, 0, -4);
  p.hips(0, 0.34, 0.06);
  p.leg(1, 120, 12, 6, 132, 10);
  p.leg(-1, 110, 10, 6, 136, 30);
  p.spine(36, 0, 0);
  p.look(10, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 8, 10);
    p.arm(s, 40, 26, 0, 60);
  }
  p.grip(0, 0.45);
}
function kOneKnee(p, t, c) {
  // on one knee: the right knee down, the left foot forward
  const L = p.rig.len[J.thighL];
  p.pelvis(6, 4, 0);
  _pd.set(0, -0.06, 0).applyQuaternion(p.q[J.hips]);
  p.hips(-_pd.x, 0.055 + L - _pd.y, -0.02 - _pd.z);
  p.foot(1, 0.15, A, 0.4, 0, 12, [0.2, 0.3, 1]);
  p.foot(-1, -0.11, A + 0.005, -0.02 - p.rig.len[J.shinL] * 0.97, 0, -6, [0, -1, 1.2]);
  p.ankle(-1, 60);
  p.spine(10, 0, 0);
  p.look(-6, 0, 0);
  p.clav(1, 6, 6);
  p.clav(-1, 6, 4);
  palmAt(p, 1, 0.17, 0.58, 0.36, 0, -0.6, 0.8, 0, -1, 0, [0.6, -0.2, -0.8]);
  hangArm(p, -1, 0, 18, 18);
  p.grip(0, 0.35);
}
const LEAP_KEYS = [
  [0, kLeap0],
  [0.12, kLeap1],
  [0.3, kLeap2],
  [0.48, kLeap3],
  [0.62, kLeap4],
  [0.76, kLeap5],
  [0.9, kOneKnee],
  [1.0, kOneKnee],
];

// --- holding the child against a blast ----------------------------------------------------------------------------

export const FRAME = { x: 0.4, y: 1.42, z: 0.1 };

function holdChild(p, t, c) {
  const u = c.u;
  const b = Math.sin((TAU * t) / 1.1 + c.phase * TAU);
  const j = 0.006 * Math.sin(t * 29); // the water batters him
  p.hips(0.02 + j, p.rig.hipsY - 0.13, -0.02);
  p.pelvis(10, -28, 4);
  p.foot(1, 0.26, A, 0.16, 0, 6, [0.5, 0, 1]);
  p.foot(-1, -0.08, A, -0.36, 0, -50, [-0.6, 0, 0.8]);
  p.spine(14 + b, -10, 6);
  p.look(26, -55, 6); // turned away from the water and down
  p.clav(1, 14, 10);
  p.clav(-1, 6, 12);
  // the left hand flat on the jamb
  palmAt(p, 1, FRAME.x * u - 0.02, FRAME.y * u, FRAME.z * u, 0, 1, 0.15, 1, 0, 0, [0.4, -1, -0.4]);
  // the right arm wrapped round the child's back, pulling him in
  const C = c.u && _contacts && _contacts.hugBack ? _contacts.hugBack : null;
  if (C) palmAt(p, -1, C.x * u, C.y * u, C.z * u, 0.6, -0.2, -0.8, 0.85, 0, 0.5, [-0.7, -0.4, 0.4]);
  else hangArm(p, -1, 0, 10, 20);
  p.grip(1, 0.1);
  p.grip(-1, 0.55);
  p.eyes = 0.8;
  p.mouth = 0.5;
}

// --- the banister rescue -----------------------------------------------------------------------------------------

function gripReach(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 1.3 + c.phase * TAU);
  const strain = (1 - k) * 0.006 * Math.sin(t * 31);
  p.hips(lerp(-0.1, 0.02, k), p.rig.hipsY - lerp(0.16, 0.12, k), lerp(0.0, -0.02, k));
  p.pelvis(lerp(14, 10, k), lerp(-12, -28, k), lerp(14, 4, k));
  p.foot(1, 0.22, A, 0.08, 0, 14, [0.5, 0, 1]);
  p.foot(-1, lerp(-0.42, -0.24, k), A, lerp(0.02, -0.2, k), 0, lerp(-28, -48, k), [-0.6, 0, 0.8]);
  p.spine(lerp(22, 10, k) + b, lerp(-8, -12, k), lerp(28, 6, k) + 100 * strain);
  p.look(lerp(34, 24, k), lerp(-26, -40, k), lerp(-10, 0, k));
  p.clav(1, lerp(18, 10, k), 6);
  p.clav(-1, lerp(14, 6, k), lerp(20, 10, k));
  // the left hand locked on the rail
  fistAt(p, 1, RAIL.x * u - 0.012, (RAIL.y + 0.035) * u, 0.04 * u, 0, 0, 1, 0.3, -1, 0, [1, 0.1, -0.5]);
  // the right arm: out and down over the water .. round the child's back
  const C = contacts();
  _pe.set(-0.98 * u, 0.32 * u, 0.1 * u);
  _pg.copy(C.hugBack).multiplyScalar(u);
  _pe.lerp(_pg, ease(k));
  palmAt(p, -1, _pe.x, _pe.y, _pe.z, lerp(-0.4, 0.6, k), lerp(-1, -0.2, k), lerp(0.1, -0.8, k), lerp(0, 0.85, k), lerp(0, 0, k), lerp(1, 0.5, k), [lerp(-0.2, -0.7, k), lerp(0.2, -0.4, k), lerp(-1, 0.4, k)]);
  p.grip(1, 0.9);
  p.grip(-1, lerp(0.7, 0.55, k));
  p.mouth = lerp(1.5, 0.4, k);
  p.eyes = 0.2 * (1 - k);
}

// --- the ring: catchHigh, hang, landTuck ----------------------------------------------------------------------------

/** kick: 0..1 per leg [left, right] - a leg drawn up, feeling for a footing (hang alternates them; the keys pass none). */
function hangPose(p, c, k, swing, b, kick = null) {
  const u = c.u;
  const lag = -0.22 * swing;
  p.pelvis(-2 - 0.3 * lag, 0, 0);
  p.hips(0, -1.1, 0);
  p.spine(-3 - 0.2 * lag, 0, 0);
  p.look(-10 + 6 * k, 0, 0);
  for (const s of [1, -1]) {
    const kk = kick ? kick[s > 0 ? 0 : 1] * (1 - k) : 0;
    p.leg(s, lerp(3, 104, k) + lag + 3 * b * s + 16 * kk, lerp(5, 12, k), 5, lerp(6, 118, k) + 0.15 * Math.abs(swing) + 34 * kk, lerp(30, 16, k) - 12 * kk);
    p.clav(s, 26, 2);
  }
  // the shoulders an arm's length under the hands
  const reach = p.rig.len[J.armL] + p.rig.len[J.foreL] + PALM;
  placeAt(p, J.armL, -(p.rig.shoulderX - 0.0), 0, 0.012, 0, -0.975 * reach, 0.0);
  for (const s of [1, -1]) palmAt(p, s, s * RING.half * u, 0, 0, 0, 1, 0.3, 0, -0.3, 1, [s * 0.4, 0, -1]);
  p.grip(0, 0.92);
  if (swing) swingAbout(p, _qb.setFromAxisAngle(X_AXIS, -swing * D), 0, 0, 0);
}

const _hk = [0, 0];
function hang(p, t, c) {
  const b = Math.sin((TAU * t) / 2.7 + c.phase * TAU);
  // the legs are not dead weight: one and then the other draws up, feeling for a footing (twice a loop; both straight
  // at t = 0, where catchHigh hands over)
  const a = (2 * TAU * t) / 2.7 + c.phase * TAU;
  _hk[0] = (0.5 - 0.5 * Math.cos(a)) * Math.max(0, Math.sin(a * 0.5)) ** 0.5;
  _hk[1] = (0.5 - 0.5 * Math.cos(a)) * Math.max(0, -Math.sin(a * 0.5)) ** 0.5;
  hangPose(p, c, c.act || 0, c.aimPitch || 0, b, _hk);
  p.mouth = 0.4;
}

function kCatch0(p, t, c) {
  idle(p, 0, c);
}
function kCatch1(p, t, c) {
  // the dip
  p.hips(0, p.rig.hipsY - 0.17, -0.03);
  p.pelvis(16, 0, 0);
  standFeet(p, 1.15);
  p.spine(14, 0, 0);
  p.look(-30, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 4, 4);
    p.arm(s, -20, 16, 0, 30);
  }
  p.grip(0, 0.3);
}
function kCatch2(p, t, c) {
  // in the air, stretched up, the hands reaching for the ring
  const u = c.u;
  p.hips(0, p.rig.hipsY + 0.12, 0);
  p.pelvis(-2, 0, 0);
  p.foot(1, 0.1, A + 0.16, -0.03, 50, 8);
  p.foot(-1, -0.1, A + 0.14, -0.05, 46, -8);
  p.spine(-4, 0, 0);
  p.look(-36, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 28, 2);
    palmAt(p, s, s * (RING.half + 0.03) * u, (RING.y - 0.06) * u, 0.03, 0, 1, 0.2, 0, -0.3, 1, [s * 0.5, 0, -1]);
  }
  p.grip(0, 0.2);
  p.mouth = 1;
}
function kCatch3(p, t, c) {
  hangPose(p, c, 0, 0, 0);
  p.pos.y += RING.y * c.u;
  // (the hands' IK goals were recorded before the lift: drop them so a blend does not pull the hands back down)
  p.hands[0].on = p.hands[1].on = false;
}
const CATCH_KEYS = [
  [0, kCatch0],
  [0.12, kCatch1],
  [0.3, kCatch2],
  [0.44, kCatch3],
  [0.5, kCatch3],
];

function kLand0(p, t, c) {
  // legs reaching for the floor, arms coming down
  p.hips(0, p.rig.hipsY - 0.03, 0.02);
  p.pelvis(6, 0, 0);
  p.foot(1, 0.12, A, 0.04, 20, 9);
  p.foot(-1, -0.12, A, 0.0, 20, -9);
  p.spine(6, 0, 0);
  p.look(10, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 14, 6);
    p.arm(s, 40, 40, 0, 40);
  }
  p.grip(0, 0.2);
}
function kLand1(p, t, c) {
  // the knees take it
  p.hips(0, p.rig.hipsY - 0.3, -0.04);
  p.pelvis(26, 0, 0);
  p.foot(1, 0.14, A, 0.06, 0, 12);
  p.foot(-1, -0.14, A, 0.02, 0, -12);
  p.spine(26, 0, 0);
  p.look(-16, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 10, 10);
    p.arm(s, 50, 30, 0, 40);
  }
  p.grip(0, 0.3);
  p.mouth = 1;
}
function kLand2(p, t, c) {
  // a step forward with the left foot to catch the balance
  p.hips(0, p.rig.hipsY - 0.06, 0.12);
  p.pelvis(6, -4, 0);
  p.foot(1, 0.12, A, 0.36, 0, 10);
  p.foot(-1, -0.12, A + 0.02, 0.0, 16, -10);
  p.spine(8, 0, 0);
  p.look(-2, 0, 0);
  hangArm(p, 1, 0, 14, 16);
  hangArm(p, -1, 0, 20, 16);
}
function landTuck(p, t, c, tmp) {
  const u = c.u;
  // the fall from the ring: the hang pose with the knees up, the hands at RING.y above the floor
  hangPose(tmp.reset(), c, 1, 0, 0);
  tmp.pos.y += RING.y * u;
  tmp.world(J.footL, _pe);
  const drop = Math.max(0.05, (_pe.y - A) / u); // metres to fall
  const tf = Math.sqrt((2 * drop) / 9.81);
  if (t < tf) {
    const w = ease(t / tf);
    tmp.pos.y -= 0.5 * 9.81 * t * t * u;
    kLand0(p.reset(), t, c);
    p.pos.y += (drop - 0.5 * 9.81 * t * t) * u;
    p.hands[0].on = p.hands[1].on = p.feet[0].on = p.feet[1].on = false;
    tmp.mix(p, w);
    p.copy(tmp);
    return;
  }
  const keys = _landKeys;
  keys[0][0] = tf;
  keys[1][0] = tf + 0.12;
  keys[2][0] = tf + 0.32;
  keyed(keys, p, t, c, tmp);
}
const _landKeys = [
  [0.45, kLand0],
  [0.57, kLand1],
  [0.77, kLand2],
  [0.95, (p, t, c) => idle(p, 0, c)],
];

function shieldFace(p, t, c) {
  const k = easeOut(t / 0.22);
  const b = Math.sin(t * 7) * 0.3;
  p.hips(0.0, p.rig.hipsY - 0.02 - 0.05 * k, -0.02 * k);
  p.pelvis(2 + 4 * k, -12 * k, 0);
  standFeet(p, 1 + 0.25 * k, 0.015 + 0.06 * k, -0.01 - 0.05 * k);
  p.spine(2 + 10 * k, -12 * k, 0);
  p.look(10 * k, -40 * k, 0);
  p.clav(1, 2 + 14 * k, 10 * k);
  p.clav(-1, 2 + 8 * k, 6 * k);
  // the left forearm across in front of the face
  p.point(J.head, -0.03, 0.03, 0.2, _pe);
  _pg.set(0, 1.35, 0);
  const x = lerp(0.2, _pe.x, k);
  const y = lerp(0.85, _pe.y, k) + 0.004 * b;
  const z = lerp(0.04, _pe.z, k);
  palmAt(p, 1, x, y, z, lerp(0, -1, k), lerp(-1, 0.4, k), 0.05, lerp(-1, -0.1, k), 0, lerp(0, 1, k), [1, -0.4, 0.1]);
  p.arm(-1, 16 * k, 22 * k, 10, 14 + 50 * k);
  p.wrist(-1, 8, 0, 0);
  p.grip(1, lerp(0.3, 0.7, k));
  p.grip(-1, lerp(0.3, 0.6, k));
  p.eyes = k;
  p.mouth = 0.6 * k;
}

// --- lifting the child on to the shoulders ---------------------------------------------------------------------------

/** carryShoulders palm of side s (rig point and the chest frame of the pose) into _pe; returns nothing. */
function carryPalm(p, c, s) {
  const C = contacts();
  const off = p.rig.offsets;
  const sh = C.shin[s > 0 ? 0 : 1];
  _pe.set(sh.x * c.u, off[J.neck].y + MOUNT_SHOULDERS[0] + sh.y * c.u, off[J.neck].z + MOUNT_SHOULDERS[1] + sh.z * c.u);
  p.point(J.chest, _pe.x, _pe.y, _pe.z, _pe);
}

function carryShouldersArms(p, c) {
  p.world(J.chest, null, _qc);
  for (const s of [1, -1]) {
    p.clav(s, 12, 10);
    carryPalm(p, c, s);
    _pg.set(0, 1, 0).applyQuaternion(_qc); // the shin runs down: the grip axis up it
    _ph.set(0, 0, -1).applyQuaternion(_qc); // the palm on the front of the shin
    fistAt(p, s, _pe.x, _pe.y, _pe.z, _pg.x, _pg.y, _pg.z, _ph.x, _ph.y, _ph.z, [s * 0.35, -1, -0.1]);
  }
  p.grip(0, 0.8);
}

function piggybackArms(p, c) {
  const C = contacts();
  p.world(J.chest, null, _qc);
  for (const s of [1, -1]) {
    const th = C.thigh[s > 0 ? 0 : 1];
    p.clav(s, 2, -6);
    p.point(J.chest, th.x * c.u, MOUNT_BACK[0] + th.y * c.u, MOUNT_BACK[1] * c.u + th.z * c.u, _pe);
    _ph.set(0, 1, 0).applyQuaternion(_qc);
    _pg.set(-s * 0.3, 0, 1).applyQuaternion(_qc);
    palmAt(p, s, _pe.x, _pe.y, _pe.z, _pg.x, _pg.y, _pg.z, _ph.x, _ph.y, _ph.z, [s * 1, -0.4, 0.2]);
  }
  p.grip(0, 0.7);
}

function carryCageArm(p, c) {
  p.clav(1, 4, 0);
  p.arm(1, 6, 16, -6, 20, 30);
  p.wrist(1, 0, 6, 0);
  p.grip(1, 0.92);
}

function axeCarryArm(p, c) {
  p.clav(-1, 2, 0);
  p.point(J.hips, -0.235, -0.13, 0.05, _pe);
  p.world(J.hips, null, _qc);
  _pg.set(0, 0.08, 1).applyQuaternion(_qc);
  _ph.set(1, 0, 0).applyQuaternion(_qc);
  fistAt(p, -1, _pe.x, _pe.y, _pe.z, _pg.x, _pg.y, _pg.z, _ph.x, _ph.y, _ph.z, [-0.3, -0.5, -1]);
  p.grip(-1, 0.92);
}

/** setArmPose: sides 0 = both, 1 = the left arm only, -1 = the right arm only. pose(p, c) poses over the clip. */
export const ARM_POSES = {
  carryShoulders: { sides: 0, pose: carryShouldersArms },
  piggyback: { sides: 0, pose: piggybackArms },
  carryCage: { sides: 1, pose: carryCageArm },
  axeCarry: { sides: -1, pose: axeCarryArm },
};

/** The adult's hands in liftChild (adult frame, rig units) at time t, for side s, into out. */
function liftHand(p, c, t, s, out) {
  const C = contacts();
  const u = c.u;
  const i = s > 0 ? 0 : 1;
  const st = C.stand[i];
  // from the child's armpits as he stands, up in front, over the head, down to his seat on the shoulders
  out.set(st.x * u, st.y * u, st.z * u);
  const e1 = win(t, 0.46, 0.84);
  const e2 = win(t, 0.72, 1.04);
  const e3 = win(t, 0.96, 1.22);
  out.x += (s * 0.15 * u - st.x * u) * e1;
  out.y += (1.72 * u - st.y * u) * e1;
  out.z += (0.3 * u - st.z * u) * e1;
  out.x += (s * 0.14 * u - s * 0.15 * u) * e2;
  out.y += (2.06 - 1.72) * u * e2;
  out.z += (0.02 - 0.3) * u * e2;
  if (e3 > 0) {
    const r = C.ride[i];
    const off = p.rig.offsets;
    p.point(J.chest, r.x * u, off[J.neck].y + MOUNT_SHOULDERS[0] + r.y * u, off[J.neck].z + MOUNT_SHOULDERS[1] + r.z * u, _ph);
    out.x += (_ph.x - s * 0.14 * u) * e3;
    out.y += (_ph.y - 2.06 * u) * e3;
    out.z += (_ph.z - 0.02 * u) * e3;
  }
  return out;
}

const _lh = new THREE.Vector3();
function liftChild(p, t, c) {
  const reach = win(t, 0.0, 0.4) * (1 - win(t, 0.45, 0.8));
  const up = win(t, 0.75, 1.0) * (1 - win(t, 1.15, 1.45));
  const carry = win(t, 1.22, 1.56);
  p.hips(0, p.rig.hipsY - 0.02 - 0.12 * reach, -0.05 * reach);
  p.pelvis(2 + 18 * reach, 0, 0);
  standFeet(p, 1.3, 0.03, -0.03);
  p.spine(1.5 + 16 * reach - 5 * up, 0, 0);
  p.look(-2 + 6 * reach - 30 * up, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 2 + 16 * up, 6 + 4 * reach);
    const take = win(t, 0.05, 0.4); // the hands come from the sides to the child
    at(p, J.hips, s * 0.2, -0.1, 0.03);
    _pg.copy(_v);
    liftHand(p, c, t, s, _lh);
    _lh.lerp(_pg, 1 - take);
    if (carry > 0) {
      carryPalm(p, c, s);
      _lh.lerp(_pe, carry);
    }
    palmAt(p, s, _lh.x, _lh.y, _lh.z, 0, lerp(0.6, 0.9, up), lerp(1, 0.3, up), -s, 0, 0, [s * lerp(0.5, 0.9, up), lerp(-0.8, -0.1, up), -0.3]);
  }
  p.grip(0, lerp(0.3, 0.75, win(t, 0.3, 0.45)));
  p.mouth = 0.8 * win(t, 0.45, 0.6) * (1 - win(t, 0.9, 1.1));
  if (carry > 0) {
    // the same arms as carryShoulders by the end
    const A = scratchFor(p.rig).copy(p);
    carryShouldersArms(A, c);
    for (let k = J.clavL; k <= J.handR; k++) p.q[k].slerp(A.q[k], carry);
    p.hands[0].on = p.hands[1].on = false;
  }
}
// one spare pose per skeleton (made on first use)
const _scratch = new WeakMap();
function scratchFor(rig) {
  let s = _scratch.get(rig);
  if (!s) _scratch.set(rig, (s = new Pose(rig)));
  return s;
}

// --- the boy ----------------------------------------------------------------------------------------------------

function rideShoulders(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 3.1 + c.phase * TAU);
  // the seat at the origin, the hips just above it
  p.pelvis(-4 + 1.5 * b, 0, 0);
  p.hips(0, 0.12, -0.01);
  // the thighs forward and down over the collar bones, the shins down the adult's chest
  p.leg(1, 50, 24, -18, 66, 18);
  p.leg(-1, 50, 24, -18, 66, 18);
  p.spine(12 + 2 * b - 6 * k, 0, 0);
  p.look(-8 + 3 * b, 0, 0);
  const C = _contacts && _contacts.head ? _contacts : null;
  const yaw = Math.max(-60, Math.min(60, c.aimYaw || 0));
  const pitch = Math.max(-30, Math.min(40, c.aimPitch || 0));
  for (const s of [1, -1]) {
    p.clav(s, 6, 10);
    const i = s > 0 ? 0 : 1;
    const point = s < 0 ? ease(k) : 0;
    if (C) {
      const h = C.head[i];
      _pe.set(h.x * u, h.y * u, h.z * u);
    } else _pe.set(s * 0.05 * u, 0.2 * u, 0.09 * u);
    if (point > 0) {
      // the right arm out ahead, pointing; setAim turns it
      p.world(J.armR, _pg);
      _ph.set(Math.sin(yaw * D) * Math.cos(pitch * D), Math.sin(pitch * D), Math.cos(yaw * D) * Math.cos(pitch * D));
      _pg.addScaledVector(_ph, (p.rig.len[J.armR] + p.rig.len[J.foreR] + PALM) * 0.97);
      _pe.lerp(_pg, point);
    }
    palmAt(p, s, _pe.x, _pe.y, _pe.z, lerp(-s * 0.3, _ph.x, point), lerp(-0.2, _ph.y, point), lerp(1, _ph.z, point), lerp(0, -s, point), lerp(-1, 0, point), 0, [s * 0.8, -0.5, -0.2]);
  }
  p.grip(1, 0.25);
  p.grip(-1, lerp(0.25, 0.9, k), lerp(0.25, 0, k));
  p.look(-8 + 3 * b - 6 * k, 0.6 * yaw * k, 0);
  p.mouth = 0.6 * k;
}

function piggyback(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 2.8 + c.phase * TAU);
  p.hips(0, 0, 0);
  p.pelvis(14 + 6 * k, 0, 0);
  p.spine(4 + 6 * k + b, 0, 0);
  p.leg(1, 72, 40, -24, 96 + 10 * k, 20);
  p.leg(-1, 72, 40, -24, 96 + 10 * k, 20);
  // the front of his chest at the origin, pressed on the adult's back; a little to his left so the heads miss
  placeAt(p, J.chest, 0, 0.1, 0.095, 0.035 * u, 0, 0);
  p.look(8 + 12 * k, 26 + 14 * k, -18 - 8 * k); // his head beside the adult's, then pressed in
  for (const s of [1, -1]) {
    p.clav(s, 14 + 4 * k, 12);
    // the arms over the shoulders, the hands clasped on the adult's upper chest
    palmAt(p, s, s * 0.022 * u, (-0.01 - 0.02 * k) * u, (0.25 - 0.02 * k) * u, -s * 0.2, -0.7, 0.7, -s, 0, 0, [s * 0.9, 0.5, -0.4]);
  }
  p.grip(0, 0.7 + 0.25 * k);
  p.eyes = k;
  p.mouth = 0.3 * k;
}

function reachUp(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 1.9 + c.phase * TAU);
  const lift = 0.2 * k * u;
  p.hips(0, p.rig.hipsY + 0.05 + lift, 0);
  p.pelvis(-2, 0, 0);
  p.foot(1, 0.1, A + 0.075 + lift, 0.02, 42 + 10 * k, 8);
  p.foot(-1, -0.1, A + 0.075 + lift, -0.01, 42 + 10 * k, -8);
  p.spine(-4 + b, 0, 3);
  p.look(-36, 0, 0);
  p.clav(-1, 26, 2);
  p.arm(-1, 168, 12, 0, 4, 40);
  p.wrist(-1, -6, 0, 0);
  p.clav(1, 8, 4);
  p.arm(1, 22, 34, 0, 24);
  p.grip(-1, 0.15);
  p.grip(1, 0.85);
  p.mouth = 0.5;
}

function dangle(p, t, c) {
  const k = c.act || 0;
  const pitch = Math.max(0, Math.min(90, c.aimPitch || 0));
  const s1 = Math.sin((TAU * t) / 1.7 + c.phase * TAU);
  const flow = pitch / 90;
  const kick = Math.max(k, flow);
  p.pelvis(4, 0, 0);
  p.hips(0, -1, 0);
  p.spine(-2, 0, -6);
  p.look(lerp(-28, -40, k), 0, 0); // looking up at the hand holding him
  for (const s of [1, -1]) {
    const f = Math.sin(t * 9 + s * 1.5) * kick;
    p.leg(s, 8 + 6 * s1 * s + 26 * f - 10 * flow, 6, 4, 14 + 30 * kick * Math.max(0, f) + 10 * flow, 40);
  }
  p.clav(-1, 28, 2);
  // hung by the right wrist: the wrist joint at the origin, the arm straight up, the body below it
  const reach = p.rig.len[J.armR] + p.rig.len[J.foreR];
  placeAt(p, J.armR, 0, 0, 0, -0.05, -0.985 * reach, 0);
  p.hand(-1, 0, 0, 0, [-0.8, 0, -0.5]);
  p.palm(-1, 0, 1, 0, 1, 0, 0.2);
  // the free arm: limp .. clawing up at the adult's arm
  const claw = Math.sin(t * 7) * k;
  p.world(J.armL, _pe);
  _pg.set(_pe.x + 0.05, _pe.y - 0.5, _pe.z + 0.05);
  _ph.set(0.06, 0.05 + 0.04 * claw, 0.07);
  _pg.lerp(_ph, ease(k));
  palmAt(p, 1, _pg.x, _pg.y, _pg.z, lerp(0, -0.3, k), lerp(-1, 1, k), 0.1, lerp(-1, 0, k), 0, lerp(0, 1, k), [0.8, lerp(-0.3, -0.6, k), -0.4]);
  p.grip(-1, 0.4);
  p.grip(1, lerp(0.3, 0.3 + 0.5 * Math.max(0, claw), k));
  p.mouth = lerp(0.3, 1.6, k);
  p.eyes = 0.3 * (1 - k);
  // the current: swung out about the hand toward +Z, face up
  if (pitch > 0) swingAbout(p, _qb.setFromAxisAngle(X_AXIS, -pitch * D), 0, 0, 0);
}

function hugSide(p, t, c) {
  const u = c.u;
  const b = Math.sin((TAU * t) / 2.1 + c.phase * TAU);
  p.hips(0, p.rig.hipsY - 0.07, -0.03);
  p.pelvis(10, 0, 0);
  standFeet(p, 1.1, 0.02, -0.02);
  p.spine(16 + b, 0, 0);
  p.look(10, 64, -10); // the cheek pressed into the adult's side
  const C = _contacts && _contacts.hugBack !== undefined ? _contacts : null;
  for (const s of [1, -1]) {
    p.clav(s, 10, 14);
    const w = C ? C.waist[s > 0 ? 0 : 1] : null;
    if (w) palmAt(p, s, w.x * u, w.y * u, w.z * u, -s * 0.8, -0.2, 0.4, -s * 0.3, 0, 1, [s * 0.9, -0.4, -0.2]);
    else p.arm(s, 50, 30, 0, 80);
  }
  p.grip(0, 0.7);
  p.eyes = 1;
}

// mountShoulders: the hero's half (liftChild) is evaluated on a hero of our own, so the boy's armpits are always
// between the adult's palms.
const _mA = new THREE.Vector3();
const _mB = new THREE.Vector3();
const _mM = new THREE.Vector3();
const _mP = new THREE.Vector3();
const _mQ = new THREE.Quaternion();
const _mR = new THREE.Quaternion();

function mountShoulders(p, t, c, tmp) {
  const C = contacts();
  const u = c.u;
  const H = C.heroPose;
  liftChild(H.reset(), t, C.HU);
  H.point(J.handL, 0, -PALM, 0, _mA);
  H.point(J.handR, 0, -PALM, 0, _mB);
  _mM.addVectors(_mA, _mB).multiplyScalar(0.5); // his armpits, adult frame (metres)
  const yaw = 180 * (1 - win(t, 0.72, 1.04)); // facing the adult .. facing the adult's way
  const tilt = 28 * win(t, 0.6, 0.85) * (1 - win(t, 0.98, 1.2)); // leaning back as he goes over
  const held = win(t, 0.4, 0.5);
  // his group's frame in the adult's: his own feet until LIFT.mountAt, the shoulders mount after
  if (t < LIFT.mountAt) {
    _mP.set(0, 0, LIFT.z);
    _mQ.setFromAxisAngle(Y_AXIS, Math.PI);
  } else {
    H.world(J.chest, null, _mQ);
    H.point(J.chest, 0, C.heroPose.rig.offsets[J.neck].y + MOUNT_SHOULDERS[0], C.heroPose.rig.offsets[J.neck].z + MOUNT_SHOULDERS[1], _mP);
  }
  _mR.copy(_mQ).invert();
  // standing, arms coming up to be lifted
  idle(p, t, c);
  for (const s of [1, -1]) {
    p.arm(s, 30 * held + 20 * win(t, 0.1, 0.4), 30, 0, 60);
  }
  p.look(-24 * win(t, 0.05, 0.3), 0, 0);
  if (t < LIFT.mountAt) {
    // (the standing figure, in its own frame: the adult's hands meet his armpits at 0.4 s)
    p.grip(0, 0.3);
  }
  if (held > 0) {
    tmp.reset();
    tmp.copy(p);
    // held under the arms: the chest frame from his yaw and tilt in the adult's frame, into his group's frame
    _qa.setFromAxisAngle(Y_AXIS, yaw * D).multiply(_qb.setFromAxisAngle(X_AXIS, -tilt * D));
    tmp.q[J.hips].copy(_mR).multiply(_qa).multiply(_qc.setFromEuler(_e.set(6 * D, 0, 0)));
    tmp.set(J.spine, 4, 0, 0).set(J.chest, 4, 0, 0);
    const go = win(t, 0.52, 0.7); // feet off the floor
    const straddle = win(t, 0.8, 1.05);
    for (const s of [1, -1]) {
      tmp.leg(s, lerp(4, 30, go) + 40 * straddle, lerp(6, 12, go) + 24 * straddle, -10 * straddle, lerp(6, 40, go) + 40 * straddle, 20);
      tmp.clav(s, 22, 4);
    }
    _pe.copy(_mM).sub(_mP).applyQuaternion(_mR).multiplyScalar(u);
    tmp.hips(0, 0, 0);
    placeAt(tmp, J.chest, 0, 0.1, 0, _pe.x, _pe.y, _pe.z);
    // his hands on the adult's forearms
    for (const s of [1, -1]) {
      // facing the adult his left hand takes the adult's right forearm; turned round, the left
      const side = yaw > 90 ? -s : s;
      H.point(side > 0 ? J.foreL : J.foreR, 0, -0.17, 0, _pg);
      _pg.sub(_mP).applyQuaternion(_mR).multiplyScalar(u);
      tmp.hand(s, _pg.x, _pg.y, _pg.z, [s * 0.6, -0.8, -0.2]);
    }
    tmp.grip(0, 0.75);
    tmp.mouth = 0.8 * win(t, 0.5, 0.6) * (1 - win(t, 1.0, 1.2));
    tmp.hands[0].on = tmp.hands[1].on = false;
    p.feet[0].on = p.feet[1].on = p.hands[0].on = p.hands[1].on = false;
    p.mix(tmp, t < LIFT.mountAt ? held : 1);
  }
  const ride = win(t, 1.14, 1.5);
  if (ride > 0) {
    rideShoulders(tmp.reset(), t, c);
    tmp.hands[0].on = tmp.hands[1].on = false;
    p.mix(tmp, ride);
  }
}

function cheer(p, t, c) {
  const u = c.u;
  const up = win(t, 0.0, 0.18) * (1 - win(t, 0.7, 0.9));
  const dip = Math.sin(Math.PI * clamp01(t / 0.2)) * (t < 0.2 ? 1 : 0);
  const hop = Math.sin(Math.PI * clamp01((t - 0.2) / 0.3));
  const land = Math.sin(Math.PI * clamp01((t - 0.5) / 0.2));
  const lift = 0.09 * hop * u;
  p.hips(0, p.rig.hipsY - 0.012 - 0.08 * dip - 0.07 * land + lift, 0);
  p.pelvis(2 + 6 * dip + 6 * land, 0, 0);
  p.foot(1, 0.105, A + lift * 0.9, 0.015, 30 * hop, 9);
  p.foot(-1, -0.105, A + lift * 0.9, -0.01, 30 * hop, -9);
  p.spine(1.5 - 6 * up + 8 * dip, 0, 0);
  p.look(-2 - 16 * up, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 2 + 22 * up, 4);
    p.arm(s, lerp(3, 150, up), lerp(8, 30, up), 0, lerp(14, 40, up));
    p.wrist(s, 8, 0, 0);
  }
  p.grip(0, lerp(0.3, 1, up));
  p.mouth = 2 * win(t, 0.1, 0.2) * (1 - win(t, 0.7, 0.85));
}

// ================================================================== WP26: the flooded deck, the hatch, the gale
// Figure-local metres, +Z ahead, +X the figure's LEFT, as the contact clips. Humanoid.js (header, WP26) states each
// clip's origin; the tables below are what the level places things by. Clips that read the level's hand targets
// (c.handT / c.handOn, see Humanoid setHandTarget) let the body follow them: the trunk under a lifted edge, the
// trunk and head after a reaching hand.

/** mount('beltBack'): on the hips joint [up, out behind] (rig units; hero: (0, 1.06, -0.125) standing). */
export const BELT_BACK = [0.075, -0.125];
/** Floating clips: their ORIGIN is the middle of the trunk, this far below the chest joint (rig units, chest frame). */
const TRUNK = -0.04;
/** swimUnder: the stroke cycle at setSpeed(1) (s), the most the body pitches with setAim (deg). */
export const SWIM = { cycle: 1.8, pitch: 70, bank: 0.3 };
/** holdBelt: half the spacing of the boy's hands on the belt (m); his shoulders behind and above them (m). */
export const TOW = { half: 0.06, shoulderUp: 0.26, shoulderBack: 0.33 };
/** gaspPocket: heights above the ORIGIN (m, hero; scale by height / 1.78) of the mouth, the raised palm and the ceiling. */
export const GASP = { mouth: 0.44, palm: 0.555, ceiling: 0.57, palmX: 0.14, palmZ: 0.06 };
/** haulUnder: the frame the feet brace on (x), the hands at act 0 and 1 (upper, lower; m from the ORIGIN). */
export const HAUL = { frameX: 0.45, start: [[0.14, 0.12, 0.42], [0.14, -0.1, 0.44]], end: [[-0.1, 0.08, 0.32], [-0.1, -0.13, 0.34]] };
/** surfaceGasp: the surface above the ORIGIN; the trunk point above `tread`'s origin (m, hero) for the hand-over. */
export const SURFACE = { y: 0.25, treadTrunk: 1.2 };
/** liftEdge: the plate's edge in front of the feet, its height at act 0 and 1, the hands' half spacing. */
export const PLATE = { z: 0.5, y0: 0.8, y1: 1.35, half: 0.22 };
/** pinned: the desk (top, front edge) and the trapped right palm's default place. */
export const DESK = { y: 0.78, z: 0.3, hand: [-0.14, 0.8, 0.75] };
/** pullArm: the boy's palms on the forearm by default (left in front, right behind). */
export const PULL = { hands: [[0.0, 0.86, 0.5], [0.0, 0.86, 0.39]] };
/** cradleHand: the ledge on the right (its side face x, top), the ledge in front (its front face z), the index fingertip at act 1. */
export const CRADLE = { sideX: -0.26, y: 1.1, frontZ: 0.32, tap: [0.13, 1.1, 0.45] };
/** climbOut: hatch frame (origin at the centre of the opening on the roof, +Z the way he faces); see climbOutOrigin. */
export const CLIMB = {
  opening: 0.7, // square, from -0.35 to +0.35 in x and z; the roof (and the coaming top) at y = 0
  hands: [0.25, 0.02, 0.45], // palms flat on the roof just past the front edge (+-x), 0 .. 0.85 s
  path: [[0, 0, -1.55, -0.02], [0.45, 0, -1.05, 0.02], [0.85, 0, -0.48, 0.3], [1.12, 0.42, 0, 0.42], [1.4, 0.45, 0, 0.5], [1.7, 0.45, 0, 0.55]],
};
/** wireReach / wireHaul: the default catch point, the haul line (height, nearest and farthest hand ahead of the shoulders). */
export const WIRE = { catch: [-0.28, 2.05, 0.35], half: [-0.28, 1.45, 0.22], y: 1.22, near: 0.2, far: 0.52 };
/** tieOff: the post's top and distance ahead, its radius, the right hand's circle (radius, period) round it. */
export const POST = { y: 1.25, z: 0.45, r: 0.05, circle: 0.11, period: 0.9 };

const _P1 = [0, 0, 0];
const _P2 = [0, 0, 0];
const pole3 = (P, x, y, z) => ((P[0] = x), (P[1] = y), (P[2] = z), P);
const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);
/** sin^2 bump over [a, b]. */
const bump = (t, a, b) => {
  const x = (t - a) / (b - a);
  return x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 2;
};
const _wa = new THREE.Vector3();
const _wb = new THREE.Vector3();
const _wc = new THREE.Vector3();
const _wd = new THREE.Vector3();
const _wf = new THREE.Vector3();
const _wn = new THREE.Vector3();
const _wq = new THREE.Quaternion();

/** Move the whole figure so that the middle of the trunk is at the rig origin. */
function trunkAt0(p) {
  placeAt(p, J.chest, 0, TRUNK, 0, 0, 0, 0);
}

/** The level's hand target for side i (0 left, 1 right) blended over `out` (rig space); returns its weight. */
function levelHand(c, i, out) {
  const w = c.handOn ? c.handOn[i] : 0;
  if (w > 0) out.lerp(c.handT[i], w);
  return w;
}

/** A sequence of lerps over 3-vectors: v = a; v = lerp(v, b, wb); v = lerp(v, c, wc); v = lerp(v, d, wd). */
function chain3(out, a, b, wb, c, wc, d, wd) {
  out.copy(a).lerp(b, wb).lerp(c, wc).lerp(d, wd);
  return out;
}

// --- under water: swimUnder ---------------------------------------------------------------------------------------

const SW_LEG = [
  [-4, 3, 0, 5, 70], // glide: straight, toes pointed
  [40, 22, 32, 112, -5], // drawn up: knees apart, heels up, feet turned out
  [12, 30, 18, 22, 35], // the kick out
];
const _lv = new Float64Array(5);
// left-hand points relative to the left shoulder (x mirrored for the right): glide, wide, under the chin
const SW_G = new THREE.Vector3(-0.13, -0.07, 0.6);
const SW_W = new THREE.Vector3(0.3, -0.14, 0.44);
const SW_U = new THREE.Vector3(-0.1, -0.24, 0.2);
const _sv = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

function swimUnder(p, t, c) {
  const k = c.act || 0;
  const amp = 1 - k;
  const q = (((t / SWIM.cycle + c.phase) % 1) + 1) % 1;
  const out = win(q, 0.0, 0.16);
  const pull = win(q, 0.14, 0.32);
  const shoot = win(q, 0.3, 0.46);
  const rec = win(q, 0.26, 0.44);
  const kick1 = win(q, 0.44, 0.52);
  const kick2 = win(q, 0.5, 0.64);
  const drift = Math.sin((TAU * t) / 3.1 + c.phase * TAU);
  const yaw = clampN(c.aimYaw || 0, -90, 90);
  const pitch = clampN(c.aimPitch || 0, -SWIM.pitch, SWIM.pitch);
  // face down along +Z: the chest lifts with the pull and settles as the hands shoot forward, the hips with the kick
  const lift = amp * pull * (1 - shoot);
  p.pelvis(90 + 5 * amp * rec * (1 - kick2) - 3 * lift + 1.5 * drift * k, 0, 0);
  p.spine(-2 - 10 * lift, 0, 0);
  p.look(-16 - 12 * lift, 0.25 * yaw, 0);
  trunkAt0(p);
  for (const s of [1, -1]) {
    for (let i = 0; i < 5; i++) {
      let v = SW_LEG[0][i];
      v += (SW_LEG[1][i] - v) * rec;
      v += (SW_LEG[2][i] - v) * kick1;
      v += (SW_LEG[0][i] - v) * kick2;
      _lv[i] = SW_LEG[0][i] + (v - SW_LEG[0][i]) * amp;
    }
    const flutter = 4 * k * Math.sin(t * 3.3 + s * 1.7);
    p.leg(s, _lv[0] + flutter, _lv[1], _lv[2], _lv[3] + Math.abs(flutter), _lv[4]);
  }
  for (const s of [1, -1]) {
    const S = p.world(s > 0 ? J.armL : J.armR, _wa);
    const [G, W, U, H] = _sv;
    G.set(s * SW_G.x, SW_G.y, SW_G.z);
    W.set(s * SW_W.x, SW_W.y, SW_W.z);
    U.set(s * SW_U.x, SW_U.y, SW_U.z);
    chain3(H, G, W, out, U, pull, G, shoot);
    // the catch sweeps out and down; the hands dip under the face as they shoot forward
    const cb = Math.sin(Math.PI * pull) * (1 - shoot);
    H.x += s * 0.12 * cb;
    H.y -= 0.03 * cb + 0.08 * Math.sin(Math.PI * shoot);
    H.lerp(G, k).add(S);
    // fingers / palm: ahead and down .. out .. back and in .. ahead, palms together
    _wf.set(0, 0, 1).lerp(_wb.set(s * 0.35, -0.1, 1), out).lerp(_wc.set(-s * 0.3, -1, 0.35), pull).lerp(_wd.set(0, 0, 1), shoot);
    _wn.set(-s * 0.25, -1, 0).lerp(_wb.set(s, -0.5, 0), out).lerp(_wc.set(-s * 0.35, 0.1, -1), pull).lerp(_wd.set(-s * 0.6, -0.8, 0), shoot);
    _wf.lerp(_wb.set(0, 0, 1), k);
    _wn.lerp(_wb.set(-s * 0.25, -1, 0), k);
    // the elbows high and out through the pull
    const hi = pull * (1 - shoot) * amp;
    palmAt(p, s, H.x, H.y, H.z, _wf.x, _wf.y, _wf.z, _wn.x, _wn.y, _wn.z, pole3(_P1, s, 0.35 + 0.5 * hi, -0.15 + 0.25 * hi));
  }
  p.grip(0, 0.18 + 0.1 * pull * amp);
  p.eyes = 0.12;
  p.mouth = 0;
  // the whole body pitches with the aim and banks a little into the turn
  _qa.setFromAxisAngle(X_AXIS, -pitch * D).multiply(_qb.setFromAxisAngle(Z_AXIS, -SWIM.bank * yaw * D));
  swingAbout(p, _qa, 0, 0, 0);
}

// --- the boy towed: holdBelt, tugBelt -----------------------------------------------------------------------------

function holdBeltPose(p, t, c, tug) {
  const u = c.u;
  const k = c.act || 0;
  const th = ease(k); // thrashing
  const ph = (TAU * t) / 0.9 + c.phase * TAU;
  const pitch = clampN(c.aimPitch || 0, -SWIM.pitch, SWIM.pitch);
  p.pelvis(86 + 3 * th + 4 * tug, 0, 3 * th * Math.sin(t * 5.1));
  p.spine(-8 - 8 * th - 4 * tug, 0, 0);
  p.look(-32 - 12 * th + 6 * th * Math.sin(t * 7.3), 8 * th * Math.sin(t * 3.1), 0);
  // his shoulders behind and above his hands (the arms nearly straight); climbing, he hauls himself in
  const off = p.rig.offsets;
  placeAt(p, J.chest, 0, off[J.neck].y - 0.052, -0.01, 0, (TOW.shoulderUp - 0.02 * th - 0.03 * tug) * u, (-TOW.shoulderBack + 0.08 * th + 0.08 * tug) * u);
  // legs: a weak flutter .. thrashing
  const kick = 0.35 + 0.65 * th;
  for (const s of [1, -1]) {
    const a = ph + (s > 0 ? 0 : Math.PI);
    p.leg(s, -6 + 12 * kick * Math.sin(a) - 8 * th + 8 * tug, 6 + 16 * th * (0.6 + 0.4 * Math.sin(a * 1.3)), 4, 10 + 34 * kick * Math.max(0, -Math.sin(a)) + 34 * th * Math.max(0, Math.sin(a * 1.3)) + 25 * tug, 55);
  }
  // both fists on the back of the belt; desperate, his left hand claws up the adult's back
  const claw = ease((k - 0.4) / 0.4) * (0.5 + 0.5 * Math.sin(t * 6.5));
  for (const s of [1, -1]) {
    if (s > 0 && claw > 0.01) {
      _pe.set(TOW.half * u, 0, 0).lerp(_pg.set(0.1 * u, 0.04 * u, 0.24 * u), claw);
      palmAt(p, 1, _pe.x, _pe.y, _pe.z, 0, lerp(-0.6, -0.3, claw), 1, 0, -1, lerp(0.6, 0, claw), pole3(_P1, 0.8, 0.5, -0.2));
    } else fistAt(p, s, s * TOW.half * u, 0, 0, -s, 0, 0, 0, -1, 0.6, pole3(_P1, s * 0.7, 0.5, -0.3));
  }
  p.grip(1, lerp(0.9, 0.45, claw));
  p.grip(-1, 0.92);
  p.eyes = 0.85 - 0.35 * th; // screwed up
  p.mouth = 1.3 * th * clamp01((Math.sin(t * 2.3) - 0.5) * 4); // (bursts of bubbles when desperate)
  // his body follows the adult's line of travel
  if (pitch) swingAbout(p, _qb.setFromAxisAngle(X_AXIS, -pitch * D), 0, 0, 0);
}

function holdBelt(p, t, c) {
  holdBeltPose(p, t, c, 0);
}

function tugBelt(p, t, c) {
  const tug = easeOut((t - 0.04) / 0.07) * (1 - win(t, 0.12, 0.3)) + easeOut((t - 0.34) / 0.07) * (1 - win(t, 0.42, 0.62));
  holdBeltPose(p, t, c, tug);
}

// --- upright under water: swimHover, gaspPocket, haulUnder, surfaceGasp -------------------------------------------

/** Sculling hand s about (x, y, z) (rig, from the origin): small figure-eights, the palm tilting with the stroke. */
function scull(p, s, t, x, y, z, k) {
  const a = (TAU * t) / 1.3 + (s > 0 ? 0 : 0.7);
  const jx = 0.07 * Math.sin(2 * a);
  _pe.set(s * (x + jx), y + 0.02 * Math.sin(a) + k, z + 0.06 * Math.cos(a));
  palmAt(p, s, _pe.x, _pe.y, _pe.z, s * 0.3, -0.1, 1, -s * 0.6 * Math.cos(2 * a), -1, 0, pole3(_P1, s, -0.25, -0.5));
}

function swimHover(p, t, c) {
  const k = c.act || 0;
  const g = ease(k);
  const ph = (TAU * t) / 2.6 + c.phase * TAU;
  const jerk = k * (0.6 * Math.sin(t * 11.3) * Math.sin(t * 3.7) + 0.4 * Math.sin(t * 17.1 + 1));
  p.pelvis(6 + 4 * Math.sin(ph) + 6 * jerk, 0, 2 * Math.sin(ph * 0.5));
  p.spine(4 - 14 * g + 8 * jerk, 3 * Math.sin(ph * 0.5), 0);
  p.look(lerp(6, -46, g) + 12 * jerk, 10 * Math.sin(t * 0.9) * (1 - g) + 14 * jerk, 0);
  p.clav(1, 6 + 10 * g, 4);
  p.clav(-1, 6 + 10 * g, 4);
  trunkAt0(p);
  // legs bicycling slowly, loose
  for (const s of [1, -1]) {
    const a = ph + (s > 0 ? 0 : Math.PI);
    p.leg(s, 26 + 22 * Math.sin(a) + 10 * jerk, 9, 8, 56 - 34 * Math.cos(a), 38);
  }
  scull(p, 1, t, 0.36, -0.36, 0.14, 0);
  const throat = ease((k - 0.25) / 0.5);
  if (throat < 0.999) scull(p, -1, t + 0.4, 0.36, -0.36, 0.14, 0);
  if (throat > 0.001) {
    // the right hand clutching at the throat (the forearm comes in high, clear of the lifebelt)
    p.world(J.neck, null, _wq);
    p.point(J.neck, 0, 0.05, 0.11, _wa);
    _wf.set(1, 0.25, 0).applyQuaternion(_wq);
    _wn.set(0, 0, -1).applyQuaternion(_wq);
    if (throat < 0.999) {
      p.point(J.handR, 0, -PALM, 0, _wb);
      _wa.lerp(_wb, 1 - throat);
    }
    palmAt(p, -1, _wa.x, _wa.y, _wa.z, _wf.x, _wf.y, _wf.z, _wn.x, _wn.y, _wn.z, pole3(_P1, -1, -0.1, 0.5));
  }
  p.grip(1, 0.15);
  p.grip(-1, lerp(0.15, 0.6, throat));
  p.eyes = 0.1 * (1 - g);
  p.mouth = 0.6 * g * clamp01((Math.sin(t * 3.1) - 0.3) * 3); // the last air going
}

function gaspPocket(p, t, c) {
  const k = c.act || 0;
  const rate = lerp(2.6, 1.0, k);
  const br = 0.5 + 0.5 * Math.sin((TAU * t) / rate + c.phase * TAU);
  const heave = (0.35 + 0.65 * k) * br;
  p.pelvis(4 + 3 * heave, 0, 0);
  p.spine(-8 - 6 * heave, 0, 0);
  p.look(-64 + 4 * heave, 4, 0); // the face up in the air
  p.clav(1, 18 + 6 * heave, 2);
  p.clav(-1, 6 + 10 * heave, 4);
  trunkAt0(p);
  // the left palm flat on the ceiling above the head
  palmAt(p, 1, GASP.palmX, GASP.palm, GASP.palmZ, -0.45, 0, 1, 0, 1, 0, pole3(_P1, 1, -0.2, -0.2));
  scull(p, -1, t, 0.38, -0.3, 0.12, 0);
  for (const s of [1, -1]) {
    const a = (TAU * t) / 2.2 + (s > 0 ? 0 : Math.PI);
    p.leg(s, 20 + 16 * Math.sin(a), 10, 8, 40 - 24 * Math.cos(a), 36);
  }
  p.grip(1, 0.06);
  p.grip(-1, 0.15);
  p.eyes = 0.45;
  p.mouth = 0.9 + (0.4 + 0.5 * k) * br;
}

function haulUnder(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const g = ease(k);
  const b = Math.sin((TAU * t) / 1.6 + c.phase * TAU);
  const strain = (1 - g) * 0.004 * Math.sin(t * 29);
  p.pelvis(10, -12 - 8 * g, 9 + 5 * g);
  p.spine(6 + 10 * g + b, -10 - 6 * g, 8 + 5 * g + 200 * strain);
  p.look(10, -24 - 8 * g, 4);
  p.clav(1, 8 + 6 * (1 - g), 14 * (1 - g));
  p.clav(-1, 6, 4 + 8 * (1 - g));
  trunkAt0(p);
  // both feet flat against the frame on the left, soles toward +X
  const fx = (HAUL.frameX - 0.08) * u;
  p.foot(1, fx, -0.7 * u, 0.1 * u, -55, 90, pole3(_P1, 0.4, 0.3, 1));
  p.foot(-1, fx, -0.96 * u, -0.06 * u, -55, 90, pole3(_P2, 0.4, 0.2, 1));
  // the hands on the edge in front (the level's targets win)
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1;
    const a = HAUL.start[i];
    const e = HAUL.end[i];
    _pe.set(lerp(a[0], e[0], g) * u, lerp(a[1], e[1], g) * u + strain, lerp(a[2], e[2], g) * u);
    levelHand(c, i, _pe);
    palmAt(p, s, _pe.x, _pe.y, _pe.z, 0.15, 0, 1, 1, 0, -0.1, pole3(_P1, -0.5, -0.7, -0.4));
  }
  p.grip(0, 0.78);
  p.eyes = 0.5;
  p.mouth = 0;
}

/** tread with its trunk at the origin (surfaceGasp ends in it). */
function treadAt0(p, t, c) {
  tread(p, t, c);
  trunkAt0(p);
}

function surfaceGasp(p, t, c, tmp) {
  const up = win(t, 0.12, 0.36); // the head thrown back, the arms out on the water
  const cough = bump(t, 0.56, 0.68) + bump(t, 0.7, 0.8) + 0.8 * bump(t, 0.83, 0.93);
  const wipe = win(t, 0.9, 1.0) * (1 - win(t, 1.12, 1.24));
  const wipeDown = win(t, 0.98, 1.14);
  const shake = Math.sin(t * 34) * win(t, 1.02, 1.08) * (1 - win(t, 1.16, 1.26));
  const settle = win(t, 1.18, 1.4);
  p.pelvis(4 + 12 * (1 - up) + 6 * cough, 0, 0);
  p.spine(22 * (1 - up) - 12 * up + 14 * cough, 0, 0);
  p.look(36 * (1 - up) - 46 * up + 26 * cough + 12 * wipe, 16 * shake, 4 * shake);
  for (const s of [1, -1]) p.clav(s, 4 + 16 * up - 6 * cough, 4 + 6 * cough);
  trunkAt0(p);
  // legs kicking up through the water
  for (const s of [1, -1]) {
    const a = t * 9 + (s > 0 ? 0 : Math.PI);
    p.leg(s, 10 + 22 * Math.sin(a) * (1 - up * 0.6), 7, 5, 18 + 30 * Math.max(0, -Math.sin(a)), 45);
  }
  // the arms: finishing a pull at the sides .. out on the water; the right hand wipes the face
  for (const s of [1, -1]) {
    _pe.set(s * 0.26, -0.45, -0.04).lerp(_pg.set(s * 0.55, 0.12, 0.14), up);
    _pe.y -= 0.06 * cough;
    _wf.set(0, -1, -0.2).lerp(_wb.set(s * 0.5, 0, 1), up);
    _wn.set(0, 0, -1).lerp(_wb.set(0, -1, 0), up);
    if (s < 0 && wipe > 0) {
      p.world(J.head, null, _wq);
      p.point(J.head, 0, lerp(0.07, -0.07, wipeDown), 0.17, _wa);
      _pe.lerp(_wa, wipe);
      _wf.lerp(_wb.set(0.15, 1, 0.1).applyQuaternion(_wq), wipe);
      _wn.lerp(_wb.set(0, 0, -1).applyQuaternion(_wq), wipe);
    }
    palmAt(p, s, _pe.x, _pe.y, _pe.z, _wf.x, _wf.y, _wf.z, _wn.x, _wn.y, _wn.z, pole3(_P1, s, -0.2, s < 0 && wipe > 0 ? 0.4 : -0.4));
  }
  p.grip(0, 0.2);
  p.eyes = t < 0.3 ? 1 : Math.max(wipe, 0.3 * cough);
  p.mouth = 1.8 * win(t, 0.2, 0.3) * (1 - win(t, 0.46, 0.56)) + 1.3 * cough + 0.5 * win(t, 0.5, 0.6) * (1 - settle);
  if (settle > 0) {
    treadAt0(tmp.reset(), 0, c);
    p.hands[0].on = p.hands[1].on = false;
    p.mix(tmp, settle);
  }
}

// --- the hatch: liftEdge, shoveOver, pinned, pullArm, cradleHand ---------------------------------------------------

/** h: 0 crouched, hands at PLATE.y0 .. 1 driving up, hands at PLATE.y1; k: effort (the shake). */
function liftEdgePose(p, t, c, h, k) {
  const u = c.u;
  const sh = k * k;
  const j = sh * 0.006 * Math.sin(t * 43);
  const j2 = sh * 0.005 * Math.sin(t * 37 + 1);
  p.hips(0, p.rig.hipsY - lerp(0.32, 0.04, h) + j2, lerp(-0.17, -0.04, h));
  p.pelvis(lerp(36, 2, h), -4, 0);
  p.foot(1, 0.2, A, 0.07, 0, 14, pole3(_P1, 0.35, 0, 1));
  p.foot(-1, -0.2, A, -0.12, 0, -18, pole3(_P2, -0.35, 0, 1));
  p.spine(lerp(6, -7, h) + 120 * j2, 4, 0);
  p.look(lerp(-32, -12, h), 0, 0); // eyes on the edge
  for (const s of [1, -1]) p.clav(s, lerp(4, 16, h) + 120 * j, 6);
  const hy = lerp(PLATE.y0, PLATE.y1, h);
  for (const s of [1, -1]) {
    // palms up under the edge, fingers turning in as the hands rise
    palmAt(p, s, s * PLATE.half * u + j, hy * u + j2, PLATE.z * u, lerp(-s * 0.25, -s * 0.8, h), 0, lerp(1, 0.45, h), 0, 1, 0, pole3(_P1, s * 0.6, -1, lerp(-0.4, -0.1, h)));
  }
  p.grip(0, 0.58);
  p.mouth = 0.3 + 1.3 * k;
  p.eyes = 0.55 * k;
}

function liftEdge(p, t, c) {
  const k = c.act || 0;
  let h = k;
  // the body follows the level's hands: the crouch is keyed to how high the edge is
  const on = (c.handOn ? c.handOn[0] + c.handOn[1] : 0) / 2;
  if (on > 0) {
    const y = (c.handT[0].y * c.handOn[0] + c.handT[1].y * c.handOn[1]) / (c.handOn[0] + c.handOn[1]) / c.u;
    h = lerp(h, clamp01((y - PLATE.y0) / (PLATE.y1 - PLATE.y0)), on);
  }
  liftEdgePose(p, t, c, h, k);
}

function kShove0(p, t, c) {
  liftEdgePose(p, t, c, 1, 1);
}
function kShove1(p, t, c) {
  // the last drive: up and forward, a step in with the right foot
  const u = c.u;
  p.hips(0, p.rig.hipsY - 0.02, 0.12);
  p.pelvis(12, -4, 0);
  p.foot(1, 0.2, A + 0.015, -0.1, 22, 14);
  p.foot(-1, -0.18, A, 0.28, 0, -14);
  p.spine(6, 0, 0);
  p.look(-26, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 22, 10);
    palmAt(p, s, s * PLATE.half * u, 1.62 * u, 0.74 * u, -s * 0.3, 1, 0.25, 0, 0.5, 1, pole3(_P1, s * 0.6, -0.8, 0));
  }
  p.grip(0, 0.2);
  p.mouth = 2;
  p.eyes = 0.6;
}
function kShove2(p, t, c) {
  // let go: carried forward, the left foot catching the stagger
  p.hips(0.03, p.rig.hipsY - 0.07, 0.22);
  p.pelvis(18, 6, 4);
  p.foot(1, 0.21, A, 0.44, 0, 10);
  p.foot(-1, -0.18, A + 0.02, 0.18, 18, -14);
  p.spine(12, 0, -4);
  p.look(-14, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 6, 8);
    p.arm(s, 50, 24, 0, 40);
    p.wrist(s, -10, 0, 0);
  }
  p.grip(0, 0.3);
  p.mouth = 1.3;
}
function kShove3(p, t, c) {
  // hands on the knees, bent over, getting his breath
  const br = Math.sin(t * 9) * win(t, 0.6, 0.75);
  p.hips(0.02, p.rig.hipsY - 0.17, 0.1);
  p.pelvis(42, 4, 0);
  p.foot(1, 0.2, A, 0.38, 0, 12, pole3(_P1, 0.3, 0, 1));
  p.foot(-1, -0.17, A, 0.12, 0, -14, pole3(_P2, -0.3, 0, 1));
  p.spine(24 + 2 * br, 0, 0);
  p.look(-24, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 10 + 2 * br, 12);
    p.world(s > 0 ? J.shinL : J.shinR, _wa); // the knee
    p.world(s > 0 ? J.thighL : J.thighR, _wb);
    _wb.sub(_wa).normalize(); // up the thigh
    _wa.addScaledVector(_wb, 0.09);
    _wa.y += 0.05;
    _wa.x += s * 0.01;
    palmAt(p, s, _wa.x, _wa.y, _wa.z, -s * 0.25, -0.35, 1, 0, -1, -0.2, pole3(_P1, s * 0.9, 0.1, -0.2));
  }
  p.grip(0, 0.4);
  p.mouth = 1.1;
  p.eyes = 0.3;
}
const SHOVE_KEYS = [
  [0, kShove0],
  [0.26, kShove1],
  [0.46, kShove2],
  [0.7, kShove3],
  [0.9, kShove3],
];

function pinned(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const cry = ease(k);
  const b = Math.sin((TAU * t) / 2.2 + c.phase * TAU);
  const jolt = cry * 0.5 * Math.sin(t * 13) * Math.sin(t * 3.1);
  const push = 0.5 + 0.5 * Math.sin(t * 2.7);
  // the trapped right palm: the default, or where the level puts it
  _pe.set(DESK.hand[0] * u, DESK.hand[1] * u, DESK.hand[2] * u);
  levelHand(c, 1, _pe);
  p.pelvis(40 + 4 * cry, 16, -4);
  p.spine(30 + 1.5 * b - 6 * cry + 4 * jolt, 10, 10);
  p.clav(-1, -4, 22);
  p.clav(1, 8 + 6 * push, 6);
  // the right shoulder over the elbow, the elbow on the desk a forearm's length behind the palm
  const fore = p.rig.len[J.foreR] + PALM;
  placeAt(p, J.armR, 0, 0, 0, _pe.x - 0.02, _pe.y + 0.33 + 0.02 * cry, _pe.z - fore + 0.03);
  // (never so high that the feet leave the floor: a short figure's arm then reaches down for the desk instead)
  p.pos.y = Math.min(p.pos.y, p.rig.hipsY - 0.045);
  // weight on the left leg, the right knee bent and the heel up
  p.foot(1, 0.15, A, -0.02, 0, 10, pole3(_P1, 0.2, 0, 1));
  p.foot(-1, -0.22, A + 0.03, -0.3, 30, -24, pole3(_P2, -0.3, 0, 1));
  palmAt(p, -1, _pe.x, _pe.y, _pe.z, 0.15, 0, 1, 0, -1, 0, pole3(_P1, 0, -1, -0.2));
  // the left hand heaving uselessly up under the edge of the weight
  palmAt(p, 1, 0.03 * u, (0.85 + 0.012 * push) * u, 0.52 * u, -0.3, 0, 1, 0, 1, 0.3, pole3(_P2, 1, -0.5, -0.4));
  p.look(-8 - 22 * cry + 6 * jolt, 46 - 16 * cry, 14 - 6 * cry); // turned aside
  p.grip(1, 0.5 + 0.3 * push);
  p.grip(-1, 0.65);
  p.eyes = 0.9 - 0.3 * cry;
  p.mouth = 0.35 + 1.65 * cry * (0.6 + 0.4 * Math.abs(Math.sin(t * 1.7)));
}

function pullArm(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const heave = k * (0.5 + 0.5 * Math.sin((TAU * t) / 0.8 + c.phase * TAU));
  const j = 0.004 * k * Math.sin(t * 31);
  const lean = lerp(16, 30, k) + 4 * heave;
  const L = p.rig.hipsY - A - 0.07;
  p.hips(0, A + L * Math.cos(lean * D) - 0.02, -0.02 - L * Math.sin(lean * D));
  p.pelvis(-lean * 0.75, -10, 0);
  p.foot(1, 0.09, A, 0.12, -14, 12, pole3(_P1, 0.3, 0, 1));
  p.foot(-1, -0.12, A, -0.16, 0, -22, pole3(_P2, -0.3, 0, 1));
  p.spine(8 + 3 * heave, 4, 0);
  p.look(16 + 4 * heave, 10 + 8 * k, 0); // chin down, all his weight back
  for (const s of [1, -1]) p.clav(s, 4, 10 + 4 * heave);
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1;
    const h = PULL.hands[i];
    _pe.set(h[0] * u + j, h[1] * u + j, h[2] * u);
    levelHand(c, i, _pe);
    // fists round the forearm (it runs along Z toward him), thumbs toward the man
    fistAt(p, s, _pe.x + s * 0.02 * u, _pe.y, _pe.z, 0, 0, 1, -s * 0.8, -0.6, 0, pole3(_P1, s * 0.8, -0.6, -0.2));
  }
  p.grip(0, 0.9);
  p.eyes = 0.3 + 0.6 * k;
  p.mouth = 1.6 * k * (0.5 + 0.5 * heave);
}

function cradleHand(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 4.2 + c.phase * TAU);
  // a hip against the ledge on his right, weight on it
  p.hips(-0.07, p.rig.hipsY - 0.035, -0.02);
  p.pelvis(4, -10, -5);
  p.foot(1, 0.17, A, 0.07, 0, 14);
  p.foot(-1, -0.05, A, -0.03, 0, -8);
  p.spine(8 + b, 8, 6);
  p.look(14 + 7 * k, 14, -2); // eyes on the tapping hand, a nod with each tap
  p.clav(1, 6, 10);
  p.clav(-1, 10, 8); // the hurt side hunched
  // the right hand wrapped up and held against the chest
  p.world(J.chest, null, _wq);
  p.point(J.chest, 0.05, 0.12, 0.2, _wa);
  _wf.set(1, 0.35, 0).applyQuaternion(_wq);
  _wn.set(0, 0, -1).applyQuaternion(_wq);
  palmAt(p, -1, _wa.x, _wa.y, _wa.z, _wf.x, _wf.y, _wf.z, _wn.x, _wn.y, _wn.z, pole3(_P1, -1, -1, -0.1));
  // the left index finger tapping on the ledge in front: the wrist stays put, the hand flicks down
  const a = lerp(12, -35, k) * D;
  const a1 = -35 * D;
  const W = _wb.set(CRADLE.tap[0] + 0.03, CRADLE.tap[1] - 0.174 * Math.sin(a1), CRADLE.tap[2] - 0.174 * Math.cos(a1)).multiplyScalar(u);
  _wf.set(0, Math.sin(a), Math.cos(a));
  palmAt(p, 1, W.x + PALM * _wf.x, W.y + PALM * _wf.y, W.z + PALM * _wf.z, 0, _wf.y, _wf.z, 0, -Math.cos(a), Math.sin(a), pole3(_P2, 1, -0.6, -0.4));
  p.grip(1, 0.7, 0.04);
  p.grip(-1, 0.5);
  p.eyes = 0.25;
  p.mouth = 0.12;
}

// --- the roof in a gale: climbOut, windLean, windCrouch, wireReach, wireHaul, tieOff --------------------------------

/** climbOut: where the group's origin is at clip time t, in the hatch frame (see CLIMB), into out. */
export function climbOutOrigin(t, out) {
  const P = CLIMB.path;
  let i = 0;
  while (i < P.length - 2 && t >= P[i + 1][0]) i++;
  const a = P[i];
  const b = P[i + 1];
  const w = ease((t - a[0]) / (b[0] - a[0]));
  return out.set(lerp(a[1], b[1], w), lerp(a[2], b[2], w), lerp(a[3], b[3], w));
}

const _cg = new THREE.Vector3();
/** The palms flat on the roof past the front edge, in the group's frame at time t. */
function climbHands(p, c, t, fwd = 0) {
  const u = c.u;
  climbOutOrigin(t, _cg);
  for (const s of [1, -1]) {
    const H = CLIMB.hands;
    palmAt(p, s, (s * H[0] - _cg.x) * u, (H[1] - _cg.y) * u, (H[2] + fwd - _cg.z) * u, -s * 0.15, 0, 1, 0, -1, 0, pole3(_P1, s * 0.7, -0.3, -0.6));
  }
}
/**
 * The feet on the wall ladder's rungs (hatch frame: rung tops at CLIMB.path[0] y + k x LADDER_CLIMB rung 0.3, the rungs'
 * plane LADDER.z beyond the start), planted in the hatch frame whatever the group does: yL / yR are rung tops (hatch y).
 */
function climbFeet(p, c, t, yL, yR) {
  const u = c.u;
  climbOutOrigin(t, _cg);
  const z = CLIMB.path[0][3] + LADDER.z - 0.14;
  for (const s of [1, -1]) p.foot(s, (s * 0.13 - _cg.x) * u, ((s > 0 ? yL : yR) + A + 0.01 - _cg.y) * u, (z - _cg.z) * u, 0, s * 12, pole3(_P2, s * 0.75, 0.1, 0.65));
}
const RUNG0 = CLIMB.path[0][2]; // the rung under the right foot at the start (-1.55)
function kClimb0(p, t, c) {
  // at the top of the ladder, the head out through the hatch, the palms on the roof, the feet on two rungs
  p.hips(0, 0.15 + p.rig.hipsY - 0.2, -0.01);
  p.pelvis(6, 0, 0);
  climbFeet(p, c, t, RUNG0 + 0.3, RUNG0);
  p.spine(8, 0, 0);
  p.look(-18, 0, 0);
  for (const s of [1, -1]) p.clav(s, 14, 6);
  climbHands(p, c, t);
  p.grip(0, 0.2);
  p.mouth = 0.4;
}
function kClimb0a(p, t, c) {
  // the push begins: the left foot up a rung, the right one still pushing from below
  kClimb0(p, t, c);
  p.hips(0, 0.15 + p.rig.hipsY - 0.17, -0.03);
  climbFeet(p, c, t, RUNG0 + 0.6, RUNG0);
  p.mouth = 0.9;
}
function kClimb0b(p, t, c) {
  // the right foot comes up beside the left, the arms straightening
  kClimb0(p, t, c);
  p.hips(0, 0.15 + p.rig.hipsY - 0.12, -0.05);
  p.pelvis(12, 0, 0);
  climbFeet(p, c, t, RUNG0 + 0.6, RUNG0 + 0.6);
  for (const s of [1, -1]) p.clav(s, 4, 5);
  p.mouth = 1.2;
}
function kClimb1(p, t, c) {
  // pressed up on locked arms, the hips at the rim, the feet still driving on the top rungs (the left one higher)
  p.hips(0, p.rig.hipsY - 0.03, -0.1);
  p.pelvis(22, 0, 0);
  climbFeet(p, c, t, RUNG0 + 0.9, RUNG0 + 0.6);
  p.spine(12, 0, 0);
  p.look(-30, 0, 0);
  for (const s of [1, -1]) p.clav(s, -4, 4);
  climbHands(p, c, t);
  p.grip(0, 0.2);
  p.mouth = 1.4;
}
function kClimb2(p, t, c) {
  // the right knee over on to the roof, leaning out over the hands
  const u = c.u;
  climbOutOrigin(t, _cg);
  p.hips(0, p.rig.hipsY - 0.02, -0.06);
  p.pelvis(56, 0, 6);
  p.spine(14, 0, 0);
  p.look(-44, 0, 0);
  p.foot(-1, -0.13 * u, (0.12 - _cg.y) * u, (0.02 - _cg.z) * u, -10, 0, pole3(_P1, 0, -0.6, 1));
  // the left foot gives the last push from the top rung
  const z = CLIMB.path[0][3] + LADDER.z - 0.14;
  p.foot(1, 0.13 * u, (RUNG0 + 1.2 + A + 0.01 - _cg.y) * u, (z - _cg.z) * u, 30, 12, pole3(_P2, 0.75, 0.1, 0.65));
  for (const s of [1, -1]) p.clav(s, 8, 10);
  climbHands(p, c, t, 0.45);
  p.grip(0, 0.2);
  p.mouth = 1.2;
}
function kClimb3(p, t, c) {
  // rolled out on to the left side beside the hatch, knees drawn up
  proneRoot(p, -84);
  p.hips(0, 0.18, -0.25);
  p.spine(14, 0, -6);
  p.look(-10, -10, 0);
  p.leg(1, 46, 6, 0, 80, 30);
  p.leg(-1, 58, 0, 0, 90, 30);
  p.clav(-1, 10, 14);
  palmAt(p, -1, -0.3, 0.025, 0.25, 0, 0, 1, 0, -1, 0, pole3(_P1, -0.2, 1, -0.4));
  p.arm(1, 120, 10, 0, 60);
  p.grip(0, 0.3);
  p.mouth = 0.8;
}
function kClimb4(p, t, c) {
  // pushing up off the roof on to the knees, hunched
  kneel(p, -0.05, 4, 40, 0, 0.12);
  p.spine(30, 0, 0);
  p.look(-30, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 6, 10);
    palmAt(p, s, s * 0.22, 0.025, 0.34, 0, 0, 1, 0, -1, 0, pole3(_P1, s * 0.6, 0.3, -0.6));
  }
  p.grip(0, 0.3);
  p.mouth = 0.8;
}
function kClimb5(p, t, c) {
  // up on one knee, into the wind, the left forearm before the eyes
  kOneKnee(p, t, c);
  p.spine(16, 0, 0);
  p.look(-16, 0, 0);
  windShield(p);
  p.eyes = 0.6;
  p.mouth = 0.4;
}
const CLIMB_KEYS = [
  [0, kClimb0],
  [0.18, kClimb0a],
  [0.32, kClimb0b],
  [0.45, kClimb1],
  [0.85, kClimb2],
  [1.12, kClimb3],
  [1.4, kClimb4],
  [1.7, kClimb5],
];

/** The left forearm thrown up before the brow against the wind, the palm out. */
function windShield(p) {
  p.clav(1, 16, 12);
  p.world(J.head, null, _wq);
  p.point(J.head, -0.03, 0.075, 0.2, _wa);
  _wf.set(-1, 0.3, 0).applyQuaternion(_wq);
  _wn.set(0, 0.15, 1).applyQuaternion(_wq);
  palmAt(p, 1, _wa.x, _wa.y, _wa.z, _wf.x, _wf.y, _wf.z, _wn.x, _wn.y, _wn.z, pole3(_P1, 1, -0.3, 0.5));
  p.grip(1, 0.35);
}

function windLean(p, t, c) {
  const k = c.act || 0;
  const g = ease(k);
  const q = (((t / 2.6 + c.phase) % 1) + 1) % 1;
  const buf = (0.35 + 0.65 * k) * (0.6 * Math.sin(t * 5.3) + 0.4 * Math.sin(t * 8.7 + 1));
  const stag = g * win(q, 0.22, 0.36) * (1 - win(q, 0.55, 0.85)); // half a step back, then won back
  const lift = g * bump(q, 0.2, 0.38) + g * bump(q, 0.55, 0.75);
  const lean = lerp(13, 21, g) + 2 * buf;
  const L = p.rig.hipsY - A - 0.03;
  // leaning into it from the ankles; a gust folds him double
  p.hips(0.01 * buf, A + L * Math.cos(lean * D) - 0.22 * g, L * Math.sin(lean * D) - 0.42 * g - 0.04 * stag);
  p.pelvis(lean + 30 * g, 0, 2 * buf);
  p.foot(1, 0.21, A, 0.14, 0, 16, pole3(_P1, 0.3, 0, 1));
  p.foot(-1, -0.2, A + 0.07 * lift, -0.2 - 0.24 * stag, 18 * lift, -22, pole3(_P2, -0.3, 0, 1));
  p.spine(4 + 24 * g + 2 * buf, 0, 0);
  p.look(-lean - 34 * g - 6, 0, 0); // the face still into the wind
  windShield(p);
  p.clav(-1, 6, 4);
  p.arm(-1, 14 + 24 * g, 38 + 10 * g, 0, 28 + 20 * g);
  p.wrist(-1, -10, 0, 0);
  p.grip(-1, 0.5);
  p.eyes = 0.65;
  p.mouth = 0.15 + 0.9 * g;
  const yaw = c.aimYaw || 0;
  if (yaw) swingAbout(p, _qb.setFromAxisAngle(Y_AXIS, yaw * D), 0, 0, 0);
}

function windCrouch(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const buf = 0.4 * Math.sin(t * 6.1) + 0.3 * Math.sin(t * 9.7);
  const L = p.rig.len[J.thighL];
  const S = p.rig.len[J.shinL];
  const kneeZ = -0.12;
  // the right knee down, the left foot forward, the trunk flat over the thigh
  p.pelvis(66 + 8 * k + buf, 6, 0);
  _pd.set(0, -0.06, 0).applyQuaternion(p.q[J.hips]);
  p.hips(-_pd.x + 0.02, 0.055 + L * Math.cos(18 * D) - _pd.y - 0.04 * k, kneeZ + L * Math.sin(18 * D) - _pd.z);
  p.foot(-1, -0.12, A + 0.005, kneeZ - S * 0.97, 0, -6, pole3(_P1, 0, -1, 1.2));
  p.ankle(-1, 60);
  p.foot(1, 0.22, A, 0.3, 0, 18, pole3(_P2, 0.4, 0.3, 1));
  p.spine(24 + 8 * k + buf, 4, 0);
  p.look(28 + 10 * k, -8, 0); // head down
  p.clav(1, 8, 10);
  p.clav(-1, 8, 14);
  // the left palm flat on the roof, the right fist round something low in front (the level may place it)
  palmAt(p, 1, 0.42, 0.025, 0.42, 0.2, 0, 1, 0, -1, 0, pole3(_P1, 1, 0.4, -0.4));
  _pe.set(-0.12 * u, 0.1 * u, 0.64 * u);
  levelHand(c, 1, _pe);
  fistAt(p, -1, _pe.x, _pe.y, _pe.z, 1, 0, 0, 0, -0.6, 1, pole3(_P2, -0.7, -0.3, -0.6));
  p.grip(1, 0.2);
  p.grip(-1, 0.92);
  p.eyes = 0.85;
  p.mouth = 0.3;
}

function wireReach(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const g = ease(k);
  const b = Math.sin((TAU * t) / 1.7 + c.phase * TAU);
  // where the hand is going: half up .. the catch point, or the level's target (the body follows it either way)
  _pe.set(lerp(WIRE.half[0], WIRE.catch[0], g) * u, lerp(WIRE.half[1], WIRE.catch[1], g) * u, lerp(WIRE.half[2], WIRE.catch[2], g) * u);
  levelHand(c, 1, _pe);
  const yaw = clampN(Math.atan2(_pe.x, Math.max(0.05, _pe.z)) / D, -100, 100);
  const hgt = _pe.y / u;
  const out = Math.hypot(_pe.x, _pe.z) / u;
  const up = clamp01((hgt - 1.2) / 1.0);
  const toes = g * up;
  const lift = 0.1 * toes;
  const lunge = g * clamp01((out - 0.2) / 0.6);
  const sy = Math.sin(yaw * D);
  const cy = Math.cos(yaw * D);
  // the trunk tilts toward the point (forward / sideways), more the further out it is
  const tilt = g * clampN(Math.atan2(out, Math.max(0.2, hgt - 0.95)) / D, 0, 38) * 0.6;
  p.hips(0.16 * lunge * sy + 0.006 * b, p.rig.hipsY - 0.05 + lift * 0.9 + 0.02 * up * g - 0.04 * lunge * (1 - up), 0.16 * lunge * cy - 0.02);
  p.pelvis(-3 * up * g + tilt * cy * 0.4, 0.25 * yaw, -tilt * sy * 0.4);
  p.foot(1, 0.2, A + lift, 0.1, 50 * toes, 14, pole3(_P1, 0.3, 0, 1));
  p.foot(-1, -0.2, A + lift, -0.12, 50 * toes, -16, pole3(_P2, -0.3, 0, 1));
  p.spine(-6 * up * g + tilt * cy * 0.6 + b, 0.4 * yaw, -tilt * sy * 0.6 - 4 * up * g);
  p.clav(-1, 8 + 30 * up * g, 6);
  p.clav(1, 6, 4);
  // the right hand: part way .. right at the point
  p.world(J.armR, _wa);
  _wb.copy(_pe).sub(_wa);
  _wa.addScaledVector(_wb, lerp(0.55, 1, g));
  _wf.copy(_wb).normalize();
  palmAt(p, -1, _wa.x, _wa.y, _wa.z, _wf.x, _wf.y, _wf.z, sy, 0, cy, pole3(_P1, -0.8, -0.4, -0.3));
  // the head after the hand
  p.world(J.head, _wc);
  _wb.copy(_pe).sub(_wc);
  const elev = Math.atan2(_wb.y, Math.hypot(_wb.x, _wb.z)) / D;
  p.look(clampN(-elev * 0.7, -50, 30), 0.3 * yaw, 0);
  // the left arm out for balance
  p.arm(1, 18 + 18 * g, 72, 0, 18 + 10 * (1 - g));
  p.wrist(1, -10, 0, 0);
  p.grip(-1, lerp(0.15, 0.45, g));
  p.grip(1, 0.2);
  p.mouth = 0.2 + 0.9 * g;
}

function wireHaul(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const q = (((t / 1.2 + c.phase) % 1) + 1) % 1;
  const lean = lerp(13, 24, k);
  const L = p.rig.hipsY - A - 0.05;
  p.hips(0, A + L * Math.cos(lean * D) + 0.008 * Math.cos(2 * TAU * q), -L * Math.sin(lean * D) * 0.8);
  p.pelvis(-lean * 0.7, 5 * Math.sin(TAU * q), 0);
  // marching in place (the owner moves the group backward)
  for (const s of [1, -1]) {
    const f = s > 0 ? q : (q + 0.5) % 1;
    const lf = Math.max(0, Math.sin(TAU * f));
    p.foot(s, s * 0.13, A + 0.07 * lf, (s > 0 ? 0.06 : -0.1) - 0.04 * lf, 14 * lf, s * 10, pole3(s > 0 ? _P1 : _P2, s * 0.3, 0, 1));
  }
  p.spine(lean * 0.25 + 4, -8 * Math.sin(TAU * q), 0);
  p.look(lean * 0.55 + 4, 0, 0);
  for (const s of [1, -1]) p.clav(s, 6, 10);
  // hand over hand along the wire (x = 0, chest high): the pulling hand comes in, the other goes out for a new grip
  p.world(J.armL, _wa);
  const z0 = _wa.z;
  for (const s of [1, -1]) {
    const f = s > 0 ? q : (q + 0.5) % 1;
    let z;
    let x = s * 0.02;
    let y = WIRE.y;
    const pulling = f < 0.55;
    if (pulling) z = lerp(WIRE.far, WIRE.near, ease(f / 0.55));
    else {
      const r = (f - 0.55) / 0.45;
      z = lerp(WIRE.near, WIRE.far, ease(r));
      x = s * (0.02 + 0.09 * Math.sin(Math.PI * r));
      y += 0.05 * Math.sin(Math.PI * r);
    }
    _pe.set(x * u, y * u, z0 + z * u);
    levelHand(c, s > 0 ? 0 : 1, _pe);
    fistAt(p, s, _pe.x, _pe.y, _pe.z, 0, 0, 1, -s * 0.6, -0.8, 0, pole3(_P1, s * 0.6, -0.8, -0.3));
    p.grip(s, pulling ? 0.92 : 0.4);
  }
  p.eyes = 0.45;
  p.mouth = 0.3 + 0.6 * k;
}

function tieOff(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const g = ease(k);
  const a = (TAU * t) / POST.period + c.phase * TAU;
  p.hips(-0.01, p.rig.hipsY - 0.06 - 0.04 * g, 0.05 - 0.1 * g);
  p.pelvis(8 - 10 * g, -8, 0);
  p.foot(1, 0.15, A, 0.1, 0, 12);
  p.foot(-1, -0.17, A, -0.07, 0, -18);
  p.spine(16 - 4 * g + 2 * Math.sin(a) * (1 - g), -6 + 7 * Math.sin(a) * (1 - g), 0);
  p.look(26, -6, 0);
  p.clav(1, 6, 10);
  p.clav(-1, 6, 10);
  // the left hand holds the wire against the near face of the post, near its top
  palmAt(p, 1, 0.05 * u, (POST.y - 0.07) * u, (POST.z - POST.r - 0.02) * u, -1, 0.3, 0, 0, 0, 1, pole3(_P1, 1, -0.5, -0.3));
  // the right hand round and round the top of the post .. hauling the last turn tight
  const r = POST.circle;
  _pe.set(r * Math.sin(a) * u, (POST.y - 0.05 + 0.015 * Math.sin(2 * a)) * u, (POST.z - r * Math.cos(a)) * u);
  _pg.set(-0.26 * u, (1.04 + 0.03 * Math.sin(a)) * u, 0.28 * u);
  _pe.lerp(_pg, g);
  levelHand(c, 1, _pe);
  _wn.set(-_pe.x, 0, POST.z * u - _pe.z).normalize(); // the palm toward the post
  fistAt(p, -1, _pe.x, _pe.y, _pe.z, 0, 1, 0, _wn.x, -0.2, _wn.z, pole3(_P2, -0.7, -0.6, -0.2));
  p.grip(1, 0.55);
  p.grip(-1, 0.85);
  p.eyes = 0.2 + 0.4 * g;
  p.mouth = 0.2 + 0.9 * g;
}

// ------------------------------------------------------------------------------------------------- table
// loop: true for looping clips; duration = cycle length (loops) or the one-shot's length.
// restart(t) -> clip time to resume from when a one-shot is re-triggered while at clip time t.

export const CLIPS = {
  idle: { loop: true, duration: 7.3, pose: idle },
  walk: { loop: true, duration: strideTime(GAIT.walk), pose: (p, t, c) => gait(p, t, c, walkIn(c.wade), walkUpper) },
  run: { loop: true, duration: strideTime(GAIT.run), pose: (p, t, c) => gait(p, t, c, GAIT.run, runUpper) },
  wade: { loop: true, duration: strideTime(GAIT.wade), pose: (p, t, c) => gait(p, t, c, GAIT.wade, wadeUpper) },
  wadeIdle: { loop: true, duration: 7.2, pose: wadeIdle },
  sleep: { loop: true, duration: 5.2, pose: sleep },
  brace: { loop: true, duration: 1.3, pose: brace },
  stroll: { loop: true, duration: strideTime(GAIT.stroll), pose: (p, t, c) => gait(p, t, c, GAIT.stroll, strollUpper) },
  leanRail: { loop: true, duration: 13, pose: leanRail },
  talk: { loop: true, duration: 9.4, pose: talk },
  lookout: { loop: true, duration: 9, pose: lookout },
  wakeUp: { loop: false, duration: 8.6, pose: wakeUp },
  tryDoor: { loop: false, duration: 1.3, pose: tryDoor },
  // a re-press during the drive lets the hit land; otherwise wind up again from wherever he is
  ramDoor: { loop: false, duration: 0.5, pose: ramDoor, restart: (t) => (t > 0.09 && t < 0.2 ? t : 0) },
  burstThrough: { loop: false, duration: 1.4, pose: burstThrough },
  flinch: { loop: false, duration: 0.9, pose: flinch },
  jump: { loop: false, duration: 0.8, pose: jump },
  stumble: { loop: false, duration: 1.6, pose: stumble },
  point: { loop: false, duration: 1.2, pose: point },
  // chapter 1
  gripHandle: { loop: true, duration: 1.6, pose: gripHandle },
  braceWave: { loop: true, duration: 1.4, pose: braceWave },
  tread: { loop: true, duration: 1.6, pose: tread },
  pullHandle: { loop: false, duration: 0.52, pose: pullHandle, restart: () => 0 },
  donLifebelt: { loop: false, duration: 1.5, pose: donLifebelt },
  knockdown: { loop: false, duration: 2.0, pose: knockdown },
  kick: { loop: false, duration: 0.55, pose: kick, restart: () => 0 },
  // chapter 3
  crouchWalk: { loop: true, duration: strideTime(GAIT.crouchWalk), pose: (p, t, c) => gait(p, t, c, GAIT.crouchWalk, crouchUpper) },
  crouch: { loop: true, duration: 13, pose: crouch },
  hose: { loop: true, duration: 0.9, pose: hose },
  keyDesk: { loop: true, duration: 3.4, pose: keyDesk },
  // chapter 4
  swim: { loop: true, duration: 1.4, pose: swim },
  cling: { loop: true, duration: 3, pose: cling },
  // contact and rescue (adult). follow: how far the hips / body follow foot and hand targets (x, y, z shares);
  // handPole: default elbow direction for setHandTarget in the chest frame ([out, up, forward], out mirrored per side)
  ladder: { loop: true, duration: 3.2, pose: ladder, follow: { feet: [0.5, 0.8, 0.3], hands: [0.15, 0.2, 0.1] }, handPole: [0.7, -0.8, -0.1] },
  reachDown: { loop: true, duration: 2.4, pose: reachDown, handPole: [0.6, -0.6, 0] },
  kneelReach: { loop: true, duration: 2.2, pose: kneelReach, handPole: [0.6, -0.6, 0] },
  axeReady: { loop: true, duration: 2.6, pose: axeReady },
  rideBrace: { loop: true, duration: 2.0, pose: rideBrace },
  duck: { loop: true, duration: 1.2, pose: duck },
  holdChild: { loop: true, duration: 1.1, pose: holdChild },
  gripReach: { loop: true, duration: 1.3, pose: gripReach, handPole: [0.2, -0.2, -1] },
  hang: { loop: true, duration: 2.7, pose: hang },
  haulUp: { loop: false, duration: 1.4, pose: (p, t, c, tmp) => keyed(HAUL_KEYS, p, t, c, tmp) },
  kneelHaul: { loop: false, duration: 1.3, pose: (p, t, c, tmp) => keyed(KNEEL_HAUL_KEYS, p, t, c, tmp) },
  axeStrike: { loop: false, duration: 0.45, pose: axeStrike, restart: () => 0 },
  elbowGlass: { loop: false, duration: 0.7, pose: elbowGlass },
  leap: { loop: false, duration: 1.0, pose: (p, t, c, tmp) => keyed(LEAP_KEYS, p, t, c, tmp) },
  boltDraw: { loop: false, duration: 1.0, pose: boltDraw },
  liftChild: { loop: false, duration: 1.6, pose: liftChild },
  catchHigh: { loop: false, duration: 0.5, pose: (p, t, c, tmp) => keyed(CATCH_KEYS, p, t, c, tmp) },
  landTuck: { loop: false, duration: 0.95, pose: landTuck },
  shieldFace: { loop: false, duration: 0.6, pose: shieldFace },
  // the boy
  rideShoulders: { loop: true, duration: 3.1, pose: rideShoulders },
  piggyback: { loop: true, duration: 2.8, pose: piggyback },
  reachUp: { loop: true, duration: 1.9, pose: reachUp },
  dangle: { loop: true, duration: 1.7, pose: dangle },
  hugSide: { loop: true, duration: 2.1, pose: hugSide },
  mountShoulders: { loop: false, duration: 1.6, pose: mountShoulders },
  cheer: { loop: false, duration: 0.9, pose: cheer },
  // WP26
  swimUnder: { loop: true, duration: SWIM.cycle, pose: swimUnder },
  swimHover: { loop: true, duration: 2.6, pose: swimHover },
  gaspPocket: { loop: true, duration: 2.6, pose: gaspPocket },
  haulUnder: { loop: true, duration: 1.6, pose: haulUnder, handPole: [0.5, -0.7, -0.4] },
  surfaceGasp: { loop: false, duration: 1.4, pose: surfaceGasp },
  holdBelt: { loop: true, duration: 1.8, pose: holdBelt },
  tugBelt: { loop: false, duration: 0.7, pose: tugBelt, restart: () => 0 },
  liftEdge: { loop: true, duration: 2.0, pose: liftEdge, handPole: [0.6, -1, -0.2] },
  shoveOver: { loop: false, duration: 0.9, pose: (p, t, c, tmp) => keyed(SHOVE_KEYS, p, t, c, tmp) },
  pinned: { loop: true, duration: 2.2, pose: pinned, handPole: [0, -1, -0.2] },
  pullArm: { loop: true, duration: 1.6, pose: pullArm, handPole: [0.8, -0.6, -0.2] },
  cradleHand: { loop: true, duration: 4.2, pose: cradleHand },
  climbOut: { loop: false, duration: 1.7, pose: (p, t, c, tmp) => keyed(CLIMB_KEYS, p, t, c, tmp) },
  windLean: { loop: true, duration: 2.6, pose: windLean },
  windCrouch: { loop: true, duration: 2.0, pose: windCrouch, handPole: [0.7, -0.3, -0.6] },
  wireReach: { loop: true, duration: 1.7, pose: wireReach, handPole: [0.8, -0.4, -0.3] },
  wireHaul: { loop: true, duration: 1.2, pose: wireHaul, handPole: [0.6, -0.8, -0.3] },
  tieOff: { loop: true, duration: POST.period * 2, pose: tieOff, handPole: [0.7, -0.6, -0.2] },
  // --- BEGIN WP31 clips: the wardrobe boat (functions in the WP31 block at the end of this file)
  wadePush: { loop: true, duration: strideTime(GAIT.wade), pose: (p, t, c) => gait(p, t, c, GAIT.wade, pushUpper), handPole: [0.55, -0.75, -0.45] },
  boardBoat: { loop: false, duration: 1.8, pose: (p, t, c, tmp) => keyed(BOARD_KEYS, p, t, c, tmp) },
  paddleKneel: { loop: true, duration: 1.4, pose: paddleKneel },
  duckBoat: { loop: true, duration: 3.2, pose: duckBoat },
  lieWalk: { loop: true, duration: 1.6, pose: lieWalk, handPole: [0.85, 0.2, -0.45] },
  strikeUpReady: { loop: true, duration: 1.6, pose: strikeUpReady },
  strikeUp: { loop: false, duration: 0.4, pose: strikeUp, restart: () => 0 },
  liftThrough: { loop: true, duration: 0.9, pose: liftThrough, handPole: [0.75, -0.55, -0.35] },
  sitBoat: { loop: true, duration: 3.1, pose: sitBoat, handPole: [0.8, -0.6, -0.3] },
  lieBoat: { loop: true, duration: 2.3, pose: lieBoat },
  liftedThrough: { loop: true, duration: 2.0, pose: liftedThrough },
  wriggleOut: { loop: false, duration: 1.2, pose: (p, t, c, tmp) => keyed(WRIGGLE_KEYS, p, t, c, tmp) },
  haulCollar: { loop: true, duration: 0.9, pose: haulCollar, handPole: [0.8, -0.4, -0.4] },
  bailBoat: { loop: true, duration: 0.9, pose: bailBoat },
  ladderUp: { loop: true, duration: 1.0, pose: ladderUp, handPole: [0.7, -0.8, -0.1] },
  ladderDown: { loop: true, duration: 1.0, pose: ladderDown, handPole: [0.7, -0.8, -0.1] },
  // --- END WP31 clips
};

// ===================================================================== WP28: the leap out of the falling lift car
// (Part 3, "The Lift Shaft". Builder of the lobby; this block only.) Two figures leave the roof of a car that is falling
// away under them, out through a landing gate and down on to the lobby carpet. The level moves the groups; these clips
// pose the bodies. CONVENTION for gateLeap and gateTumble: until the touch-down (LEAP.touch / TUMBLE.touch) the HIPS
// are at (0, hipY(t), 0) in the figure's frame, with the feet planted at (+-x, 0, -drive(t)) while the push lasts; the
// level puts the group so that the hips follow its own path (push, then one ballistic arc) and slows or speeds the
// flight part of the clip (setSpeed) so the touch-down key falls when the hands reach the floor. From the touch-down on
// the origin is on the floor: the level slides the group to a stop and the clip does the rest (in place).
// edgeCrouch / edgeCrouchBoy are the first poses of those two, held (loops): waiting at the edge for the moment.

/**
 * The adult's leap (metres of the figure). push: seconds the legs drive; flight: nominal seconds in the air; touch: the
 * clip time of the touch-down (push + flight); hip0 / hip1: hips over the feet at the start / at toe-off; drive0 / drive1:
 * the feet behind the hips then; hipTouch: hips over the floor as the hands land; boy: where the crouching boy is in her
 * frame at the start (x to her left, z ahead); duration: the clip.
 */
export const LEAP = { push: 0.22, flight: 0.3, touch: 0.52, hip0: 0.62, hip1: 0.77, drive0: 0.08, drive1: 0.4, hipTouch: 0.4, boy: { x: 0.5, z: 0.1 }, duration: 2.5 };
/** The boy's tumble (metres of the boy): as LEAP; cage: his left fist round the cage's ring at the start. */
export const TUMBLE = { push: 0.2, flight: 0.28, touch: 0.48, hip0: 0.4, hip1: 0.52, drive0: 0.04, drive1: 0.32, hipTouch: 0.3, cage: [0.2, 0.46, 0.06], duration: 2.4 };

/** Hips over the floor frame (metres) at clip time t, until the touch-down. */
function leapHip(L, t) {
  if (t <= L.push) return L.hip0 + (L.hip1 - L.hip0) * (t / L.push) ** 2;
  return lerp(L.hip1, L.hipTouch, ease((t - L.push) / L.flight));
}
/** The feet behind the hips (metres) during the push. */
function leapDrive(L, t) {
  const k = clamp01(t / L.push);
  return L.drive0 + (L.drive1 - L.drive0) * k * k;
}
LEAP.hipY = (t) => leapHip(LEAP, t);
LEAP.drive = (t) => leapDrive(LEAP, t);
TUMBLE.hipY = (t) => leapHip(TUMBLE, t);
TUMBLE.drive = (t) => leapDrive(TUMBLE, t);

const _LP1 = [0, 0, 0];
const _LP2 = [0, 0, 0];

/** The hips put at (0, hipY, 0), the feet planted behind them on the roof, toes digging in more as the push goes on. */
function leapPlant(p, L, t, u, footX) {
  p.pos.set(0, leapHip(L, t) * u, 0);
  p.solveGoals();
  if (t < L.push + 0.02) {
    // up on the balls of the feet as the push goes on (the ball stays on the roof: stanceAnkle)
    const k = clamp01(t / L.push);
    const d = leapDrive(L, t) * u;
    for (const s of [1, -1]) {
      const a = stanceAnkle(0, (s > 0 ? 50 : 45) * k, _fc);
      p.foot(s, s * footX * u, a.y, -d + (s > 0 ? -0.04 : 0.02) * u + a.z - HB, a.pitch, s * 8, s > 0 ? pole3(_LP1, 0.15, 0.2, 1) : pole3(_LP2, -0.15, 0.2, 1));
    }
  }
}

// --- the adult ---------------------------------------------------------------------------------------------------

function kGate0(p, t, c) {
  // crouched at the edge, looking out through the gate; the left hand on the boy's back, the right on the roof
  const u = c.u;
  p.hips(0, LEAP.hip0 * u, 0);
  p.pelvis(40, 4, 0);
  p.foot(1, 0.13 * u, A, -0.06 * u, 0, 8, pole3(_LP1, 0.3, 0.2, 1));
  p.foot(-1, -0.13 * u, A, -0.12 * u, 0, -8, pole3(_LP2, -0.3, 0.2, 1));
  p.spine(22, 2, 0);
  p.look(-36, 6, 0);
  p.clav(1, 6, 8);
  p.clav(-1, 4, 6);
  palmAt(p, 1, 0.4 * u, 0.74 * u, 0.12 * u, 0.1, 1, 0.2, 0, 0, 1, pole3(_LP1, 0.4, -0.7, -0.3));
  palmAt(p, -1, -0.26 * u, 0.03 * u, 0.36 * u, -0.2, -0.2, 1, 0, -1, 0, pole3(_LP2, -0.6, -0.2, -0.5));
  p.grip(1, 0.15);
  p.grip(-1, 0.35);
  p.mouth = 0.2;
}
function kGate1(p, t, c) {
  // the drive: the trunk thrown forward, the left arm shoving the boy out ahead, the right arm swinging through
  const u = c.u;
  p.hips(0, LEAP.hip0 * u, 0);
  p.pelvis(46, 2, 0);
  p.spine(14, 0, 0);
  p.look(-42, 4, 0);
  p.clav(1, 8, 12);
  p.clav(-1, 6, 8);
  palmAt(p, 1, 0.36 * u, 0.8 * u, 0.5 * u, 0.1, 1, 0.3, 0, 0.1, 1, pole3(_LP1, 0.6, -0.6, -0.2));
  p.arm(-1, 55, 14, 0, 34);
  p.wrist(-1, 6, 0, 0);
  p.grip(1, 0.1);
  p.grip(-1, 0.4);
  p.mouth = 0.8;
}
function kGate2(p, t, c) {
  // toe-off: one straight line from the toes to the head, both arms reaching out ahead
  const u = c.u;
  p.hips(0, LEAP.hip1 * u, 0);
  p.pelvis(46, 0, 0);
  p.spine(4, 0, 0);
  p.look(-44, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 12, 10);
    p.arm(s, 96, 12, 0, 22);
    p.wrist(s, -6, 0, 0);
  }
  p.grip(0, 0.15);
  p.mouth = 1;
}
function kGate3(p, t, c) {
  // in the air, going down: stretched, arms reaching for the floor ahead, legs trailing
  const u = c.u;
  p.hips(0, LEAP.hip1 * u, 0);
  p.pelvis(62, 0, 0);
  p.leg(1, -6, 6, 0, 16, 42);
  p.leg(-1, -10, 7, 0, 22, 40);
  p.spine(-6, 0, 0);
  p.look(-56, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 14, 10);
    p.arm(s, 132, 12, 0, 14);
    p.wrist(s, -24, 0, 0);
  }
  p.grip(0, 0.1);
  p.mouth = 0.7;
}
function kGate4(p, t, c) {
  // touch-down: both hands flat on the carpet under the shoulders, the body coming down behind them
  const u = c.u;
  p.hips(0, LEAP.hipTouch * u, 0);
  p.pelvis(72, 0, 0);
  p.leg(1, -6, 8, 0, 28, 44);
  p.leg(-1, -9, 8, 0, 34, 42);
  p.spine(0, 0, 0);
  p.look(-50, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 16, 8);
    palmAt(p, s, s * 0.22 * u, 0.025 * u, 0.56 * u, s * 0.25, -0.15, 1, 0, -1, 0, pole3(s > 0 ? _LP1 : _LP2, s * 0.9, 0.2, -0.3));
  }
  p.grip(0, 0.08);
  p.mouth = 0.6;
}
function kGate5(p, t, c) {
  // the arms give, elbows out, and the chest goes down to the floor
  const u = c.u;
  p.hips(0, 0.24 * u, 0.04 * u);
  p.pelvis(84, 0, 0);
  p.leg(1, -3, 8, 0, 14, 50);
  p.leg(-1, -6, 9, 0, 18, 48);
  p.spine(-10, 0, 0);
  p.look(-46, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 18, 6);
    palmAt(p, s, s * 0.27 * u, 0.025 * u, 0.6 * u, s * 0.3, -0.1, 1, 0, -1, 0, pole3(s > 0 ? _LP1 : _LP2, s * 1, 0.4, -0.2));
  }
  p.grip(0, 0.1);
  p.eyes = 0.5;
  p.mouth = 0.3;
}
function kGate6(p, t, c) {
  // flat on the front, sliding on the wet carpet: chest down, head up, forearms forward, legs trailing
  const u = c.u;
  p.hips(0, 0.13 * u, 0.06 * u);
  p.pelvis(90, 0, 0);
  p.leg(1, 2, 9, 0, 8, 60);
  p.leg(-1, 0, 10, 0, 12, 58);
  p.spine(-14, 0, 0);
  p.look(-40, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 14, 4);
    palmAt(p, s, s * 0.31 * u, 0.025 * u, 0.62 * u, s * 0.2, 0, 1, 0, -1, 0, pole3(s > 0 ? _LP1 : _LP2, s * 1, 0.1, -0.2));
  }
  p.grip(0, 0.2);
  p.eyes = 0.3;
}
function kGate7(p, t, c) {
  // still down, the head turned to the left to find the boy
  kGate6(p, t, c);
  p.look(-34, 34, 6);
  p.eyes = 0;
  p.mouth = 0.5;
}
function kGate8(p, t, c) {
  // up on the hands and knees
  const u = c.u;
  kneel(p, -0.02 * u, 4, 66, 4, 0.12);
  p.spine(8, 6, 0);
  p.look(-30, 30, 0);
  for (const s of [1, -1]) {
    p.clav(s, 8, 6);
    palmAt(p, s, s * 0.22 * u, 0.025 * u, 0.5 * u, s * 0.2, 0, 1, 0, -1, 0, pole3(s > 0 ? _LP1 : _LP2, s * 0.8, 0.2, -0.4));
  }
  p.grip(0, 0.3);
  p.mouth = 0.4;
}
function kGate9(p, t, c) {
  // on one knee, turned to the boy
  kOneKnee(p, t, c);
  p.look(-8, 30, 0);
}
function kGateEnd(p, t, c) {
  idle(p, 0, c);
  p.look(-4, 26, 0);
}
const GATE_KEYS = [
  [0, kGate0],
  [0.11, kGate1],
  [LEAP.push, kGate2],
  [0.37, kGate3],
  [LEAP.touch, kGate4],
  [0.64, kGate5],
  [0.82, kGate6],
  [1.3, kGate7],
  [1.7, kGate8],
  [2.1, kGate9],
  [LEAP.duration, kGateEnd],
];

function gateLeap(p, t, c, tmp) {
  keyed(GATE_KEYS, p, t, c, tmp);
  if (t < LEAP.touch) leapPlant(p, LEAP, t, c.u, 0.13);
}
function edgeCrouch(p, t, c) {
  kGate0(p, 0, c);
  // breathing hard, ready
  const b = Math.sin((TAU * t) / 0.9 + c.phase * TAU);
  p.spine(22 + 1.5 * b, 2, 0);
  p.clav(1, 6 + 2 * b, 8);
  p.clav(-1, 4 + 2 * b, 6);
  leapPlant(p, LEAP, 0, c.u, 0.13);
}

// --- the boy -------------------------------------------------------------------------------------------------------

function kTum0(p, t, c) {
  // crouched at the edge beside her, the cage's ring in his left fist, the right hand on the roof
  const u = c.u;
  p.hips(0, TUMBLE.hip0 * u, 0);
  p.pelvis(30, -4, 0);
  p.foot(1, 0.09 * u, A, -0.03 * u, 0, 8, pole3(_LP1, 0.3, 0.2, 1));
  p.foot(-1, -0.09 * u, A, -0.07 * u, 0, -8, pole3(_LP2, -0.3, 0.2, 1));
  p.spine(26, -4, 0);
  p.look(-34, -8, 0);
  p.clav(1, 4, 4);
  p.clav(-1, 4, 6);
  const [cx, cy, cz] = TUMBLE.cage;
  fistAt(p, 1, cx * u, cy * u, cz * u, 0, 0, 1, 1, 0, 0, pole3(_LP1, 0.5, -0.2, -0.8));
  palmAt(p, -1, -0.1 * u, 0.025 * u, 0.3 * u, -0.1, -0.2, 1, 0, -1, 0, pole3(_LP2, -0.6, -0.2, -0.5));
  p.grip(1, 0.85);
  p.grip(-1, 0.35);
  p.mouth = 0.3;
}
function kTum1(p, t, c) {
  const u = c.u;
  p.hips(0, TUMBLE.hip0 * u, 0);
  p.pelvis(42, -2, 0);
  p.spine(14, 0, 0);
  p.look(-40, -4, 0);
  p.clav(1, 6, 4);
  p.clav(-1, 8, 8);
  p.arm(1, 10, 12, 0, 18);
  p.arm(-1, 74, 12, 0, 22);
  p.grip(1, 0.85);
  p.grip(-1, 0.2);
  p.mouth = 1;
}
function kTum2(p, t, c) {
  const u = c.u;
  p.hips(0, TUMBLE.hip1 * u, 0);
  p.pelvis(46, 0, 0);
  p.spine(6, 0, 0);
  p.look(-44, 0, 0);
  p.clav(1, 8, 4);
  p.clav(-1, 12, 10);
  p.arm(1, 24, 12, 0, 16);
  p.arm(-1, 112, 10, 0, 16);
  p.grip(1, 0.85);
  p.grip(-1, 0.15);
  p.mouth = 2;
}
function kTum3(p, t, c) {
  const u = c.u;
  p.hips(0, TUMBLE.hip1 * u, 0);
  p.pelvis(58, 0, 0);
  p.leg(1, 4, 8, 0, 42, 30);
  p.leg(-1, -2, 8, 0, 54, 28);
  p.spine(4, 0, 0);
  p.look(-48, 0, 0);
  p.clav(1, 10, 8);
  p.clav(-1, 14, 10);
  p.arm(1, 52, 14, 0, 20);
  p.arm(-1, 138, 12, 0, 14);
  p.grip(1, 0.85);
  p.grip(-1, 0.1);
  p.mouth = 2;
}
function kTum4(p, t, c) {
  // the right hand reaches the floor, the chin goes in; the left hand lets go of the cage, flung on ahead
  const u = c.u;
  p.hips(0, TUMBLE.hipTouch * u, 0);
  p.pelvis(56, 0, -10);
  p.leg(1, 62, 8, 0, 92, 30);
  p.leg(-1, 54, 8, 0, 98, 30);
  p.spine(34, 0, 0);
  p.look(22, 0, 0);
  p.clav(1, 10, 10);
  p.clav(-1, 14, 8);
  p.arm(1, 96, 14, 0, 12);
  palmAt(p, -1, -0.12 * u, 0.025 * u, 0.3 * u, -0.1, -0.1, 1, 0, -1, 0, pole3(_LP2, -0.8, 0.2, -0.3));
  p.grip(1, 0.1);
  p.grip(-1, 0.2);
  p.eyes = 0.8;
  p.mouth = 1;
}
function kTumSit(p, t, c) {
  // rolled through and sitting up on the carpet, legs out in front, hands behind him, the head turned to his right
  const u = c.u;
  p.hips(0, 0.13 * u, 0);
  p.pelvis(-14, 0, 0);
  p.leg(1, 84, 14, 6, 36, 10);
  p.leg(-1, 76, 12, 4, 20, 10);
  p.spine(22, -6, 0);
  p.look(4, -30, 0);
  for (const s of [1, -1]) {
    p.clav(s, 10, -4);
    palmAt(p, s, s * 0.17 * u, 0.025 * u, -0.17 * u, 0, -0.2, -1, 0, -1, 0, pole3(s > 0 ? _LP1 : _LP2, s * 0.4, 0.2, -1));
  }
  p.grip(0, 0.3);
  p.mouth = 0.5;
}
function kTumKneel(p, t, c) {
  const u = c.u;
  kneel(p, 0.04 * u, -6, 18, -10, 0.1);
  p.spine(10, -8, 0);
  p.look(-8, -28, 0);
  hangArm(p, 1, 0, 14, 16);
  palmAt(p, -1, -0.16 * u, 0.025 * u, 0.32 * u, 0, -0.2, 1, 0, -1, 0, pole3(_LP2, -0.6, 0.1, -0.6));
  p.grip(0, 0.3);
}
function kTumEnd(p, t, c) {
  idle(p, 0, c);
  p.look(-6, -24, 0);
}
const TUMBLE_KEYS = [
  [0, kTum0],
  [0.1, kTum1],
  [TUMBLE.push, kTum2],
  [0.34, kTum3],
  [TUMBLE.touch, kTum4],
  [0.64, kLeap3],
  [0.8, kLeap4],
  [0.98, kLeap5],
  [1.3, kTumSit],
  [1.85, kTumKneel],
  [TUMBLE.duration, kTumEnd],
];

function gateTumble(p, t, c, tmp) {
  keyed(TUMBLE_KEYS, p, t, c, tmp);
  if (t < TUMBLE.touch) leapPlant(p, TUMBLE, t, c.u, 0.09);
}
function edgeCrouchBoy(p, t, c) {
  kTum0(p, 0, c);
  const b = Math.sin((TAU * t) / 0.8 + c.phase * TAU);
  p.spine(26 + 2 * b, -4, 0);
  leapPlant(p, TUMBLE, 0, c.u, 0.09);
}

Object.assign(CLIPS, {
  edgeCrouch: { loop: true, duration: 1.8, pose: edgeCrouch },
  gateLeap: { loop: false, duration: LEAP.duration, pose: gateLeap },
  edgeCrouchBoy: { loop: true, duration: 1.6, pose: edgeCrouchBoy },
  gateTumble: { loop: false, duration: TUMBLE.duration, pose: gateTumble },
});
// ================================================================= end of WP28 (the leap out of the falling car)

// ================================================================== WP29: the waterfall (Part 4; the staircase's builder)
// Figure-local metres (x u for rig units), +Z ahead, +X the figure's LEFT, as the contact clips.
//   railHaul   loop 1.4 s, adult. The banister save: facing DOWN a flight (the treads fall HAUL_RAIL.slope m per metre
//              ahead), the handrail along Z on the figure's LEFT at x = HAUL_RAIL.x, its top HAUL_RAIL.y over the origin
//              at z = 0 (lower ahead). Left fist on the rail; the right arm out down the stairs for setHandTarget
//              (handPole: the elbow out and back). act: 0 at full stretch, weight low, the trunk out over the stream ..
//              1 hauled in, upright, leaning back. Feet: the left a step down, the right braced on the step above (put
//              them on the treads with setFootTarget; the hips follow none of it).
//   clingBack  loop 2.4 s, boy. ORIGIN = mount('back') of the adult, as piggyback, but holding on by himself (the
//              adult's hands are elsewhere: hang), the front of his chest at (CLING.side, 0, -CLING.back) (to the
//              adult's left so the heads miss; off the lifebelt's back cushion): arms round the neck, the forearms crossed under the chin, the hands
//              on the top of the chest (CLING.hand, crossed: his left hand to the adult's right), the knees clamped on
//              the waist and the shins down outside the adult's hips (ankles at CLING.ankle, clear of the adult's
//              thighs when they come up in hang), his head beside the adult's (to the adult's left and behind, the
//              cheek turned in). act: 0 riding .. 1 clinging, face in, eyes shut.
//   slideOff   one-shot 1.5 s, boy. ORIGIN = clingBack's (his chest front sits at (CLING.side, 0, -CLING.back)): from
//              clingBack (act 1) the legs let go and reach down (0.3), a crouch as the feet take him (0.62 .. 0.9),
//              standing (1.4): the last pose is `idle` at clip time 0 with the chest point at the origin. The owner moves
//              and turns the group (from the adult's back to beside him, upright) and keeps the feet on the floor; at
//              the end put the group at the floor under his ankles and play('idle', { fade: 0 }).
//   swingLand  one-shot DROP.duration s, adult. ORIGIN = THE FLOOR UNDER THE ANKLES WHERE THEY LAND (a tread; the
//              stairs RISE ahead, a step every 0.3 m). 0 .. DROP.touch in the air: it begins as hang exactly (with the
//              same act and aim pitch as the hang it takes over from) with its ankles brought to the origin, and the
//              legs swing down under the body and reach for the step (the owner flies the group along the ankles'
//              arc and lands it on the tread at DROP.touch: setSpeed to stretch the air time); the knees take it
//              (DROP.absorb), the body pitches forward up the steps (DROP.reach), on to the hands on the tread ahead
//              (DROP.hands: palms at (+-DROP.hand[0], DROP.hand[1], DROP.hand[2])), held, and up to a crouch with the
//              left hand still on the step (DROP.rise). Holds the last pose.

/** clingBack / slideOff: the boy's limbs in the adult's 'back' mount frame (metres): his hands, his ankles. */
export const CLING = { side: 0.11, back: 0.035, hand: [0.035, 0.08, 0.26], ankle: [0.25, -0.6, 0.1], yaw: 34, roll: -14 };
/** swingLand: the timing (s) and the palms on the tread ahead (metres, origin at the landing). */
export const DROP = { touch: 0.26, absorb: 0.44, reach: 0.62, hands: 0.8, hold: 1.15, rise: 1.6, duration: 1.8, hand: [0.2, 0.19, 0.46] };
/** railHaul: the handrail on the figure's LEFT (x, top over the origin at z = 0) and the fall of the treads ahead. */
export const HAUL_RAIL = { x: 0.45, y: 0.93, slope: 0.567 };

const _w9a = new THREE.Vector3();
const _w9b = new THREE.Vector3();
const _w9c = new THREE.Vector3();

/** The midpoint of the two ankle joints (rig space) into out. */
function ankleMid(p, out) {
  p.world(J.footL, _w9b);
  p.world(J.footR, _w9c);
  return out.copy(_w9b).add(_w9c).multiplyScalar(0.5);
}

/** Move the whole pose so that its ankle midpoint is at (0, A, 0). */
function anklesToOrigin(p) {
  ankleMid(p, _w9a);
  p.pos.x -= _w9a.x;
  p.pos.y -= _w9a.y - A;
  p.pos.z -= _w9a.z;
}

function railHaul(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 1.4 + c.phase * TAU);
  const strain = (1 - k) * 0.005 * Math.sin(t * 29);
  const R = HAUL_RAIL;
  p.hips(lerp(0.06, 0.03, k) + strain, p.rig.hipsY - lerp(0.2, 0.1, k) * u, lerp(-0.1, -0.05, k));
  p.pelvis(lerp(24, 2, k), lerp(-16, -20, k), lerp(8, 2, k));
  p.foot(1, 0.19 * u, A - 0.13 * u, 0.28 * u, 0, 6, [0.4, 0.1, 1]);
  p.foot(-1, -0.15 * u, A + 0.05 * u, -0.2 * u, 0, -24, [-0.5, 0.1, 0.8]);
  p.spine(lerp(30, -8, k) + b, lerp(-12, -14, k), lerp(16, 4, k) + 100 * strain);
  p.look(lerp(34, 36, k), lerp(-16, -38, k), lerp(-8, 0, k));
  p.clav(1, lerp(14, 10, k), 4);
  p.clav(-1, lerp(12, 6, k), lerp(28, 10, k));
  // the left fist locked on the rail, a hand's width ahead of the hip
  const rz = 0.12;
  fistAt(p, 1, R.x * u - 0.012, (R.y - R.slope * rz + 0.035) * u, rz * u, 0, -R.slope, 1, 0.3, -1, 0, [1, 0.1, -0.5]);
  // the right arm: at full stretch down the stairs .. drawn in to the hip
  _w9a.set(-0.24, 0.4, 0.74).lerp(_w9b.set(-0.36, 0.86, 0.22), ease(k)).multiplyScalar(u);
  palmAt(p, -1, _w9a.x, _w9a.y, _w9a.z, lerp(-0.1, -0.3, k), lerp(-0.5, -1, k), lerp(1, 0.2, k), lerp(0.2, 0.9, k), lerp(-1, 0, k), 0, [-0.6, 0.2, -0.5]);
  p.grip(1, 0.92);
  p.grip(-1, 0.85);
  p.mouth = lerp(1.6, 0.6, k);
  p.eyes = 0.15 * (1 - k);
}

function clingBack(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 2.4 + c.phase * TAU);
  const C = CLING;
  p.hips(0, 0, 0);
  p.pelvis(10 + 4 * k, 0, 0);
  p.spine(4 + 4 * k + b, 0, 0);
  // the front of his chest on the adult's back, to his left so the two heads miss
  placeAt(p, J.chest, 0, 0.1, 0.095, C.side * u, 0, -C.back * u);
  // knees clamped on the waist, the shins down outside the adult's hips
  for (const s of [1, -1]) p.foot(s, (s * C.ankle[0] + C.side * 0.5) * u, C.ankle[1] * u, C.ankle[2] * u, 34, -s * 30, [s, 0.15, 0.55]);
  // arms round the neck: the elbows up beside it, the forearms crossed under the chin
  for (const s of [1, -1]) {
    p.clav(s, 18 + 4 * k, 14);
    palmAt(p, s, -s * C.hand[0] * u, (C.hand[1] - 0.01 * k) * u, (C.hand[2] - 0.01 * k) * u, -s * 0.85, -0.45, 0.25, 0, 0.1, -1, [s * 0.45, 1, -0.35]);
  }
  p.look(16 + 8 * k, C.yaw, C.roll);
  p.grip(0, 0.78 + 0.2 * k);
  p.eyes = k;
  p.mouth = 0.25 * (1 - k);
}

function kSlide1(p, t, c) {
  // he lets go with his legs: they hang and reach down for the step, the hands sliding off the shoulders
  p.hips(0, 0, 0);
  p.pelvis(-4, 0, 0);
  p.spine(4, 0, 0);
  placeAt(p, J.chest, 0, 0.1, 0.095, CLING.side * c.u, 0, -CLING.back * c.u);
  p.leg(1, 14, 8, 0, 22, 24);
  p.leg(-1, 6, 6, 0, 12, 28);
  p.look(-6, 18, 0);
  for (const s of [1, -1]) {
    p.clav(s, 18, 8);
    p.arm(s, 74, 26, 0, 76);
  }
  p.grip(0, 0.5);
  p.mouth = 0.9;
}
function kSlide2(p, t, c) {
  // the feet take him: a crouch, one hand going down
  p.hips(0, p.rig.hipsY - 0.3, 0);
  p.pelvis(30, 0, 0);
  standFeet(p, 1.3, 0.07, -0.05);
  p.spine(18, 0, 0);
  placeAt(p, J.chest, 0, 0.1, 0.095, CLING.side * c.u, 0, -CLING.back * c.u);
  p.feet[0].on = p.feet[1].on = false;
  p.look(-14, 10, 0);
  p.clav(1, 6, 10);
  p.arm(1, 40, 20, 0, 30);
  p.clav(-1, 4, 8);
  p.arm(-1, 26, 16, 0, 24);
  p.grip(0, 0.4);
  p.mouth = 0.6;
}
function kSlide3(p, t, c) {
  idle(p, 0, c);
  placeAt(p, J.chest, 0, 0.1, 0.095, CLING.side * c.u, 0, -CLING.back * c.u);
  p.feet[0].on = p.feet[1].on = p.hands[0].on = p.hands[1].on = false;
}
const SLIDE_KEYS = [
  [0, (p, t, c) => clingBack(p, 0, c)],
  [0.3, kSlide1],
  [0.62, kSlide2],
  [0.9, kSlide2],
  [1.4, kSlide3],
  [1.5, kSlide3],
];
function slideOff(p, t, c, tmp) {
  keyed(SLIDE_KEYS, p, t, c, tmp);
}

function kDropTouch(p, t, c) {
  // legs reaching for the step, the arms coming down from the ring
  p.hips(0, p.rig.hipsY - 0.05, -0.04);
  p.pelvis(10, 0, 0);
  p.foot(1, 0.12, A, 0.03, 0, 9);
  p.foot(-1, -0.12, A, -0.01, 0, -9);
  p.spine(8, 0, 0);
  p.look(14, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 22, 4);
    p.arm(s, 120, 26, 0, 34);
  }
  p.grip(0, 0.45);
  p.mouth = 1;
}
function kDropAbsorb(p, t, c) {
  // the knees take it
  p.hips(0, p.rig.hipsY - 0.42, 0.02);
  p.pelvis(38, 0, 0);
  p.foot(1, 0.13, A, 0.04, 0, 12, [0.3, 0, 1]);
  p.foot(-1, -0.13, A, 0.0, 0, -12, [-0.3, 0, 1]);
  p.spine(28, 0, 0);
  p.look(-28, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 8, 12);
    p.arm(s, 62, 26, 0, 40);
  }
  p.grip(0, 0.4);
  p.mouth = 1.2;
}
function kDropReach(p, t, c) {
  // pitching forward up the steps, the hands going out for them
  const u = c.u;
  p.hips(0, p.rig.hipsY - 0.38, 0.12);
  p.pelvis(52, 0, 0);
  p.foot(1, 0.13, A + 0.02, 0.05, 16, 12, [0.3, 0, 1]);
  p.foot(-1, -0.13, A, 0.0, 6, -12, [-0.3, 0, 1]);
  p.spine(28, 0, 0);
  p.look(-42, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 10, 16);
    palmAt(p, s, s * 0.22 * u, 0.4 * u, 0.6 * u, 0, -0.4, 1, 0, -1, 0.3, [s * 0.6, -0.3, -0.6]);
  }
  p.grip(0, 0.2);
  p.mouth = 1.2;
}
function kDropHands(p, t, c) {
  // caught on the hands on the step ahead, knees bent, heels up
  const u = c.u;
  const H = DROP.hand;
  p.hips(0, p.rig.hipsY - 0.44, 0.1);
  p.pelvis(58, 0, 0);
  p.foot(1, 0.14, A + 0.03, 0.04, 28, 12, [0.3, 0, 1]);
  p.foot(-1, -0.14, A + 0.03, 0.0, 28, -12, [-0.3, 0, 1]);
  p.spine(24, 0, 0);
  p.look(-46, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 12, 18);
    palmAt(p, s, s * H[0] * u, H[1] * u, H[2] * u, 0, 0, 1, 0, -1, 0, [s * 0.7, -0.2, -0.6]);
  }
  p.grip(0, 0.15);
  p.mouth = 1.1;
}
function kDropRise(p, t, c) {
  // up to a crouch off the step, the left hand still on it, looking back the way they came
  const u = c.u;
  const H = DROP.hand;
  p.hips(0, p.rig.hipsY - 0.34, 0.02);
  p.pelvis(30, 12, 0);
  standFeet(p, 1.4, 0.06, -0.04);
  p.spine(18, 14, 0);
  p.look(-6, 46, 0);
  p.clav(1, 10, 14);
  palmAt(p, 1, H[0] * u, H[1] * u, (H[2] - 0.04) * u, 0, 0, 1, 0, -1, 0, [0.7, -0.2, -0.6]);
  p.clav(-1, 4, 6);
  p.arm(-1, 30, 18, 0, 36);
  p.grip(1, 0.15);
  p.grip(-1, 0.4);
  p.mouth = 0.8;
}
const DROP_KEYS = [
  [DROP.touch, kDropTouch],
  [DROP.absorb, kDropAbsorb],
  [DROP.reach, kDropReach],
  [DROP.hands, kDropHands],
  [DROP.hold, kDropHands],
  [DROP.rise, kDropRise],
  [DROP.duration, kDropRise],
];
function swingLand(p, t, c, tmp) {
  if (t < DROP.touch) {
    // in the air: from the hang it took over from (the ring pose, its ankles brought to the origin) to the legs
    // reaching down for the step, the ankles kept at the origin through the blend
    hangPose(tmp.reset(), c, c.act || 0, c.aimPitch || 0, 0);
    anklesToOrigin(tmp);
    kDropTouch(p.reset(), t, c);
    p.hands[0].on = p.hands[1].on = p.feet[0].on = p.feet[1].on = false;
    tmp.mix(p, ease(t / DROP.touch));
    anklesToOrigin(tmp);
    p.copy(tmp);
    p.mouth = 1;
    return;
  }
  keyed(DROP_KEYS, p, t, c, tmp);
}

Object.assign(CLIPS, {
  railHaul: { loop: true, duration: 1.4, pose: railHaul, handPole: [0.6, 0.1, -0.5] },
  clingBack: { loop: true, duration: 2.4, pose: clingBack },
  slideOff: { loop: false, duration: 1.5, pose: slideOff },
  swingLand: { loop: false, duration: DROP.duration, pose: swingLand },
  // the carry, in reverse of the climb up: liftDown (adult) is liftChild played backwards (from carryShoulders, the
  // hands up under the boy's armpits, over the head, down in front; ends in idle); dismountShoulders (boy) is
  // mountShoulders backwards: ON mount('shoulders') until LIFT_DOWN.switchAt, then at his feet 0.45 in front of the
  // adult facing him (yaw 180), as mountShoulders before LIFT.mountAt. climbOnBack (boy) is slideOff backwards: from
  // idle (his chest at slideOff's origin), a crouch, a spring, the legs round the waist and the arms round the neck:
  // the owner carries the group from beside the adult to mount('back'); ends exactly in clingBack.
  liftDown: { loop: false, duration: 1.6, pose: (p, t, c) => liftChild(p, Math.max(0, 1.6 - t), c) },
  dismountShoulders: { loop: false, duration: 1.6, pose: (p, t, c, tmp) => mountShoulders(p, Math.max(0, 1.6 - t), c, tmp) },
  climbOnBack: { loop: false, duration: 1.5, pose: (p, t, c, tmp) => slideOff(p, Math.max(0, 1.5 - t), c, tmp) },
});
/** liftDown / dismountShoulders: the clip time at which the boy leaves the shoulders (his group goes to his feet). */
export const LIFT_DOWN = { switchAt: 1.6 - LIFT.mountAt };
// ============================================================================ end of WP29 (the waterfall)

// ========================================================================= BEGIN WP31: the wardrobe boat (WP31 block)
// The flooded passage crossed in a wardrobe floating on its back, the ceiling coming down to the water, the glazed
// light, and out through it. Humanoid.js (header, WP31) states every clip's origin and what act / aim do; the tables
// below are what a level places things by. BOAT FRAME (world metres): the boat's inside floor y = 0, the gunwales
// SKIFF.depth above it, the inside from x = -SKIFF.half to +SKIFF.half, +Z toward the bow, the water outside
// SKIFF.water above the inside floor. Body numbers are the hero's; props are world metres (clips scale them by c.u).

/** The wardrobe boat: outer length / width, inside half width, inside depth, wall, freeboard, the water line. */
export const SKIFF = { length: 1.9, width: 0.86, half: 0.405, depth: 0.47, wall: 0.025, freeboard: 0.3, water: 0.17 };

const _wbV = () => new THREE.Vector3();
/** Grip frame (mount('handL' / 'handR'): x = a x n, y = a (little finger -> thumb), z = n (out of the palm)) as a quaternion. */
const wbGrip = (a, n) => {
  const ax = new THREE.Vector3(...a);
  const nz = new THREE.Vector3(...n);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(ax, nz), ax, nz));
};
const wbBasis = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)));
const wbArr = (q) => [q.x, q.y, q.z, q.w];

/**
 * paddleKneel: the torn-off door used as a paddle. BOARD COORDINATES: origin at the board's centre, x across its width
 * (+x the outboard edge), y along its length (+y the grip end), z through its thickness. top / low: the palm centres
 * of the top hand and the lower hand in board coordinates. inTop: the board in the TOP hand's mount frame
 * (mount('handR') while aim yaw >= switchYaw, mount('handL') below it): parent the board there and it is right
 * through the whole stroke, at rest and through the change of side. rest: the board across the gunwales at act 0
 * (left-side paddling; mirror x for the right). cycle: one stroke at setSpeed(1).
 */
export const PADDLE = {
  size: [0.35, 0.9, 0.02],
  cycle: 1.4,
  top: [-0.105, 0.47, 0],
  low: [-0.195, 0.05, 0],
  inTop: { position: [0, 0.105, 0.47], quaternion: wbArr(wbGrip([0, 0, -1], [-1, 0, 0])) },
  switchYaw: -15,
  sides: [0, -30],
  rest: { position: [0, 0.48, 0.0], quaternion: wbArr(wbBasis([0, 0, -1], [-1, 0, 0], [0, 1, 0])) },
  knees: 0.03,
};
const WB_G = {
  top: wbGrip([1, 0, 0], [0, -1, 0]),
  low: wbGrip([0, 1, 0], [1, 0, 0]),
  adj: wbGrip([-1, 0, 0], [0, -1, 0]),
};
const WB_TOP = new THREE.Vector3(...PADDLE.top);
const WB_LOW = new THREE.Vector3(...PADDLE.low);
const WB_ADJ = new THREE.Vector3(-PADDLE.top[0], PADDLE.top[1], 0);
const WB_REST_Q = new THREE.Quaternion(...PADDLE.rest.quaternion);
const WB_REST_C = new THREE.Vector3(...PADDLE.rest.position);
// the change of side (left-side terms): lifted out, carried across diagonally, upright in front (aim yaw -15)
const WB_SW = [
  [0.5, 0.8, 0.02, 25, 0, 0],
  [-0.12, 0.8, 0.25, 55, 0, 0],
  [-0.195, 0.67, 0.25, 0, 0, 0],
];

/** wadePush: the palm centres on the top edge of what is pushed (x +-half, height, distance ahead) by default. */
export const PUSH = { half: 0.25, y: 1.07, z: 0.55, edge: [0.95, 1.15] };
/**
 * boardBoat: the group's path (boardBoatOrigin) in the BOAT FRAME with its origin at the paddleKneel origin: [t, x, y, z].
 * edge: the stern's top edge (outer face of the stern wall), floor: the passage floor (0.8 m of water).
 */
export const BOARDING = {
  duration: 1.8,
  edge: [0, 0.47, -0.5],
  floor: -0.63,
  hands: 0.22,
  path: [[0, 0, -0.63, -0.95], [0.35, 0, -0.63, -0.95], [0.75, 0, -0.33, -0.86], [1.05, 0, -0.05, -0.62], [1.3, 0, 0, -0.33], [1.45, 0, 0, -0.2], [1.62, 0, 0, -0.06], [1.8, 0, 0, 0]],
};
/** duckBoat: where the board lies (on its long edge against the right side wall), BOAT FRAME relative to the origin. */
export const DUCKB = { board: { position: [-0.392, 0.18, -0.02], quaternion: wbArr(wbBasis([0, 1, 0], [0, 0, 1], [1, 0, 0])) } };
/** lieWalk: the default ceiling, the stroke, the palms' half spacing; lieWalkPalm() gives a palm at clip time t. */
export const LIEWALK = { ceiling: 0.6, cycle: 1.6, half: 0.2, plant: 0.55, ceilings: [0.5, 0.75] };
/**
 * strikeUp: the board's upper end at the blow (point) and when (time); right / left: the palm centres in board
 * coordinates (as PADDLE); inR: the board in mount('handR') (rigid through ready and blow).
 */
export const STRIKE = {
  point: [-0.3, 1.05, 0.1],
  time: 0.12,
  duration: 0.4,
  right: [-0.195, -0.22, 0],
  left: [-0.195, 0.08, 0],
  inR: { position: [0, 0.22, 0.195], quaternion: wbArr(wbGrip([0, 1, 0], [-1, 0, 0])) },
  ready: [[-0.3, 0.92, 0.1, 10], [-0.3, 0.83, 0.1, 25]],
};
const WB_SR = new THREE.Vector3(...STRIKE.right);
const WB_SL = new THREE.Vector3(...STRIKE.left);
// both fists on the board's rear long edge, the left above the right, thumbs up
const WB_GS = [wbGrip([0, 1, 0], [1, 0, 0]), wbGrip([0, 1, 0], [1, 0, 0])];
/**
 * liftThrough / liftedThrough: the opening's far rim (middle of its edge; the floor above at rim y), its near edge
 * and half width, in the ADULT's frame; path: the boy's group (his hips) in the adult's frame at act k (see
 * liftThroughPath). waist: where the adult's palms go, in the boy's lower-spine joint frame (rig units).
 */
export const LIFTUP = { rim: [0, 1.05, 0.5], near: -0.3, halfX: 0.4, path: [[0, 0.717, 0.34], [0, 0.93, 0.42], [0, 1.13, 0.47]], waist: [0.15, 0.04, -0.01] };
/** wriggleOut: the group's path in the RIM FRAME (origin at the middle of the far rim, the floor above y = 0, +Z away from the opening). */
export const WRIGGLE = { duration: 1.2, path: [[0, 0, 0.08, -0.03], [0.3, 0, 0.08, 0.12], [0.6, 0, 0.1, 0.28], [0.85, 0, 0, 0.32], [1.02, 0, 0, 0.44], [1.2, 0, 0, 0.5]] };
/** sitBoat: the left palm on the gunwale by default (x, y, z), the torch: lens / tail along mount('handR') +Y, radius. */
export const SITB = { gunwale: [0.4175, 0.49, 0.05] };
export const TORCH = { lens: 0.13, tail: -0.07, radius: 0.022 };
/** haulCollar: the opening's edge ahead of the knees, the palms' default place, where targets are met (heights). */
export const COLLAR = { edge: 0.12, hand: [0.07, -0.18, 0.35], reach: [-0.1, -0.3] };

const _sa = _wbV();
const _sb = _wbV();
const _sc = _wbV();
const _sd = _wbV();
const _se = _wbV();
const _sf = _wbV();
const _sg = _wbV();
const _sq = new THREE.Quaternion();
const _sr = new THREE.Quaternion();
const _S1 = [0, 0, 0];
const _S2 = [0, 0, 0];
const Q_SUP = wbBasis([-1, 0, 0], [0, 0, 1], [0, 1, 0]); // lying on the back, head toward +Z, face up

/** Path helper: [t, x, y, z] keys, eased between them (as keyed()). */
function wbPath(P, t, out) {
  let i = 0;
  while (i < P.length - 2 && t >= P[i + 1][0]) i++;
  const a = P[i];
  const b = P[i + 1];
  const w = ease((t - a[0]) / (b[0] - a[0]));
  return out.set(lerp(a[1], b[1], w), lerp(a[2], b[2], w), lerp(a[3], b[3], w));
}
/** boardBoat: where the group's origin is at clip time t (BOAT FRAME, origin at the paddleKneel origin). */
export function boardBoatOrigin(t, out) {
  return wbPath(BOARDING.path, t, out);
}
/** wriggleOut: where the group's origin is at clip time t (RIM FRAME). */
export function wriggleOutOrigin(t, out) {
  return wbPath(WRIGGLE.path, t, out);
}
/** liftThrough: the boy's group (his hips) in the adult's frame at act k (metres). */
export function liftThroughPath(k, out) {
  const P = LIFTUP.path;
  k = clamp01(k);
  // a quadratic through the three keys (k = 0, 0.5, 1)
  const a = (1 - k) * (1 - k);
  const b = 2 * k * (1 - k);
  const c = k * k;
  return out.set(
    a * P[0][0] + b * (2 * P[1][0] - (P[0][0] + P[2][0]) / 2) + c * P[2][0],
    a * P[0][1] + b * (2 * P[1][1] - (P[0][1] + P[2][1]) / 2) + c * P[2][1],
    a * P[0][2] + b * (2 * P[1][2] - (P[0][2] + P[2][2]) / 2) + c * P[2][2],
  );
}

/**
 * Kneeling with the knees on the floor at (0, 0, kneeZ) turned by yaw about the origin: the thighs `lean` degrees
 * forward of vertical (negative: sitting back toward the heels), the toes tucked under (or flat behind: toes false).
 */
function wbKneel(p, kneeZ, lean, pitch, yaw = 0, spread = 0.11, toes = true) {
  const L = p.rig.len[J.thighL];
  const S = p.rig.len[J.shinL];
  const cy = Math.cos(yaw * D);
  const sy = Math.sin(yaw * D);
  const hy = 0.055 + L * Math.cos(lean * D);
  const hz = kneeZ + L * Math.sin(lean * D);
  p.pelvis(pitch, yaw, 0);
  _sa.set(0, -0.06, 0).applyQuaternion(p.q[J.hips]);
  p.hips(hz * sy - _sa.x, hy - _sa.y, hz * cy - _sa.z);
  const ay = toes ? 0.212 : A + 0.005;
  const dz = Math.sqrt(Math.max(0, S * S - (ay - 0.055) ** 2)) * 0.985;
  for (const s of [1, -1]) {
    const x = s * (spread + 0.015);
    const z = kneeZ - dz;
    p.foot(s, x * cy + z * sy, ay, -x * sy + z * cy, toes ? 75 : 0, yaw + s * 4, pole3(s > 0 ? _S1 : _S2, sy * 1.2, -1, cy * 1.2));
    if (!toes) p.ankle(s, 68);
  }
}

// --- paddleKneel, duckBoat ------------------------------------------------------------------------------------------

/** A board + two hands: the board's centre and orientation (boat frame, metres) and each hand's palm / grip in board coordinates. */
function wbState() {
  return { c: _wbV(), q: new THREE.Quaternion(), tp: _wbV(), tq: new THREE.Quaternion(), lp: _wbV(), lq: new THREE.Quaternion(), m: 0 };
}
const _wbQm = new THREE.Quaternion();
/** out = a .. b by w (out may be a or b). */
function wbMix(out, a, b, w) {
  out.c.lerpVectors(a.c, b.c, w);
  out.tp.lerpVectors(a.tp, b.tp, w);
  out.lp.lerpVectors(a.lp, b.lp, w);
  // (slerpQuaternions copies a first: go through a scratch so that out may be b)
  out.q.copy(_wbQm.copy(a.q).slerp(b.q, w));
  out.tq.copy(_wbQm.copy(a.tq).slerp(b.tq, w));
  out.lq.copy(_wbQm.copy(a.lq).slerp(b.lq, w));
  return out;
}
const _wbSt = [wbState(), wbState(), wbState(), wbState()];
const _wbP = new Float64Array(6);
const _wbP2 = new Float64Array(6);

/** The board on the LEFT side at stroke phase q: [lower palm x, y, z, roll (top inboard), pitch (top forward), feather]. */
function wbStroke(q, e, o) {
  const dig = 0.03 * e;
  let Ly;
  let Lz;
  let r;
  let pq;
  let f;
  if (q < 0.5) {
    const w = ease(q / 0.5);
    Ly = 0.42 - dig;
    Lz = lerp(0.3, -0.22, w);
    r = 25;
    pq = lerp(-16, 22, w);
    f = 0;
  } else if (q < 0.62) {
    const w = ease((q - 0.5) / 0.12);
    Ly = 0.42 - dig + (0.22 + dig) * w;
    Lz = -0.22 - 0.03 * w;
    r = 25 + 5 * w;
    pq = 22 + 6 * w;
    f = 70 * w;
  } else if (q < 0.92) {
    const w = ease((q - 0.62) / 0.3);
    Ly = 0.64 - 0.03 * w;
    Lz = lerp(-0.25, 0.32, w);
    r = 30;
    pq = lerp(28, -18, w);
    f = 70;
  } else {
    const w = ease((q - 0.92) / 0.08);
    Ly = lerp(0.61, 0.42 - dig, w);
    Lz = 0.32 - 0.02 * w;
    r = lerp(30, 25, w);
    pq = lerp(-18, -16, w);
    f = 70 * (1 - w);
  }
  o[0] = 0.5;
  o[1] = Ly;
  o[2] = Lz;
  o[3] = r;
  o[4] = pq;
  o[5] = f;
  return o;
}

/** Board state from left-side parameters, both hands on their stroke grips. */
function wbBoard(P, out) {
  out.q.setFromAxisAngle(X_AXIS, P[4] * D).multiply(_sq.setFromAxisAngle(Z_AXIS, P[3] * D)).multiply(_sq.setFromAxisAngle(Y_AXIS, P[5] * D));
  out.c.set(-WB_LOW.x, -WB_LOW.y, 0).applyQuaternion(out.q);
  out.c.x += P[0];
  out.c.y += P[1];
  out.c.z += P[2];
  out.tp.copy(WB_TOP);
  out.tq.copy(WB_G.top);
  out.lp.copy(WB_LOW);
  out.lq.copy(WB_G.low);
  out.m = 0;
  return out;
}

/** The whole board + hands state for paddleKneel, LEFT-side terms (as = |side|: 1 paddling .. 0 upright in front, mid-change). */
function wbPaddleState(q, g, e, as, out) {
  const R = _wbSt[0];
  const K = _wbSt[1];
  R.c.copy(WB_REST_C);
  R.q.copy(WB_REST_Q);
  R.tp.copy(WB_TOP);
  R.tq.copy(WB_G.top);
  R.lp.copy(WB_LOW);
  R.lq.copy(WB_G.low);
  wbBoard(wbStroke(q, e, _wbP), K);
  wbMix(out, R, K, g);
  out.c.y += 0.3 * Math.sin(Math.PI * g); // lifted clear of the gunwale on the way out to the stroke
  out.m = 0;
  if (as >= 1) return out;
  const J2 = _wbSt[2];
  const J3 = _wbSt[3];
  if (as >= 0.75) {
    // lifted out of the water, upright beside the boat
    wbBoard(WB_SW[0], J2);
    wbMix(J2, R, J2, g);
    return wbMix(out, out, J2, ease((1 - as) / 0.25));
  }
  if (as >= 0.4) {
    // carried across in front, the bottom end over the gunwale
    const w = ease((0.75 - as) / 0.35);
    for (let i = 0; i < 6; i++) _wbP2[i] = lerp(WB_SW[0][i], WB_SW[1][i], w);
    wbBoard(_wbP2, J2);
    wbMix(J2, R, J2, g);
    return wbMix(out, J2, J2, 0);
  }
  // upright in front of the chest (the bottom end comes down only once it is inside the boat); the lower hand moves
  // up to the top end beside the other one, and takes it over at as = 0
  const w = ease((0.4 - as) / 0.4);
  const P0 = WB_SW[1];
  const P1 = WB_SW[2];
  _wbP2[0] = lerp(P0[0], P1[0], w);
  _wbP2[1] = lerp(P0[1], P1[1], w * w);
  _wbP2[2] = lerp(P0[2], P1[2], w);
  _wbP2[3] = lerp(P0[3], P1[3], w);
  _wbP2[4] = 0;
  _wbP2[5] = 0;
  wbBoard(_wbP2, J3);
  wbBoard(WB_SW[1], J2);
  wbMix(J2, R, J2, g);
  wbMix(out, J2, J3, w);
  const m = ease((0.3 - as) / 0.3);
  out.lp.lerpVectors(WB_LOW, WB_ADJ, m);
  out.lp.z += 0.07 * Math.sin(Math.PI * m);
  out.lq.slerpQuaternions(WB_G.low, WB_G.adj, m);
  out.m = m;
  return out;
}

/** Both hands on the board of state st (mirror: the right side, hands swapped). Writes the board to _sc / _sq too. */
function wbHands(p, st, mirror, u, g) {
  for (let i = 0; i < 2; i++) {
    const pos = i === 0 ? st.tp : st.lp;
    const gq = i === 0 ? st.tq : st.lq;
    _sa.copy(pos).applyQuaternion(st.q).add(st.c);
    _sr.copy(st.q).multiply(gq);
    _sb.set(0, 1, 0).applyQuaternion(_sr);
    _sd.set(0, 0, 1).applyQuaternion(_sr);
    if (mirror) {
      _sa.x = -_sa.x;
      _sb.x = -_sb.x;
      _sd.x = -_sd.x;
    }
    // the top hand: the right one on the left side
    const s = (i === 0) !== mirror ? -1 : 1;
    const P = s > 0 ? _S1 : _S2;
    if (i === 0) pole3(P, s * 0.35, -1, lerp(0.1, -0.35, g));
    else pole3(P, s * lerp(0.5, 0.85, g), lerp(-0.8, -0.15, g), lerp(-0.3, -0.6, g));
    fistAt(p, s, _sa.x * u, _sa.y * u, _sa.z * u, _sb.x, _sb.y, _sb.z, _sd.x, _sd.y, _sd.z, P);
  }
}

function paddleKneel(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const g = ease(k / 0.35);
  const e = clamp01((k - 0.35) / 0.65);
  const sig = clampN(1 + (c.aimYaw || 0) / 15, -1, 1);
  const side = sig >= 0 ? 1 : -1;
  const as = Math.abs(sig);
  const q = (((t / PADDLE.cycle + c.phase) % 1) + 1) % 1;
  const st = wbPaddleState(q, g, e, as, _wbStOut);
  // the trunk goes with the stroke: the paddle-side shoulder forward at the catch, back at the exit, leaning out
  const sw = g * ease((as - 0.6) / 0.4);
  const Lz = _wbP[2];
  const reach = clamp01((0.3 - Lz) / 0.55); // 0 at the catch .. 1 at the exit
  const yaw = side * sw * lerp(-24, 14, reach) * (0.75 + 0.25 * e);
  const lean = 3 + sw * (3 + 11 * (1 - reach)) + 5 * e * sw;
  const roll = -side * sw * (9 + 8 * e) - side * 3 * g * (1 - sw);
  wbKneel(p, PADDLE.knees, lerp(-58, -47, e * sw), 6 + 6 * e * sw, 0, 0.11);
  p.spine(lean, yaw, roll, 0.45);
  p.look(-lean * 0.55 + 6, -yaw * 0.6 + side * 8 * g * as, -roll * 0.4);
  p.clav(1, 4 + 6 * sw * (side > 0 ? 1 : 0), 6 + 6 * sw);
  p.clav(-1, 4 + 6 * sw * (side < 0 ? 1 : 0), 6 + 6 * sw);
  wbHands(p, st, side < 0, u, g);
  const open = 0.55 * Math.sin(Math.PI * st.m);
  p.grip(side > 0 ? -1 : 1, 0.86);
  p.grip(side > 0 ? 1 : -1, 0.86 - open);
  p.mouth = 0.15 + 0.6 * e * sw;
}
const _wbStOut = wbState();

function duckBoat(p, t, c) {
  const k = c.act || 0;
  const g = ease(k);
  const b = Math.sin((TAU * t) / 3.2 + c.phase * TAU);
  const lift = Math.sin(Math.PI * g);
  wbKneel(p, PADDLE.knees, lerp(-58, -66, g), lerp(6, 78, g) + 1.2 * b * g, 0, lerp(0.11, 0.17, g));
  p.spine(lerp(6, 30, g) + 1.4 * b * (1 - g), 0, 0, 0.5);
  p.look(lerp(4, 34, g), 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, lerp(2, 16, g), lerp(4, 18, g));
    // on the thigh .. the forearms over the back of the head, the palm on it
    p.world(s > 0 ? J.shinL : J.shinR, _sa);
    p.world(s > 0 ? J.thighL : J.thighR, _sb);
    _sa.lerp(_sb, 0.45);
    _sa.y += 0.075;
    p.point(J.head, s * 0.05, 0.075, -0.075, _sc);
    p.point(J.head, -s * 0.02, 0.0, 0.0, _sd);
    _sd.sub(_sc).normalize(); // into the head
    _sa.lerp(_sc, g);
    _sa.x += s * 0.03 * lift;
    _sa.y += 0.14 * lift;
    _sa.z += 0.1 * lift;
    _se.set(0, -1, 0).lerp(_sd, g).normalize();
    p.world(J.head, null, _sq);
    _sf.set(-s, 0.2, 0.25).applyQuaternion(_sq); // the fingers across the back of the head
    _sg.set(-s * 0.15, -0.3, 1).lerp(_sf, g).normalize();
    palmAt(p, s, _sa.x, _sa.y, _sa.z, _sg.x, _sg.y, _sg.z, _se.x, _se.y, _se.z, pole3(s > 0 ? _S1 : _S2, s * lerp(0.6, 0.35, g), lerp(-0.8, -0.8, g), lerp(-0.3, 0.8, g)));
  }
  p.grip(0, lerp(0.35, 0.25, g));
  p.eyes = 0.75 * g;
  p.mouth = 0.15 * g;
}

// --- wadePush, boardBoat --------------------------------------------------------------------------------------------

function pushUpper(p, cyc, c, G, pelvisYaw, ms) {
  const u = c.u;
  const k = c.act || 0;
  _sa.set(PUSH.half * u, PUSH.y * u, PUSH.z * u);
  levelHand(c, 0, _sa);
  _sb.set(-PUSH.half * u, PUSH.y * u, PUSH.z * u);
  levelHand(c, 1, _sb);
  const hy = (_sa.y + _sb.y) / 2 / u;
  const hz = (_sa.z + _sb.z) / 2 / u;
  // leaning into it: lower or nearer hands fold the trunk further
  const lean = clampN(lerp(14, 27, k) + (PUSH.y - hy) * 50 - (hz - PUSH.z) * 20, 4, 44);
  p.spine(lean + 1.5 * Math.cos(2 * cyc), -pelvisYaw * 0.9, -G.roll * 0.6 * Math.cos(ms));
  p.look(-lean * 0.75 - 6, pelvisYaw * 0.4, 0); // eyes ahead over the top of it
  for (const s of [1, -1]) {
    p.clav(s, 6 + 6 * k, 10 + 8 * k);
    const h = s > 0 ? _sa : _sb;
    palmAt(p, s, h.x, h.y, h.z, -s * 0.12, -0.45, 1, 0, -1, 0.3, pole3(s > 0 ? _S1 : _S2, s * 0.55, -0.75, -0.45));
  }
  p.grip(0, 0.35);
  p.mouth = 0.2 + 1.0 * k;
  p.eyes = 0.35 * k;
}

/** The stern edge relative to the group at clip time t (metres). */
function bbEdge(t, out) {
  boardBoatOrigin(t, _sg);
  const E = BOARDING.edge;
  return out.set(E[0] - _sg.x, E[1] - _sg.y, E[2] - _sg.z);
}
/** Palms flat on the stern edge (fingers over the inside). */
function bbHands(p, c, t) {
  const u = c.u;
  bbEdge(t, _sf);
  for (const s of [1, -1]) palmAt(p, s, s * BOARDING.hands * u, (_sf.y + 0.02) * u, (_sf.z + 0.0125) * u, -s * 0.12, -0.25, 1, 0, -1, 0.05, pole3(s > 0 ? _S1 : _S2, s * 0.6, -0.6, -0.5));
}
/** Palms flat on the boat's floor at boat z, in the group frame. */
function bbFloor(p, c, t, z, x = 0.22) {
  const u = c.u;
  boardBoatOrigin(t, _sg);
  for (const s of [1, -1]) palmAt(p, s, (s * x - _sg.x) * u, (0.025 - _sg.y) * u, (z - _sg.z) * u, -s * 0.12, 0, 1, 0, -1, 0, pole3(s > 0 ? _S1 : _S2, s * 0.6, 0.1, -0.7));
}
function kBB0(p, t, c) {
  // waist-deep behind the stern, the palms on its edge
  p.hips(0, p.rig.hipsY - 0.04, -0.03);
  p.pelvis(8, 0, 0);
  standFeet(p, 1.25, 0.06, -0.06);
  p.spine(14, 0, 0);
  p.look(-4, 0, 0);
  for (const s of [1, -1]) p.clav(s, 6, 8);
  bbHands(p, c, t);
  p.grip(0, 0.2);
  p.mouth = 0.2;
}
function kBB1(p, t, c) {
  // the dip before the heave
  p.hips(0, p.rig.hipsY - 0.2, -0.08);
  p.pelvis(24, 0, 0);
  standFeet(p, 1.25, 0.06, -0.06);
  p.spine(18, 0, 0);
  p.look(-12, 0, 0);
  for (const s of [1, -1]) p.clav(s, 2, 8);
  bbHands(p, c, t);
  p.grip(0, 0.2);
  p.mouth = 0.6;
}
function kBB2(p, t, c) {
  // heaved up on straight arms, the hips at the edge, the legs hanging in the water
  p.hips(0, 1.0, 0.16);
  p.pelvis(12, 0, 0);
  p.leg(1, -6, 5, 4, 24, 35);
  p.leg(-1, -10, 5, 4, 16, 35);
  p.spine(16, 0, 0);
  p.look(22, 0, 0);
  for (const s of [1, -1]) p.clav(s, -2, 6);
  bbHands(p, c, t);
  p.grip(0, 0.2);
  p.mouth = 1.4;
}
function kBB3(p, t, c) {
  // jack-knifed over the edge on the belly, the hands down on the boat's floor, the legs hanging outside
  p.hips(0, 0.66, 0.1);
  p.pelvis(84, 0, 0);
  p.leg(1, 70, 5, 0, 28, 35);
  p.leg(-1, 74, 5, 0, 22, 35);
  p.spine(26, 0, 0);
  p.look(10, 0, 0);
  for (const s of [1, -1]) p.clav(s, 10, 8);
  bbFloor(p, c, t, 0.02);
  p.grip(0, 0.2);
  p.mouth = 0.9;
}
function kBB4(p, t, c) {
  // the right knee up on the edge, rolled a little to the right, hands on the floor
  const u = c.u;
  bbEdge(t, _sf);
  p.hips(0.02, 0.7, 0.2);
  p.pelvis(62, 0, -10);
  p.spine(36, 0, 6);
  p.look(-6, 0, 0);
  // the knee on the edge, the shin back down outside
  _sa.set(-0.11 * u, (_sf.y + 0.06) * u, (_sf.z + 0.01) * u);
  p.foot(-1, _sa.x - 0.01, _sa.y - 0.25, _sa.z - 0.34, 40, -4, pole3(_S2, 0, -0.2, 1));
  p.leg(1, 46, 8, 0, 40, 40);
  for (const s of [1, -1]) p.clav(s, 8, 8);
  bbFloor(p, c, t, 0.36);
  p.grip(0, 0.2);
  p.mouth = 0.8;
}
function kBB5(p, t, c) {
  // rolled in: the right knee on the floor, the left one coming over the edge
  const u = c.u;
  bbEdge(t, _sf);
  p.hips(-0.02, 0.62, 0.1);
  p.pelvis(66, 0, 10);
  p.spine(30, 0, -6);
  p.look(-8, 0, 0);
  boardBoatOrigin(t, _sg);
  p.foot(-1, -0.12 * u, 0.165 * u, (-0.36 - _sg.z) * u, 75, -4, pole3(_S2, 0, -1, 1.2));
  _sa.set(0.11 * u, (_sf.y + 0.07) * u, (_sf.z + 0.03) * u);
  p.foot(1, _sa.x, _sa.y + 0.02, _sa.z - 0.38, 30, 4, pole3(_S1, 0, 0.3, 1));
  for (const s of [1, -1]) p.clav(s, 8, 8);
  bbFloor(p, c, t, 0.42);
  p.grip(0, 0.2);
  p.mouth = 0.5;
}
function kBB6(p, t, c) {
  // on hands and knees inside
  const u = c.u;
  boardBoatOrigin(t, _sg);
  wbKneel(p, (PADDLE.knees - _sg.z) * u, 14, 66, 0, 0.11);
  p.spine(24, 0, 0);
  p.look(-16, 0, 0);
  for (const s of [1, -1]) p.clav(s, 6, 8);
  bbFloor(p, c, t, 0.5, 0.2);
  p.grip(0, 0.25);
  p.mouth = 0.3;
}
const _wbC = { u: 1, female: false, phase: 0, wade: 0, aimYaw: 0, aimPitch: 0, act: 0, handT: [_wbV(), _wbV()], handOn: [0, 0] };
function kBB7(p, t, c) {
  // sitting back on the heels: exactly paddleKneel at act 0, the board across the gunwales under the hands
  _wbC.u = c.u;
  _wbC.female = c.female;
  _wbC.phase = c.phase;
  paddleKneel(p, 0, _wbC);
}
const BOARD_KEYS = [
  [0, kBB0],
  [0.35, kBB1],
  [0.75, kBB2],
  [1.05, kBB3],
  [1.3, kBB4],
  [1.45, kBB5],
  [1.62, kBB6],
  [1.8, kBB7],
];

// --- lieWalk, lieBoat -------------------------------------------------------------------------------------------------

/** Lying on the back, head toward +Z: the small of the back on the floor at the origin. */
function wbSupine(p, arch = 0) {
  p.q[J.hips].copy(Q_SUP);
  if (arch) p.q[J.hips].multiply(_sq.setFromAxisAngle(X_AXIS, -arch * D));
  p.hips(0, 0.12, -0.075);
}

/** lieWalk's palm i (0 left, 1 right) at clip time t on a ceiling ceil above the origin (rig units), into out. */
function wbLiePalm(t, i, ceil, phase, out) {
  const q = (((t / LIEWALK.cycle + phase + (i ? 0.5 : 0)) % 1) + 1) % 1;
  const dy = ceil - 0.12;
  const span = Math.min(0.26, 0.85 * Math.sqrt(Math.max(0, 0.61 * 0.61 - dy * dy)));
  const zc = 0.5;
  const s = i ? 1 : -1; // (lying on the back: the left hand on the -X side)
  const P = LIEWALK.plant;
  if (q < P) return out.set(s * LIEWALK.half, ceil, zc + span - 2 * span * (q / P));
  const r = (q - P) / (1 - P);
  return out.set(s * (LIEWALK.half + 0.05 * Math.sin(Math.PI * r)), ceil - 0.12 * Math.sin(Math.PI * r), zc - span + 2 * span * ease(r));
}
/** Where lieWalk puts palm i (0 left, 1 right) at clip time t under a ceiling ceilingY above the origin (hero metres; phase 0). */
export function lieWalkPalm(t, i, ceilingY, out) {
  return wbLiePalm(t, i, ceilingY, 0, out);
}

function lieWalk(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  // the ceiling: the level's palms say how high it is
  let ceil = LIEWALK.ceiling * u;
  const on = c.handOn ? c.handOn[0] + c.handOn[1] : 0;
  if (on > 0) ceil = lerp(ceil, (c.handT[0].y * c.handOn[0] + c.handT[1].y * c.handOn[1]) / on, Math.min(1, on));
  const hi = clamp01((ceil / u - 0.5) / 0.25);
  const q = (((t / LIEWALK.cycle + c.phase) % 1) + 1) % 1;
  const push = Math.sin(TAU * q * 2); // a push with each palm
  wbSupine(p, 0);
  p.hips(0, 0.12, -0.075 + 0.008 * k * push);
  p.spine(5 + 3 * k, 0, 0); // the shoulders lifted a little off the floor toward the hands
  p.look(2, 0, 0); // eyes up on the hands
  // the feet flat on the floor close in, the knees falling apart (they stay under the gunwale). Lying on the back
  // the figure's LEFT is -X.
  for (const s of [1, -1]) {
    p.foot(s, -s * 0.15, A, -0.5, 0, -s * 166, pole3(s > 0 ? _S1 : _S2, -s * 0.6, 0.8, 0));
  }
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1;
    wbLiePalm(t, i, ceil, c.phase, _sa);
    const ahead = clamp01((_sa.z - 0.4) / 0.35);
    p.clav(s, 6 + 14 * ahead, lerp(8, 24, hi) + 6 * k);
    // palms flat up, fingers toward the head
    palmAt(p, s, _sa.x, _sa.y, _sa.z, s * 0.15, 0, 1, 0, 1, 0, pole3(s > 0 ? _S1 : _S2, -s * 0.45, -0.1, -1));
  }
  p.grip(0, 0.12);
  p.mouth = 0.2 + 0.8 * k;
  p.eyes = 0.2 * k;
}

function lieBoat(p, t, c) {
  const k = c.act || 0;
  const g = ease(k);
  const b = Math.sin((TAU * t) / 2.3 + c.phase * TAU);
  const fl = g * (0.6 + 0.4 * Math.sin(t * 7.3)); // flinching
  wbSupine(p, 2);
  p.spine(lerp(6, -2, g) + 1.2 * b * (1 - g), 0, 0);
  p.look(lerp(26, 4, g), lerp(0, 38, g) + 3 * fl, 0); // chin down, eyes on the light .. pressed back, turned away
  for (const s of [1, -1]) {
    p.foot(s, -s * lerp(0.1, 0.14, g), A, -0.075 - lerp(0.5, 0.6, g), 0, -s * 170, pole3(s > 0 ? _S1 : _S2, -s * 0.25, 1, 0));
    p.clav(s, lerp(4, 14, g), lerp(6, 14, g));
  }
  // the torch upright on his chest in both fists, the right one below (lying on the back his right is +X)
  p.point(J.chest, 0, 0.13, 0.12, _sa);
  _sa.y += 0.02;
  fistAt(p, -1, _sa.x + 0.005, _sa.y + 0.03, _sa.z, 0, 1, 0, -1, 0, -0.2, pole3(_S2, 1, 0.1, -0.4));
  fistAt(p, 1, _sa.x - 0.005, _sa.y + 0.1, _sa.z, 0, 1, 0, 1, 0, -0.2, pole3(_S1, -1, 0.1, -0.4));
  p.grip(0, 0.9);
  p.eyes = 0.85 * g;
  p.mouth = 0.35 * (1 - g) + 0.25 * g;
}

// --- strikeUpReady, strikeUp ------------------------------------------------------------------------------------------

const _wbSb = { c: _wbV(), q: new THREE.Quaternion() };
/** The ram: the board's top end at (x, y, z), tilted tau degrees (bottom end back). Into _wbSb. */
function wbRam(x, y, z, tau) {
  _wbSb.q.setFromAxisAngle(X_AXIS, tau * D).multiply(_sq.copy(wbRamQ));
  _sa.set(0, 0.45, 0).applyQuaternion(_wbSb.q);
  _wbSb.c.set(x - _sa.x, y - _sa.y, z - _sa.z);
  return _wbSb;
}
const wbRamQ = wbBasis([0, 0, 1], [0, 1, 0], [-1, 0, 0]); // upright, width along Z, faces +-X

/** Kneeling ram pose: w = 0 drawn down at wind-up k .. 1 at the blow. */
function wbStrikePose(p, c, k, w, jud) {
  const u = c.u;
  const R0 = STRIKE.ready[0];
  const R1 = STRIKE.ready[1];
  const S = STRIKE.point;
  const rx = lerp(R0[0], R1[0], k);
  const ry = lerp(R0[1], R1[1], k);
  const rz = lerp(R0[2], R1[2], k);
  const rt = lerp(R0[3], R1[3], k);
  const B = wbRam(lerp(rx, S[0], w), lerp(ry, S[1], w) - jud, lerp(rz, S[2], w), lerp(rt, 0, w));
  // sitting back low, rising on the knees into the blow, the head bowed and turned away from the glass
  // (the head stays under the glass: low on the knees, bowed hard and turned away at the blow)
  wbKneel(p, PADDLE.knees, lerp(lerp(-52, -58, k), -54, w), lerp(12, 12, w), lerp(-6, 0, w), 0.13);
  p.spine(lerp(lerp(16, 22, k), 30, w), lerp(-8, -4, w), lerp(4, 10, w), 0.5);
  p.look(lerp(30, 58, w), lerp(20, 40, w), lerp(0, -10, w));
  p.clav(-1, lerp(4, 14, w), 6);
  p.clav(1, 4, lerp(12, 16, w));
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? 1 : -1;
    _sb.copy(i === 0 ? WB_SL : WB_SR).applyQuaternion(B.q).add(B.c);
    _sr.copy(B.q).multiply(WB_GS[i]);
    _sd.set(0, 1, 0).applyQuaternion(_sr);
    _se.set(0, 0, 1).applyQuaternion(_sr);
    fistAt(p, s, _sb.x * u, _sb.y * u, _sb.z * u, _sd.x, _sd.y, _sd.z, _se.x, _se.y, _se.z, i === 0 ? pole3(_S1, 0.6, -0.8, -0.1) : pole3(_S2, -0.5, -0.7, -0.6));
  }
  p.grip(0, 0.9);
}

function strikeUpReady(p, t, c) {
  const k = c.act || 0;
  const b = Math.sin((TAU * t) / 1.6 + c.phase * TAU);
  wbStrikePose(p, c, k, 0.01 * b * (1 - k), 0);
  p.mouth = 0.2 + 0.5 * k;
  p.eyes = 0.2 * k;
}
function strikeUp(p, t, c) {
  const k = c.act || 0;
  const T = STRIKE.time;
  let w;
  if (t < T) w = (t / T) ** 2; // accelerating into the glass
  else if (t < 0.2) w = 1;
  else w = 1 - ease((t - 0.2) / (STRIKE.duration - 0.2));
  const jud = t > T && t < 0.22 ? 0.012 * Math.sin((t - T) * 90) * (1 - (t - T) / 0.1) : 0;
  wbStrikePose(p, c, k, w, jud);
  p.mouth = t > T - 0.03 && t < 0.3 ? 2 : 0.6;
  p.eyes = t > T - 0.04 ? 1 : 0.4;
}

// --- liftThrough, liftedThrough, wriggleOut ----------------------------------------------------------------------------

/** The boy at act k (ORIGIN = his hips; u = rig units per metre of THIS figure). */
function liftedPose(p, k, u) {
  const g = ease(k);
  const beta = 88 * g;
  p.hips(0, 0, 0);
  p.pelvis(beta, 0, 0);
  // the legs hang straight down from the hips, dangling once his feet leave the floor
  p.leg(1, beta - 4 * g, 3, 2, 4 + 14 * g, 8 + 26 * g);
  p.leg(-1, beta - 8 * g, 3, 2, 4 + 22 * g, 8 + 30 * g);
  p.spine(lerp(-4, -12, g), 0, 0);
  p.look(lerp(-30, -38, g), 0, 0);
  liftThroughPath(k, _sg);
  const R = LIFTUP.rim;
  for (const s of [1, -1]) {
    p.clav(s, lerp(24, 10, g), lerp(0, 10, g));
    // straight up .. the hands on the rim (k 0.5) .. the forearms flat on the floor above (k 1)
    p.world(s > 0 ? J.armL : J.armR, _sa);
    _sa.x += s * 0.03;
    _sa.y += p.rig.armLen + PALM - 0.02;
    _sa.z += 0.06;
    _sb.set(s * 0.17 * u, (R[1] + 0.025 - _sg.y) * u, (R[2] + 0.04 - _sg.z) * u);
    _sc.set(s * 0.15 * u, (R[1] + 0.025 - _sg.y) * u, (R[2] + 0.36 - _sg.z) * u);
    if (k < 0.5) _sa.lerp(_sb, ease(k / 0.5));
    else _sa.copy(_sb).lerp(_sc, ease((k - 0.5) / 0.5));
    const fl = clamp01(k * 2 - 0.6);
    _sd.set(-s * 0.1, lerp(1, 0, fl), lerp(0.1, 1, fl)).normalize(); // fingers up .. forward
    _se.set(0, lerp(0, -1, fl), lerp(1, 0, fl)).normalize(); // palms ahead .. down
    palmAt(p, s, _sa.x, _sa.y, _sa.z, _sd.x, _sd.y, _sd.z, _se.x, _se.y, _se.z, pole3(s > 0 ? _S1 : _S2, s * 0.6, lerp(0.2, -1, fl), lerp(-0.8, -0.2, fl)));
  }
  p.grip(0, 0.2);
}
function liftedThrough(p, t, c) {
  const k = c.act || 0;
  liftedPose(p, k, c.u);
  p.mouth = 0.3 + 0.7 * Math.sin(Math.PI * k);
  p.eyes = 0;
}

// the boy's waist where the adult's palms go, worked out on the boy's own pose (cached per k)
let _wbLift = null;
function wbWaist(k) {
  if (!_wbLift) {
    const boy = makeRig('c');
    _wbLift = { pose: new Pose(boy), s: CHILD_RIG.height / CHILD_RIG.top, k: -1, w: [_wbV(), _wbV()], fwd: _wbV(), left: _wbV(), q: new THREE.Quaternion() };
  }
  const L = _wbLift;
  if (L.k === k) return L;
  L.k = k;
  const P = L.pose;
  liftedPose(P.reset(), k, 1 / L.s);
  liftThroughPath(k, _sg);
  const W = LIFTUP.waist;
  for (let i = 0; i < 2; i++) {
    P.point(J.spine, (i ? -1 : 1) * W[0], W[1], W[2], L.w[i]);
    L.w[i].multiplyScalar(L.s).add(_sg);
  }
  P.world(J.spine, null, L.q);
  L.fwd.set(0, 0, 1).applyQuaternion(L.q);
  L.left.set(1, 0, 0).applyQuaternion(L.q);
  return L;
}

function liftThrough(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const g = ease(k);
  const b = Math.sin((TAU * t) / 0.9 + c.phase * TAU) * (0.3 + 0.7 * k);
  const L = wbWaist(k);
  // braced wide in the boat, crouched under the boy .. straightening as he goes up
  p.hips(0, p.rig.hipsY - lerp(0.19, 0.05, g) + 0.004 * b, lerp(-0.06, 0.0, g));
  p.pelvis(lerp(10, 4, g), 0, 0);
  p.foot(1, 0.25, A, 0.05, 0, 24, pole3(_S1, 0.5, 0, 1));
  p.foot(-1, -0.25, A, -0.1, 0, -24, pole3(_S2, -0.5, 0, 1));
  p.spine(lerp(-4, 10, g) + 0.6 * b, 0, 0); // (upright over the boy at first: his head is just under the chin)
  for (const s of [1, -1]) p.clav(s, lerp(4, 20, g), lerp(10, 8, g));
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1;
    _sa.copy(L.w[i]).multiplyScalar(u);
    levelHand(c, i, _sa);
    // the palm on his flank, fingers round toward his belly
    _sb.copy(L.left).multiplyScalar(-s);
    _sd.copy(L.fwd).addScaledVector(L.left, -s * 0.15).normalize();
    palmAt(p, s, _sa.x, _sa.y, _sa.z, _sd.x, _sd.y + 0.15, _sd.z, _sb.x, _sb.y, _sb.z, pole3(s > 0 ? _S1 : _S2, s * 0.75, -0.55, -0.35));
  }
  // eyes on the boy
  p.world(J.head, _sc);
  const mx = (L.w[0].x + L.w[1].x) * 0.5 * u - _sc.x;
  const my = (L.w[0].y + L.w[1].y) * 0.5 * u + 0.25 * u - _sc.y;
  const mz = (L.w[0].z + L.w[1].z) * 0.5 * u - _sc.z;
  p.look(clampN(-Math.atan2(my, Math.hypot(mx, mz)) / D - lerp(14, 10, g), -40, 50), 0, 0);
  p.grip(0, 0.6);
  p.mouth = 0.3 + 1.1 * g * (0.6 + 0.4 * b);
  p.eyes = 0.4 * g;
}

function kW0(p, t, c) {
  liftedPose(p, 1, c.u);
  p.mouth = 0.3;
}
/** Forearms flat on the floor above (rim frame point z), in the group frame. */
function wwArms(p, c, t, z, x = 0.15) {
  const u = c.u;
  wriggleOutOrigin(t, _sg);
  for (const s of [1, -1]) palmAt(p, s, (s * x - _sg.x) * u, (0.025 - _sg.y) * u, (z - _sg.z) * u, -s * 0.1, 0, 1, 0, -1, 0, pole3(s > 0 ? _S1 : _S2, s * 0.5, -1, -0.3));
}
function kW1(p, t, c) {
  // elbows down, dragging himself forward, the hips over the rim, the legs still down in the opening
  p.hips(0, 0, 0);
  p.pelvis(88, 0, 0);
  p.leg(1, 40, 4, 0, 10, 30);
  p.leg(-1, 34, 4, 0, 14, 30);
  p.spine(-12, 0, 0);
  p.look(-36, 0, 0);
  for (const s of [1, -1]) p.clav(s, 8, 10);
  wwArms(p, c, t, 0.5);
  p.grip(0, 0.3);
  p.mouth = 0.7;
}
function kW2(p, t, c) {
  // the right knee up over the rim on to the floor, the left leg still hanging
  p.hips(0, 0, 0);
  p.pelvis(86, 0, 6);
  p.leg(-1, 34, 62, 30, 110, 20);
  p.leg(1, 30, 6, 0, 14, 30);
  p.spine(-8, 6, 0);
  p.look(-30, 8, 0);
  for (const s of [1, -1]) p.clav(s, 8, 10);
  wwArms(p, c, t, 0.58);
  p.grip(0, 0.3);
  p.mouth = 0.8;
}
function kW3(p, t, c) {
  // on hands and knees on the floor beside the opening
  const u = c.u;
  wbKneel(p, 0, 12, 70, 0, 0.11);
  p.spine(16, 0, 0);
  p.look(-24, 0, 0);
  wriggleOutOrigin(t, _sg);
  for (const s of [1, -1]) {
    p.clav(s, 6, 8);
    palmAt(p, s, (s * 0.14 - _sg.x) * u, (0.025 - _sg.y) * u, (0.78 - _sg.z) * u, -s * 0.1, 0, 1, 0, -1, 0, pole3(s > 0 ? _S1 : _S2, s * 0.6, 0.1, -0.7));
  }
  p.grip(0, 0.3);
  p.mouth = 0.4;
}
function kW4(p, t, c) {
  // turning round on his knees, the left hand on the floor
  const u = c.u;
  wbKneel(p, 0, -6, 34, 90, 0.11);
  p.spine(20, 10, 0);
  p.look(10, 30, 0);
  wriggleOutOrigin(t, _sg);
  p.clav(1, 6, 8);
  palmAt(p, 1, (0.1 - _sg.x) * u, (0.025 - _sg.y) * u, (0.26 - _sg.z) * u, 1, 0, -0.2, 0, -1, 0, pole3(_S1, 0.2, 0.2, -1));
  p.arm(-1, 10, 14, 0, 30);
  p.grip(0, 0.3);
  p.mouth = 0.3;
}
function kW5(p, t, c) {
  // kneeling, turned round to the opening, bent over it looking down; the hands on the thighs
  wbKneel(p, 0, -14, 22, 180, 0.12);
  p.spine(34, 0, 0);
  p.look(36, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 6, 10);
    p.world(s > 0 ? J.shinL : J.shinR, _sa);
    p.world(s > 0 ? J.thighL : J.thighR, _sb);
    _sa.lerp(_sb, 0.35);
    _sa.y += 0.07;
    palmAt(p, s, _sa.x, _sa.y, _sa.z, s * 0.15, -0.3, -1, 0, -1, 0, pole3(s > 0 ? _S1 : _S2, s * 0.7, -0.3, 0.6));
  }
  p.grip(0, 0.35);
  p.mouth = 0.3;
}
const WRIGGLE_KEYS = [
  [0, kW0],
  [0.3, kW1],
  [0.6, kW2],
  [0.85, kW3],
  [1.02, kW4],
  [1.2, kW5],
];

// --- the boy: sitBoat, haulCollar ---------------------------------------------------------------------------------------

function sitBoat(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const g = ease(k);
  const b = Math.sin((TAU * t) / 3.1 + c.phase * TAU);
  const yaw = clampN(c.aimYaw || 0, -50, 50) * (1 - g);
  const pitch = clampN(c.aimPitch || 0, -25, 25) * (1 - g);
  p.hips(0, 0.145, -0.02);
  // (his toes stay clear of the bow's inside 0.375 ahead of the origin: ducked, the knees part and the head goes down
  // between them instead of out over his feet)
  p.pelvis(lerp(-8, 18, g), 0, 0);
  for (const s of [1, -1]) p.foot(s, s * lerp(0.1, 0.17, g), A, lerp(0.3, 0.24, g), 0, s * lerp(8, 18, g), pole3(s > 0 ? _S1 : _S2, s * lerp(0.25, 0.7, g), 0.6, 1));
  p.spine(lerp(4, 56, g) + 1.2 * b * (1 - g), yaw * 0.3, 0, lerp(0.5, 0.25, g)); // (curled from the chest: a round back)
  p.look(lerp(-pitch * 0.55, 62, g), yaw * 0.55, 0);
  p.clav(-1, 6, 8 + 6 * (1 - g));
  p.clav(1, 4, 4);
  // the torch: out ahead at chest height along the aim .. down by his feet
  p.world(J.armR, _sa);
  const cy = Math.cos(yaw * D);
  const sy = Math.sin(yaw * D);
  const cp = Math.cos(pitch * D);
  const sp = Math.sin(pitch * D);
  _sb.set(sy * cp, sp, cy * cp);
  _sa.addScaledVector(_sb, 0.4).add(_sc.set(0.04, -0.07, 0));
  _sd.set(-0.12, 0.12, 0.34);
  _sa.lerp(_sd, g);
  _sb.lerp(_se.set(0, -0.2, 1), g).normalize();
  _sf.set(_sb.z, 0, -_sb.x).normalize(); // the palm toward his left, across the beam
  fistAt(p, -1, _sa.x, _sa.y, _sa.z, _sb.x, _sb.y, _sb.z, _sf.x, _sf.y, _sf.z, pole3(_S2, -0.6, -0.8, -0.2));
  // the left hand on the gunwale (the level may place it) .. down inside the wall
  _sa.set(SITB.gunwale[0] * u, SITB.gunwale[1] * u, SITB.gunwale[2] * u);
  _sa.lerp(_sc.set((SKIFF.half - 0.025) * u, 0.3 * u, 0.12 * u), g);
  levelHand(c, 0, _sa);
  _sb.set(1, -0.3, 0.1).lerp(_sc.set(0.1, 1, 0.2), g).normalize();
  _sd.set(0, -1, 0).lerp(_se.set(1, 0, 0), g).normalize();
  palmAt(p, 1, _sa.x, _sa.y, _sa.z, _sb.x, _sb.y, _sb.z, _sd.x, _sd.y, _sd.z, pole3(_S1, 0.8, -0.6, -0.3));
  p.grip(-1, 0.9);
  p.grip(1, 0.55);
  p.eyes = 0.6 * g;
  p.mouth = 0.1;
}

function haulCollar(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const heave = k * (0.5 + 0.5 * Math.sin((TAU * t) / 0.9 + c.phase * TAU));
  const j = 0.004 * k * Math.sin(t * 33);
  _sd.set(COLLAR.hand[0] * u, COLLAR.hand[1] * u, COLLAR.hand[2] * u);
  levelHand(c, 0, _sd);
  _se.set(-COLLAR.hand[0] * u, COLLAR.hand[1] * u, COLLAR.hand[2] * u);
  levelHand(c, 1, _se);
  const hy = (_sd.y + _se.y) / 2 / u;
  const deep = clamp01((-hy - 0.1) / 0.18);
  // kneeling at the edge, the hips thrown back and down, the trunk over the hands, the head up
  // (the boy's arms are short: the hips come up off the heels and the trunk goes down over the edge for a lower strap)
  wbKneel(p, 0, lerp(-20, 6, deep) - 6 * heave, lerp(76, 96, deep) - 5 * heave, 0, 0.12);
  p.spine(lerp(44, 56, deep) - 6 * heave + 200 * j, 0, 0);
  p.look(lerp(-24, -10, deep) - 8 * heave, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 4 + 6 * heave, 14 + 6 * deep);
    const h = s > 0 ? _sd : _se;
    // fists closed round a strap running across in front of him, knuckles forward
    fistAt(p, s, h.x, h.y + j, h.z, -s, 0, 0, 0, 0.35, -1, pole3(s > 0 ? _S1 : _S2, s * 0.8, -0.4, -0.4));
  }
  p.grip(0, 0.95);
  p.eyes = 0.3 + 0.6 * k;
  p.mouth = 0.4 + 1.4 * heave;
}

// --- bailBoat: bailing with a top hat --------------------------------------------------------------------------------

/**
 * bailBoat: kneeling as paddleKneel (same origin, knees and feet). scoop / tip: the loop phases (0..1) at which the hat
 * is lowest and at which it empties over the starboard gunwale. hat: the hat in mount('handR') (Euler XYZ, radians):
 * its centre `brim` from the palm along the palm's normal, its opening along the hat's +Y (crown at -Y). The left
 * hand holds the brim opposite (2 x brim apart). cycle: one scoop at setSpeed(1).
 */
export const BAIL = { cycle: 0.9, scoop: 0.08, tip: 0.5, brim: 0.16, hat: { position: [0, 0, 0.16], rotation: [0, 0, -Math.PI / 2] } };
// the hat's centre (boat frame, metres) and its roll about the forward axis (deg; + turns the opening to his right)
const BAIL_KEYS = [
  [0, 0, 0.18, 0.31, 0],
  [0.08, 0, 0.14, 0.27, 0],
  [0.16, -0.02, 0.2, 0.2, -5],
  [0.36, -0.28, 0.6, 0.14, 15],
  [0.5, -0.46, 0.72, 0.1, 105],
  [0.62, -0.38, 0.64, 0.12, 60],
  [1, 0, 0.18, 0.31, 0],
];
const _bk = new Float64Array(4);
function bailKey(q) {
  let i = 0;
  while (i < BAIL_KEYS.length - 2 && q >= BAIL_KEYS[i + 1][0]) i++;
  const a = BAIL_KEYS[i];
  const b = BAIL_KEYS[i + 1];
  const w = ease((q - a[0]) / (b[0] - a[0]));
  for (let k = 0; k < 4; k++) _bk[k] = lerp(a[k + 1], b[k + 1], w);
  return _bk;
}
function bailBoat(p, t, c) {
  const u = c.u;
  const q = (((t / BAIL.cycle + c.phase) % 1) + 1) % 1;
  const K = bailKey(q);
  const fold = clamp01((0.6 - K[1]) / 0.42); // 1 down at the floor .. 0 up at the gunwale
  const out = clamp01(-K[0] / 0.45);
  wbKneel(p, PADDLE.knees, -58, 6 + 16 * fold, 0, 0.11); // (the knees and feet exactly as paddleKneel's)
  p.spine(4 + 34 * fold, -40 * out, 12 * out, 0.45);
  p.look(10 + 30 * fold - 6 * out, 18 * out, -6 * out); // eyes on the hat, the face kept back from the left arm
  p.clav(1, 6 + 6 * out, 8 + 10 * fold);
  p.clav(-1, 6 + 10 * out, 8 + 10 * fold);
  const r = K[3] * D;
  const nx = Math.cos(r);
  const ny = Math.sin(r);
  const R = BAIL.brim;
  for (const s of [-1, 1]) {
    // right hand on the near brim (palm toward the hat's centre), left hand on the far brim; thumbs forward
    const sd = s < 0 ? -1 : 1;
    fistAt(p, s, (K[0] + sd * R * nx) * u, (K[1] + sd * R * ny) * u, K[2] * u, 0, 0, 1, -sd * nx, -sd * ny, 0, pole3(s > 0 ? _S1 : _S2, s * 0.6, -0.7, -0.3));
  }
  p.grip(0, 0.85);
  p.mouth = 0.2 + 0.4 * out;
}

// --- ladderUp / ladderDown: climbing a rung ladder with all four limbs ----------------------------------------------

/**
 * ladderUp / ladderDown: a climb cycle on a ladder whose rungs are LADDER_CLIMB.rung apart (their tops at whole
 * multiples of it above the group's start), the rungs' plane LADDER.z ahead as `ladder`. Each cycle every limb moves
 * up (down) one rung in turn - right hand, left foot, left hand, right foot - while the other three hold; the hips
 * shift over the standing foot. The OWNER moves the group up (down) at LADDER_CLIMB.speed (one rung a cycle) times
 * setSpeed, starting with the group's origin on a rung's top. act: 0 steady .. 1 hurried, hugging in.
 */
export const LADDER_CLIMB = { rung: 0.3, cycle: 1.0, speed: 0.3, swing: 0.24, order: ['handR', 'footL', 'handL', 'footR'] };
// [phase offset, top: where the limb plants, relative to the group at that moment]
const LC_LIMB = { handR: [0, 1.85], footL: [0.25, 0.3], handL: [0.5, 1.85], footR: [0.75, 0.3] };
/** A limb's height relative to the group (out[0]) and its swing 0..1 (out[1], 0 while it holds); q = time / cycle. */
function lcLimb(q, name, out) {
  const L = LC_LIMB[name];
  const R = LADDER_CLIMB.rung;
  const S = LADDER_CLIMB.swing;
  const x = q + L[0];
  const ph = x - Math.floor(x);
  const st = 1 - S;
  const sw = ph > st ? (ph - st) / S : 0;
  out[0] = L[1] - R * ph + (sw > 0 ? R * ease(sw) : 0);
  out[1] = sw > 0 ? Math.sin(Math.PI * sw) : 0;
  return out;
}
const _lc = [0, 0];
function ladderClimb(p, t, c, dir) {
  const u = c.u;
  const k = c.act || 0;
  const q = (dir * t) / LADDER_CLIMB.cycle;
  const Z = LADDER.z * u;
  // the weight over the foot that holds: the hips toward it, the pelvis rolling a little
  const swL = lcLimb(q, 'footL', _lc)[1];
  const swR = lcLimb(q, 'footR', _lc)[1];
  const shift = 0.035 * (swL - swR); // the left foot swinging: the weight on the right (-X)
  // (taller on the ladder than the `ladder` hold: the legs only a little bent, the hips in toward the rungs)
  p.hips(-shift * u, 0.15 * u + p.rig.hipsY - 0.1 - 0.03 * k, Z - 0.27 + 0.05 * k);
  p.pelvis(5 + 5 * k, 3 * (swL - swR), -6 * (swL - swR));
  p.spine(5 + 6 * k, -4 * (swL - swR), 0);
  for (const s of [1, -1]) {
    lcLimb(q, s > 0 ? 'footL' : 'footR', _lc);
    // the ball of the foot on the rung; a moving foot comes back off the ladder and up past the rung
    p.foot(s, s * LADDER.footX * u, (_lc[0] + A + 0.01) * u, Z - 0.14 - 0.08 * _lc[1], -6 * _lc[1], s * 12, pole3(s > 0 ? _S1 : _S2, s * 0.75, 0.1, 0.65));
  }
  let reach = 0;
  for (const s of [1, -1]) {
    lcLimb(q, s > 0 ? 'handL' : 'handR', _lc);
    const sw = _lc[1];
    p.clav(s, 8 + 8 * k + 6 * sw, 4 + 6 * k);
    // the fist round the rung; a reaching hand opens and comes off the rungs on its way
    fistAt(p, s, s * LADDER.handX * u, (_lc[0] + 0.03) * u, Z - 0.035 * u - 0.07 * sw, -s, 0, 0, 0, -0.35, 1, pole3(s > 0 ? _S1 : _S2, s * (0.7 - 0.5 * k), -0.8, -0.1 - 0.1 * k));
    p.grip(s, lerp(0.9, 0.35, sw));
    reach = Math.max(reach, sw);
  }
  // up: the eyes on the hands; down: on the feet, turning to the foot that feels for the rung below
  if (dir > 0) p.look(-18 - 10 * reach + 20 * k, 0, 0);
  else p.look(24 - 6 * k, 14 * (swR - swL), 0);
  p.mouth = 0.2 + 0.4 * k;
}
function ladderUp(p, t, c) {
  ladderClimb(p, t, c, 1);
}
function ladderDown(p, t, c) {
  ladderClimb(p, t, c, -1);
}
// =========================================================================================== END WP31 (WP31 block)

// ================================================================================ BEGIN PART 6 (WP35) block
// (Part 6, "The Wireless Room": the builder of that part; this block only.) Figure-local metres, +Z ahead, +X the
// figure's LEFT, as everywhere in this file.
//   pinnedFloor   the operator face down on the floor under the fallen cabinet (world/wireless/Cabinet.js): head toward
//                 +Z, the right arm out to the right with the palm flat under the cabinet's edge (the level's hand
//                 target R), the left palm pushing at the floor in front of the shoulder (target L, or PINNED6.handL).
//                 act = how hard he is straining to get up (and failing); setAim(yaw, pitch): his head turned to his
//                 left (+) and lifted (+), degrees. The right shoulder is the one the cabinet bears on (PINNED6.shoulder).
//   freedCurl     dragged clear, up on his knees and sat back on his heels, curled round the crushed right hand held
//                 against his chest, the left hand over it. act = how much he rocks with it.
//   heaveEnd      a lift from a deep squat (a deadlift): the palms on the two vertical edges of something's end in
//                 front, the body keyed to how high the level's hand targets are (HEAVE6.y0 .. y1 at act 0 .. 1 without
//                 them); act = effort (the shake, the face).
//   heaveDrop     one-shot 1.3 s: let go of it: hands fly open, a step back, then bent over getting breath.
//   slip          one-shot 1.0 s: the feet go on a wet slope: knees buckle, arms out, a hand to the deck, up again
//                 (the level slides the group downhill while it plays).
//   wireDrag      one-shot 3.2 s: the wire caught at full stretch takes the hero off the feet: yanked forward (0.2 s),
//                 down on the seat skidding feet first with both fists on the wire (0.45 .. 1.55 s: the level slides
//                 the group forward), the left foot slams into a stanchion (DRAG6.fetch), held braced, then up on to
//                 the right knee and back on the feet in the hauling stance (wireHaul's at q = 0). The fists are on a
//                 line ahead (the level puts the wire's end in the right one, mount 'handR').

/** pinnedFloor: hips joint over the floor (m); the right shoulder's top over the floor; default palms. */
export const PINNED6 = { hipsY: 0.118, shoulder: 0.215, handR: [-0.66, 0.035, 0.4], handL: [0.3, 0.03, 0.56] };
/** heaveEnd: the hands' height at act 0 / 1 (no level targets), their half spacing, how far ahead. */
export const HEAVE6 = { y0: 0.6, y1: 1.06, half: 0.19, z0: 0.42, z1: 0.38 };
/** wireDrag: clip times of the skid (start, stop: the fetch-up) and how far ahead the left sole is at the fetch-up. */
export const DRAG6 = { skid0: 0.32, fetch: 1.55, rise: 2.35, stand: 3.0, duration: 3.2, sole: 0.62 };

const p6_Q1 = [0, 0, 0];
const p6_Q2 = [0, 0, 0];
const p6_qv = new THREE.Vector3();
const p6_qw = new THREE.Vector3();
const p6_qf = new THREE.Vector3();
const p6_qn = new THREE.Vector3();
const p6_qq = new THREE.Quaternion();

// --- the operator ---------------------------------------------------------------------------------------------------

function p6PinnedFloor(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const g = ease(k);
  const b = Math.sin((TAU * t) / 3.1 + c.phase * TAU); // breathing, quick and shallow under the weight
  const heave = g * (0.5 + 0.5 * Math.sin(t * 2.3)); // the pushes come and go
  const lift = clampN((c.aimPitch || 0) / 40, -0.3, 1);
  const turn = clampN(c.aimYaw || 0, -50, 50);
  // he trembles: fine and quick in the trunk, the shoulders and the head, more as he strains
  const tr = (0.4 + 0.6 * g) * (Math.sin(t * 37) * 0.6 + Math.sin(t * 53 + 1.3) * 0.4);
  // face down, the right side pressed lower by the weight on that shoulder
  proneRoot(p, 7 + 3 * g);
  p.hips(0, (PINNED6.hipsY + 0.004 * b + 0.01 * heave) * u, 0);
  // the chest pressed up off the floor by the left arm as far as the weight lets it (not far)
  p.spine(-9 - 7 * g - 4 * heave - 7 * lift + 1.5 * b + 1.4 * tr, 4 * g, -6 - 4 * g + tr);
  // (face down the head looks at the floor: lifted, the neck bent right back to look ahead)
  p.look(-38 - 42 * lift - 6 * heave + 2 * tr, turn + 1.5 * tr, 4 + 0.15 * turn);
  // the legs out behind; straining, the left knee drawn up and the toes dug in
  p.leg(1, -2 + 8 * heave, 9, 4, 6 + 34 * heave, 64 - 40 * heave);
  p.leg(-1, -3, 7, -4, 5, 66);
  p.clav(-1, -6 - 4 * g, 8);
  p.clav(1, 6 + 10 * heave + 2.5 * tr, 12 + 6 * heave);
  // the right arm out along the floor, the palm flat under the cabinet's edge
  _pe.set(PINNED6.handR[0] * u, PINNED6.handR[1] * u, PINNED6.handR[2] * u);
  levelHand(c, 1, _pe);
  palmAt(p, -1, _pe.x, _pe.y, _pe.z, -1, 0, 0.25, 0, -1, 0, pole3(p6_Q1, -0.2, 1, -0.5));
  // the left palm pushing at the floor in front of the shoulder
  _pg.set(PINNED6.handL[0] * u, PINNED6.handL[1] * u, PINNED6.handL[2] * u);
  levelHand(c, 0, _pg);
  palmAt(p, 1, _pg.x, _pg.y, _pg.z, 0.25, 0, 1, 0, -1, 0, pole3(p6_Q2, 1, 0.5, -0.4));
  p.grip(-1, 0.18 + 0.12 * Math.max(0, Math.sin(t * 5.3)));
  p.grip(1, 0.3 + 0.35 * heave);
  p.eyes = 0.35 + 0.45 * g;
  p.mouth = 0.18 + 0.55 * heave;
}

function p6FreedCurl(p, t, c) {
  const u = c.u;
  const k = c.act || 0;
  const rock = (0.35 + 0.65 * k) * Math.sin((TAU * t) / 2.1 + c.phase * TAU);
  // on the knees, sat back toward the heels, folded over the hand
  kneel(p, 0.02, -34 + 6 * rock, 30 + 4 * rock, 0, 0.12);
  const up = clampN((c.aimPitch || 0) / 40, 0, 1); // (the level lifts his head to whoever he speaks to)
  p.spine(46 + 6 * rock - 26 * up, 4, 4);
  p.look(26 + 4 * rock - 72 * up, -6 + (c.aimYaw || 0) * 0.5, 0);
  p.clav(-1, 12, 16);
  p.clav(1, 8, 14);
  // the right hand held tight against the breastbone, the left hand cupped over it
  p.world(J.chest, null, p6_qq);
  p.point(J.chest, -0.03, 0.06, 0.2, p6_qv);
  p6_qf.set(0.9, 0.5, 0.1).applyQuaternion(p6_qq);
  p6_qn.set(0.1, -0.2, -1).applyQuaternion(p6_qq);
  palmAt(p, -1, p6_qv.x, p6_qv.y, p6_qv.z, p6_qf.x, p6_qf.y, p6_qf.z, p6_qn.x, p6_qn.y, p6_qn.z, pole3(p6_Q1, -1, -0.9, -0.1));
  p.point(J.chest, 0.02, 0.08, 0.27, p6_qw);
  p6_qf.set(-0.8, 0.3, 0.2).applyQuaternion(p6_qq);
  p6_qn.set(0, 0, -1).applyQuaternion(p6_qq);
  palmAt(p, 1, p6_qw.x, p6_qw.y, p6_qw.z, p6_qf.x, p6_qf.y, p6_qf.z, p6_qn.x, p6_qn.y, p6_qn.z, pole3(p6_Q2, 1, -0.8, -0.1));
  p.grip(-1, 0.75);
  p.grip(1, 0.45);
  p.eyes = 0.75;
  p.mouth = 0.35 + 0.35 * Math.max(0, rock);
}

// --- the lift ---------------------------------------------------------------------------------------------------

/** h: 0 deep in the squat, hands low .. 1 stood up with it; k: effort. */
function p6HeavePose(p, t, c, h, k) {
  const u = c.u;
  const sh = k * k;
  const j = sh * 0.007 * Math.sin(t * 41);
  const j2 = sh * 0.006 * Math.sin(t * 35 + 1);
  const hip = p.rig.hipsY;
  p.hips(0, lerp(0.5, hip - 0.07, ease(h)) + j2, lerp(-0.26, -0.07, h));
  p.pelvis(lerp(52, 12, h), 0, 0);
  // feet wide, knees out over the toes
  p.foot(1, 0.22, A, 0.07, 0, 18, pole3(p6_Q1, 0.55, 0, 1));
  p.foot(-1, -0.22, A, -0.03, 0, -18, pole3(p6_Q2, -0.55, 0, 1));
  // the back flat and set, the chest up, the head up: eyes on the work
  p.spine(lerp(4, -6, h) + 140 * j2, 0, 0);
  p.look(lerp(-30, -4, h), 0, 0);
  for (const s of [1, -1]) p.clav(s, lerp(0, 18, h) + 160 * j, 4);
  const hy = lerp(HEAVE6.y0, HEAVE6.y1, h);
  for (const s of [1, -1]) {
    _pe.set(s * HEAVE6.half * u + j, hy * u + j2, lerp(HEAVE6.z0, HEAVE6.z1, h) * u);
    levelHand(c, s > 0 ? 0 : 1, _pe);
    // round the vertical edge: the palm toward the other hand, the thumb up
    fistAt(p, s, _pe.x, _pe.y, _pe.z, 0, 1, 0.2, -s, 0, 0.35, pole3(s > 0 ? p6_Q1 : p6_Q2, s * 0.8, -0.5, -0.2));
  }
  p.grip(0, 0.8);
  p.mouth = 0.25 + 1.2 * k;
  p.eyes = 0.15 + 0.55 * k;
}

function p6HeaveEnd(p, t, c) {
  const k = c.act || 0;
  let h = k;
  const on = (c.handOn ? c.handOn[0] + c.handOn[1] : 0) / 2;
  if (on > 0) {
    const y = (c.handT[0].y * c.handOn[0] + c.handT[1].y * c.handOn[1]) / (c.handOn[0] + c.handOn[1]) / c.u;
    h = lerp(h, clamp01((y - HEAVE6.y0) / (HEAVE6.y1 - HEAVE6.y0)), on);
  }
  p6HeavePose(p, t, c, h, Math.max(k, 0.35));
}

function p6KDrop0(p, t, c) {
  p6HeavePose(p, t, c, 1, 1);
}
function p6KDrop1(p, t, c) {
  // let go: the hands fly open and up, the body jerks back off it, the right foot back
  p.hips(0, p.rig.hipsY - 0.12, -0.2);
  p.pelvis(10, 0, 0);
  p.foot(1, 0.2, A, 0.05, 0, 16);
  p.foot(-1, -0.2, A, -0.34, 0, -20);
  p.spine(-8, 0, 0);
  p.look(10, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 20, 4);
    p.arm(s, 62, 34, 0, 70);
    p.wrist(s, -30, 0, 0);
  }
  p.grip(0, 0.05);
  p.mouth = 1.6;
  p.eyes = 0.6;
}
function p6KDrop2(p, t, c) {
  // crouched back from it, arms out, eyes on it as it lands
  p.hips(0, p.rig.hipsY - 0.2, -0.24);
  p.pelvis(26, 0, 0);
  p.foot(1, 0.22, A, 0.02, 0, 16, pole3(p6_Q1, 0.4, 0, 1));
  p.foot(-1, -0.2, A, -0.36, 0, -20, pole3(p6_Q2, -0.4, 0, 1));
  p.spine(12, 0, 0);
  p.look(26, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 8, 8);
    p.arm(s, 30, 40, 0, 50);
    p.wrist(s, -10, 0, 0);
  }
  p.grip(0, 0.2);
  p.mouth = 0.9;
}
function p6KDrop3(p, t, c) {
  // bent over, hands on the knees, getting breath
  const br = Math.sin(t * 8);
  p.hips(0.02, p.rig.hipsY - 0.17, -0.12);
  p.pelvis(42, 4, 0);
  p.foot(1, 0.2, A, 0.04, 0, 14, pole3(p6_Q1, 0.3, 0, 1));
  p.foot(-1, -0.18, A, -0.3, 0, -16, pole3(p6_Q2, -0.3, 0, 1));
  p.spine(22 + 2 * br, 0, 0);
  p.look(-20, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 10 + 2 * br, 12);
    p.world(s > 0 ? J.shinL : J.shinR, p6_qv);
    p.world(s > 0 ? J.thighL : J.thighR, p6_qw);
    p6_qw.sub(p6_qv).normalize();
    p6_qv.addScaledVector(p6_qw, 0.09);
    p6_qv.y += 0.05;
    palmAt(p, s, p6_qv.x, p6_qv.y, p6_qv.z, -s * 0.25, -0.35, 1, 0, -1, -0.2, pole3(p6_Q1, s * 0.9, 0.1, -0.2));
  }
  p.grip(0, 0.4);
  p.mouth = 1.0;
  p.eyes = 0.3;
}
const p6DROP_KEYS = [
  [0, p6KDrop0],
  [0.1, p6KDrop1],
  [0.42, p6KDrop2],
  [0.95, p6KDrop3],
  [1.3, p6KDrop3],
];

// --- the roof's slope ---------------------------------------------------------------------------------------------

function p6KSlip0(p, t, c) {
  idle(p, 0, c);
}
function p6KSlip1(p, t, c) {
  // the feet go: knees buckle, the trunk thrown back, the arms flung out
  p.hips(0, p.rig.hipsY - 0.2, -0.1);
  p.pelvis(-6, 0, 4);
  p.foot(1, 0.2, A, 0.24, -18, 14, pole3(p6_Q1, 0.3, 0, 1));
  p.foot(-1, -0.2, A, 0.02, 0, -16, pole3(p6_Q2, -0.3, 0, 1));
  p.spine(-10, 0, -6);
  p.look(-6, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 18, 0);
    p.arm(s, 30, 80, 0, 20);
    p.wrist(s, -20, 0, 0);
  }
  p.grip(0, 0.1);
  p.mouth = 1.2;
  p.eyes = 0.3;
}
function p6KSlip2(p, t, c) {
  // caught low, the left hand down flat on the deck
  p.hips(0.04, p.rig.hipsY - 0.4, -0.06);
  p.pelvis(34, 10, 8);
  p.foot(1, 0.24, A, 0.18, 0, 18, pole3(p6_Q1, 0.5, 0, 1));
  p.foot(-1, -0.2, A, -0.12, 0, -20, pole3(p6_Q2, -0.4, 0, 1));
  p.spine(20, 10, 10);
  p.look(-20, 0, 0);
  p.clav(1, 8, 10);
  palmAt(p, 1, 0.42, 0.025, 0.2, 0.2, 0, 1, 0, -1, 0, pole3(p6_Q1, 1, 0.4, -0.4));
  p.clav(-1, 14, 4);
  p.arm(-1, 40, 60, 0, 40);
  p.grip(1, 0.2);
  p.grip(-1, 0.3);
  p.mouth = 0.7;
}
const p6SLIP_KEYS = [
  [0, p6KSlip0],
  [0.14, p6KSlip1],
  [0.42, p6KSlip2],
  [1.0, p6KSlip0],
];

// --- the wire takes the hero off the feet ---------------------------------------------------------------------------

/** Both fists on the wire ahead: right in front, left behind it, along a line rising to the mast. */
function p6DragFists(p, c, y, z, j) {
  const u = c.u;
  for (const s of [1, -1]) {
    const zz = (z - (s > 0 ? 0.13 : 0)) * u;
    _pe.set((s > 0 ? 0.03 : -0.02) * u + j, (y - (s > 0 ? 0.04 : 0)) * u + j, zz);
    if (s < 0) levelHand(c, 1, _pe);
    fistAt(p, s, _pe.x, _pe.y, _pe.z, 0, 0.3, 1, -s * 0.6, -0.8, 0, pole3(s > 0 ? p6_Q1 : p6_Q2, s * 0.6, -0.7, -0.3));
  }
  p.grip(0, 0.95);
}
function p6KDrag0(p, t, c) {
  // the catch: up on the toes, the right hand closed on it high, the left out for balance (wireReach at full stretch)
  p.hips(-0.03, p.rig.hipsY - 0.02, 0.05);
  p.pelvis(-3, -10, 0);
  p.foot(1, 0.2, A + 0.06, 0.1, 40, 14, pole3(p6_Q1, 0.3, 0, 1));
  p.foot(-1, -0.2, A + 0.06, -0.12, 40, -16, pole3(p6_Q2, -0.3, 0, 1));
  p.spine(-6, -8, -4);
  p.look(-36, -10, 0);
  p.clav(-1, 34, 6);
  fistAt(p, -1, -0.28 * c.u, 2.02 * c.u, 0.36 * c.u, 0, 0.3, 1, 0.6, -0.8, 0, pole3(p6_Q2, -0.8, -0.4, -0.3));
  p.arm(1, 30, 70, 0, 20);
  p.grip(-1, 0.95);
  p.grip(1, 0.2);
  p.mouth = 0.9;
}
function p6KDrag1(p, t, c) {
  // yanked: thrown forward over the feet, both hands on it now, a stumbling step
  p.hips(0, p.rig.hipsY - 0.1, 0.18);
  p.pelvis(28, 0, 0);
  p.foot(1, 0.18, A, 0.42, 0, 10, pole3(p6_Q1, 0.3, 0, 1));
  p.foot(-1, -0.18, A + 0.03, -0.06, 30, -14, pole3(p6_Q2, -0.3, 0, 1));
  p.spine(14, 0, 0);
  p.look(-30, 0, 0);
  for (const s of [1, -1]) p.clav(s, 14, 12);
  p6DragFists(p, c, 1.25, 0.95, 0);
  p.mouth = 1.8;
  p.eyes = 0.4;
}
function p6KDrag2(p, t, c) {
  // off the feet: down on the seat, skidding feet first, leaning right back, the arms straight out on the wire
  const j = 0.006 * Math.sin(t * 47);
  p.hips(0, 0.14 + j, -0.08);
  p.pelvis(-26, 0, 0);
  p.foot(1, 0.15, A + 0.02, 0.6, -38, 12, pole3(p6_Q1, 0.3, 1, 0.5));
  p.foot(-1, -0.15, A + 0.01, 0.48, -30, -12, pole3(p6_Q2, -0.3, 1, 0.5));
  p.spine(-4 + 300 * j, 0, 0);
  p.look(-10, 0, 0);
  for (const s of [1, -1]) p.clav(s, 20, 14);
  p6DragFists(p, c, 0.72, 0.72, j);
  p.mouth = 1.4;
  p.eyes = 0.55;
}
function p6KDrag3(p, t, c) {
  // the fetch-up: the left sole slammed flat against the stanchion, the knee driven up, the trunk thrown forward
  p.hips(0, 0.14, -0.06);
  p.pelvis(-16, 0, 0);
  p.foot(1, 0.12, 0.13, DRAG6.sole, -70, 10, pole3(p6_Q1, 0.3, 1, 0.3));
  p.foot(-1, -0.16, A, 0.3, 0, -14, pole3(p6_Q2, -0.3, 1, 0.6));
  p.spine(22, 0, 0);
  p.look(4, 0, 0);
  for (const s of [1, -1]) p.clav(s, 16, 18);
  p6DragFists(p, c, 0.66, 0.6, 0);
  p.mouth = 2;
  p.eyes = 0.9;
}
function p6KDrag4(p, t, c) {
  // held: braced on the stanchion, hauling back on it, the head up at the mast
  const j = 0.005 * Math.sin(t * 39);
  p.hips(0, 0.14, -0.08);
  p.pelvis(-28, 0, 0);
  p.foot(1, 0.12, 0.13, DRAG6.sole - 0.04, -60, 10, pole3(p6_Q1, 0.3, 1, 0.3));
  p.foot(-1, -0.16, A, 0.26, 0, -14, pole3(p6_Q2, -0.3, 1, 0.6));
  p.spine(0 + 200 * j, 0, 0);
  p.look(-24, 0, 0);
  for (const s of [1, -1]) p.clav(s, 8, 4);
  p6DragFists(p, c, 0.84, 0.42, j);
  p.mouth = 1.0;
  p.eyes = 0.5;
}
function p6KDrag5(p, t, c) {
  // up on to the right knee, the left foot under, the fists in at the chest
  kOneKnee(p, t, c);
  p.spine(14, 0, 0);
  p.look(-20, 0, 0);
  for (const s of [1, -1]) p.clav(s, 8, 8);
  p6DragFists(p, c, 1.0, 0.42, 0);
  p.mouth = 0.9;
}
function p6KDrag6(p, t, c) {
  // on the feet in the hauling stance (wireHaul's first pose)
  p6_dragCtx.u = c.u;
  p6_dragCtx.handT = c.handT;
  p6_dragCtx.handOn = c.handOn;
  wireHaul(p, 0, p6_dragCtx);
}
const p6_dragCtx = { u: 1, phase: 0, act: 0.6, handT: null, handOn: null };
const p6DRAG_KEYS = [
  [0, p6KDrag0],
  [0.12, p6KDrag1],
  [DRAG6.skid0, p6KDrag2],
  [DRAG6.fetch - 0.12, p6KDrag2],
  [DRAG6.fetch, p6KDrag3],
  [DRAG6.fetch + 0.3, p6KDrag4],
  [DRAG6.rise, p6KDrag4],
  [DRAG6.rise + 0.35, p6KDrag5],
  [DRAG6.stand, p6KDrag6],
  [DRAG6.duration, p6KDrag6],
];

Object.assign(CLIPS, {
  pinnedFloor: { loop: true, duration: 3.1, pose: p6PinnedFloor, handPole: [-0.2, 1, -0.5] },
  freedCurl: { loop: true, duration: 2.1, pose: p6FreedCurl },
  heaveEnd: { loop: true, duration: 2.0, pose: p6HeaveEnd, handPole: [0.8, -0.5, -0.2] },
  heaveDrop: { loop: false, duration: 1.3, pose: (p, t, c, tmp) => keyed(p6DROP_KEYS, p, t, c, tmp) },
  slip: { loop: false, duration: 1.0, pose: (p, t, c, tmp) => keyed(p6SLIP_KEYS, p, t, c, tmp) },
  wireDrag: { loop: false, duration: DRAG6.duration, pose: (p, t, c, tmp) => keyed(p6DRAG_KEYS, p, t, c, tmp), handPole: [0.6, -0.7, -0.3] },
});

// hatchOut (2.0 s one-shot): from the top of a ladder up through a hatch on to a roof. ORIGIN: the middle of the
// opening at the roof's level (the level keeps the group there throughout); +Z ahead, where the rungs are and where the
// figure goes. The coaming's top is HATCH6.coam above the roof, its forward face HATCH6.edge ahead. Every hand and foot
// is placed (IK) and stays where it is put until it moves: hands flat on the coaming, the press up, the right knee on
// to the coaming, the left foot up a rung, the right knee down on the roof outside, the left foot brought through and
// planted, standing up. Played backward (the level sets its time) it is the way down.
export const HATCH6 = { coam: 0.32, edge: 0.36, rungZ: 0.2, footL: -0.87, footR: -1.17, stand: 0.84, duration: 2.0 };
const p6_H1 = [0, 0, 0];
const p6_H2 = [0, 0, 0];
function p6HatchHands(p, y = HATCH6.coam + 0.025, z = HATCH6.edge - 0.03) {
  for (const s of [1, -1]) palmAt(p, s, s * 0.2, y, z, -s * 0.15, 0, 1, 0, -1, 0, pole3(s > 0 ? p6_H1 : p6_H2, s * 0.8, -0.3, -0.5));
}
function p6KH0(p) {
  // at the top of the rungs, head and shoulders in the opening, both hands flat on the coaming
  p.hips(0, -0.33, 0.03);
  p.pelvis(6, 0, 0);
  p.foot(1, 0.13, HATCH6.footL, HATCH6.rungZ, 0, 10, pole3(p6_H1, 0.5, 0.1, 1));
  p.foot(-1, -0.13, HATCH6.footR, HATCH6.rungZ, 0, -10, pole3(p6_H2, -0.5, 0.1, 1));
  p.spine(6, 0, 0);
  p.look(-24, 0, 0);
  for (const s of [1, -1]) p.clav(s, 12, 6);
  p6HatchHands(p);
  p.grip(0, 0.25);
  p.mouth = 0.4;
}
function p6KH1(p) {
  // the press: arms straightening, the body up through the opening, the right foot driving on its rung
  p.hips(0, 0.1, 0.1);
  p.pelvis(18, 0, 0);
  p.foot(1, 0.13, HATCH6.footL + 0.3, HATCH6.rungZ, 0, 10, pole3(p6_H1, 0.5, 0.2, 1));
  p.foot(-1, -0.13, HATCH6.footR, HATCH6.rungZ, 30, -10, pole3(p6_H2, -0.5, 0.1, 1));
  p.spine(12, 0, 0);
  p.look(-30, 0, 0);
  for (const s of [1, -1]) p.clav(s, -2, 6);
  p6HatchHands(p);
  p.grip(0, 0.25);
  p.mouth = 1.3;
}
function p6KH2(p) {
  // the right foot up on to the coaming's rim beside the hands, the left foot up on the top rung, the weight over them
  p.hips(0, 0.52, 0.16);
  p.pelvis(30, 0, 4);
  p.foot(1, 0.13, HATCH6.footL + 0.6, HATCH6.rungZ, 0, 10, pole3(p6_H1, 0.5, 0.3, 1));
  p.foot(-1, -0.14, HATCH6.coam + A + 0.01, HATCH6.edge - 0.12, 0, -6, pole3(p6_H2, -0.3, 0.4, 1));
  p.spine(16, 0, 0);
  p.look(-36, 0, 0);
  for (const s of [1, -1]) p.clav(s, 6, 10);
  p6HatchHands(p);
  p.grip(0, 0.25);
  p.mouth = 1.1;
}
function p6KH25(p) {
  // up on the right foot, the left knee drawn up through the opening over the coaming
  p.hips(0, 0.72, 0.36);
  p.pelvis(26, 0, 0);
  p.foot(-1, -0.14, HATCH6.coam + A + 0.01, HATCH6.edge - 0.12, 0, -6, pole3(p6_H2, -0.3, 0.4, 1));
  p.foot(1, 0.15, HATCH6.coam + 0.22, HATCH6.edge + 0.02, 30, 10, pole3(p6_H1, 0.3, 0.5, 1));
  p.spine(16, 0, 0);
  p.look(-24, 0, 0);
  for (const s of [1, -1]) p.clav(s, 6, 8);
  p6HatchHands(p);
  p.grip(0, 0.3);
  p.mouth = 0.9;
}
function p6KH3(p) {
  // the right knee down on the roof outside, the left foot brought through and planted ahead, hands to the left knee
  // and the roof
  p.hips(0, 0.5, 0.6);
  p.pelvis(24, 0, 0);
  p.foot(-1, -0.14, 0.09, HATCH6.edge + 0.1, 70, -6, pole3(p6_H2, -0.2, 0.1, 1));
  p.foot(1, 0.15, A, HATCH6.stand + 0.05, 0, 10, pole3(p6_H1, 0.4, 0.2, 1));
  p.spine(18, 0, 0);
  p.look(-22, 0, 0);
  p.clav(1, 8, 10);
  p.clav(-1, 8, 10);
  palmAt(p, 1, 0.17, 0.52, HATCH6.stand - 0.02, 0, -0.3, 1, 0, -1, 0.3, pole3(p6_H1, 0.8, -0.3, -0.4));
  palmAt(p, -1, -0.32, 0.03, HATCH6.stand - 0.1, 0, 0, 1, 0, -1, 0, pole3(p6_H2, -0.8, 0.2, -0.4));
  p.grip(0, 0.3);
  p.mouth = 0.8;
}
function p6KH4(p) {
  // up on the feet on the roof, into the wind
  p.hips(0, p.rig.hipsY - 0.05, HATCH6.stand - 0.02);
  p.pelvis(8, 0, 0);
  p.foot(1, 0.13, A, HATCH6.stand + 0.06, 0, 10);
  p.foot(-1, -0.13, A, HATCH6.stand - 0.06, 0, -10);
  p.spine(8, 0, 0);
  p.look(-8, 0, 0);
  for (const s of [1, -1]) {
    p.clav(s, 4, 4);
    p.arm(s, 10, 14, 0, 24);
  }
  p.grip(0, 0.35);
  p.mouth = 0.5;
}
const p6HATCH_KEYS = [
  [0, p6KH0],
  [0.5, p6KH1],
  [0.95, p6KH2],
  [1.25, p6KH25],
  [1.55, p6KH3],
  [HATCH6.duration, p6KH4],
];
Object.assign(CLIPS, { hatchOut: { loop: false, duration: HATCH6.duration, pose: (p, t, c, tmp) => keyed(p6HATCH_KEYS, p, t, c, tmp) } });
// ================================================================================== END PART 6 (WP35) block

// ===================================================================================== BEGIN PART 8 (WP37) block
// Part 8, "Cold Water" (level/Level8Sea.js; this block only). Origin at the feet, +Z ahead, +X the figure's LEFT.
//   fallFeet   loop 1.3 s. Falling feet first a long way into the sea after kicking off a wall: upright, the legs
//              together and a little bent, the toes pointed, the arms up and out, clawing slowly at the air, the head
//              down toward the water, the mouth open. The level carries the group along the fall. act: 0 just off the
//              wall (the knees still bent from the kick, arms reaching back toward it) .. 1 braced for the water (legs
//              straight and crossed at the ankles, the arms drawn in, one hand pinching the nose).

function p8FallFeet(p, t, c) {
  const k = clamp01(c.act || 0);
  const ph = (TAU * t) / 1.3 + c.phase * TAU;
  const s1 = Math.sin(ph);
  const c1 = Math.cos(ph);
  p.hips(0, p.rig.hipsY + 0.02 - 0.06 * (1 - k), 0.02 * (1 - k));
  p.pelvis(-6 + 14 * (1 - k), 0, 2 * s1);
  // legs: bent from the kick, then straight, together, toes down
  p.leg(1, 10 * (1 - k) + 3 * s1, 4 - 2 * k, 2, 36 * (1 - k) + 6 * Math.max(0, s1), 40 + 10 * k);
  p.leg(-1, 6 * (1 - k) - 3 * s1, 4 - 4 * k, -2, 30 * (1 - k) + 6 * Math.max(0, -s1), 40 + 10 * k);
  p.spine(8 * (1 - k) - 4 * k, 4 * s1 * (1 - k), 0);
  p.look(28 + 8 * k, 0, 0); // looking down at the water coming up
  // the arms: up and out, clawing round in slow circles .. drawn in, the right hand to the nose
  for (const s of [1, -1]) {
    const a = s > 0 ? s1 : -s1;
    const b = s > 0 ? c1 : -c1;
    p.clav(s, 22 * (1 - k) + 8, 4);
    const flex = (1 - k) * (110 + 30 * a) + k * (s > 0 ? 30 : 120);
    const abd = (1 - k) * (55 + 15 * b) + k * (s > 0 ? 20 : 12);
    const elbow = (1 - k) * (30 + 20 * Math.max(0, b)) + k * (s > 0 ? 40 : 135);
    p.arm(s, flex, abd, 0, elbow, 20);
    p.wrist(s, 10 * a * (1 - k), 0, 0);
  }
  p.grip(1, 0.35 + 0.3 * k);
  p.grip(-1, 0.35 + 0.5 * k);
  p.eyes = 1 - 0.7 * k;
  p.mouth = 0.85 * (1 - k) + 0.05;
}
// (clamp01: the module's own, line 24; a second declaration here stopped clips.js from loading)

Object.assign(CLIPS, {
  fallFeet: { loop: true, duration: 1.3, pose: p8FallFeet },
});
// ======================================================================================= END PART 8 (WP37) block
