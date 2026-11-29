// Part 8, "Cold Water": the numbers every piece of the open-sea set shares. World frame, mean sea level y = 0, the
// swim goes along +X (see OPENSEA in config.js). Safe to import in Node.

import { OPENSEA } from '../../config.js';
import { clamp } from '../../core/mathx.js';

export const DEG = Math.PI / 180;

/**
 * The ship's yaw. Her bow points away from the swim (toward -X, turned OPENSEA.ship.heading toward +Z); her stern
 * faces AFT_DIR. group.rotation is Ry(PI + heading) * Rx(-list) * Rz(-pitch): pitch > 0 is down by the bow, list > 0
 * is to port.
 */
export const HEADING = OPENSEA.ship.heading;
export const AFT_DIR = { x: Math.cos(HEADING), z: -Math.sin(HEADING) };

/**
 * Her attitude through the sinking. k = setSink value; pitch and list in degrees; y = world height of the jump
 * point on the taffrail (`stern`); back = how far that point has moved along -AFT_DIR (she pivots toward her bow, so
 * that standing on end her keel stays clear of the swimmers astern).
 * 0     the bow under to the bridge, the stern rail at OPENSEA.jump
 * 0.35  the forward funnel going under
 * 0.8   standing nearly on end: the poop, the rudder and the screws out
 * 1     gone
 */
export const SINK_KEYS = [
  { k: 0, pitch: 2.6, list: 4, y: OPENSEA.jump.y, back: 0 },
  { k: 0.35, pitch: 12, list: 7, y: 13.5, back: 4 },
  { k: 0.6, pitch: 28, list: 8, y: 22, back: 10 },
  { k: 0.8, pitch: 74, list: 6, y: 28, back: 26 },
  { k: 0.9, pitch: 80, list: 4, y: 18, back: 28 },
  { k: 1, pitch: 84, list: 3, y: -34, back: 30 },
];

/** Monotone cubic interpolation of one field of SINK_KEYS at k (clamped). */
export function sinkKey(field, k) {
  const K = SINK_KEYS;
  const x = clamp(k, 0, 1);
  let i = 0;
  while (i < K.length - 2 && x > K[i + 1].k) i++;
  const a = K[i];
  const b = K[i + 1];
  const h = b.k - a.k;
  const t = (x - a.k) / h;
  const slope = (j) => {
    const p = K[Math.max(0, j - 1)];
    const n = K[Math.min(K.length - 1, j + 1)];
    const d0 = j > 0 ? (K[j][field] - p[field]) / (K[j].k - p.k) : null;
    const d1 = j < K.length - 1 ? (n[field] - K[j][field]) / (n.k - K[j].k) : null;
    if (d0 === null) return d1;
    if (d1 === null) return d0;
    if (d0 * d1 <= 0) return 0; // a turning point: flat, so the curve never overshoots
    return (2 * d0 * d1) / (d0 + d1);
  };
  const m0 = slope(i) * h;
  const m1 = slope(i + 1) * h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[field] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[field] + (t3 - t2) * m1;
}

/** The taffrail: height of the teak cap's top above the planking, inset of the rail line from the plating. */
export const RAIL = { height: 1.07, inset: 0.14, deckThick: 0.03, from: -85.5 };

/** Breakers: a wall of water 14 m across that rears up, curls over toward -X and collapses. */
export const BREAKER = { width: 14, height: 1.3, speed: 5, life: 9, rise: 3.2, curl: 5.4, max: 5 };

/** Wreckage: height of the top above the water, unloaded / loaded (`deck`). */
export const WRECK = {
  hatch: { free: 0.08, deck: 0.03, radius: 1.12, length: 2.0, width: 1.02 },
  door: { free: 0.035, deck: 0.01, radius: 1.06, length: 2.0, width: 0.8 },
  table: { free: 0.13, deck: 0.06, radius: 0.86, length: 1.62, width: 1.62 },
};

export const LIFEBOAT = { length: 7.3, beam: 2.3, depth: 0.95 };
