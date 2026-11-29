// The static parts of the lift well and its landing, appended to the lobby's static batch in lobby-local metres:
//   buildShaft(b)   the well behind the starboard wall (SHAFT): steel walls from the pit to the top plate, every one a
//                   single quad facing INTO the well (so a camera outside its bow wall sees in: the cut-away), the
//                   lobby-side plating with the three landing openings (C deck, B deck, A deck) and their reveals, sills
//                   and gate tracks; the shut-off landings of C and A deck behind their gates (dark pockets, the sea
//                   standing in C deck's); the car's guide rails on the aft and bow walls with their brackets, the
//                   counterweight's rails; the service ladder's stiles and wall brackets (its rungs are Ladder.js);
//                   a pipe down the bow wall; the headgear: two beams, the traction sheave on its pedestals, the top
//                   plate; the pit floor and its buffers; stencilled deck letters and DANGER LIFT WELL; the red
//                   bulkhead lamp's fitting (its globe and light are LobbyLights'). On the lobby face: the brass
//                   surround of B deck's opening, the floor indicator dial and the call button.
//   buildSkin(b)    the outside of the lobby block (dark steel, every face facing OUT): seen only from the cut-away
//                   camera beside the well, it hides the room's back faces and the stairwell under the floor.
// The moving parts (car, gates, counterweight, ropes, needle, joist, rungs) are Lift.js and Shaft.js.

import * as THREE from 'three';
import { TINT } from '../../cabin/build/room.js';
import { latlasRect } from '../paint.js';
import { GAP_BRACKET_Y } from '../Shaft.js';
import { STBD, PORT, AFT, BOW, WT, H, BAY, SHAFT, LIFT, RAILS, CW, SHEAVE, LADDER, WELL, WELL_LAMP, DIAL, CALL, EXIT } from '../layout.js';

const LA = (n) => latlasRect(n);
const WALL_TINT = 0x6c6e6a;
const DARK = 0x3a3a38;
const RAIL_TINT = 0x5c5a56;

/** Solid spans of [a0, a1] with the holes [[h0, h1], ...] taken out. */
function spans(a0, a1, holes) {
  const out = [];
  let s = a0;
  for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0])) {
    if (h0 > s) out.push([s, h0]);
    s = Math.max(s, h1);
  }
  if (a1 > s) out.push([s, a1]);
  return out;
}

const segs = (a, h) => [Math.max(1, Math.ceil(a / 0.8)), Math.max(1, Math.ceil(h / 0.8))];

export function buildShaft(b) {
  const S = SHAFT;
  const w = S.x1 - S.x0;
  const d = S.z1 - S.z0;
  const hh = S.y1 - S.y0;
  const xc = (S.x0 + S.x1) / 2;
  const zc = (S.z0 + S.z1) / 2;
  const yc = (S.y0 + S.y1) / 2;
  const fz = S.front;
  const LD = S.landings;

  // ---- walls: aft (+x), bow (-x), outboard (-z); top plate and pit floor. One-sided, facing in.
  b.quad('steel', '+x', S.x0, yc, zc, d, hh, { uv: 1, seg: segs(d, hh), tint: WALL_TINT });
  b.quad('steel', '-x', S.x1, yc, zc, d, hh, { uv: 1, seg: segs(d, hh), tint: WALL_TINT });
  b.quad('steel', '-z', xc, yc, S.z1, w, hh, { uv: 1, seg: segs(w, hh), tint: WALL_TINT });
  b.quad('steel', '-y', xc, S.y1, zc, w, d, { uv: 1, tint: 0x3a3a38 });
  b.quad('steel', '+y', xc, S.y0, zc, w, d, { uv: 1, tint: 0x2a2826 });
  // ---- the lobby-side plating, with the three landing openings
  const holes = [LD.C, LD.B, LD.A];
  for (const [x0, x1] of [[S.x0, LD.B.x0], [LD.B.x1, S.x1]]) { // prettier-ignore
    b.quad('steel', '+z', (x0 + x1) / 2, yc, fz, x1 - x0, hh, { uv: 1, seg: segs(x1 - x0, hh), tint: WALL_TINT });
  }
  for (const [y0, y1] of spans(S.y0, S.y1, holes.map((o) => [o.y0, o.y1]))) {
    b.quad('steel', '+z', (LD.B.x0 + LD.B.x1) / 2, (y0 + y1) / 2, fz, LD.B.x1 - LD.B.x0, y1 - y0, { uv: 1, seg: segs(1.2, y1 - y0), tint: WALL_TINT });
  }
  // seams with rivets every metre: boxes on the aft and outboard walls (seen from the cut-away), flat on the bow wall
  for (let y = Math.ceil(S.y0) + 0.5; y < S.y1; y += 1.0) {
    b.box('metal', S.x0, y - 0.012, S.z0 + 0.06, S.x0 + 0.008, y + 0.012, S.z1, { tint: DARK });
    b.box('metal', S.x0, y - 0.012, S.z1 - 0.008, S.x1, y + 0.012, S.z1, { tint: DARK });
    b.quad('metal', '-x', S.x1 - 0.002, y, zc, d, 0.024, { tint: DARK });
  }
  for (const z of [S.z0 + 0.65, S.z0 + 1.3]) b.box('metal', S.x0, S.y0, z - 0.012, S.x0 + 0.008, S.y1, z + 0.012, { tint: 0x4a4a48 });

  // ---- the landings: sills and heads in the plating, reveals, gate tracks
  for (const [k, o] of Object.entries(LD)) {
    const brass = k === 'B';
    const t = brass ? 0x9a7a3a : 0x4e4e4a;
    const z0 = brass ? STBD : STBD - 0.12;
    // the sill plate, flush with the plating's face (the car's gate runs 1 cm behind it), and the head
    b.box('metal', o.x0, o.y0 - 0.025, z0, o.x1, o.y0, fz + 0.006, { tint: brass ? 0x9a8a6a : 0x5a5a56 });
    b.box('metal', o.x0, o.y0 - 0.3, fz - 0.004, o.x1, o.y0 - 0.025, fz + 0.004, { tint: 0x4a4a46 }); // toe guard
    b.box('metal', o.x0, o.y1, z0, o.x1, o.y1 + 0.012, fz, { tint: t });
    // reveals through the wall
    b.box('metal', o.x0 - 0.012, o.y0, z0, o.x0, o.y1, fz, { tint: t, skip: 'ny' });
    b.box('metal', o.x1, o.y0, z0, o.x1 + 0.012, o.y1, fz, { tint: t, skip: 'ny' });
    // tracks: overhead and in the sill; the latch post the gate shuts against
    b.box('metal', o.x0, o.y1 - 0.04, LIFT.landingGateZ - 0.03, o.x1, o.y1, LIFT.landingGateZ + 0.03, { tint: 0x3a3a38 });
    b.box('metal', o.x0, o.y0 + 0.002, LIFT.landingGateZ - 0.012, o.x1, o.y0 + 0.01, LIFT.landingGateZ + 0.012, { tint: 0x3a3a38 });
    b.box('metal', o.x1 - 0.03, o.y0 + 0.01, LIFT.landingGateZ - 0.02, o.x1, o.y1 - 0.04, LIFT.landingGateZ + 0.03, { tint: brass ? 0x6a5a3a : 0x3e3e3c });
  }
  // the landings of C and A deck behind their gates: dark pockets (the sea standing in C deck's)
  for (const k of ['C', 'A']) {
    const o = LD[k];
    const x0 = o.x0 - 0.15;
    const x1 = o.x1 + 0.15;
    const z0 = STBD - 0.75;
    const z1 = STBD - 0.12;
    const y0 = o.y0;
    const y1 = o.y1 + 0.1;
    const t = k === 'C' ? 0x3a3c3a : 0x4a4640;
    b.quad('steel', '+z', (x0 + x1) / 2, (y0 + y1) / 2, z0, x1 - x0, y1 - y0, { uv: 1, tint: t });
    b.quad('steel', '+x', x0, (y0 + y1) / 2, (z0 + z1) / 2, z1 - z0, y1 - y0, { uv: 1, tint: t });
    b.quad('steel', '-x', x1, (y0 + y1) / 2, (z0 + z1) / 2, z1 - z0, y1 - y0, { uv: 1, tint: t });
    b.quad('steel', '-y', (x0 + x1) / 2, y1, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 1, tint: 0x2a2a28 });
    b.quad('steel', '+y', (x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 1, tint: 0x2a2a28 });
    // their outsides, toward the cut-away camera and the lobby block's skin
    b.quad('steel', '+x', x1 + 0.002, (y0 + y1) / 2, (z0 + z1) / 2, z1 - z0, y1 - y0, { tint: 0x141414 });
    b.quad('steel', '+y', (x0 + x1) / 2, y1 + 0.002, (z0 + z1) / 2, x1 - x0, z1 - z0, { tint: 0x141414 });
    b.quad('steel', '-z', (x0 + x1) / 2, (y0 + y1) / 2, z0 - 0.002, x1 - x0, y1 - y0, { tint: 0x141414 });
    // the wall plating between the pocket and the well's front, where the opening is narrower than the pocket
    for (const [a0, a1] of [[x0, o.x0 - 0.012], [o.x1 + 0.012, x1]]) b.quad('steel', '-z', (a0 + a1) / 2, (y0 + y1) / 2, z1, a1 - a0, y1 - y0, { tint: t }); // prettier-ignore
  }

  // ---- the car's guide rails (T section) on the aft and bow walls, on brackets
  for (const [R, s] of [[RAILS.aft, 1], [RAILS.bow, -1]]) { // prettier-ignore
    const lo = (a, c) => Math.min(a, c);
    const hi = (a, c) => Math.max(a, c);
    b.box('metal', lo(R.flange, R.flange + s * 0.012), S.y0, RAILS.z - 0.05, hi(R.flange, R.flange + s * 0.012), S.top, RAILS.z + 0.05, { tint: RAIL_TINT });
    b.box('metal', lo(R.flange, R.tip), S.y0, RAILS.z - 0.008, hi(R.flange, R.tip), S.top, RAILS.z + 0.008, { tint: 0x8a8a84 });
    for (let y = RAILS.bracketY0; y < S.top - 0.2; y += RAILS.bracketEvery) {
      if (s < 0 && Math.abs(y - GAP_BRACKET_Y) < 1e-6) continue; // a hold beside the ladder's gap: Shaft.js
      b.box('metal', lo(R.wall, R.flange), y, RAILS.z - 0.1, hi(R.wall, R.flange), y + 0.06, RAILS.z + 0.1, { tint: DARK });
      b.box('metal', lo(R.wall, R.wall + s * 0.012), y - 0.06, RAILS.z - 0.12, hi(R.wall, R.wall + s * 0.012), y + 0.12, RAILS.z + 0.12, { tint: 0x2e2e2c });
    }
  }
  // the counterweight's rails on the aft wall
  for (const z of CW.railZ) {
    b.box('metal', S.x0, S.y0, z - 0.035, S.x0 + 0.012, S.top, z + 0.035, { tint: RAIL_TINT });
    b.box('metal', S.x0, S.y0, z - 0.007, CW.x - CW.t / 2 + 0.03, S.top, z + 0.007, { tint: 0x8a8a84 });
  }

  // ---- the service ladder's stiles (flat bar) and their wall brackets; the rungs are Ladder.js
  for (const s of [-1, 1]) {
    const z = LADDER.z + s * LADDER.half;
    b.box('metal', LADDER.x - 0.03, LADDER.bottom - 0.3, z - 0.006, LADDER.x + 0.03, LADDER.stileTop, z + 0.006, { tint: 0x4a4a46 });
    // the tops bent over to the wall
    b.box('metal', LADDER.x - 0.03, LADDER.stileTop - 0.04, z - 0.006, S.x1, LADDER.stileTop, z + 0.006, { tint: 0x4a4a46 });
    for (let y = LADDER.bottom + 0.6; y < LADDER.stileTop - 0.2; y += 1.5) b.box('metal', LADDER.x + 0.03, y, z - 0.02, S.x1, y + 0.04, z + 0.02, { tint: DARK });
  }
  // a pipe down the bow wall, in the corner by the plating (its clips are holds: Shaft.js)
  b.cyl('metal', 0.025, [S.x1 - 0.05, S.y0, S.z0 + 0.1], [S.x1 - 0.05, S.top, S.z0 + 0.1], { tint: 0x55524c, seg: 8, segL: 8 });
  // a cable tray down the outboard corner of the bow wall
  b.box('metal', S.x1 - 0.06, S.y0, S.z1 - 0.2, S.x1, S.top, S.z1 - 0.18, { tint: 0x3e3e3a });

  // ---- the headgear: two beams in the sheave's plane, either side of it; the sheave on pedestals; the top plate
  {
    const { d: dd, n, cx, cz, r, y } = SHEAVE;
    const by0 = S.top;
    const by1 = S.top + S.beamH;
    for (const s of [-1, 1]) {
      const ox = cx + n.x * 0.36 * s;
      const oz = cz + n.z * 0.36 * s;
      // clip the beam's line to the well
      let t0 = -10;
      let t1 = 10;
      const clip = (p, dv, lo, hi) => {
        if (Math.abs(dv) < 1e-6) return;
        const a = (lo - p) / dv;
        const c = (hi - p) / dv;
        t0 = Math.max(t0, Math.min(a, c));
        t1 = Math.min(t1, Math.max(a, c));
      };
      clip(ox, dd.x, S.x0, S.x1);
      clip(oz, dd.z, S.z0 + 0.06, S.z1);
      const len = t1 - t0;
      const mx = ox + dd.x * (t0 + t1) / 2;
      const mz = oz + dd.z * (t0 + t1) / 2;
      const yaw = Math.atan2(-dd.z, dd.x);
      // an I-beam: web and two flanges
      const geo = (wd, ht, yy) => b.geo('metal', new THREE.BoxGeometry(len, ht, wd), { at: [mx, yy, mz], rot: [0, yaw, 0], tint: 0x34342f });
      geo(0.014, S.beamH - 0.03, (by0 + by1) / 2);
      geo(0.12, 0.016, by0 + 0.008);
      geo(0.12, 0.016, by1 - 0.008);
      // the pedestal and bearing
      const px = cx + n.x * 0.22 * s;
      const pz = cz + n.z * 0.22 * s;
      b.geo('metal', new THREE.BoxGeometry(0.16, y - by1, 0.12), { at: [cx + n.x * 0.36 * s, (by1 + y) / 2, cz + n.z * 0.36 * s], rot: [0, yaw, 0], tint: 0x3a3a36 });
      b.cyl('metal', 0.06, [cx + n.x * 0.3 * s, y, cz + n.z * 0.3 * s], [cx + n.x * 0.42 * s, y, cz + n.z * 0.42 * s], { tint: 0x2a2a28, seg: 10 });
      b.cyl('metal', 0.03, [cx, y, cz], [px, y, pz], { tint: 0x6a6a64, seg: 8 });
    }
    // the sheave: a heavy spoked wheel with grooved rim, in the plane of d and Y
    const yaw = Math.atan2(-dd.z, dd.x);
    const rim = new THREE.TorusGeometry(r, 0.035, 6, 32);
    b.geo('metal', rim, { at: [cx, y, cz], rot: [0, yaw, 0], tint: 0x4a4a46 });
    for (const off of [-0.07, 0.07]) {
      b.geo('metal', new THREE.TorusGeometry(r + 0.02, 0.018, 4, 32), { at: [cx + n.x * off, y, cz + n.z * off], rot: [0, yaw, 0], tint: 0x5a5a54 });
    }
    b.geo('metal', new THREE.CylinderGeometry(0.11, 0.11, 0.2, 14), { matrix: new THREE.Matrix4().compose(new THREE.Vector3(cx, y, cz), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n.x, 0, n.z)), new THREE.Vector3(1, 1, 1)), tint: 0x3a3a36 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const ex = Math.cos(a) * (r - 0.03);
      const ey = Math.sin(a) * (r - 0.03);
      b.cyl('metal', 0.022, [cx, y, cz], [cx + dd.x * ex, y + ey, cz + dd.z * ex], { tint: 0x46463f, seg: 6 });
    }
  }

  // ---- the pit: buffers under the car and the counterweight
  for (const dx of [-0.4, 0.4]) {
    b.cyl('metal', 0.07, [LIFT.x + dx, S.y0, LIFT.cageZ], [LIFT.x + dx, S.y0 + 0.45, LIFT.cageZ], { tint: 0x5a4a30, seg: 10 });
    b.cyl('metal', 0.045, [LIFT.x + dx, S.y0 + 0.45, LIFT.cageZ], [LIFT.x + dx, S.y0 + 0.62, LIFT.cageZ], { tint: 0x8a8a84, seg: 10 });
  }
  b.cyl('metal', 0.07, [CW.x, S.y0, CW.z], [CW.x, S.y0 + 0.4, CW.z], { tint: 0x5a4a30, seg: 10 });

  // ---- stencils on the aft wall (they face the cut-away camera): each deck's letter beside its landing, and the danger
  for (const [k, o] of Object.entries(LD)) {
    b.quad('latlas', '+x', S.x0 + 0.004, o.y0 + 1.55, S.z0 + 0.32, 0.3, 0.26, { rect: LA(`deck${k}`) });
    b.quad('latlas', '+x', S.x0 + 0.004, o.y0 + 1.18, S.z0 + 0.62, 0.5, 0.125, { rect: LA('liftWell'), spin: Math.PI / 2 });
  }

  // ---- the red bulkhead lamp's fitting on the aft wall (globe and light: LobbyLights)
  {
    const { x, y, z } = WELL_LAMP;
    b.box('metal', S.x0, y - 0.12, z - 0.09, S.x0 + 0.03, y + 0.12, z + 0.09, { tint: 0x2a2a28 });
    b.cyl('metal', 0.07, [S.x0 + 0.03, y, z], [x + 0.01, y, z], { tint: 0x3a3a36, seg: 10 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      b.cyl('metal', 0.005, [x + 0.01, y + Math.cos(a) * 0.065, z + Math.sin(a) * 0.065], [x + 0.09, y + Math.cos(a) * 0.05, z + Math.sin(a) * 0.05], { tint: 0x2a2a28, seg: 3 });
    }
    // its conduit up the wall
    b.cyl('metal', 0.012, [S.x0 + 0.02, y + 0.12, z], [S.x0 + 0.02, S.top, z], { tint: 0x4a4a46, seg: 5 });
  }
  // ---- the landing on the lobby face: brass surround, the dial over it, the call button
  const O = LIFT.open;
  const brass = TINT.brass;
  const z0 = STBD;
  const post = 0.1;
  b.box('metal', O.x0 - post, 0, z0 - 0.035, O.x0, O.h + post, z0, { tint: brass, skip: 'ny' });
  b.box('metal', O.x1, 0, z0 - 0.035, O.x1 + post, O.h + post, z0, { tint: brass, skip: 'ny' });
  b.box('metal', O.x0 - post, O.h, z0 - 0.035, O.x1 + post, O.h + post, z0, { tint: brass });
  b.box('metal', O.x0 - 0.02, 0, z0 - 0.045, O.x0, O.h + 0.02, z0 - 0.035, { tint: 0x8a6a2a, skip: 'ny' });
  b.box('metal', O.x1, 0, z0 - 0.045, O.x1 + 0.02, O.h + 0.02, z0 - 0.035, { tint: 0x8a6a2a, skip: 'ny' });
  b.box('metal', O.x0 - 0.02, O.h, z0 - 0.045, O.x1 + 0.02, O.h + 0.02, z0 - 0.035, { tint: 0x8a6a2a });
  for (const x of [O.x0 - post / 2, O.x1 + post / 2]) b.box('metal', x - 0.006, 0.18, z0 - 0.04, x + 0.006, O.h - 0.06, z0 - 0.035, { tint: 0x6a4a1a });
  // the dial over the gate
  b.box('varnish', DIAL.x - 0.24, DIAL.y - 0.14, z0 - 0.03, DIAL.x + 0.24, DIAL.y + 0.14, z0, { uv: 0.4, tint: 0x6a4030 });
  b.quad('latlas', '-z', DIAL.x, DIAL.y, z0 - 0.031, 0.36, 0.21, { rect: LA('dial') });
  b.geo('metal', new THREE.TorusGeometry(0.19, 0.008, 4, 20, Math.PI), { at: [DIAL.x, DIAL.y - 0.083, z0 - 0.034], tint: brass });
  // the call button
  b.box('metal', CALL.x - 0.045, CALL.y - 0.085, z0 - 0.008, CALL.x + 0.045, CALL.y + 0.085, z0, { tint: brass });
  b.quad('latlas', '-z', CALL.x, CALL.y, z0 - 0.0085, 0.08, 0.16, { rect: LA('callPlate') });
  b.geo('paint', new THREE.SphereGeometry(0.016, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), { at: [CALL.x, CALL.y - 0.012, z0 - 0.009], rot: [-Math.PI / 2, 0, 0], tint: 0xf0e4c8 });
}

/**
 * The outside of the lobby block: dark steel faces looking OUT, from under the stairwell to over the ceiling, round
 * the vestibule too. Never seen from inside the lobby (they face away); from the cut-away camera beside the well they
 * stand in for the ship's structure, so no back face of the room shows.
 */
export function buildSkin(b) {
  const x0 = AFT - WT;
  const x1 = BOW + WT;
  const z0 = PORT - WT;
  const z1 = STBD + WT;
  const y0 = WELL.bottom - 0.7;
  const y1 = BAY.h + 0.15; // (over the bay at the bow end, the highest part of the room)
  const t = 0x161615;
  const o = { tint: t, uv: 1 };
  const sx0 = SHAFT.x0;
  const sx1 = SHAFT.x1;
  // starboard (skipping the well), port, aft
  for (const [a0, a1] of [[x0, sx0], [sx1, x1]]) b.quad('steel', '+z', (a0 + a1) / 2, (y0 + y1) / 2, z1, a1 - a0, y1 - y0, o); // prettier-ignore
  b.quad('steel', '+x', sx1, (y0 + y1) / 2, (STBD + z1) / 2, z1 - STBD, y1 - y0, o);
  b.quad('steel', '-z', 0, (y0 + y1) / 2, z0, x1 - x0, y1 - y0, o);
  b.quad('steel', '-x', x0, (y0 + y1) / 2, 0, z1 - z0, y1 - y0, o);
  // bow, round the vestibule's doorway
  const ez0 = EXIT.z - EXIT.w / 2 - 0.05 - WT;
  const ez1 = EXIT.z + EXIT.w / 2 + 0.05 + WT;
  for (const [a0, a1] of [[z0, ez0], [ez1, z1]]) b.quad('steel', '+x', x1, (y0 + y1) / 2, (a0 + a1) / 2, a1 - a0, y1 - y0, o); // prettier-ignore
  b.quad('steel', '+x', x1, (y0 + 0) / 2, EXIT.z, ez1 - ez0, -y0, o);
  // top and bottom, stopping at the well's plating
  for (const [a0, a1, zz] of [[x0, sx0, z1], [sx0, sx1, STBD], [sx1, x1, z1]]) { // prettier-ignore
    b.quad('steel', '+y', (a0 + a1) / 2, y1, (z0 + zz) / 2, a1 - a0, zz - z0, o);
    b.quad('steel', '-y', (a0 + a1) / 2, y0, (z0 + zz) / 2, a1 - a0, zz - z0, o);
  }
  // the vestibule's outside
  const vx1 = EXIT.hallX + WT;
  b.quad('steel', '+z', (x1 + vx1) / 2, (0 + y1) / 2, ez1, vx1 - x1, y1, o);
  b.quad('steel', '-z', (x1 + vx1) / 2, (0 + y1) / 2, ez0, vx1 - x1, y1, o);
  b.quad('steel', '+y', (x1 + vx1) / 2, y1, EXIT.z, vx1 - x1, ez1 - ez0, o);
  b.quad('steel', '+x', vx1, y1 / 2, EXIT.z, ez1 - ez0, y1, o);
}
