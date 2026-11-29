// Layout of the Part 7 set (the boat deck), derived from BOATDECK in config.js. DECK-LOCAL metres: origin on the
// planking, +X = bow (downhill), +Y up, +Z starboard = outboard. The deckhouse wall is at z = -HZ, the rail at z = +HZ.
// (WP36: the hero comes out FORWARD, at the start door by the wireless room, and goes up the deck to the boat; the
// stair door is forward of the boat; the run at the end goes on up the deck to the stern rail.)

import { BOATDECK } from '../../config.js';

export const B = BOATDECK;
export const AFT = B.aftX; // -30, the stern rail
export const BOW = B.bowX; // +17, the forward rail and the drop to the well deck
export const HZ = B.halfZ; // 2.6
export const WALL = -HZ; // the deckhouse wall's face
export const RAIL = HZ; // the rail's line
export const RAIL_H = B.railH; // 1.05
export const WALL_H = B.wallH; // 2.5
export const WT = 0.3; // collider thickness of walls and rails

// the planking stops short of the rail: a steel waterway (a shallow gutter) runs along it with scuppers
export const WATERWAY = { z0: HZ - 0.24, z1: HZ, y: -0.035 };
export const SCUPPER_PITCH = 3.0;

// ---- the ship below the deck edge (y < 0): white superstructure, the promenade openings, then the hull
export const SIDE = {
  x0: AFT - 6,
  x1: BOW + 5,
  promenade: { floor: -2.85, open0: -2.05, open1: -0.75, pitch: 2.6, width: 2.1 }, // A deck: open promenade
  bDeck: { y0: -4.75, y1: -4.15, pitch: 2.2 }, // B deck: a row of square windows
  stripe: -5.75, // the gold line where the white superstructure meets the dark hull
  bottom: -19, // far below the sea in every attitude the level uses
  ports: [-7.6, -10.1, -12.6], // porthole rows on the hull (a fourth would be under the sea)
  portPitch: 2.0,
  portR: 0.19,
};

// ---- the stern and the forward end
export const STERN = { bitts: [{ x: -29.15, z: -1.75 }, { x: -29.15, z: 1.55 }], coil: { x: -28.2, z: -1.55, r: 0.45 }, staff: { x: -29.92, z: 0 }, buoy: { x: -29.93, z: 0.85 } };
export const WELL = { y: -5.6, x1: BOW + 14 };

// ---- doors in the deckhouse wall
export const START_DOOR = { x: B.startDoor.x, w: B.startDoor.width, h: 2.0 };
export const STAIR_DOOR = { x: B.stairDoor.x, w: B.stairDoor.width, h: B.stairDoor.height };
export const STAIRWELL_DEPTH = 1.0; // the landing behind the stair door before the stairs go down

// ---- davits: every pair the same shape (a short post at the deck edge, a long straight arm out over the side)
//   z        the post's socket, just inboard of the rail          postTop  where the post's bend begins
//   rootZ/Y  where the straight arm begins (the top of the bend: a man stands on it here)
//   headZ/Y  the arm's outer end, over the boat's centreline: the head block hangs under it
//   arm      the arm's half depth (an I-section, 0.16 m across its top flange)
export const DAVIT = { ...B.davit, arm: 0.085, flange: 0.08 };
/** The top of the arm (where feet go) at distance s (0 at the root .. 1 at the head) along it. */
export const armTop = (s) => ({ z: DAVIT.rootZ + (DAVIT.headZ - DAVIT.rootZ) * s, y: DAVIT.rootY + (DAVIT.headY - DAVIT.rootY) * s + DAVIT.arm });
export const ARM_LEN = Math.hypot(DAVIT.headZ - DAVIT.rootZ, DAVIT.headY - DAVIT.rootY);
// the empty pairs, their boats gone: two forward of the stair door, four aft of the last boat
export const EMPTY_PAIRS = [
  [-26.4, -22.8],
  [-21.6, -18.0],
  [-16.8, -13.6],
  [5.2, 8.8],
  [10.0, 13.0],
];
// keel chocks the boats sat in: two low cradles under each empty pair
export const CHOCK = { z0: 2.1, z1: HZ - 0.08, h: 0.3, len: 0.42 };
export const chockXs = () => EMPTY_PAIRS.flatMap(([a, b]) => [a + 0.8, b - 0.8]);

// ---- the last boat
export const BOAT = {
  x0: B.boat.x0,
  x1: B.boat.x1,
  cx: (B.boat.x0 + B.boat.x1) / 2,
  len: B.boat.x1 - B.boat.x0,
  z: B.boat.z,
  beam: B.boat.beam,
  aft: B.boat.davitAft,
  fwd: B.boat.davitFwd,
  depth: 1.0, // keel to gunwale amidships
  keelY: -1.15, // deck-local height of the keel amidships when level and up: the gunwale 0.15 under the deck's level
  drop: 13,
};
// the gap in the rail where the boat is loaded (the rail is unshipped between the davits, the chain unhooked)
export const GAP = { x0: BOAT.aft + 0.55, x1: BOAT.fwd - 0.55, z: HZ - 0.3 };

// ---- the funnel behind the deckhouse (the ship's centreline is 11 m inboard of the rail)
export const FUNNEL = { x: -4.5, z: HZ - 11, rx: 3.3, rz: 2.3, y0: WALL_H, y1: 19.5, rake: 0.12 };

// ---- props along the deckhouse wall (z just off -HZ). Each {x0, x1, depth}: depth = how far it stands out
export const PROPS = {
  rocketSocket: { x: B.rocket.x, z: B.rocket.z },
  rocketBox: { x: B.rocket.x + 0.62, z: 2.16, w: 0.52, d: 0.34, h: 0.3 },
  // (none in the collapsible's landing place; the one at -11.2 is what it fetches up against)
  vents: [
    { x: -11.2, r: 0.36, h: 1.9 },
    { x: 7.6, r: 0.3, h: 1.6 },
  ],
  skylight: { x0: -24.2, x1: -22.0, depth: 0.85, h: 0.72 },
  locker: { x0: -7.4, x1: -5.9, depth: 0.62, h: 0.78 },
  buckets: { x: 5.4, n: 4, pitch: 0.36, y: 0.95 },
  benches: [
    { x0: -27.2, x1: -25.4, depth: 0.45 },
    { x0: 8.4, x1: 10.1, depth: 0.45 },
  ],
  stack: { x: B.stack.x, z: -2.2 }, // the lashed stack of folded deck chairs against the wall
};

// ---- deck lamps on the deckhouse wall (most dead): x of each fitting, and which three still burn
export const LAMPS = { y: 2.12, xs: [-27, -21.5, -15.4, -9.6, -4.2, 0.6, 6.6, 11.0, 15.6], live: [-9.6, 0.6, 11.0] };

// ---- windows in the deckhouse wall
export const WINDOWS = { y0: 1.15, y1: 1.75, w: 0.62, pitch: 2.25 };

// ---- the deck chairs (WP36: they are loose things now, sliding down the deck; see Chairs.js). Where the loose ones
// stand when the part begins: the after deck has a few, the deck between the boat and the start door a few more.
export const CHAIRS = [
  { x: -27.3, z: 0.6, ry: 1.75 },
  { x: -24.8, z: -0.9, ry: 1.2 },
  { x: -19.8, z: 1.2, ry: 2.2 },
  { x: -15.2, z: -1.0, ry: 1.5 },
  { x: -11.6, z: 0.4, ry: 1.9 },
  { x: -6.8, z: -0.4, ry: 1.1 },
];

// ---- a collapsible boat on the deckhouse roof's edge (a low canvas-sided boat, lashed bottom-up), between x0, x1
export const LOOSE = { x0: B.loose.x0, x1: B.loose.x1, z: WALL - 1.1, y: WALL_H + 0.16, beam: 1.9, depth: 0.75 };
