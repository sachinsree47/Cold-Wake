// The grand staircase's walking surface (Part 4): how high the floor is at each point along it.
//
// Every other set in the game has a flat floor at y = 0. This one climbs, so its shape is ONE pure function that
// the set (world/stair/GrandStair.js) is built to and the level (level/Level4Stairs.js) walks the hero, the boy,
// the water and the things in the water on. Change the numbers in STAIRCASE (config.js), never the two apart.
//
// STAIR-LOCAL frame: +X = up the stairs (the bow), origin on the hall floor at the foot of the first flight.
//
//   STAIR                         derived stations along x and their heights (see below)
//   stairHeightAt(x) -> y         height of the tread (or floor, or landing) under x. Stepped: it jumps by one
//                                 rise at each nosing.
//   stairSlopeAt(x) -> y          the same climb as a smooth ramp through the nosings (for water, cameras and
//                                 anything that should not hop)
//   stairWalkAt(x) -> y           where a figure's feet are at x: a continuous line up the middle of the treads
//                                 (PlayerController.ground, Companion.ground)
//   stepAt(x) -> { flight: 0 | 1 | 2, index, x0, x1, y }   which tread x is over (flight 0 = a flat part)
//   onFlight(x) -> boolean        x is over one of the two flights (not the hall or a landing)

import { STAIRCASE as S } from '../../config.js';

const run1 = S.flight1.steps * S.going;
const run2 = S.flight2.steps * S.going;

/** Stations along x (metres) and the heights of the three flat parts. */
export const STAIR = Object.freeze({
  hallX0: S.hall.minX,
  f1x0: S.flight1.x0, // first nosing
  f1x1: S.flight1.x0 + run1, // the half landing begins
  landY: S.flight1.steps * S.rise,
  f2x0: S.flight1.x0 + run1 + S.landing.depth, // second flight's first nosing
  f2x1: S.flight1.x0 + run1 + S.landing.depth + run2, // the top landing begins
  topY: (S.flight1.steps + S.flight2.steps) * S.rise,
  topX1: S.flight1.x0 + run1 + S.landing.depth + run2 + S.top.depth, // the bow wall, with the doors
  rise: S.rise,
  going: S.going,
});

export function stairHeightAt(x) {
  if (x < STAIR.f1x0) return 0;
  if (x < STAIR.f1x1) return (Math.floor((x - STAIR.f1x0) / S.going) + 1) * S.rise;
  if (x < STAIR.f2x0) return STAIR.landY;
  if (x < STAIR.f2x1) return STAIR.landY + (Math.floor((x - STAIR.f2x0) / S.going) + 1) * S.rise;
  return STAIR.topY;
}

export function stairSlopeAt(x) {
  if (x < STAIR.f1x0) return 0;
  if (x < STAIR.f1x1) return ((x - STAIR.f1x0) / S.going) * S.rise;
  if (x < STAIR.f2x0) return STAIR.landY;
  if (x < STAIR.f2x1) return STAIR.landY + ((x - STAIR.f2x0) / S.going) * S.rise;
  return STAIR.topY;
}

const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/**
 * Where a figure's FEET are at x: a continuous line up the middle of the treads (half a rise above the ramp through
 * the foot of each riser), easing into the hall floor and the landings at the ends of each flight. Walking on the
 * stepped profile itself would hop a full rise at every nosing; on this line a foot is never more than half a rise
 * from the tread under it.
 */
export function stairWalkAt(x) {
  let k = 0;
  if (x > STAIR.f1x0 - 0.15 && x < STAIR.f1x1) k = Math.min(smooth(STAIR.f1x0 - 0.15, STAIR.f1x0 + 0.05, x), 1 - smooth(STAIR.f1x1 - 0.3, STAIR.f1x1, x));
  else if (x > STAIR.f2x0 - 0.15 && x < STAIR.f2x1) k = Math.min(smooth(STAIR.f2x0 - 0.15, STAIR.f2x0 + 0.05, x), 1 - smooth(STAIR.f2x1 - 0.3, STAIR.f2x1, x));
  return stairSlopeAt(x) + (S.rise / 2) * k;
}

export function onFlight(x) {
  return (x >= STAIR.f1x0 && x < STAIR.f1x1) || (x >= STAIR.f2x0 && x < STAIR.f2x1);
}

export function stepAt(x) {
  for (const [flight, x0, x1, base] of [[1, STAIR.f1x0, STAIR.f1x1, 0], [2, STAIR.f2x0, STAIR.f2x1, STAIR.landY]]) {
    if (x >= x0 && x < x1) {
      const index = Math.floor((x - x0) / S.going);
      return { flight, index, x0: x0 + index * S.going, x1: x0 + (index + 1) * S.going, y: base + (index + 1) * S.rise };
    }
  }
  return { flight: 0, index: 0, x0: x, x1: x, y: stairHeightAt(x) };
}
