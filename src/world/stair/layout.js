// Derived layout of the Part 4 grand staircase set, computed once from STAIRCASE (config.js) and the walking surface
// (profile.js) so that the geometry, the water, the colliders and the level agree. STAIR-LOCAL frame: origin on the
// hall floor at the foot of the first flight's centre line, +X = bow = up the stairs, +Y up, +Z starboard.
//
//   HZ                 the hall's half width (walls at z = +-HZ); the treads and landings run wall to wall
//   SZ                 half width between the banisters (the handrails stand at z = +-SZ)
//   X0 X1 CEIL         the aft wall (lobby doors), the bow wall (A deck doors), the ceiling height
//   TREADS             every tread of both flights, bottom to top: { flight, index, x0, x1, y } (y = its top)
//   NOSINGS            the front edge of every tread: { x, y } (x = its riser face, y = the tread top above it)
//   FLATS              the three flat parts: hall, half landing, top landing ({ x0, x1, y })
//   railY(x)           the top of the handrail over x: 1.03 m over the landings, 0.86 m over the nosing line
//   DOME CHAND EXIT    where the glass dome, the two chandeliers and the A deck doors are
//   NEWELS             x of the newel posts on each banister

import { STAIRCASE as S } from '../../config.js';
import { STAIR, stairHeightAt, stairSlopeAt } from './profile.js';

export { STAIR, stairHeightAt, stairSlopeAt };

export const HZ = S.halfZ;
export const SZ = S.stairHalfZ;
export const X0 = S.hall.minX;
export const X1 = STAIR.topX1;
export const CEIL = S.ceiling;
export const WALL = 0.2; // wall thickness behind the faces (colliders)
export const RISE = STAIR.rise;
export const GOING = STAIR.going;

export const TREADS = [];
for (const [flight, x0, steps, base] of [
  [1, STAIR.f1x0, S.flight1.steps, 0],
  [2, STAIR.f2x0, S.flight2.steps, STAIR.landY],
]) {
  for (let i = 0; i < steps; i++) {
    TREADS.push({ flight, index: i, x0: x0 + i * GOING, x1: x0 + (i + 1) * GOING, y: base + (i + 1) * RISE });
  }
}
export const NOSINGS = TREADS.map((t) => ({ x: t.x0, y: t.y }));

export const FLATS = [
  { name: 'hall', x0: X0, x1: STAIR.f1x0, y: 0 },
  { name: 'landing', x0: STAIR.f1x1, x1: STAIR.f2x0, y: STAIR.landY },
  { name: 'top', x0: STAIR.f2x1, x1: X1, y: STAIR.topY },
];

export const RAIL_OVER_LANDING = 1.03;
/** Top of the handrail over x (the rail is level over the landings and runs at the pitch of the flights). */
export function railY(x) {
  return stairSlopeAt(Math.max(x, STAIR.f1x0)) + RAIL_OVER_LANDING;
}

/** The glass dome over the half landing: centre x, radius of its opening in the ceiling, rise above the ceiling. */
export const DOME = { x: (STAIR.f1x1 + STAIR.f2x0) / 2, r: 1.75, rise: 1.25 };

/** The torn-out middle of the second flight (STAIRCASE.gap): treads from <= index < to of flight 2 go. x0 / x1 are the
 *  riser faces that bound the hole, yNear the top of the last tread left below it (the near lip), yFar the top of the
 *  first tread left above it. */
export const GAP = (() => {
  const g = S.gap || { from: 3, to: 9 };
  const x0 = STAIR.f2x0 + g.from * STAIR.going;
  const x1 = STAIR.f2x0 + g.to * STAIR.going;
  return { from: g.from, to: g.to, x0, x1, yNear: STAIR.landY + g.from * STAIR.rise, yFar: STAIR.landY + (g.to + 1) * STAIR.rise };
})();

/** The second chandelier on its slipped chain: pivot at the ceiling over SWING.x, the grip ring SWING.length below. */
export const SWING = (() => {
  const s = S.swing || { x: 7.4, length: 3.0, catchDeg: -21.5, landDeg: 45, landX: 9.5 };
  return { ...s, pivot: { x: s.x, y: CEIL, z: 0 } };
})();

/** The two chandeliers: hung from the ceiling (the landing one from the dome's crown ring). y = centre of the body.
 *  The top one is the swinger: its body sits RING_TO_BODY above the grip ring. */
export const RING_TO_BODY = 0.95;
export const CHAND = {
  landing: { x: DOME.x, z: 0, hangY: CEIL + DOME.rise - 0.06, y: 5.75, scale: 1.0 },
  top: { x: SWING.x, z: 0, hangY: CEIL, y: CEIL - SWING.length + RING_TO_BODY * 0.92, scale: 0.92 },
};

/** The A deck doors in the bow wall (x = X1), on the top landing. */
export const EXIT = { x: X1, z: S.exit.z, w: S.exit.width, h: S.exit.height, y: STAIR.topY, depth: 2.2 };

/** The lobby doors in the aft wall (x = X0), burst open into the hall: each leaf's swing (degrees, 0 = shut). h is the
 *  CLEAR height of the opening (2.7 m, the same as the lobby side of these doors): the boy riding the hero's shoulders,
 *  his head at about 2.3 m, passes under the head of the frame with room to spare. */
export const LOBBY_DOORS = { x: X0, z: 0, w: 1.8, h: 2.7, openPort: 168, openStbd: 112 };

/** The dome: DOME_SEG segments round (angle phi from +Z toward +X: x = sin(phi) r, z = cos(phi) r), DOME_ROWS rows of
 *  its profile from the ceiling ring up; gilt ribs at phi = PI/8 + m PI/4, so pane m spans segments 2 + 4m .. 6 + 4m.
 *  Two panes are broken out (rows r0 <= row < r1 of pane `pane`); the first is the larger. */
export const DOME_SEG = 32;
export const DOME_ROWS = 8;
export const DOME_HOLES = [
  { pane: 0, r0: 1, r1: 6 }, // the larger: starboard of the centre line, toward the bow (toward the top landing)
  { pane: 7, r0: 3, r1: 5 }, // starboard, beside it
];
/** A point on the dome's glass at angle phi and (fractional) profile row t. */
export function domePoint(phi, t) {
  const a = (t / DOME_ROWS) * (Math.PI / 2) * 0.93;
  const r = Math.cos(a) * DOME.r;
  return { x: DOME.x + Math.sin(phi) * r, y: CEIL + Math.sin(a) * DOME.rise, z: Math.cos(phi) * r };
}
/** The middle of the larger hole (a parrot flies out through it). */
export const DOME_HOLE = (() => {
  const h = DOME_HOLES[0];
  return domePoint(((2 + 4 * h.pane + 2) / DOME_SEG) * Math.PI * 2, (h.r0 + h.r1) / 2);
})();

/** The openings in the side walls over the top landing, where the sea comes in from A deck (x range, height, sill). */
export const ARCHES = { x0: 9.95, x1: 11.45, h: 1.8, sill: 0.3 };

export const NEWELS = [STAIR.f1x0 - 0.12, STAIR.f1x1 - 0.1, STAIR.f2x0 - 0.1, STAIR.f2x1 + 0.1, X1 - 0.12];
export const NEWEL_W = 0.2;
