// The galley behind the starboard wall of the Part 5 passage, seen burning through the serving hatch and the door:
// red quarry tiles, white tiled walls gone brown and black with smoke, the long cast-iron range under its hood along
// the ship's side, a rail of copper pans in front of it, shelves of stores on the aft wall, a steel-topped table, the
// big stockpot knocked over by the hatch. Appended to the static batch in passage-local metres.
//
//   buildGalley(b, rng)
//   bakeGalley(b)            soot: everything is smoke-blackened, worst high up
//   GALLEY_FURNITURE         where the burning things are (Fire.js puts its flames there)

import * as THREE from 'three';
import { TINT } from '../../cabin/build/room.js';
import { solidPieces } from './geo.js';
import { gatlasRect } from '../paint.js';
import { GAL, HATCH, GDOOR, STBD, WT } from '../layout.js';

export const GALLEY_FURNITURE = {
  range: { x0: GAL.x0 + 0.35, x1: GAL.x1 - 0.5, z0: GAL.z1 - 0.8, z1: GAL.z1, top: 0.88 },
  shelves: { x: GAL.x0, z0: GAL.z0 + 0.55, z1: GAL.z1 - 0.95, depth: 0.34, ys: [0.95, 1.38, 1.8] },
  table: { x0: GAL.x0 + 1.3, x1: GAL.x0 + 3.0, z0: GAL.z0 + 1.0, z1: GAL.z0 + 1.65, top: 0.9 },
  pot: { x: (HATCH.x0 + HATCH.x1) / 2 + 0.25, z: GAL.z0 + 0.55 },
};

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function tiledWall(b, facing, a0, a1, plane, axis, openings = []) {
  const top = GAL.h;
  for (const p of solidPieces(a0, a1, top, openings)) {
    const mid = (p.a0 + p.a1) / 2;
    const w = p.a1 - p.a0;
    const put = (key, y0, y1, o) => {
      if (y1 - y0 < 0.002) return;
      const cx = axis === 'x' ? mid : plane;
      const cz = axis === 'x' ? plane : mid;
      b.quad(key, facing, cx, (y0 + y1) / 2, cz, w, y1 - y0, { seg: [Math.max(1, Math.ceil(w / 0.4)), Math.max(1, Math.ceil((y1 - y0) / 0.4))], ...o });
    };
    put('tiles', p.y0, Math.min(p.y1, 1.65), { uv: 0.6 });
    put('paint', Math.max(p.y0, 1.65), p.y1, { tint: 0xb8b0a0 });
  }
}

export function buildGalley(b, rng) {
  const { x0, x1, z0, z1, h } = GAL;
  // floor, ceiling
  b.quad('tiles', '+y', (x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 0.6, tint: 0xa05038, seg: [8, 6] });
  b.quad('paint', '-y', (x0 + x1) / 2, h, (z0 + z1) / 2, x1 - x0, z1 - z0, { tint: 0x6a6258, seg: [6, 5] });
  // walls: aft, bow, the ship's side, and the back of the passage wall (with the hatch and the door)
  tiledWall(b, '+x', z0, z1, x0, 'z');
  tiledWall(b, '-x', z0, z1, x1, 'z');
  tiledWall(b, '-z', x0, x1, z1, 'x');
  tiledWall(b, '+z', x0, x1, z0, 'x', [
    { a0: HATCH.x0, a1: HATCH.x1, y0: HATCH.y0, y1: HATCH.y1 },
    { a0: GDOOR.x0, a1: GDOOR.x1, y0: 0, y1: GDOOR.height },
  ]);
  // the wall's top between the passage ceiling and the galley's (seen through the hatch)
  b.box('paint', x0, 2.4, STBD, x1, h, STBD + WT, { tint: 0x5a544a });

  // the range: cast iron, oven doors with brass handles, a steel top; the hood over it and its flue
  const R = GALLEY_FURNITURE.range;
  b.box('iron', R.x0, 0, R.z0, R.x1, R.top - 0.03, R.z1, { uv: 0.4, tint: 0x2a2826, skip: 'ny', sx: 4 });
  b.box('iron', R.x0 - 0.03, R.top - 0.03, R.z0 - 0.04, R.x1 + 0.03, R.top, R.z1, { uv: 0.4, tint: 0x4a4844, sx: 4 });
  const ovens = 4;
  for (let i = 0; i < ovens; i++) {
    const ox0 = R.x0 + 0.08 + (i * (R.x1 - R.x0 - 0.16)) / ovens;
    const ox1 = ox0 + (R.x1 - R.x0 - 0.16) / ovens - 0.08;
    b.box('iron', ox0, 0.18, R.z0 - 0.02, ox1, 0.68, R.z0, { tint: 0x1c1a18 });
    b.cyl('brass', 0.012, [ox0 + 0.06, 0.6, R.z0 - 0.05], [ox1 - 0.06, 0.6, R.z0 - 0.05], { seg: 6, tint: 0xb08a40 });
    for (const x of [ox0 + 0.06, ox1 - 0.06]) b.cyl('brass', 0.008, [x, 0.6, R.z0 - 0.05], [x, 0.6, R.z0], { seg: 5, tint: 0xb08a40 });
  }
  // pots on the range top (one boiled over, one knocked aside)
  for (let i = 0; i < 4; i++) {
    const px = R.x0 + 0.4 + i * 0.75 + rng.range(-0.1, 0.1);
    const r = rng.range(0.13, 0.2);
    b.lathe('iron', [[0.001, 0], [r, 0], [r, r * 1.3], [r * 1.05, r * 1.32], [0.001, r * 1.32]], { at: [px, R.top, (R.z0 + R.z1) / 2 + rng.range(-0.1, 0.1)], seg: 12, tint: 0x3a3632 });
  }
  b.box('paint', R.x0 - 0.05, 1.95, R.z0 - 0.25, R.x1 + 0.05, 2.05, z1, { tint: 0x5a5650 });
  b.geo('paint', new THREE.CylinderGeometry(0.5, 1.0, 0.36, 4, 1, true).rotateY(Math.PI / 4).scale(R.x1 - R.x0, 1, 0.55), { at: [(R.x0 + R.x1) / 2, 2.23, z1 - 0.38], tint: 0x4a4640 });
  b.cyl('paint', 0.16, [(R.x0 + R.x1) / 2, 2.4, z1 - 0.35], [(R.x0 + R.x1) / 2, h, z1 - 0.35], { seg: 10, tint: 0x3a3632 });

  // the rail of copper pans in front of the hood
  const ry = 1.92;
  const rz = R.z0 - 0.28;
  b.cyl('brass', 0.014, [R.x0 + 0.1, ry, rz], [R.x1 - 0.1, ry, rz], { seg: 6, tint: 0x9a8060 });
  for (const x of [R.x0 + 0.1, R.x1 - 0.1]) b.cyl('brass', 0.01, [x, ry, rz], [x, h, rz], { seg: 5, tint: 0x6a5a48 });
  const npans = 7;
  for (let i = 0; i < npans; i++) {
    if (i === 4) continue; // one has fallen
    const px = R.x0 + 0.3 + (i * (R.x1 - R.x0 - 0.6)) / (npans - 1);
    const r = rng.range(0.1, 0.16);
    const swing = rng.range(-0.25, 0.25);
    const top = ry - 0.04;
    b.cyl('brass', 0.005, [px, ry, rz], [px + Math.sin(swing) * 0.05, top, rz], { seg: 3, tint: 0x6a5a48 });
    // a pan hanging by its handle, its bowl below, the handle up
    const len = r * 1.6;
    b.cyl('brass', 0.012, [px + Math.sin(swing) * 0.05, top, rz], [px + Math.sin(swing) * len, top - len, rz + 0.02], { seg: 5, tint: 0xb06a38 });
    b.lathe('brass', [[0.001, 0], [r * 0.85, 0], [r, r * 0.55], [r * 1.02, r * 0.58]], { at: [px + Math.sin(swing) * len, top - len - r, rz + 0.05], rot: [Math.PI / 2 - 0.15, 0, swing], seg: 12, tint: 0xc0703a });
  }

  // shelves on the aft wall with stores (tins, jars, boxes)
  const S = GALLEY_FURNITURE.shelves;
  for (const y of S.ys) {
    b.box('wood', S.x, y - 0.03, S.z0, S.x + S.depth, y, S.z1, { uv: 0.5, tint: 0x6a4a30 });
    for (let z = S.z0 + 0.08; z < S.z1 - 0.08; z += rng.range(0.1, 0.2)) {
      const kind = rng.int(0, 2);
      const sx = S.x + rng.range(0.08, S.depth - 0.08);
      if (kind === 0) b.cyl('brass', rng.range(0.04, 0.06), [sx, y, z], [sx, y + rng.range(0.1, 0.18), z], { seg: 8, tint: rng.pick([0xb0a890, 0x8a6a40, 0x6a7a80]) });
      else if (kind === 1) b.box('paint', sx - 0.06, y, z - 0.05, sx + 0.06, y + rng.range(0.12, 0.26), z + 0.05, { tint: rng.pick([0xc0a070, 0x9a5a3a, 0xd0c8b0]) });
      else b.cyl('paint', 0.05, [sx, y, z], [sx, y + 0.16, z], { seg: 8, tint: 0x8a9a8a });
    }
  }
  for (const z of [S.z0 + 0.02, S.z1 - 0.02]) b.box('wood', S.x, 0, z - 0.02, S.x + S.depth, S.ys[2] + 0.05, z + 0.02, { uv: 0.5, tint: 0x5a3a22 });

  // the table: steel top on wooden legs, a chopping board and knocked-over things
  const T = GALLEY_FURNITURE.table;
  b.box('brass', T.x0, T.top - 0.04, T.z0, T.x1, T.top, T.z1, { tint: TINT.nickel });
  for (const x of [T.x0 + 0.05, T.x1 - 0.05]) for (const z of [T.z0 + 0.05, T.z1 - 0.05]) b.box('wood', x - 0.03, 0, z - 0.03, x + 0.03, T.top - 0.04, z + 0.03, { uv: 0.5, tint: 0x6a4a30, skip: 'ny' });
  b.box('wood', T.x0 + 0.3, T.top, T.z0 + 0.1, T.x0 + 0.75, T.top + 0.03, T.z0 + 0.42, { uv: 0.4, tint: 0xb08a5a });

  // the stockpot on its side by the hatch, its contents spread on the tiles
  const P = GALLEY_FURNITURE.pot;
  b.lathe('brass', [[0.001, 0], [0.24, 0], [0.25, 0.5], [0.27, 0.52], [0.25, 0.53], [0.23, 0.04], [0.001, 0.04]], { at: [P.x, 0.25, P.z], rot: [0, 0, Math.PI / 2 + 0.05], seg: 14, tint: TINT.nickel });
  b.quad('decal', '+y', P.x - 0.6, 0.004, P.z + 0.2, 1.1, 0.8, { rect: gatlasRect('stain', 2), tint: 0x3a2a14, spin: 0.4 });
  // a pan fallen off the rail onto the floor
  b.lathe('brass', [[0.001, 0], [0.13, 0], [0.15, 0.08]], { at: [9.4, 0.01, R.z0 - 0.6], rot: [0.1, 0, 0.2], seg: 12, tint: 0xc0703a });
}

export function bakeGalley(b) {
  b.shade((x, y, z) => {
    if (!(z > STBD + 0.02 && x > GAL.x0 - 0.05 && x < GAL.x1 + 0.05)) return 1;
    const up = smooth(0.5, GAL.h, y);
    const corner = Math.min(x - GAL.x0, GAL.x1 - x, z - GAL.z0, GAL.z1 - z);
    return (0.62 - 0.42 * up) * (0.75 + 0.25 * smooth(0, 0.4, corner));
  });
}
