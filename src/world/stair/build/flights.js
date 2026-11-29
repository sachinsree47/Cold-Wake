// The two flights, the landings, the hall floor and the balustrades of the grand staircase, built EXACTLY to
// profile.js: every tread's top is at stairHeightAt(x) over [x0, x1) (layout TREADS), the landings and the hall floor
// at their heights. Treads run wall to wall (|z| <= HZ); the banisters stand on them at |z| = SZ.
//
// The middle of the second flight (layout GAP: treads GAP.from <= index < GAP.to) is NOT in the static batch: its
// treads, risers, carpet, brass and the balustrade over it are built as PIECES (each its own little GeoBatch) that
// Flight2.js merges and throws into the cavity when the flight breaks. Under the whole of the second flight there is
// a cavity built into the static batch (buildCavity): it lies entirely under the stepped surface, so it cannot be seen
// while the flight is whole, and shows through the hole once it is not.
//
//   buildFlights(b, pieces)     static geometry into the GeoBatch b: treads and risers (wood), the carpet runner down
//                               the middle (runner), brass nosings and stair rods (brass), the marble floors of the
//                               hall and the landings (floor), the wall strings with their capping. The gap's treads
//                               are pushed onto `pieces` (see PIECE below)
//   buildBalustrades(b, pieces, edges)   the two banisters: newel posts, a heavy mahogany handrail at railY(x), a
//                               bottom rail on little balusters, wrought-iron and gilt panels between (iron), the
//                               bronze figure with its lamp on the port newel at the foot and an urn on the
//                               starboard one. Over the gap: pieces; the splintered rail ends go into `edges` (a
//                               GeoBatch shown only while the flight is broken)
//   buildCavity(b)              the under-stair space of the second flight: rough boards, carriages snapped off at
//                               the hole (one hanging down), bridging joists, splinters, lath, the torn carpet hanging
//                               from the upper edge and flapping over the lower, bent stair rods, the B deck floor
//   PIECE                       { batch: GeoBatch, kind: 'tread' | 'rail', tread (gap index) | side, stay: boolean,
//                               len (its longest plan extent) }  stay: a chunk that clings to the wall when the rest go
//   FIGURE_LAMP                 where the figure's lamp glass is (for the glow)
//   RUNNER_HALF                 half width of the carpet runner

import * as THREE from 'three';
import { RNG } from '../../../core/mathx.js';
import { HZ, SZ, X0, X1, RISE, TREADS, FLATS, NEWELS, NEWEL_W, STAIR, GAP, stairHeightAt, stairSlopeAt, railY } from '../layout.js';
import { GeoBatch } from '../../cabin/build/GeoBatch.js';
import { railGeometry, wallBand, slopedPanel } from './geo.js';
import { satlasRect } from '../paint.js';

export const RUNNER_HALF = 1.2;
const RUNNER_T = 0.008; // carpet thickness (the hero's feet sink into it by this much)
const TREAD_TINT = 0x7a4a2c; // polished oak-mahogany treads
const BRASS = 0xd8b060;
const BRONZE = 0x5e4a32;
const STRING_TINT = 0x5a2c18;
const RAW = 0xb08458; // fresh splintered wood
const CT = 0.18; // the carriages' tops this far under the nosing line
const ROUGH = 0x6a4a30; // the unpolished timber under the stairs

const inGap = (t) => t.flight === 2 && t.index >= GAP.from && t.index < GAP.to;

/** One tread (or a chunk of it across z0..z1) into the batch: step box, runner, nosing, stair rod. */
function treadInto(b, t, z0, z1, closed) {
  const RW = RUNNER_HALF;
  b.box('wood', t.x0, t.y - RISE, z0, t.x1, t.y, z1, { uv: 0.5, tint: TREAD_TINT, skip: closed ? '' : 'ny px pz nz', grad: [0.72, 1] });
  const ra = Math.max(z0, -RW);
  const rb = Math.min(z1, RW);
  if (rb > ra) {
    b.box('runner', t.x0, t.y, ra, t.x1, t.y + RUNNER_T, rb, { uv: [2.4, 0.6], rot: true, off: [0.5, 0], skip: closed ? '' : 'ny' });
    b.quad('runner', '-x', t.x0 - 0.006, t.y - RISE / 2, (ra + rb) / 2, rb - ra, RISE, { uv: [2.4, 0.6], off: [0.5, 0] });
  }
  b.cyl('brass', 0.016, [t.x0 + 0.004, t.y - 0.004, z0], [t.x0 + 0.004, t.y - 0.004, z1], { seg: 6, tint: BRASS });
  const fy = t.y - RISE;
  const sa = Math.max(z0, -RW - 0.06);
  const sb = Math.min(z1, RW + 0.06);
  if (sb > sa) b.cyl('brass', 0.007, [t.x0 - 0.014, fy + 0.014, sa], [t.x0 - 0.014, fy + 0.014, sb], { seg: 5, tint: BRASS });
  for (const s of [-1, 1]) {
    const cz = s * (RW + 0.05);
    if (cz > z0 && cz < z1) b.box('brass', t.x0 - 0.03, fy, cz - 0.012, t.x0 - 0.0, fy + 0.03, cz + 0.012, { tint: BRASS, skip: closed ? '' : 'ny px' });
  }
}

/** Flights, landings, floors. */
export function buildFlights(b, pieces = null) {
  const rng = new RNG(4410);
  // ---- treads and risers
  for (const t of TREADS) {
    if (!inGap(t)) {
      treadInto(b, t, -HZ, HZ, false);
      continue;
    }
    // the gap: four chunks across, cut at ragged places; the first tread keeps a chunk at the starboard wall and the
    // last one a chunk at the port wall (they cling to the wall string when the rest go)
    // (the chunks that stay lie wholly outside the banister line, where nobody walks)
    const cuts = [-HZ, -1.3 + rng.range(-0.3, 0.3), rng.range(-0.3, 0.3), 1.3 + rng.range(-0.3, 0.3), HZ];
    const first = t.index === GAP.from;
    const last = t.index === GAP.to - 1;
    if (first) cuts.splice(4, 0, SZ + 0.04);
    if (last) cuts.splice(1, 0, -SZ - 0.04);
    for (let c = 0; c + 1 < cuts.length; c++) {
      const pb = new GeoBatch();
      treadInto(pb, t, cuts[c], cuts[c + 1], true);
      const stay = (first && c === cuts.length - 2) || (last && c === 0);
      pieces?.push({ batch: pb, kind: 'tread', tread: t.index, chunk: c, stay, len: cuts[c + 1] - cuts[c], z0: cuts[c], z1: cuts[c + 1] });
    }
  }

  // ---- the flat parts: marble floor with the runner down the middle
  const RW = RUNNER_HALF;
  for (const f of FLATS) {
    const depth = 0.3;
    b.box('floor', f.x0, f.y - depth, -HZ, f.x1, f.y, HZ, { uv: 2.4, skip: 'ny px pz nz nx', sx: 4, sz: 4 });
    b.box('runner', f.x0 + (f.name === 'hall' ? 0.25 : 0), f.y, -RW, f.x1, f.y + RUNNER_T, RW, { uv: [2.4, 0.6], rot: true, off: [0.5, 0], skip: 'ny' });
  }
  // the front edge of each landing above the flight below it is a riser too: covered by the last tread's step box

  // ---- wall strings: a closed string along each wall following the pitch, capped with a moulding (they are fixed to
  // the walls and stay when the middle of the second flight goes)
  const xs = [X0, STAIR.f1x0, STAIR.f1x1, STAIR.f2x0, STAIR.f2x1, X1];
  for (const s of [-1, 1]) {
    const z = s * (HZ - 0.035);
    b.geo('wood', wallBand(xs, (x) => stairSlopeAt(x) - 0.05, (x) => stairSlopeAt(x) + 0.3, z, -s), { tint: STRING_TINT, uv: [2, 2] });
    b.geo('wood', railGeometry(xs.map((x) => [x, stairSlopeAt(x) + 0.3]), 0.075, 0.035, s * (HZ - 0.035)), { tint: 0x4a2414, uv: [2, 0.2] });
    b.geo('brass', railGeometry(xs.map((x) => [x, stairSlopeAt(x) + 0.262]), 0.012, 0.012, s * (HZ - 0.07)), { tint: BRASS });
  }
}

/** The bottom line of the balustrade over x within one segment (flight: on the nosing line; landing: on the floor). */
function baseLine(x0, x1) {
  const mid = (x0 + x1) / 2;
  const flight = (mid > STAIR.f1x0 && mid < STAIR.f1x1) || (mid > STAIR.f2x0 && mid < STAIR.f2x1);
  return flight ? (x) => stairSlopeAt(x) + RISE + 0.03 : (x) => stairHeightAt(mid) + 0.05;
}

/** Points [x, y(x)] from xa to xb through every station of the profile in between (the rails bend there). */
function linePoints(xa, xb, y) {
  const st = [STAIR.f1x0, STAIR.f1x1, STAIR.f2x0, STAIR.f2x1].filter((x) => x > xa + 1e-6 && x < xb - 1e-6);
  return [xa, ...st, xb].map((x) => [x, y(x)]);
}

export const FIGURE_LAMP = { x: NEWELS[0] + 0.05, y: 1.22 + 1.08, z: -SZ };

/** The balustrade parts (bottom rail, balusters, iron panels) over [x0, x1] of one segment into batch bb. */
function balustradeRun(bb, x0, x1, lo, z, iron, panels = 0.6) {
  bb.geo('wood', railGeometry(linePoints(x0, x1, lo), 0.07, 0.05, z), { tint: 0x5a2814, uv: [1.5, 0.3] });
  const mid = (x0 + x1) / 2;
  const isFlight = Math.abs(lo(x1) - lo(x0)) > 0.01 || lo(mid) !== lo(x0);
  if (isFlight) {
    for (const t of TREADS) {
      const cx = (t.x0 + t.x1) / 2;
      if (cx < x0 || cx >= x1) continue;
      const top = lo(cx) - 0.02;
      if (top - t.y > 0.01) bb.box('wood', cx - 0.025, t.y, z - 0.025, cx + 0.025, top, z + 0.025, { uv: 0.3, tint: 0x5a2814, skip: 'ny' });
    }
  } else {
    const floorY = stairHeightAt(mid);
    for (let x = x0 + 0.25; x < x1 - 0.1; x += 0.5) bb.box('wood', x - 0.025, floorY, z - 0.025, x + 0.025, lo(x) - 0.02, z + 0.025, { uv: 0.3, tint: 0x5a2814, skip: 'ny' });
  }
  const n = Math.max(1, Math.round((x1 - x0) / panels));
  for (let k = 0; k < n; k++) {
    const a = x0 + ((x1 - x0) * k) / n;
    const c = x0 + ((x1 - x0) * (k + 1)) / n;
    bb.geo('iron', slopedPanel(a, c, (x) => lo(x) + 0.025, (x) => railY(x) - 0.085, z), { rect: iron });
  }
}

/** Splinters at a broken rail end at x (dir: +1 the rail continues toward +x, so the splinters point -x). */
function railStub(e, rng, x, z, y, dir, h = 0.09, w = 0.11) {
  for (let i = 0; i < 6; i++) {
    const L = rng.range(0.03, 0.13);
    const dy = rng.range(-h / 2, h / 2) * 0.8;
    const dz = rng.range(-w / 2, w / 2) * 0.8;
    const t = rng.range(0.012, 0.03);
    const g = new THREE.BoxGeometry(L, t, t * 1.3).translate((-dir * L) / 2, 0, 0);
    e.geo('wood', g, { at: [x, y + dy, z + dz], rot: [rng.range(-0.3, 0.3), rng.range(-0.4, 0.4), rng.range(-0.25, 0.25)], tint: i % 2 ? RAW : 0x6a2e16 });
  }
}

export function buildBalustrades(b, pieces = null, edges = null) {
  const iron = satlasRect('iron', 2);
  const rng = new RNG(5120);
  const ga = GAP.x0 - 0.02; // the rail is cut here...
  const gb = GAP.x1 + 0.02; // ...and here
  const railXs = [NEWELS[0], STAIR.f1x0, STAIR.f1x1, STAIR.f2x0, STAIR.f2x1, NEWELS[4]];
  const handY = (x) => railY(x) - 0.045;
  for (const s of [-1, 1]) {
    const z = s * SZ;
    // ---- the handrail: heavy mahogany, its top at railY(x); over the gap it is in pieces
    const hand = { tint: 0x6a2e16, uv: [1.5, 0.3] };
    if (pieces) {
      b.geo('wood', railGeometry(linePoints(railXs[0], ga, handY), 0.11, 0.09, z), hand);
      b.geo('wood', railGeometry(linePoints(gb, railXs[5], handY), 0.11, 0.09, z), hand);
    } else b.geo('wood', railGeometry(railXs.map((x) => [x, handY(x)]), 0.11, 0.09, z), hand);
    // ---- segments between the newels
    for (let i = 0; i + 1 < NEWELS.length; i++) {
      const x0 = NEWELS[i] + NEWEL_W / 2;
      const x1 = NEWELS[i + 1] - NEWEL_W / 2;
      const lo = baseLine(x0, x1);
      const broken = pieces && x0 < ga && x1 > gb;
      if (!broken) {
        balustradeRun(b, x0, x1, lo, z, iron);
        continue;
      }
      balustradeRun(b, x0, ga, lo, z, iron);
      balustradeRun(b, gb, x1, lo, z, iron);
      // over the gap: two pieces, split at a ragged place, each with its stretch of handrail
      const gm = (ga + gb) / 2 + rng.range(-0.25, 0.25);
      for (const [a, c] of [[ga, gm], [gm, gb]]) {
        const pb = new GeoBatch();
        pb.geo('wood', railGeometry(linePoints(a, c, handY), 0.11, 0.09, z), hand);
        balustradeRun(pb, a, c, lo, z, iron, 0.45);
        pieces.push({ batch: pb, kind: 'rail', side: s, stay: false, len: c - a, x0: a, x1: c });
      }
      if (edges) {
        railStub(edges, rng, ga, z, handY(ga), -1);
        railStub(edges, rng, gb, z, handY(gb), 1);
        railStub(edges, rng, ga, z, lo(ga), -1, 0.05, 0.07);
        railStub(edges, rng, gb, z, lo(gb), 1, 0.05, 0.07);
        // a bent strap of the ironwork left hanging off each end
        for (const [x, d] of [[ga, 1], [gb, -1]]) {
          const y = (lo(x) + handY(x)) / 2;
          edges.cyl('iron', 0.006, [x, y + 0.1, z], [x + d * 0.12, y - 0.12, z + s * 0.04], { seg: 4, rect: satlasRect('black') });
          edges.cyl('iron', 0.006, [x + d * 0.12, y - 0.12, z + s * 0.04], [x + d * 0.05, y - 0.33, z + s * 0.1], { seg: 4, rect: satlasRect('black') });
        }
      }
    }
    // ---- newel posts
    NEWELS.forEach((nx, i) => {
      const base = stairHeightAt(nx);
      const foot = i === 0;
      const top = foot ? base + 1.22 : railY(nx) + 0.12;
      const h = NEWEL_W / 2;
      b.box('wood', nx - h - 0.03, base, z - h - 0.03, nx + h + 0.03, base + 0.22, z + h + 0.03, { uv: 0.4, tint: 0x4a2010, skip: 'ny' });
      b.box('wood', nx - h, base + 0.22, z - h, nx + h, top - 0.07, z + h, { uv: 0.4, tint: 0x62301a, skip: 'ny', grad: [0.8, 1] });
      for (const [face, ox, oz] of [['-x', -h - 0.001, 0], ['+x', h + 0.001, 0], ['-z', 0, -h - 0.001], ['+z', 0, h + 0.001]]) {
        const cy = (base + 0.3 + top - 0.15) / 2;
        b.quad('brass', face, nx + ox, cy, z + oz, 0.12, top - 0.15 - base - 0.3, { tint: 0x9a7438 });
      }
      b.box('wood', nx - h - 0.035, top - 0.07, z - h - 0.035, nx + h + 0.035, top, z + h + 0.035, { uv: 0.4, tint: 0x4a2010 });
      if (!foot) b.geo('brass', new THREE.SphereGeometry(0.07, 10, 7), { at: [nx, top + 0.07, z], tint: BRASS });
    });
  }
  buildFigure(b, NEWELS[0], 1.22, -SZ);
  buildUrn(b, NEWELS[0], 1.22, SZ);
}

/** A timber of section w x h along p0 -> p1 in the plane z (its top edge on the line), into key. */
function beam(b, key, x0, y0, x1, y1, z, w, h, tint) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const a = Math.atan2(y1 - y0, x1 - x0);
  const g = new THREE.BoxGeometry(len, h, w).translate(len / 2, -h / 2, 0);
  b.geo(key, g, { at: [x0, y0, z], rot: [0, 0, a], tint, grad: [0.6, 1] });
}

/** A strip of cloth hanging from a top edge (along z from za to zb at x, y) down by len(z), into both faces. */
function hangingCloth(b, x, y, za, zb, len, bulge, rng, nu = 8, nv = 7) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = j / nv;
      const z = za + (zb - za) * u + (j > 0 ? rng.range(-0.02, 0.02) : 0);
      const L = len(u) * v;
      const xx = x - bulge * Math.sin(v * Math.PI * 0.9) * (0.7 + 0.3 * Math.sin(u * 7.1)) + (j === nv ? rng.range(-0.03, 0.03) : 0);
      pos.push(xx, y - L, z);
      uv.push(z / 2.4 + 0.5, (y - L) / 0.6);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const c = a + nu + 1;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  for (const flip of [false, true]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.geo('runner', g, { flip, tint: 0xb0a0a0 });
  }
}

/** The under-stair space of the second flight, and the broken edges of the hole (all under the stepped surface). */
export function buildCavity(b) {
  const rng = new RNG(6634);
  const xa = STAIR.f2x0;
  const xb = STAIR.f2x1;
  const slope = (x) => stairSlopeAt(x);
  // ---- the space: the B deck floor, rough boarding on the walls, the faces under the two landings
  b.quad('floor', '+y', (xa + xb) / 2, 0.002, 0, xb - xa, HZ * 2, { uv: 2.4, tint: 0x1c1814 });
  for (const s of [-1, 1]) {
    b.geo('wood', wallBand([xa, xb], () => 0, (x) => slope(x) - 0.06, s * (HZ - 0.012), -s), { tint: ROUGH, uv: [1.2, 1.2] });
  }
  b.quad('wood', '+x', xa + 0.002, (STAIR.landY - 0.3) / 2, 0, HZ * 2, STAIR.landY - 0.3, { uv: 1.2, tint: ROUGH });
  b.quad('wood', '-x', xb - 0.002, (STAIR.topY - 0.3) / 2, 0, HZ * 2, STAIR.topY - 0.3, { uv: 1.2, tint: ROUGH });
  // ---- carriages: four rough timbers under the treads, snapped off at the hole (ragged lengths)
  const CZ = [-1.95, -0.65, 0.65, 1.95];
  CZ.forEach((z, i) => {
    // (their tops CT under the nosing line: wholly under every tread, so the snapped ends never stand above the lip)
    const nearEnd = GAP.x0 + [0.08, 0.24, 0.14, 0.04][i];
    const farEnd = GAP.x1 - [0.12, 0.05, 0.0, 0.2][i];
    beam(b, 'wood', xa, slope(xa) - CT, nearEnd, slope(nearEnd) - CT, z, 0.08, 0.22, ROUGH);
    if (i !== 2) beam(b, 'wood', farEnd, slope(farEnd) - CT, xb, slope(xb) - CT, z, 0.08, 0.22, ROUGH);
    // splintered tips
    for (const [x, d] of [[nearEnd, 1], [i !== 2 ? farEnd : null, -1]]) {
      if (x === null) continue;
      for (let k = 0; k < 4; k++) {
        const L = rng.range(0.05, 0.16);
        const g = new THREE.BoxGeometry(L, rng.range(0.02, 0.05), rng.range(0.015, 0.03)).translate((d * L) / 2, 0, 0);
        b.geo('wood', g, { at: [x, slope(x) - CT - 0.01 - rng.range(0, 0.16), z + rng.range(-0.03, 0.03)], rot: [0, rng.range(-0.3, 0.3), Math.atan(0.567) + rng.range(-0.4, 0.4)], tint: RAW });
      }
    }
  });
  // the third carriage tore away at its upper end and hangs from it into the cavity
  {
    const x = GAP.x1;
    const y = slope(x) - CT;
    const a = 1.05; // below the horizontal, hanging aft into the hole
    const L = 1.25;
    beam(b, 'wood', x - Math.cos(a) * L, y - Math.sin(a) * L, x, y, CZ[2], 0.08, 0.22, ROUGH);
    beam(b, 'wood', x, y, xb, slope(xb) - CT, CZ[2], 0.08, 0.22, ROUGH);
  }
  // ---- bridging joists between the carriages at both edges (some snapped)
  for (const [x, yOff] of [[GAP.x0 - 0.05, -CT - 0.24], [GAP.x1 + 0.08, -CT - 0.24]]) {
    for (let i = 0; i + 1 < CZ.length; i++) {
      if (x > GAP.x1 && i === 1) continue;
      const y = slope(x) + yOff;
      const tilt = i === 2 && x < GAP.x1 ? -0.5 : 0;
      b.geo('wood', new THREE.BoxGeometry(0.06, 0.12, CZ[i + 1] - CZ[i] - 0.08), { at: [x, y, (CZ[i] + CZ[i + 1]) / 2], rot: [tilt, 0, 0], tint: ROUGH });
    }
  }
  // ---- the back of the last tread left below the hole (its end grain) and splinters off it; the same under the first
  // tread above it
  b.quad('wood', '+x', GAP.x0, GAP.yNear - RISE / 2, 0, HZ * 2, RISE, { uv: 0.5, tint: 0x4a2a18 });
  for (let i = 0; i < 26; i++) {
    const z = rng.range(-HZ + 0.1, HZ - 0.1);
    const L = rng.range(0.04, 0.22);
    const g = new THREE.BoxGeometry(L, rng.range(0.01, 0.03), rng.range(0.02, 0.06)).translate(L / 2, 0, 0);
    b.geo('wood', g, { at: [GAP.x0, GAP.yNear - rng.range(0.01, 0.15), z], rot: [rng.range(-0.2, 0.2), rng.range(-0.3, 0.3), -rng.range(0, 0.35)], tint: i % 3 ? RAW : TREAD_TINT });
  }
  for (let i = 0; i < 20; i++) {
    const z = rng.range(-HZ + 0.1, HZ - 0.1);
    const L = rng.range(0.04, 0.18);
    const g = new THREE.BoxGeometry(L, rng.range(0.01, 0.03), rng.range(0.02, 0.06)).translate(-L / 2, 0, 0);
    b.geo('wood', g, { at: [GAP.x1, GAP.yFar - RISE - rng.range(0.005, 0.12), z], rot: [rng.range(-0.2, 0.2), rng.range(-0.3, 0.3), rng.range(0, 0.4)], tint: i % 3 ? RAW : TREAD_TINT });
  }
  // ---- lath and plaster torn from the soffit, hanging at both edges
  for (const [x0, x1] of [[xa + 0.1, GAP.x0 + 0.05], [GAP.x1 - 0.05, xb - 0.1]]) {
    for (let i = 0; i < 14; i++) {
      const x = rng.range(x0, x1);
      if (Math.abs(x - GAP.x0) > 0.35 && Math.abs(x - GAP.x1) > 0.35) continue;
      const z = rng.range(-HZ + 0.15, HZ - 0.15);
      const L = rng.range(0.15, 0.55);
      const top = slope(x) - CT - 0.22;
      const g = new THREE.BoxGeometry(0.012, L, rng.range(0.025, 0.04)).translate(0, -L / 2, 0);
      b.geo('wood', g, { at: [x, top, z], rot: [rng.range(-0.25, 0.25), 0, rng.range(-0.35, 0.35)], tint: 0x9a7650 });
      if (i % 2) b.geo('ceiling', new THREE.BoxGeometry(rng.range(0.08, 0.2), 0.025, rng.range(0.06, 0.18)), { at: [x, top - L * rng.range(0.3, 0.9), z], rot: [rng.range(-0.6, 0.6), rng.range(0, 3), rng.range(-0.8, 0.8)], tint: 0xb8ac98 });
    }
  }
  // ---- the torn carpet: a long tongue hanging from the upper edge, a ragged flap over the lower
  hangingCloth(b, GAP.x1 - 0.012, GAP.yFar - RISE, -0.95, 0.75, (u) => 0.85 + 0.45 * Math.sin(u * 2.6 + 0.4) + 0.1 * Math.sin(u * 13), 0.1, rng);
  hangingCloth(b, GAP.x0 + 0.004, GAP.yNear + RUNNER_T - 0.002, -RUNNER_HALF, RUNNER_HALF, (u) => 0.12 + 0.12 * Math.sin(u * 9.3) + 0.08 * Math.sin(u * 3.1 + 1), -0.04, rng, 10, 3);
  // ---- stair rods left hanging by one clip, bent
  for (const [z, L1, L2] of [[-0.6, 0.35, 0.3], [0.9, 0.5, 0.2], [1.25, 0.25, 0.35]]) {
    const x = GAP.x1 - 0.016;
    const y = GAP.yFar - RISE + 0.014;
    const p1 = [x - 0.04, y - L1, z + 0.12];
    b.cyl('brass', 0.007, [x, y, z], p1, { seg: 5, tint: BRASS });
    b.cyl('brass', 0.007, p1, [p1[0] - 0.12, p1[1] - L2 * 0.7, p1[2] + L2 * 0.6], { seg: 5, tint: BRASS });
  }
  b.cyl('brass', 0.007, [GAP.x0 + 0.01, GAP.yNear - RISE + 0.02, -0.3], [GAP.x0 + 0.2, GAP.yNear - 0.25, 0.25], { seg: 5, tint: BRASS });
}

/** A robed bronze cherub holding a lamp up (the lamp's glass is drawn by GrandStair with the glow material). */
function buildFigure(b, x, y, z) {
  const t = { tint: BRONZE };
  b.lathe('brass', [[0.12, 0], [0.13, 0.04], [0.1, 0.06], [0.11, 0.2], [0.085, 0.42], [0.07, 0.5], [0.095, 0.56], [0.05, 0.62]], { at: [x, y, z], seg: 10, ...t });
  b.geo('brass', new THREE.SphereGeometry(0.075, 10, 8), { at: [x, y + 0.7, z], ...t });
  b.geo('brass', new THREE.SphereGeometry(0.035, 6, 5), { at: [x - 0.02, y + 0.77, z], ...t });
  b.cyl('brass', 0.026, [x, y + 0.57, z + 0.07], [x + 0.05, y + 0.98, z + 0.04], { seg: 6, ...t });
  b.cyl('brass', 0.024, [x, y + 0.56, z - 0.08], [x + 0.06, y + 0.36, z - 0.1], { seg: 6, ...t });
  b.lathe('brass', [[0.012, 0], [0.05, 0.04], [0.06, 0.06]], { at: [FIGURE_LAMP.x, y + 0.98, z + 0.04 - 0.04], seg: 10, tint: BRASS });
  b.cyl('brass', 0.008, [FIGURE_LAMP.x, FIGURE_LAMP.y + 0.08, z], [FIGURE_LAMP.x, FIGURE_LAMP.y + 0.13, z], { seg: 5, tint: BRASS });
}

function buildUrn(b, x, y, z) {
  b.lathe('brass', [[0.06, 0], [0.09, 0.05], [0.05, 0.1], [0.11, 0.2], [0.12, 0.28], [0.07, 0.36], [0.09, 0.4], [0.02, 0.48]], { at: [x, y, z], seg: 12, tint: BRONZE });
}
