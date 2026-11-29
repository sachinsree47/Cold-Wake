// The static room of the Part 6 set: the linoleum floor, the painted steel panelling (sage green below the chair rail,
// cream above), the painted deck head with two beams and the skylight's opening (its trunk and ladder are
// Skylight.js), the cable conduits and a dead bulkhead fitting, the door's
// steel casing in the aft wall, and the short dark passage beyond it. Everything is appended to GeoBatches in
// room-local metres (see WirelessRoom.js).
//
//   buildShell(b, o)     b: the static batch; o.outside: a second batch for the passage beyond the door
//   bakeShell(b)         baked occlusion into the vertex colours (corners, the floor under the furniture)

import { HX, HZ, H, WT, PORT, STBD, AFT, BOW, DOOR, OUTSIDE, DESK, TX, BATT, CUPBOARD, LOCKER, SKY } from '../layout.js';

const RAIL = 0.96; // the chair-rail line painted in the panelling texture
const LOWER = 0x8a9a84; // sage green below it
const UPPER = 0xe4e0cc; // cream above

/** Wall faces: the plane, the facing of the quad, and which world axis runs along the wall. */
const WALLS = {
  port: { facing: '+z', axis: 'x', plane: PORT, n: 1 },
  stbd: { facing: '-z', axis: 'x', plane: STBD, n: -1 },
  aft: { facing: '+x', axis: 'z', plane: AFT, n: 1 },
  bow: { facing: '-x', axis: 'z', plane: BOW, n: -1 },
};

/** Flat strip on a wall face from a0..a1 along it and y0..y1, pushed `lift` into the room. */
export function wallRect(b, wall, a0, a1, y0, y1, key, o = {}) {
  if (a1 - a0 < 0.002 || y1 - y0 < 0.002) return;
  const Wl = WALLS[wall];
  const a = (a0 + a1) / 2;
  const p = Wl.plane + Wl.n * (o.lift || 0);
  const cx = Wl.axis === 'x' ? a : p;
  const cz = Wl.axis === 'x' ? p : a;
  const { lift, ...rest } = o;
  b.quad(key, Wl.facing, cx, (y0 + y1) / 2, cz, a1 - a0, y1 - y0, {
    seg: [Math.max(1, Math.ceil((a1 - a0) / 0.3)), Math.max(1, Math.ceil((y1 - y0) / 0.3))],
    ...rest,
  });
}

/** A box standing proud of a wall face: a0..a1 along it, y0..y1, d0..d1 out from the face. */
export function wallBox(b, wall, a0, a1, y0, y1, d0, d1, key, o = {}) {
  const Wl = WALLS[wall];
  const p0 = Wl.plane + Wl.n * d0;
  const p1 = Wl.plane + Wl.n * d1;
  if (Wl.axis === 'x') b.box(key, a0, y0, Math.min(p0, p1), a1, y1, Math.max(p0, p1), o);
  else b.box(key, Math.min(p0, p1), y0, a0, Math.max(p0, p1), y1, a1, o);
}

/** Panelling of one wall span: lower and upper paint, a skirting, a wooden chair rail. */
function panel(b, wall, a0, a1, y1 = H) {
  const uv = { uv: [0.9, H] };
  wallRect(b, wall, a0, a1, 0, Math.min(RAIL, y1), 'wall', { ...uv, tint: LOWER });
  if (y1 > RAIL) wallRect(b, wall, a0, a1, RAIL, y1, 'wall', { ...uv, tint: UPPER });
  wallBox(b, wall, a0, a1, 0, 0.1, 0, 0.018, 'paint', { uv: 0.4, tint: 0x24261f, skip: 'ny' });
  wallBox(b, wall, a0, a1, RAIL - 0.02, RAIL + 0.025, 0, 0.022, 'wood', { uv: 0.5, tint: 0xb08868 });
}

export function buildShell(b, o = {}) {
  // ---- floor: linoleum, a darker border
  b.quad('lino', '+y', 0, 0, 0, HX * 2, HZ * 2, { uv: 0.6, seg: [Math.ceil((HX * 2) / 0.25), Math.ceil((HZ * 2) / 0.25)] });
  // the threshold plate in the doorway
  b.box('metal', AFT - WT, 0, DOOR.z0, AFT + 0.02, 0.008, DOOR.z1, { uv: 0.3, tint: 0x8a8a84, skip: 'ny' });

  // ---- walls
  panel(b, 'bow', PORT, STBD);
  panel(b, 'port', AFT, BOW);
  panel(b, 'stbd', AFT, BOW);
  panel(b, 'aft', PORT, DOOR.z0 - 0.07);
  panel(b, 'aft', DOOR.z1 + 0.07, STBD);
  wallRect(b, 'aft', DOOR.z0 - 0.07, DOOR.z1 + 0.07, DOOR.h + 0.07, H, 'wall', { uv: [0.9, H], tint: UPPER });
  // the door's steel casing and the reveals through the wall's thickness
  const cas = { uv: 0.4, tint: 0x6a7266 };
  b.box('paint', AFT, 0, DOOR.z0 - 0.07, AFT + 0.025, DOOR.h + 0.07, DOOR.z0, { ...cas, skip: 'ny' });
  b.box('paint', AFT, 0, DOOR.z1, AFT + 0.025, DOOR.h + 0.07, DOOR.z1 + 0.07, { ...cas, skip: 'ny' });
  b.box('paint', AFT, DOOR.h, DOOR.z0 - 0.07, AFT + 0.025, DOOR.h + 0.07, DOOR.z1 + 0.07, cas);
  b.quad('paint', '+z', AFT - WT / 2, DOOR.h / 2, DOOR.z0, WT, DOOR.h, { tint: 0x5a6258 });
  b.quad('paint', '-z', AFT - WT / 2, DOOR.h / 2, DOOR.z1, WT, DOOR.h, { tint: 0x5a6258 });
  b.quad('paint', '-y', AFT - WT / 2, DOOR.h, DOOR.z, WT, DOOR.w, { tint: 0x5a6258 });

  // ---- the deck head: painted steel round the skylight's opening, two beams athwartships (the after one cut and
  //      trimmed where the opening is), a cornice angle
  {
    const ceil = (x0, x1, z0, z1) => {
      if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
      b.quad('ceiling', '-y', (x0 + x1) / 2, H, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 0.8, tint: 0xd8d4c2, seg: [Math.ceil((x1 - x0) / 0.3), Math.ceil((z1 - z0) / 0.3)] });
    };
    const S = SKY;
    ceil(AFT, S.x0, PORT, STBD);
    ceil(S.x1, BOW, PORT, STBD);
    ceil(S.x0, S.x1, PORT, S.z0);
    ceil(S.x0, S.x1, S.z1, STBD);
  }
  for (const x of [-1.15, 0.3]) {
    const spans = x > SKY.x0 - 0.1 && x < SKY.x1 + 0.1 ? [[PORT, SKY.z0 - 0.02], [SKY.z1 + 0.02, STBD]] : [[PORT, STBD]];
    for (const [z0, z1] of spans) {
      const sz = Math.max(1, Math.round((z1 - z0) / 0.55));
      b.box('ceiling', x - 0.05, H - 0.14, z0, x + 0.05, H, z1, { uv: 0.6, tint: 0xd0ccba, skip: 'py', sz });
      b.box('ceiling', x - 0.09, H - 0.15, z0, x + 0.09, H - 0.135, z1, { uv: 0.6, tint: 0xc8c4b2, sz });
    }
  }
  for (const wall of ['bow', 'port', 'stbd', 'aft']) {
    const span = wall === 'bow' || wall === 'aft' ? [PORT, STBD] : [AFT, BOW];
    wallBox(b, wall, span[0], span[1], H - 0.06, H, 0, 0.05, 'paint', { uv: 0.5, tint: 0xd0ccba, skip: 'py' });
  }
  // conduits: from the switchboard up the port wall, along the deck head to the transmitter's top
  const cy = H - 0.05;
  for (const [dz, r] of [[0, 0.02], [0.06, 0.015]]) { // prettier-ignore
    const x = -0.24 + dz; // forward of the skylight's trunk
    b.cyl('paint', r, [x, BATT.board.y1, PORT + 0.04], [x, cy - dz * 0.5, PORT + 0.04], { seg: 6, tint: 0x8a8e84 });
    b.cyl('paint', r, [x, cy - dz * 0.5, PORT + 0.04], [x, cy - dz * 0.5, STBD - 0.3], { seg: 6, segL: 8, tint: 0x8a8e84 });
    b.cyl('paint', r, [x, cy - dz * 0.5, STBD - 0.3], [x + 0.25, cy - dz * 0.5, STBD - 0.18], { seg: 6, tint: 0x8a8e84 });
    b.cyl('paint', r, [x + 0.25, cy - dz * 0.5, STBD - 0.18], [x + 0.25, TX.h, STBD - 0.18], { seg: 6, tint: 0x8a8e84 });
    // saddle clips
    for (let z = PORT + 0.4; z < STBD - 0.4; z += 0.7) b.box('metal', x - r - 0.006, cy - dz * 0.5 - r, z - 0.012, x + r + 0.006, H, z + 0.012, { uv: 0.2, tint: 0x8a8a80 });
  }
  // the dead bulkhead fitting: brass ring, a frosted dome, a cage
  {
    const [x, z] = [0.0, -0.62];
    b.cyl('metal', 0.11, [x, H - 0.035, z], [x, H, z], { seg: 14, tint: 0xb89048 });
    b.lathe('porcelain', [[0.085, 0], [0.084, -0.03], [0.07, -0.07], [0.04, -0.095], [0.001, -0.1]], { at: [x, H - 0.035, z], seg: 14, tint: 0xd8d4c8 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      b.cyl('metal', 0.005, [x + Math.cos(a) * 0.1, H - 0.035, z + Math.sin(a) * 0.1], [x + Math.cos(a) * 0.03, H - 0.14, z + Math.sin(a) * 0.03], { seg: 4, tint: 0xa08040 });
    }
  }

  // ---- the passage beyond the door (its own batch, so the level can hide it)
  const ob = o.outside;
  if (ob) {
    const { x0, x1, z0, z1 } = OUTSIDE;
    ob.quad('lino', '+y', (x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 0.6, seg: [3, 4], tint: 0x6a6a6a });
    ob.quad('paint', '-y', (x0 + x1) / 2, H, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 0.8, tint: 0x5a5850 });
    ob.quad('wall', '+z', (x0 + x1) / 2, H / 2, z0, x1 - x0, H, { uv: [0.9, H], tint: 0x6a7064, seg: [3, 6] });
    ob.quad('wall', '-z', (x0 + x1) / 2, H / 2, z1, x1 - x0, H, { uv: [0.9, H], tint: 0x6a7064, seg: [3, 6] });
    ob.quad('wall', '+x', x0, H / 2, (z0 + z1) / 2, z1 - z0, H, { uv: [0.9, H], tint: 0x4a5048, seg: [4, 6] });
    // the passage face of the aft wall round the door
    ob.quad('wall', '-x', x1, H / 2, (z0 + DOOR.z0) / 2, DOOR.z0 - z0, H, { uv: [0.9, H], tint: 0x6a7064, seg: [1, 6] });
    ob.quad('wall', '-x', x1, H / 2, (DOOR.z1 + z1) / 2, z1 - DOOR.z1, H, { uv: [0.9, H], tint: 0x6a7064, seg: [2, 6] });
    ob.quad('wall', '-x', x1, (DOOR.h + H) / 2, DOOR.z, DOOR.w, H - DOOR.h, { uv: [0.9, H], tint: 0x6a7064 });
    ob.box('paint', x0, 0, z0, x1, 0.1, z0 + 0.018, { uv: 0.4, tint: 0x24261f, skip: 'ny' });
    ob.box('paint', x0, 0, z1 - 0.018, x1, 0.1, z1, { uv: 0.4, tint: 0x24261f, skip: 'ny' });
    // the passage is smoky and dark toward its end
    ob.shade((x) => 0.35 + 0.65 * Math.min(1, Math.max(0, (x - x0) / (x1 - x0))));
  }
}

/** Distance from (x, z) to an axis-aligned rectangle (0 inside). */
function rectDist(x, z, x0, z0, x1, z1) {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}

/** Baked occlusion: the floor darker along the walls and under the furniture, the walls darker low and in corners. */
export function bakeShell(b) {
  const foot = [
    [DESK.x0, DESK.z0, BOW, DESK.z1, 0.5],
    [TX.x0, TX.z0, TX.x1, STBD, 0.42],
    [BATT.x0, PORT, BATT.x1, BATT.z1, 0.45],
    [AFT, CUPBOARD.z0, CUPBOARD.x1, CUPBOARD.z1, 0.5],
    [LOCKER.x0, LOCKER.z0, BOW, STBD, 0.45],
  ];
  b.shade(
    (x, y, z) => {
      const dWall = Math.min(HX - Math.abs(x), HZ - Math.abs(z));
      if (y < 0.002) {
        let k = 1 - 0.38 * Math.exp(-Math.max(0, dWall) / 0.22);
        for (const [x0, z0, x1, z1, s] of foot) k *= 1 - (1 - s) * Math.exp(-rectDist(x, z, x0, z0, x1, z1) / 0.12);
        // a little pooling of grime toward the low (bow, starboard) corner
        k *= 0.92 + 0.08 * (1 - Math.min(1, Math.hypot(x - HX, z - HZ) / 4));
        return Math.max(0.25, k);
      }
      if (y > H - 0.002) return 0.75 + 0.25 * (1 - Math.exp(-Math.max(0, dWall) / 0.35));
      // walls: darker at the foot, darker into the corners, darker just under the deck head
      const corner = Math.min(HX - Math.abs(x), 99) < 0.05 ? HZ - Math.abs(z) : HX - Math.abs(x);
      let k = 0.72 + 0.28 * Math.min(1, y / 0.55);
      k *= 1 - 0.3 * Math.exp(-Math.max(0, corner) / 0.25);
      k *= 1 - 0.22 * Math.exp(-(H - y) / 0.18);
      return k;
    },
    ['wall', 'lino'],
  );
}
