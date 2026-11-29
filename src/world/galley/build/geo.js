// Wall helpers for the Part 5 set: flat strips and proud boxes on the four faces of the passage, and the solid spans
// of a wall between its openings. Passage-local metres (see GalleyPassage.js).

import { PORT, STBD, AFT, BOW } from '../layout.js';

/** Wall faces: the plane, the facing of the quad, which world axis runs along the wall, and the inward sign. */
export const WALLS = {
  port: { facing: '+z', axis: 'x', plane: PORT, n: 1 },
  stbd: { facing: '-z', axis: 'x', plane: STBD, n: -1 },
  aft: { facing: '+x', axis: 'z', plane: AFT, n: 1 },
  bow: { facing: '-x', axis: 'z', plane: BOW, n: -1 },
};

/** Flat strip on a wall face from a0..a1 along it and y0..y1, pushed `lift` into the passage. */
export function wallRect(b, wall, a0, a1, y0, y1, key, o = {}) {
  if (a1 - a0 < 0.002 || y1 - y0 < 0.002) return;
  const W = WALLS[wall];
  const a = (a0 + a1) / 2;
  const p = W.plane + W.n * (o.lift || 0);
  const cx = W.axis === 'x' ? a : p;
  const cz = W.axis === 'x' ? p : a;
  const { lift, step = 0.35, ...rest } = o;
  b.quad(key, W.facing, cx, (y0 + y1) / 2, cz, a1 - a0, y1 - y0, {
    seg: [Math.max(1, Math.ceil((a1 - a0) / step)), Math.max(1, Math.ceil((y1 - y0) / step))],
    ...rest,
  });
}

/** A box standing proud of a wall face: a0..a1 along it, y0..y1, d0..d1 out from the face. */
export function wallBox(b, wall, a0, a1, y0, y1, d0, d1, key, o = {}) {
  const W = WALLS[wall];
  const p0 = W.plane + W.n * d0;
  const p1 = W.plane + W.n * d1;
  if (W.axis === 'x') b.box(key, a0, y0, Math.min(p0, p1), a1, y1, Math.max(p0, p1), o);
  else b.box(key, Math.min(p0, p1), y0, a0, Math.max(p0, p1), y1, a1, o);
}

/**
 * The solid pieces of a wall: its length a0..a1 cut into strips at the openings' edges; each strip carries the
 * y intervals that are wall (0..top minus the openings over it). openings: [{ a0, a1, y0, y1 }].
 * @returns {{ a0: number, a1: number, y0: number, y1: number }[]}
 */
export function solidPieces(a0, a1, top, openings) {
  const cuts = new Set([a0, a1]);
  for (const o of openings) {
    if (o.a0 > a0 && o.a0 < a1) cuts.add(o.a0);
    if (o.a1 > a0 && o.a1 < a1) cuts.add(o.a1);
  }
  const xs = [...cuts].sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const s0 = xs[i];
    const s1 = xs[i + 1];
    const mid = (s0 + s1) / 2;
    const holes = openings.filter((o) => mid > o.a0 && mid < o.a1).map((o) => [o.y0, o.y1]).sort((p, q) => p[0] - q[0]);
    let y = 0;
    for (const [h0, h1] of holes) {
      if (h0 > y + 0.001) out.push({ a0: s0, a1: s1, y0: y, y1: h0 });
      y = Math.max(y, h1);
    }
    if (top > y + 0.001) out.push({ a0: s0, a1: s1, y0: y, y1: top });
  }
  return out;
}

/** Intervals of [a0, a1] not covered by any of the [g0, g1] gaps. */
export function spans(a0, a1, gaps) {
  const out = [];
  let s = a0;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > s) out.push([s, Math.min(g0, a1)]);
    s = Math.max(s, g1);
  }
  if (a1 > s) out.push([s, a1]);
  return out.filter(([p, q]) => q - p > 0.004);
}
