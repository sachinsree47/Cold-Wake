// Derived layout of the Part 6 set, the wireless room (WIRELESS in config.js), computed once so that the geometry
// builders, the moving pieces and the colliders agree. Room-local frame: origin at the centre of the floor, +X bow,
// +Y up, +Z starboard. Port wall face at z = -halfZ, starboard face at z = +halfZ, aft face at x = -halfX, bow face
// at x = +halfX. The floor is flat at y = 0.

import { WIRELESS } from '../../config.js';

export const W = WIRELESS;
export const HX = W.halfX;
export const HZ = W.halfZ;
export const H = W.height;
export const WT = W.wall;
export const PORT = -HZ;
export const STBD = HZ;
export const AFT = -HX;
export const BOW = HX;

/** What is written in the room: the ship's call sign and the position ringed on the chart (and on the pad). */
export const TEXT = {
  callSign: 'GMRD',
  position: { lat: "42°03'N", lon: "49°58'W", latDeg: 42.05, lonDeg: -49.967 },
  time: '11:52',
};

/** The operating desk along the bow wall. */
export const DESK = {
  x0: BOW - W.desk.depth,
  x1: BOW,
  z0: W.desk.z0,
  z1: W.desk.z1,
  top: W.desk.top,
  thick: 0.04,
  pedW: 0.42, // the drawer pedestal at the port end
};

/**
 * The Morse key. Its knob (KEY.x, KEY.y, KEY.z) is the contract's spot; the lever pivots about Z behind it (toward the
 * bow), so turning the lever by +angle presses the knob down. Travel at the knob is exaggerated to 8 mm.
 */
export const KEY = (() => {
  const x = DESK.x0 + 0.2;
  const y = W.key.y;
  const z = W.key.z;
  const arm = 0.125; // pivot to knob
  return {
    x,
    y,
    z,
    arm,
    pivotX: x + arm,
    pivotY: Math.max(y + 0.024, DESK.top + 0.045),
    travel: 0.008,
    knobR: 0.017,
    knobH: 0.012,
    base: { x0: x + 0.032, x1: x + 0.19, z0: z - 0.045, z1: z + 0.045, h: 0.012 },
    contactX: x + arm - 0.05, // the contacts, under the lever between the knob and the pivot
  };
})();

/** The receiver on the desk, against the bow wall, in front of whoever sits at the key. */
export const RX = { x0: BOW - 0.33, x1: BOW - 0.01, z0: -0.9, z1: -0.1, y0: DESK.top, y1: DESK.top + 0.37 };
export const RX_FACE = RX.x0; // its front panel faces the room (-X)

/** The brass desk lamp at the port end of the desk. */
export const LAMP = { baseX: BOW - 0.2, baseZ: -1.16, shade: { x: BOW - 0.4, y: DESK.top + 0.47, z: -1.04 } };

/** The ship's clock, the chart and the call-sign plate on the bow wall over the desk. */
export const CLOCK = { x: BOW, y: W.clock.y, z: W.clock.z, r: 0.165 };
export const CHART = { x: BOW, y: W.chart.y, z: W.chart.z, w: 0.74, h: 0.54 };
export const CALL = { x: BOW, y: 1.52, z: W.clock.z, w: 0.26, h: 0.066 };

/**
 * The transmitter against the starboard wall. Lower body to the ledge for its whole length; a tall full-depth section
 * at the aft end (meters, knobs, the main switch); over the ledge span the upper body is set back so that the ledge
 * is clear to 1.65 m and more: its face carries the mesh window onto the valves, and the spark gap high above it.
 */
export const TX = (() => {
  const t = W.transmitter;
  const z0 = STBD - t.depth; // front face (1.2)
  const ledgeDepth = 0.3;
  const faceZ = z0 + ledgeDepth; // the set-back face over the ledge
  const tallX1 = 0.45; // the tall section runs x0 .. tallX1
  const win = { x0: 0.54, x1: 1.4, y0: t.ledge + 0.07, y1: 1.61 };
  const valveY0 = t.ledge + 0.075;
  const valves = [0.65, 0.87, 1.09, 1.31].map((x) => ({ x, z: faceZ + 0.1, y0: valveY0, y1: valveY0 + 0.37, r: 0.05 }));
  return {
    x0: t.x0,
    x1: t.x1,
    z0,
    z1: STBD,
    h: t.height,
    ledgeY: t.ledge,
    ledgeX0: 0.45,
    ledgeX1: 1.45,
    ledgeDepth,
    faceZ,
    tallX1,
    win,
    valves,
    // the spark gap: two brass balls on horizontal rods, under a glass cylinder, standing out from the set-back face
    gap: { x: 0.98, y: 1.8, z: faceZ - 0.072, ballR: 0.022, half: 0.034, coverR: 0.058, coverL: 0.27 },
    meters: [
      { x: -0.16, y: 1.66, r: 0.068, face: 'meterA' },
      { x: 0.07, y: 1.66, r: 0.068, face: 'meterV' },
      { x: 0.3, y: 1.66, r: 0.068, face: 'meterF' },
    ],
    terminal: { x: 1.42, y: t.height + 0.11, z: faceZ + 0.1 }, // the aerial terminal on its top
  };
})();

/** The accumulator rack on the port wall, its switchboard (voltmeter) above, the porthole above that. */
export const BATT = (() => {
  const b = W.batteries;
  return {
    x0: b.x0,
    x1: b.x1,
    z0: PORT,
    z1: PORT + b.depth,
    h: b.height,
    shelves: [0.06, 0.55, 1.04], // shelf tops
    board: { x0: -1.02, x1: -0.3, y0: b.height + 0.04, y1: b.height + 0.43 },
    volt: { x: -0.66, y: b.height + 0.235, r: 0.15 },
    port: { x: -0.66, y: 2.09, r: 0.105, rim: 0.15 },
  };
})();

/** The door in the aft wall (hinged on its starboard edge, swinging out into the passage). */
export const DOOR = (() => {
  const d = W.door;
  return { z: d.z, w: d.width, h: d.height, z0: d.z - d.width / 2, z1: d.z + d.width / 2, thick: 0.045, openDeg: 100 };
})();

/** The short passage beyond the door (dark; the level may hide it with setOutsideVisible(false)). */
export const OUTSIDE = { x0: AFT - WT - 1.05, x1: AFT - WT, z0: DOOR.z0 - 0.4, z1: DOOR.z1 + 0.75 };

/** Against the aft wall: the low cupboard to starboard of the door with the boxed emergency set on it; coat; extinguisher. */
export const CUPBOARD = { x0: AFT, x1: AFT + 0.34, z0: DOOR.z1 + 0.2, z1: DOOR.z1 + 0.8, h: 0.92 };
export const EMERGENCY = { x: AFT + 0.18, z: (CUPBOARD.z0 + CUPBOARD.z1) / 2, w: 0.44, d: 0.26, h: 0.24 };
export const COAT = { z: -0.62, y: 1.68 };
export const EXTINGUISHER = { z: -1.38, y: 0.5 };

/** The spare-parts locker in the pocket between the desk and the transmitter. */
export const LOCKER = { x0: TX.x1 + 0.06, x1: BOW, z0: DESK.z1 + 0.06, z1: STBD, h: 1.18 };

/** The swivel chair lying on its side in the after starboard corner (it went there in the lurch), clear of the walkways. */
export const CHAIR = { x: -1.2, z: 1.32, ry: 0.6 };

/** The aerial lead-in: a porcelain bushing through the ceiling, the cable down to the transmitter's top terminal. */
export const AERIAL = { bushing: { x: TX.terminal.x, y: H, z: 0.98 }, sag: 0.07 };

/** The roof's surface, room-local y (the deck head is WIRELESS.height, the roof 0.12 above it). */
export const ROOF_Y = H + 0.12;

/**
 * The skylight: an opening in the deck head (WIRELESS.skylight), a steel trunk up through the deck to a coaming that
 * stands `coam` above the roof. x0..x1, z0..z1: the clear opening.
 */
export const SKY = (() => {
  const s = W.skylight;
  const half = s.size / 2;
  return { x: s.x, z: s.z, size: s.size, half, x0: s.x - half, x1: s.x + half, z0: s.z - half, z1: s.z + half, coam: 0.32, plate: 0.012 };
})();

/**
 * The iron ladder under the skylight: two flat-bar stringers bolted to the forward side of the trunk, round rungs. A
 * climber stands aft of it (under the opening) facing the bow. x: the rungs' line; rungs at bottom, bottom + spacing,
 * .. top (the last ones inside the trunk); z: its middle; halfW: half the stringers' spacing.
 */
export const RUNGS = (() => {
  const x = SKY.x1 - 0.06;
  const bottom = 0.28;
  const spacing = 0.3;
  const n = Math.floor((ROOF_Y + SKY.coam - 0.08 - bottom) / spacing);
  return { x, z: SKY.z, halfW: 0.2, bottom, spacing, top: bottom + n * spacing, count: n + 1, stringerTop: ROOF_Y + SKY.coam };
})();

/**
 * The fallen hatch cover: a framed steel plate, a little bigger than the opening, lying across the starboard end of
 * the desk with its far (hinge) edge on the desk against the bow wall, propped on the operator's forearm.
 * pivot: the middle of its far edge (the line it is lifted about); restDeg / liftDeg: how far its near edge is raised
 * at rest (on the arm) and at lift 1 (chest height). The operator's trapped hand: HALE_HAND.
 */
export const HATCH = (() => {
  const S = SKY.size + 0.04;
  return { S, T: 0.012, pivot: { x: BOW - 0.04, y: DESK.top + 0.025, z: 0.36 }, restDeg: 14, liftDeg: 44 };
})();

/**
 * (WP35, 29 Nov 2026: the hatch is gone; this is what came down on Hale.) The aerial-tuning cabinet: a steel cabinet
 * of the transmitter's (dials, a coil, two valves behind a grille) that stood bolted to the PORT wall forward of the
 * accumulators (`wall`: x0..x1, its back on the wall, `h` high) and tore off its brackets in the lurch. It toppled to
 * starboard (the list) and rolled, and lies on its side, front to aft (-X), across the floor: its foot on the floor at
 * the port end, its top end raised on the operator's right shoulder where he lies face down under it.
 *   pivot     the line its foot rests on (the edge between its foot and its underside): room x0 (the front, -X side),
 *             y 0, z
 *   len, wid, dep   its height when it stood (now along +Z), its width (now up), its depth (now along +X)
 *   restDeg   how far its top end is raised at rest (its underside on his shoulder); liftDeg: raised as far as it goes
 */
export const CABINET = (() => {
  const len = 1.55;
  const wid = 0.62;
  const dep = 0.42;
  const pivot = { x0: 0.38, y: 0, z: -1.24 };
  // the right shoulder it rests on (where HALE lies, below): its top 0.245 m off the floor at z -0.2 (his chest up
  // off the floor on his left arm as far as the weight lets it)
  const restDeg = (Math.atan2(0.245, -0.2 - pivot.z) * 180) / Math.PI;
  return { len, wid, dep, pivot, restDeg, liftDeg: 24, wall: { x0: 0.32, x1: 0.94, h: len, z: PORT } };
})();

/**
 * Hale where he lies pinned (room-local): face down along X, his head aft (toward the door, so he is seen from it),
 * his shoulders under the cabinet, his legs toward the desk. group: where his figure's origin is (under his hips) and
 * the way it faces (his head's way, -X); handR: his right palm, flat on the floor under the cabinet's edge; handL: his
 * left palm, pushing at the floor in front of his shoulder; free: where he lies once the boy has dragged him clear.
 */
export const HALE_PINNED = { group: { x: 0.9, z: 0.0, ry: -Math.PI / 2 }, handR: { x: 0.5, y: 0.035, z: -0.72 }, handL: { x: 0.3, y: 0.03, z: 0.36 }, free: { x: 0.3, z: -0.02 } };
/** (kept for the old contract: haleSpot) his trapped right hand. */
export const HALE_HAND = { x: HALE_PINNED.handR.x, y: HALE_PINNED.handR.y, z: HALE_PINNED.handR.z };
