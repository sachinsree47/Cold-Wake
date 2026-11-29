// Derived numbers for the Part 5 set, "The Drowned Deck" (DROWNED in config.js). Pure data and maths: safe in Node.
//
// PASSAGE-LOCAL frame: origin on the floor at the middle of the aft end (the staircase doors), +X bow, +Y up, +Z
// starboard. Floor y = 0, deck head y = H (2.4); the deck above stands on a 0.2 m deck, its floor at RISE (2.6).
//
// Plan (x along the passage):
//   0 ............ 12 ............ 19 ............ 26 ............ 34 .. 35.2
//   aft doors      bulkhead 1      bulkhead 2      bulkhead 3      passage end / cross lobby / bow wall
//   fuse board 3.4 (port), cable 8.5, the wardrobe (the boat) found at 10.4, the low pipe 17, shop 20.2..24.6 (port),
//   lay-light well 23.8..25.2 (overhead) with the lobby of the deck above round it (UPPER, 22.4..27.6, the WIRELESS
//   door in its forward wall), galley 26.8..33.2 (starboard, doors 27.6 and 32.4), collapse 29.6,
//   the stair in its own well to PORT of the passage's last compartment (STAIR.z0..z1, outside the port wall), foot at
//   x 34 (reached from the cross lobby at the passage's bow end), rising AFT to the deck above at x 30.4, where the
//   upper landing runs aft to the WIRELESS door at x 28.
// Why the stair is outside the port wall (DROWNED.stairs gives only x0, x1, rise and a half width): the passage is 2.6
// wide and the galley's second door opens into its starboard side; a stair in the passage would fill it. In its own
// well the stair, the landing and the deck above never stand over the passage, so the 2D colliders (full height, the
// way every set with height does them) cannot catch a walker on the wrong deck.

import { DROWNED } from '../../config.js';

const D = DROWNED;
export const DEG = Math.PI / 180;
export const L = D.length; // 34
export const HZ = D.halfZ; // 1.3: the inner faces of the side walls
export const H = D.height; // 2.4
export const WT = D.wall; // 0.15
export const DECK = 0.2; // deck thickness: the floor of the deck above
export const RISE = H + DECK; // 2.6 (= DROWNED.stairs.rise)
export const TRIM = D.trimDeg * DEG;
export const LIST = D.listDeg * DEG;
export const TAN = Math.tan(TRIM); // the sea's climb per metre toward the bow, in the passage frame
export const TAN_LIST = Math.tan(LIST); // and across it, toward starboard (only the picture uses it)
export const END = L + 1.2; // the bow wall of the cross lobby at the passage's end (35.2)

/** Height of the sea over the floor at x for a waterline `line` (may be negative: dry). */
export const seaAt = (x, line) => (x - line) * TAN;

export const BULKHEADS = D.bulkheads.slice(); // [12, 19, 26]
export const BH = { half: 0.05, flange: 0.06 }; // plate half thickness, the frame round the doorway stands proud by flange
export const DOOR = { halfZ: D.door.halfZ, sill: D.door.sill, top: D.door.top };

export const WELL = { x0: D.well.x0, x1: D.well.x1, z0: -D.well.halfZ, z1: D.well.halfZ, top: H + D.well.depth, lip: H };

// The shop on the port side of the third compartment: front wall = the passage's port wall
export const SHOP = {
  x0: D.shop.x0,
  x1: D.shop.x1,
  z0: -HZ - WT - D.shop.depth, // its back wall's inner face (-4.05)
  z1: -HZ - WT, // the inside face of its front wall (-1.45)
  win: { x0: D.shop.x0 + 0.4, x1: D.shop.x0 + 3.2, y0: 0.95, y1: 2.05 }, // the plate window (glass gone)
  door: { x0: D.shop.x1 - 0.9, x1: D.shop.x1 - 0.2, top: 2.0 }, // its glazed door, shut
};

// The galley on the starboard side of the last compartment
const G = D.galley;
export const GALLEY = {
  x0: G.x0,
  x1: G.x1,
  z0: HZ + WT, // inner face of the wall it shares with the passage (1.45)
  z1: HZ + WT + G.depth, // inner face of its outer wall (4.85 - wall) -> 4.85
  doorIn: { x0: G.doorIn.x - G.doorIn.halfW, x1: G.doorIn.x + G.doorIn.halfW },
  doorOut: { x0: G.doorOut.x - G.doorOut.halfW, x1: G.doorOut.x + G.doorOut.halfW },
  doorTop: 1.95,
  hood: { x0: G.hood.x0, x1: G.hood.x1, z0: G.hood.z0, z1: G.hood.z1, top: H + G.hood.depth, lip: 2.15 },
  range: { x0: G.hood.x0 + 0.1, x1: G.hood.x1 - 0.1, z0: G.hood.z0 + 0.25, z1: G.hood.z1 - 0.25, h: 0.88 },
};

export const COLLAPSE = { x0: D.collapse.x - 0.65, x1: D.collapse.x + 0.65 };

// The wardrobe that is the boat (Boat.js): outside dimensions lying on its back, open side up
const BT = D.boat;
export const BOAT = {
  len: BT.length, // 1.9
  wid: BT.width, // 0.86 with the folded door
  carcass: BT.width - 0.04, // 0.82: the box itself (its cornice and the folded door, flat outside its port side, make
  // up the rest)
  hgt: BT.height, // 0.55
  wall: BT.wall, // 0.025
  found: { ...BT.found },
  freeEmpty: BT.freeboard.empty,
  freeLoaded: BT.freeboard.loaded,
};

// The deck above round the lay-light well (Upper.js, Laylight.js)
export const UPPER = { x0: D.upper.x0, x1: D.upper.x1, z0: -D.upper.halfZ, z1: D.upper.halfZ, floor: RISE, ceil: RISE + H, coaming: D.upper.coaming };
// The lay-light: the well's top is its glass; on the deck above it is a raised box (coaming) with a rail round three
// sides (open on the forward side)
export const LAYLIGHT = { x0: D.well.x0, x1: D.well.x1, z0: -D.well.halfZ, z1: D.well.halfZ, glass: H + D.well.depth, coaming: D.upper.coaming, lip: H + D.well.depth + 0.02, cw: 0.08, rail: 0.16, railH: 0.62 };

// The stair and its well (to port of the passage), the deck above
const S = D.stairs;
export const STAIR = {
  foot: S.x0, // 34: the first riser
  top: S.x1, // 30.4: the last riser, onto the landing
  rise: S.rise, // 2.6
  n: 13, // risers
  r: S.rise / 13, // 0.2
  g: (S.x0 - S.x1) / 12, // 0.3: 12 treads between the first riser and the last
  z1: -HZ - WT, // -1.45: the inner face of the wall it shares with the passage
  z0: -HZ - WT - S.halfZ * 2, // -2.65
  landX0: S.x1 - S.landing, // 28.0: the aft end of the upper landing, the WIRELESS door
  x1: END, // the well's bow wall
  ceil: RISE + H, // 5.0: the deck head of the deck above
};
STAIR.zc = (STAIR.z0 + STAIR.z1) / 2;
// The WIRELESS door: in the forward wall of the lobby on the deck above (moved there from the landing in WP30); it
// opens forward, into the room
export const WIRELESS_DOOR = { x: UPPER.x1, z: 0, w: 0.8, h: 2.0 };

/** Top of tread k (1..12) and its x span. */
export function tread(k) {
  return { y: k * STAIR.r, x0: STAIR.foot - k * STAIR.g, x1: STAIR.foot - (k - 1) * STAIR.g };
}

/** The stepped surface of the stair at x (0 at the foot, RISE on the landing). */
export function stairStepAt(x) {
  if (x >= STAIR.foot) return 0;
  if (x <= STAIR.top) return RISE;
  return Math.ceil((STAIR.foot - x) / STAIR.g - 1e-9) * STAIR.r;
}

/** A continuous line up the middle of the treads (as stairWalkAt in world/stair/profile.js): 0 half a tread before
 *  the first riser, each tread's top at its middle, RISE half a tread onto the landing. */
export function stairWalkAt(x) {
  const y = ((STAIR.foot + STAIR.g / 2 - x) / STAIR.g) * STAIR.r;
  return y < 0 ? 0 : y > RISE ? RISE : y;
}

/** Is (x, z) in the stair's well / on the upper landing (plan view)? */
export const inStairBand = (x, z) => z < STAIR.z1 + 0.075 && z > STAIR.z0 - 0.2 && x > STAIR.landX0 - 0.2 && x < END + 0.2;

// Lights. The passage's lamps in bowls under the deck head; those with a real PointLight are `lit`.
export const BOWLS = [1.6, 4.4, 7.2, 10.0, 14.6, 17.0, 21.2, 27.9, 32.6].map((x, i) => ({ x, lit: i < 3 }));
// Green emergency lamps, low on the wall: one in the first compartment, and in the second and third one on each side
// (under water: they glow up through it and light whatever stands in it from below). Each has a real light.
export const EMERGENCY = [
  { x: 6.6, y: 0.52, z: HZ, side: 1 },
  { x: 15.6, y: 0.52, z: -HZ, side: -1 },
  { x: 18.1, y: 0.52, z: HZ, side: 1 },
  { x: 21.0, y: 0.5, z: -HZ, side: -1 }, // under the shop's window
  { x: 22.2, y: 0.52, z: HZ, side: 1 },
];

// Things hanging low over the water to duck under: a length of pipe torn from its hangers across the second compartment
// (x: centre, z0..z1 its span across the passage, y: its underside)
export const LOW_THINGS = [{ x: 17.0, z0: -1.3, z1: 1.3, y: 1.9 }];

export const FUSE = { x: D.fuse.x, y: D.fuse.y, z: -HZ, w: 1.12, h: 0.8, d: 0.14 };
export const CABLE = { x: D.cable.x, z: D.cable.z, len: 1.86 };
export const SIGN = { x: 1.08, y: 1.62, z: -HZ };

// The cabin doors along the passage (shut): x centres and side (-1 port, +1 starboard), with their numbers
export const CABIN_DOORS = [
  { x: 5.6, side: 1, no: 'A 12' },
  { x: 9.0, side: -1, no: 'A 15' },
  { x: 10.4, side: 1, no: 'A 14' },
  { x: 14.0, side: 1, no: 'A 18' },
  { x: 17.6, side: -1, no: 'A 21' },
  { x: 17.2, side: 1, no: 'A 20' },
  { x: 2.2, side: 1, no: 'A 10' },
  { x: 25.35, side: -1, no: 'A 27' },
];
