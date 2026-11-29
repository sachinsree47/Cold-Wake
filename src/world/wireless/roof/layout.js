// Numbers for the roof of the wireless house and the ship round it (Part 6), in the ROOF frame: the room's own x and z
// (+X bow, +Z starboard), y measured up from the roof's surface (the roof group sits at room y = ROOF_Y). The boat
// deck the house stands on is the room's floor level, DECK_Y below the roof.
//
// The ship is a film cheat of a 1958 liner sized for the shots from this roof: a boat deck of full beam with the
// davits along its edges; the long deckhouse aft carrying the funnel; the wheelhouse forward and a little lower; a
// short wireless mast between the two whose topmast carries the aerial's spreader; forward of the bridge the well deck
// and the forecastle, which is going under (the sea is placed for the trim and list the level gives the room).

import { WIRELESS } from '../../../config.js';
import { ROOF_Y, SKY } from '../layout.js';

export const RF = WIRELESS.roof;
export const RHX = RF.halfX;
export const RHZ = RF.halfZ;
export const RAIL_H = RF.rail;
export const DECK_Y = -ROOF_Y; // the boat deck (the room's floor), roof frame
export const BEAM = 8.6; // half breadth of the boat deck / the ship's side there

/** The skylight on the roof: the room's opening, its coaming standing `coam` above the roof. */
export const RSKY = { x: SKY.x, z: SKY.z, half: SKY.half, x0: SKY.x0, x1: SKY.x1, z0: SKY.z0, z1: SKY.z1, coam: SKY.coam, t: 0.012 };

/** The lead-in's post by the skylight: a steel post, a ribbed porcelain insulator on top (its top: RF.post.y). */
export const POST = { x: RF.post.x, z: RF.post.z, top: RF.post.y, insH: 0.24, r: 0.035 };

/** The two cowl ventilators and the lashed-down locker. */
export const COWLS = [
  { x: -2.55, z: 1.75, r: 0.17, h: 0.95, dir: 1 },
  { x: 2.6, z: -1.8, r: 0.15, h: 0.85, dir: 1 },
];
export const LOCKER = { x0: -2.95, x1: -1.95, z0: -2.25, z1: -1.6, h: 0.62 };

/** The ship. */
export const SHIP = {
  aftDeck: -62, // the boat deck's after end
  fwdDeck: 12.6, // its forward end: the superstructure steps down a deck to the bridge
  house: { x0: -44, x1: -7, hz: 4.6, h: 2.5 }, // the long deckhouse aft (its roof carries the funnel)
  funnel: { x: -25, z: 0, rx: 4.3, rz: 3.0, y1: 17.6, rake: 0.1 },
  // the wheelhouse on the bridge deck, a deck below the boat deck: forward and lower, so the forecastle can be seen
  // over it from the roof
  bridge: { x0: 15.2, x1: 19.4, hz: 4.2, h: 2.45, wing: 9.9, y0: DECK_Y - 2.6 },
  front: 20.5, // the superstructure's forward face, down to the well deck
  hullTop: DECK_Y - 5.2, // the shelter deck amidships (the top of the black hull)
  well: { x0: 20.5, x1: 42, y: DECK_Y - 7.8 },
  fcsle: { x0: 42, x1: 96, y0: DECK_Y - 5.2, sheer: 1.25 },
  stern: -92,
  // the wireless mast: a lower mast from the boat deck, and the topmast stepped above its cap; the topmast carries the
  // spreader the aerial hangs from (the topmast's heel: `break`; it is the piece that comes down)
  mast: { x: 6.0, z: 0, break: 5.0, top: 13.32, r0: 0.21, r1: 0.11, spreader: 3.1 },
  foremast: { x: 57, h: 21.5 },
  // davits: empty pairs along both sides, the last boat in its pair far forward on the starboard side
  davitZ: BEAM - 0.25,
  headZ: BEAM + 1.25,
  headY: DECK_Y + 3.45,
  pairs: [[-57, -50], [-45, -38], [-33, -26], [-21, -14], [-9.5, -2.5]], // prettier-ignore
  boat: { x: 8.6, half: 4.3, davits: [5.0, 12.2], keel: DECK_Y + 0.45 },
  // the sea: it stands level in the world through this point of the ship (forward end of the well deck), for the
  // attitude given (it is placed by trimDeg / listDeg, see Night.js); with 7 degrees the forecastle is under from its break
  sea: { x: 22, y: DECK_Y - 7.8, z: 0 }, // the after end of the well deck: awash forward of it
};

/** Forecastle deck height at x (it sheers up toward the bow). */
export function fcsleY(x) {
  const F = SHIP.fcsle;
  const s = Math.max(0, Math.min(1, (x - F.x0) / (F.x1 - F.x0)));
  return F.y0 + F.sheer * s * s;
}

/** The ship's half breadth at x (full amidships, a fine bow, a rounded cruiser stern). */
export function halfBreadth(x) {
  if (x > 28) {
    const s = Math.min(1, (x - 28) / (SHIP.fcsle.x1 - 28));
    return BEAM * Math.pow(Math.max(0, 1 - Math.pow(s, 2.1)), 0.62);
  }
  if (x < -60) {
    const s = Math.min(1, (-60 - x) / (-60 - SHIP.stern));
    return BEAM * Math.pow(Math.max(0, 1 - s * s), 0.5);
  }
  return BEAM;
}

/** The topmast's length and its standing / fallen angle (from the vertical, swinging aft). */
export const TOPMAST = (() => {
  const M = SHIP.mast;
  const L = M.top - M.break;
  // fallen: the spreader comes down across the skylight's coaming
  const tx = RSKY.x - M.x;
  const ty = RSKY.coam + 0.06 - M.break;
  const fallen = Math.atan2(-tx, ty); // positive: swung aft (toward -X)
  return { L, fallen, reach: Math.hypot(tx, ty) };
})();
