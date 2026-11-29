// The passage itself (Part 5): floor, walls with their dado and handrails, the deck head with its beams, pipes and
// lamp fittings, the three bulkheads with their doorways, the cabin doors, the staircase doors at the aft end, the
// WIRELESS sign, the fuse cabinet's carcass, the emergency lamp fittings, the cable's deck-head box. Into a GeoBatch.
//
//   buildShell(b, rng)     static geometry of the passage, in the passage-local frame
//   wallSpans(side)        the x spans of plain wall on one side (between openings), for rails and the wet tests

import * as THREE from 'three';
import { L, HZ, H, END, BULKHEADS, BH, DOOR, WELL, SHOP, GALLEY, COLLAPSE, BOWLS, EMERGENCY, CABIN_DOORS, SIGN, FUSE, CABLE, STAIR, LOW_THINGS } from '../layout.js';
import { datlasRect, cabinRect } from '../paint.js';

const DADO = 0.95;
const CORNICE = 2.32;
const RAIL_Y = 0.9;

/** Openings in each wall: [x0, x1, y0, y1] (y1 = top of the hole). */
function openings(side) {
  if (side < 0) {
    return [
      [SHOP.win.x0, SHOP.win.x1, SHOP.win.y0, SHOP.win.y1],
      [SHOP.door.x0, SHOP.door.x1, 0, SHOP.door.top],
      [L, END, 0, H], // the cross lobby opens to port into the stair's well
    ];
  }
  return [
    [GALLEY.doorIn.x0, GALLEY.doorIn.x1, 0, GALLEY.doorTop],
    [GALLEY.doorOut.x0, GALLEY.doorOut.x1, 0, GALLEY.doorTop],
  ];
}

/** Plain-wall x spans on one side between x0 and x1, cut at openings that reach the floor (and at bulkheads). */
export function wallSpans(side, x0 = 0, x1 = END) {
  const cuts = [];
  for (const o of openings(side)) cuts.push([o[0], o[1]]);
  for (const bx of BULKHEADS) cuts.push([bx - BH.half - BH.flange, bx + BH.half + BH.flange]);
  cuts.push([COLLAPSE.x0 + 0.2, COLLAPSE.x1 - 0.2]);
  cuts.sort((a, b) => a[0] - b[0]);
  const out = [];
  let x = x0;
  for (const [a, c] of cuts) {
    if (a > x) out.push([x, Math.min(a, x1)]);
    x = Math.max(x, c);
  }
  if (x < x1) out.push([x, x1]);
  return out.filter(([a, c]) => c - a > 0.02);
}

/** One wall face (wainscot, rail, panels, cornice) on `side` between x0 and x1, from y0 to y1. */
function wallFace(b, side, x0, x1, y0 = 0, y1 = H) {
  const z = side * HZ;
  const facing = side < 0 ? '+z' : '-z';
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const band = (key, a, c, o = {}) => {
    const lo = Math.max(a, y0);
    const hi = Math.min(c, y1);
    if (hi - lo < 0.005) return;
    b.quad(key, facing, cx, (lo + hi) / 2, z, w, hi - lo, { seg: [Math.max(1, Math.round(w / 0.6)), 1], ...o });
  };
  band('wainscot', 0, DADO, { uv: [0.6, 1.0] });
  band('wall', DADO, CORNICE, { uv: [0.9, 1.34], off: [0, -DADO / 1.34] });
  band('paint', CORNICE, H, { uv: 0.5, tint: 0xd8d0bc });
}

function trim(b, side, x0, x1, withRail = true) {
  const z = side * HZ;
  const s = side;
  // skirting, dado rail, cornice moulding
  b.box('wood', x0, 0, z - s * 0.02, x1, 0.13, z, { uv: [0.5, 0.25], tint: 0x5a3020, skip: 'ny' });
  b.box('wood', x0, DADO - 0.02, z - s * 0.028, x1, DADO + 0.03, z, { uv: [0.5, 0.25], tint: 0x8a5034 });
  b.box('paint', x0, CORNICE - 0.03, z - s * 0.045, x1, CORNICE + 0.02, z, { uv: 0.5, tint: 0xe0d6c0 });
  if (!withRail || x1 - x0 < 0.5) return;
  // the brass handrail on its brackets
  const rz = z - s * 0.07;
  b.cyl('brass', 0.021, [x0 + 0.06, RAIL_Y, rz], [x1 - 0.06, RAIL_Y, rz], { seg: 8, tint: 0xd8b060 });
  const n = Math.max(2, Math.round((x1 - x0) / 1.2) + 1);
  for (let i = 0; i < n; i++) {
    const x = x0 + 0.15 + ((x1 - x0 - 0.3) * i) / (n - 1);
    b.cyl('brass', 0.009, [x, RAIL_Y - 0.01, rz], [x, RAIL_Y - 0.04, z], { seg: 5, tint: 0xc8a050 });
    b.box('brass', x - 0.03, RAIL_Y - 0.075, z - s * 0.012, x + 0.03, RAIL_Y - 0.015, z, { uv: 0.3, tint: 0xb89040 });
  }
}

function cabinDoor(b, d, i) {
  const s = d.side;
  const z = s * HZ;
  const w = 0.76;
  const h = 2.0;
  const x0 = d.x - w / 2;
  const x1 = d.x + w / 2;
  // frame (architrave) proud of the wall, the leaf a little recessed in it
  b.box('wood', x0 - 0.07, 0, z - s * 0.035, x0, h + 0.07, z, { uv: [0.25, 1], tint: 0x6a3420, rot: true });
  b.box('wood', x1, 0, z - s * 0.035, x1 + 0.07, h + 0.07, z, { uv: [0.25, 1], tint: 0x6a3420, rot: true });
  b.box('wood', x0 - 0.07, h, z - s * 0.035, x1 + 0.07, h + 0.07, z, { uv: [0.5, 0.25], tint: 0x6a3420 });
  b.quad('atlas', s < 0 ? '+z' : '-z', d.x, h / 2, z - s * 0.006, w, h, { rect: datlasRect('doorWood'), flipU: s > 0 });
  b.quad('atlas', s < 0 ? '+z' : '-z', d.x, 1.55, z - s * 0.011, 0.13, 0.065, { rect: cabinRect(i) });
  const kx = s < 0 ? x1 - 0.08 : x0 + 0.08;
  b.geo('brass', new THREE.SphereGeometry(0.028, 10, 8), { at: [kx, 1.0, z - s * 0.05], tint: 0xe0c070 });
  b.box('brass', kx - 0.02, 0.94, z - s * 0.012, kx + 0.02, 1.08, z, { uv: 0.2, tint: 0xc8a050 });
}

function bulkhead(b, x) {
  const t = BH.half;
  const fl = BH.flange;
  const dz = DOOR.halfZ;
  const x0 = x - t;
  const x1 = x + t;
  // the plate round the doorway
  b.box('steel', x0, 0, -HZ, x1, H, -dz, { uv: 1, skip: 'nz py ny' });
  b.box('steel', x0, 0, dz, x1, H, HZ, { uv: 1, skip: 'pz py ny' });
  b.box('steel', x0, DOOR.top, -dz, x1, H, dz, { uv: 1, skip: 'py' });
  b.box('steel', x0, 0, -dz, x1, DOOR.sill, dz, { uv: 1, skip: 'ny' });
  // the doorway's frame: a thick flanged ring standing proud both sides, rounded corners suggested by chamfer blocks
  const ring = 0.09;
  const fy0 = DOOR.sill;
  const fy1 = DOOR.top;
  const k = 'paint';
  const tint = 0x8a8676;
  b.box(k, x - t - fl, fy0 - ring, -dz - ring, x + t + fl, fy0, dz + ring, { uv: 0.4, tint });
  b.box(k, x - t - fl, fy1, -dz - ring, x + t + fl, fy1 + ring, dz + ring, { uv: 0.4, tint });
  b.box(k, x - t - fl, fy0, -dz - ring, x + t + fl, fy1, -dz, { uv: 0.4, tint });
  b.box(k, x - t - fl, fy0, dz, x + t + fl, fy1, dz + ring, { uv: 0.4, tint });
  for (const sy of [fy0 + 0.04, fy1 - 0.04]) {
    for (const sz of [-1, 1]) {
      b.geo(k, new THREE.BoxGeometry(0.2, 0.08, 0.08).rotateX(Math.PI / 4), { at: [x, sy, sz * (dz - 0.01)], tint });
    }
  }
  // the dogs (clamps) round the frame on the aft face, and the hinges on the starboard jamb: the door itself is gone
  for (const [dy, dzz] of [
    [0.45, -dz - 0.05],
    [1.0, -dz - 0.05],
    [1.55, -dz - 0.05],
    [fy1 + 0.04, -0.25],
    [fy1 + 0.04, 0.25],
  ]) {
    b.box('paint', x - t - fl - 0.05, dy - 0.03, dzz - 0.025, x - t - fl, dy + 0.03, dzz + 0.025, { uv: 0.2, tint: 0x5a564c });
  }
  // (the second bulkhead has its door: WTDoor in Machinery.js brings its own hinges)
  for (const dy of x === 19 ? [] : [0.5, 1.5]) {
    b.cyl('paint', 0.035, [x - t - fl - 0.02, dy - 0.12, dz + 0.06], [x - t - fl - 0.02, dy + 0.12, dz + 0.06], { seg: 8, tint: 0x5a564c });
    // a torn hinge strap
    b.box('paint', x - t - fl - 0.22, dy - 0.04, dz + 0.04, x - t - fl - 0.02, dy + 0.04, dz + 0.075, { uv: 0.2, tint: 0x4a463c });
  }
  // a stencil over the doorway on both faces
  b.quad('atlas', '-x', x0 - fl - 0.002, (fy1 + ring + H) / 2 + 0.02, 0, 0.62, 0.078, { rect: datlasRect('wtdoor') });
  b.quad('atlas', '+x', x1 + fl + 0.002, (fy1 + ring + H) / 2 + 0.02, 0, 0.62, 0.078, { rect: datlasRect('wtdoor') });
  // stiffeners up the plate either side
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      b.box('steel', x + sx * t, 0, sz * 0.92 - 0.04, x + sx * (t + 0.08), H, sz * 0.92 + 0.04, { uv: 0.5 });
    }
  }
}

export function buildShell(b, rng) {
  // ---- floor: linoleum, a runner down the middle (it stops short of the collapse), the cross lobby
  b.quad('lino', '+y', END / 2, 0, 0, END, HZ * 2, { uv: 0.6, seg: [60, 4] });
  b.box('runner', 0.25, 0, -0.52, COLLAPSE.x0 - 0.3, 0.006, 0.52, { uv: [0.5, 1.04], off: [0, 0.5], skip: 'ny', sx: 40 });
  b.box('brass', 0.25, 0, -0.56, COLLAPSE.x0 - 0.3, 0.008, -0.52, { uv: 0.4, tint: 0xa88a40, skip: 'ny' });
  b.box('brass', 0.25, 0, 0.52, COLLAPSE.x0 - 0.3, 0.008, 0.56, { uv: 0.4, tint: 0xa88a40, skip: 'ny' });

  // ---- walls
  for (const side of [-1, 1]) {
    const spans = wallSpans(side, 0, side < 0 ? L : END);
    for (const [x0, x1] of spans) {
      wallFace(b, side, x0, x1);
      trim(b, side, x0, x1, true);
    }
    // over and under the openings
    for (const o of openings(side)) {
      if (o[0] >= L - 0.01 && side < 0) continue;
      if (o[3] < H) wallFace(b, side, o[0], o[1], o[3], H);
      if (o[2] > 0) {
        wallFace(b, side, o[0], o[1], 0, o[2]);
        trim(b, side, o[0], o[1], false);
      }
    }
  }
  // the cross lobby's bow wall (steel, painted) and the end of the port wall at the stair's well
  b.quad('steel', '-x', END, H / 2, -0.075, HZ * 2 + 0.15, H, { uv: 1 });
  b.box('wainscot', END - 0.02, 0, -HZ - 0.15, END, DADO, HZ, { uv: [0.6, 1.0], skip: 'px py ny' });
  b.box('paint', L - 0.08, 0, -HZ - 0.15, L, H, -HZ, { uv: 0.4, tint: 0x6a5a48 });

  // ---- the staircase doors at the aft end: the way they came in, the grand staircase's last light beyond
  b.quad('wall', '+x', 0, 1.6, -0.95, 0.7, 1.6, { uv: [0.9, 1.34] });
  b.quad('wall', '+x', 0, 1.6, 0.95, 0.7, 1.6, { uv: [0.9, 1.34] });
  b.quad('wainscot', '+x', 0, DADO / 2, -0.95, 0.7, DADO, { uv: [0.6, 1.0] });
  b.quad('wainscot', '+x', 0, DADO / 2, 0.95, 0.7, DADO, { uv: [0.6, 1.0] });
  b.quad('wall', '+x', 0, (2.1 + H) / 2, 0, 1.2, H - 2.1, { uv: [0.9, 1.34] });
  b.box('wood', -0.02, 0, -0.68, 0.06, 2.16, -0.6, { uv: 0.5, tint: 0x6a3420 });
  b.box('wood', -0.02, 0, 0.6, 0.06, 2.16, 0.68, { uv: 0.5, tint: 0x6a3420 });
  b.box('wood', -0.02, 2.08, -0.68, 0.06, 2.16, 0.68, { uv: 0.5, tint: 0x6a3420 });
  // the leaves stand open, back against the hall beyond; through the doorway: dark, a glow of gold
  b.box('paint', -0.9, 0, -0.7, -0.88, 2.1, 0.7, { uv: 0.5, tint: 0x1a120c });
  b.quad('glow', '+x', -0.86, 1.25, 0, 1.3, 1.5, { rect: datlasRect('spill'), tint: 0x3a2a14 });
  b.quad('lino', '+y', -0.45, 0, 0, 0.9, 1.36, { uv: 0.6 });
  for (const s of [-1, 1]) {
    b.box('wood', -0.62, 0.02, s * 0.62, -0.02, 2.06, s * 0.66, { uv: 0.5, tint: 0x5a2a16 });
    b.box('glass', -0.56, 0.9, s * 0.615, -0.08, 1.95, s * 0.665, { uv: 1 });
  }

  // ---- the deck head: boards, transverse beams, two pipes and a cable tray along the starboard side
  const holes = [
    [WELL.x0, WELL.x1, WELL.z0, WELL.z1],
    [COLLAPSE.x0 + 0.25, COLLAPSE.x1 - 0.25, -HZ, HZ],
  ];
  const ceilStrip = (x0, x1, z0, z1) => {
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
    b.quad('ceiling', '-y', (x0 + x1) / 2, H, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 1, seg: [Math.max(1, Math.round((x1 - x0) / 0.8)), 2] });
  };
  ceilStrip(0, WELL.x0, -HZ, HZ);
  ceilStrip(WELL.x0, WELL.x1, -HZ, WELL.z0);
  ceilStrip(WELL.x0, WELL.x1, WELL.z1, HZ);
  ceilStrip(WELL.x1, holes[1][0], -HZ, HZ);
  ceilStrip(holes[1][1], END, -HZ, HZ);
  for (let x = 1.2; x < END - 0.2; x += 2.4) {
    if (x > WELL.x0 - 0.2 && x < WELL.x1 + 0.2) continue;
    if (x > COLLAPSE.x0 - 0.1 && x < COLLAPSE.x1 + 0.1) continue;
    if (BULKHEADS.some((bx) => Math.abs(x - bx) < 0.3)) continue;
    b.box('paint', x - 0.05, H - 0.09, -HZ, x + 0.05, H, HZ, { uv: 0.5, tint: 0xe8e2d2, skip: 'py' });
  }
  for (const [x0, x1] of [
    [0, COLLAPSE.x0 + 0.1],
    [COLLAPSE.x1 - 0.1, END],
  ]) {
    b.cyl('paint', 0.05, [x0, H - 0.17, HZ - 0.12], [x1, H - 0.17, HZ - 0.12], { seg: 10, tint: 0xd0c8b4, segL: 8 });
    b.cyl('paint', 0.032, [x0, H - 0.1, HZ - 0.27], [x1, H - 0.1, HZ - 0.27], { seg: 8, tint: 0xa84a2a, segL: 8 });
    b.box('paint', x0, H - 0.05, -HZ + 0.12, x1, H - 0.02, -HZ + 0.42, { uv: 0.5, tint: 0x6a6a62, skip: 'py' });
  }
  // pipe hangers
  for (let x = 0.6; x < END; x += 1.5) {
    if (x > COLLAPSE.x0 - 0.1 && x < COLLAPSE.x1 + 0.1) continue;
    b.box('paint', x - 0.015, H - 0.24, HZ - 0.34, x + 0.015, H, HZ - 0.04, { uv: 0.2, tint: 0x4a4a44 });
  }
  // the lay-light well: a panelled recess up to the frosted light (the glass itself is a glow quad)
  {
    const { x0, x1, z0, z1, top } = WELL;
    // a moulded frame round the opening (four bars, not a slab: the opening stays open)
    for (const [a, c, d, e] of [
      [x0 - 0.07, x1 + 0.07, z0 - 0.07, z0],
      [x0 - 0.07, x1 + 0.07, z1, z1 + 0.07],
      [x0 - 0.07, x0, z0, z1],
      [x1, x1 + 0.07, z0, z1],
    ]) b.box('paint', a, H - 0.05, d, c, H, e, { uv: 0.4, tint: 0xd8c8a0, skip: 'py' });
    // the well's walls through the deck's thickness (above the deck, up to the glass and beyond, they are the inside of
    // the coaming on the deck above: Upper.js)
    const dk = 0.2;
    void top;
    b.quad('paint', '-x', x1, H + dk / 2, 0, z1 - z0, dk, { uv: 0.5, tint: 0x5a564c });
    b.quad('paint', '+x', x0, H + dk / 2, 0, z1 - z0, dk, { uv: 0.5, tint: 0x5a564c });
    b.quad('paint', '-z', (x0 + x1) / 2, H + dk / 2, z1, x1 - x0, dk, { uv: 0.5, tint: 0x5a564c });
    b.quad('paint', '+z', (x0 + x1) / 2, H + dk / 2, z0, x1 - x0, dk, { uv: 0.5, tint: 0x5a564c });
    // (the glass, its frame and glazing bars: Laylight.js)
  }

  // ---- low things: a length of pipe torn from its hangers, hanging across the second compartment (LOW_THINGS)
  for (const lt of LOW_THINGS) {
    const r = 0.05;
    const yS = lt.y + r + 0.03; // a little higher at the starboard end, where it is still caught
    const yP = lt.y + r;
    b.cyl('paint', r, [lt.x - 0.08, yS, lt.z1 - 0.02], [lt.x + 0.08, yP, lt.z0 + 0.02], { seg: 10, tint: 0x8a8272, segL: 6 });
    // flanged ends and the two hangers it hangs on, bent down out of the deck head
    for (const [z, y, dx] of [
      [lt.z1 - 0.06, yS, -0.075],
      [lt.z0 + 0.06, yP, 0.075],
    ]) b.geo('paint', new THREE.CylinderGeometry(r + 0.025, r + 0.025, 0.03, 10).rotateX(Math.PI / 2), { at: [lt.x + dx, y, z], tint: 0x6a6458 });
    for (const [z, y, dx] of [
      [0.75, yS - 0.01, -0.04],
      [-0.6, yP + 0.005, 0.035],
    ]) {
      b.box('paint', lt.x + dx - 0.012, y + r, z - 0.015, lt.x + dx + 0.012, H, z + 0.015, { uv: 0.2, tint: 0x4a4a44 });
      b.geo('paint', new THREE.TorusGeometry(r + 0.012, 0.01, 4, 10, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI), { at: [lt.x + dx, y + 0.005, z], tint: 0x4a4a44 });
    }
    // rust and a dribble of water off its low end
    b.cyl('glass', 0.004, [lt.x + 0.08, yP - r, lt.z0 + 0.3], [lt.x + 0.08, yP - r - 0.18, lt.z0 + 0.3], { seg: 4 });
  }

  // ---- the bulkheads
  for (const x of BULKHEADS) bulkhead(b, x);

  // ---- cabin doors, shut
  CABIN_DOORS.forEach((d, i) => cabinDoor(b, d, i));

  // ---- lamp fittings: a brass ring from a short stem (the bowls themselves are Lamps.js)
  for (const bw of BOWLS) {
    b.cyl('brass', 0.012, [bw.x, H, 0], [bw.x, H - 0.1, 0], { seg: 6, tint: 0xc8a050 });
    b.geo('brass', new THREE.TorusGeometry(0.17, 0.013, 6, 20).rotateX(Math.PI / 2), { at: [bw.x, H - 0.1, 0], tint: 0xd0a850 });
    b.geo('brass', new THREE.CylinderGeometry(0.05, 0.07, 0.03, 12), { at: [bw.x, H - 0.015, 0], tint: 0xc8a050 });
  }
  // emergency lamp fittings: a cast box on the wall, a cage over the lens (lens: Lamps.js)
  for (const e of EMERGENCY) {
    if (e.side === 0) {
      b.box('paint', e.x - 0.08, e.y - 0.1, e.z - 0.11, e.x, e.y + 0.1, e.z + 0.11, { uv: 0.3, tint: 0x3a4438 });
      for (const dy of [-0.05, 0, 0.05]) b.box('paint', e.x - 0.13, e.y + dy - 0.006, e.z - 0.09, e.x - 0.08, e.y + dy + 0.006, e.z + 0.09, { uv: 0.2, tint: 0x2a3028 });
      continue;
    }
    const s = e.side;
    const zw = e.z;
    b.box('paint', e.x - 0.11, e.y - 0.1, zw - s * 0.08, e.x + 0.11, e.y + 0.1, zw, { uv: 0.3, tint: 0x3a4438 });
    for (const dx of [-0.05, 0, 0.05]) b.box('paint', e.x + dx - 0.006, e.y - 0.09, zw - s * 0.13, e.x + dx + 0.006, e.y + 0.09, zw - s * 0.08, { uv: 0.2, tint: 0x2a3028 });
  }

  // ---- the WIRELESS sign (port wall, arrow to the bow), the A DECK plate, a framed print, the boat-station notice
  b.box('wood', SIGN.x - 0.34, SIGN.y - 0.115, SIGN.z, SIGN.x + 0.34, SIGN.y + 0.115, SIGN.z + 0.018, { uv: 0.3, tint: 0x4a2414, skip: 'nz' });
  b.quad('atlas', '+z', SIGN.x, SIGN.y, SIGN.z + 0.02, 0.64, 0.2, { rect: datlasRect('wsign') });
  b.quad('atlas', '-z', 0.75, 1.6, HZ - 0.008, 0.28, 0.07, { rect: datlasRect('deckplate') });
  b.quad('atlas', '-z', 3.4, 1.55, HZ - 0.01, 0.42, 0.52, { rect: datlasRect('poster') });
  b.box('wood', 3.17, 1.27, HZ - 0.008, 3.63, 1.83, HZ, { uv: 0.3, tint: 0x6a4a1a, skip: 'pz' });
  b.quad('atlas', '+z', 0.4, 1.45, -HZ + 0.01, 0.3, 0.38, { rect: datlasRect('rules') });

  // ---- the fuse cabinet's carcass on the port wall (its door, switches and labels: FuseBoard.js)
  {
    const { x, y, z, w, h, d } = FUSE;
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    const y0 = y - h / 2;
    const y1 = y + h / 2;
    const tint = 0x4a5a4e;
    b.box('paint', x0, y0, z, x1, y0 + 0.03, z + d, { uv: 0.4, tint });
    b.box('paint', x0, y1 - 0.03, z, x1, y1, z + d, { uv: 0.4, tint });
    b.box('paint', x0, y0, z, x0 + 0.03, y1, z + d, { uv: 0.4, tint });
    b.box('paint', x1 - 0.03, y0, z, x1, y1, z + d, { uv: 0.4, tint });
    b.quad('paint', '+z', x, y, z + 0.01, w - 0.06, h - 0.06, { uv: 0.4, tint: 0x2a302c });
    // the conduit up to the deck head
    b.cyl('paint', 0.03, [x - 0.3, y1, z + 0.06], [x - 0.3, H, z + 0.06], { seg: 8, tint: 0x5a5a52 });
    b.cyl('paint', 0.03, [x + 0.3, y1, z + 0.06], [x + 0.3, H, z + 0.06], { seg: 8, tint: 0x5a5a52 });
    b.quad('atlas', '+z', x + 0.42, y1 - 0.06, z + 0.012, 0.11, 0.08, { rect: datlasRect('cardB') });
  }

  // ---- the cable's junction box in the deck head (the cable: Cable.js)
  b.box('paint', CABLE.x - 0.16, H - 0.07, CABLE.z - 0.12, CABLE.x + 0.16, H, CABLE.z + 0.12, { uv: 0.3, tint: 0x5a5a50, skip: 'py' });
  // torn deck-head boards round it, a black hole where the cable came out
  b.quad('paint', '-y', CABLE.x, H - 0.072, CABLE.z, 0.12, 0.1, { uv: 0.3, tint: 0x080808 });

  // a few scattered things on the dry floor: a dropped glove, a broken glass, a shoe (left in a hurry)
  b.box('cloth', 2.6, 0, 0.7, 2.86, 0.012, 0.82, { uv: 0.3, tint: 0x2a2a30, skip: 'ny' });
  b.geo('wood', new THREE.BoxGeometry(0.27, 0.09, 0.1), { at: [4.2, 0.045, 0.85], rot: [0, 0.6, 0], tint: 0x2a1a12 });
  b.geo('glass', new THREE.CylinderGeometry(0.035, 0.03, 0.1, 10, 1, true), { at: [1.9, 0.035, -0.85], rot: [Math.PI / 2, 0, 0.4] });
  void rng;
  void STAIR;
}
