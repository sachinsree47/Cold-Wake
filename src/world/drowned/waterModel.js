// The sea in the Part 5 set as numbers (pure maths, safe in Node): where the surface is, where there is air.
// Used by Water.js (which draws exactly this surface) and by the level (what the swimmer breathes).
//
// The sea is level in the world; the room is trimmed TRIM bow down, so in the passage frame the surface climbs toward
// the bow:  sea(x) = (x - line) * tan(trim).  (The list is left out on purpose: what is drawn and what is breathed
// must be the same surface, and levelAt takes x alone.)
//
//   POCKETS                 [{ id, x0, x1, z0, z1, top, lip, open }]: every place air can stand above the flat deck head.
//                           Closed (the lay-light well, the galley hood): air is trapped; its surface is the LOWER of the
//                           sea and the world-level plane through the highest point of the lip (the aft edge):
//                           lip + (x - x0) * tan(trim). Open (the stair well, and the deck above round the landing): the
//                           sea itself.
//   AIR_GAP                 air counts only where the surface is at least this far below the ceiling over it (0.12 m)
//   seaLevel(x, line)       the sea's height over the floor at x (clamped at 0)
//   pocketSurface(p, x, line, wellOpen)  the water's surface inside pocket p at x
//   pocketAt(x, z)          the pocket over (x, z) or null
//   airAt(x, z, line, wellOpen)  the surface's height over (x, z) IF there is air above it there, else null (also null
//                           inside walls, the collapse, anywhere outside the set). wellOpen (WP30): the lay-light's
//                           glass is broken, the well is open to the deck above (its surface is the sea, its top the
//                           deck above's deck head).
//   ceilingAt(x, z)         the height of what is overhead at (x, z) (the deck head, a pocket's top), null in solid

import { L, HZ, H, END, RISE, TAN, WELL, SHOP, GALLEY, COLLAPSE, STAIR, stairStepAt } from './layout.js';

export const AIR_GAP = 0.12;

export const POCKETS = Object.freeze([
  Object.freeze({ id: 'well', x0: WELL.x0, x1: WELL.x1, z0: WELL.z0, z1: WELL.z1, top: WELL.top, lip: WELL.lip, open: false }),
  Object.freeze({ id: 'hood', x0: GALLEY.hood.x0, x1: GALLEY.hood.x1, z0: GALLEY.hood.z0, z1: GALLEY.hood.z1, top: GALLEY.hood.top, lip: GALLEY.hood.lip, open: false }),
  Object.freeze({ id: 'stairwell', x0: STAIR.top, x1: END, z0: STAIR.z0, z1: STAIR.z1, top: STAIR.ceil, lip: H, open: true }),
  Object.freeze({ id: 'landing', x0: STAIR.landX0, x1: STAIR.top, z0: STAIR.z0, z1: STAIR.z1, top: STAIR.ceil, lip: RISE, open: true }),
]);

export const seaLevel = (x, line) => Math.max(0, (x - line) * TAN);

/** The well is open (its glass broken, WP30): open to the deck above, whose deck head is at RISE + H. */
const isOpen = (p, wellOpen) => p.open || (wellOpen && p.id === 'well');

/** The effective waterline of a pocket: its surface is (x - pocketLine) * TAN. */
export function pocketLine(p, line, wellOpen = false) {
  return isOpen(p, wellOpen) ? line : Math.max(line, p.x0 - p.lip / TAN);
}

export function pocketSurface(p, x, line, wellOpen = false) {
  return (x - pocketLine(p, line, wellOpen)) * TAN;
}

export function pocketAt(x, z) {
  for (const p of POCKETS) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return p;
  return null;
}

/** The floor under (x, z) where water can stand (0, a stair tread, the landing) or null in solid. */
function floorUnder(x, z) {
  if (x >= STAIR.landX0 && x <= END && z >= STAIR.z0 && z <= STAIR.z1) return x <= STAIR.top ? RISE : stairStepAt(x);
  if (x >= 0 && x <= END && z >= -HZ && z <= HZ) {
    if (x > COLLAPSE.x0 && x < COLLAPSE.x1) return null;
    return 0;
  }
  if (x >= L && x <= END && z >= STAIR.z1 && z <= -HZ) return 0; // the cross lobby's opening to the well
  if (x >= GALLEY.x0 && x <= GALLEY.x1 && z >= GALLEY.z0 && z <= GALLEY.z1) return 0;
  if (x >= SHOP.x0 && x <= SHOP.x1 && z >= SHOP.z0 && z <= SHOP.z1) return 0;
  return null;
}

export function ceilingAt(x, z) {
  if (floorUnder(x, z) === null) return null;
  const p = pocketAt(x, z);
  return p ? p.top : H;
}

export function airAt(x, z, line, wellOpen = false) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(line)) return null;
  const floor = floorUnder(x, z);
  if (floor === null) return null;
  const sea = (x - line) * TAN;
  const p = pocketAt(x, z);
  if (p) {
    const open = isOpen(p, wellOpen);
    const top = wellOpen && p.id === 'well' ? RISE + H : p.top;
    const s = Math.max(floor, open ? sea : Math.min(sea, p.lip + (x - p.x0) * TAN));
    return s <= top - AIR_GAP ? s : null;
  }
  const s = Math.max(floor, sea);
  return s <= H - AIR_GAP ? s : null;
}
