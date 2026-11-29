// The ship's side below the deck edge, so that looking over the rail there is a ship under you: the white plating of
// the boat deck's own fascia, the promenade deck's long openings (a dark gallery with a lamp or two still burning),
// B deck's square windows, the gold line, then the dark hull with rows of portholes (some lit) going down into the sea.

import * as THREE from 'three';
import { HZ, SIDE } from '../layout.js';
import { atlasRect } from '../paint.js';

const FACE = HZ; // the plating's face

export function buildSide(b, rng) {
  const { x0, x1 } = SIDE;
  const P = SIDE.promenade;
  // ---- the fascia under the deck edge and the band above the openings
  b.box('plate', x0, P.open1, FACE - 0.1, x1, 0, FACE, { uv: 2, sx: 20, skip: 'ny', grad: [0.75, 1] });
  // a rubbing moulding at the deck line, catching the moon
  b.box('paint', x0, -0.32, FACE, x1, -0.22, FACE + 0.05, { tint: 0xd8d4c8, sx: 10 });

  // ---- A deck: the promenade openings, piers between them, the bulwark below
  const openings = [];
  for (let x = x0 + 1.2; x + P.width < x1 - 0.5; x += P.pitch) openings.push(x);
  let px = x0;
  for (const ox of openings) {
    b.box('plate', px, P.open0, FACE - 0.1, ox, P.open1, FACE, { uv: 2, skip: 'ny py' });
    px = ox + P.width;
  }
  b.box('plate', px, P.open0, FACE - 0.1, x1, P.open1, FACE, { uv: 2, skip: 'ny py' });
  for (const ox of openings) {
    // the sill of the opening
    b.box('plate', ox, P.open0 - 0.05, FACE - 0.1, ox + P.width, P.open0, FACE + 0.03, { uv: 2, tint: 0xd0ccc0 });
  }
  b.box('plate', x0, SIDE.stripe, FACE - 0.1, x1, P.open0, FACE, { uv: 2, sx: 20, skip: 'py ny' });
  // the gallery behind the openings: its deck, its inner wall, its ceiling, dark
  const back = FACE - 2.4;
  b.box('deck', x0, P.floor - 0.1, back, x1, P.floor, FACE - 0.1, { uv: [4, 2], tint: 0x4a4a4a, sx: 12 });
  b.quad('plate', '+z', (x0 + x1) / 2, (P.floor + -0.3) / 2, back, x1 - x0, -0.3 - P.floor, { uv: 2, tint: 0x6a6660, seg: [24, 1] });
  b.quad('plate', '-y', (x0 + x1) / 2, -0.3, (back + FACE) / 2, x1 - x0, FACE - back, { uv: 2, tint: 0x4a4844 });
  // its lamps (most out) and the doors and windows of the inner wall
  for (let x = x0 + 2; x < x1 - 1; x += 4.4) {
    const lit = rng.chance(0.3);
    b.quad(lit ? 'lit' : 'glass', '+z', x, -0.62, back + 0.03, 0.18, 0.18, { rect: atlasRect(lit ? 'lampLit' : 'lampDead', 4) });
    b.quad(rng.chance(0.35) ? 'lit' : 'glass', '+z', x + 2.2, -1.5, back + 0.02, 0.7, 0.75, { rect: atlasRect('window', 3), tint: 0xffffff });
  }
  // stanchions of the promenade's inner rail, glimpsed
  for (let x = x0 + 0.6; x < x1; x += 1.3) b.cyl('paint', 0.02, [x, P.floor, FACE - 0.3], [x, P.floor + 1.0, FACE - 0.3], { seg: 4, open: true, tint: 0xc8c4b8 });
  b.box('wood', x0, P.floor + 0.97, FACE - 0.34, x1, P.floor + 1.03, FACE - 0.26, { uv: 1, sx: 6 });

  // ---- B deck: a row of square windows in the white plating
  const BW = SIDE.bDeck;
  for (let x = x0 + 0.8; x < x1 - 0.5; x += BW.pitch) {
    const lit = rng.chance(0.38);
    const cx = x + 0.3;
    const cy = (BW.y0 + BW.y1) / 2;
    b.box('paint', cx - 0.36, BW.y0 - 0.06, FACE, cx + 0.36, BW.y1 + 0.06, FACE + 0.025, { tint: 0xcfcab8, skip: 'nz' });
    b.quad(lit ? 'lit' : 'glass', '+z', cx, cy, FACE + 0.027, 0.6, BW.y1 - BW.y0, { rect: atlasRect('window', 3) });
  }

  // ---- the gold line and the hull
  b.box('paint', x0, SIDE.stripe - 0.16, FACE, x1, SIDE.stripe, FACE + 0.06, { tint: 0xc9a24a, sx: 10 });
  b.box('hull', x0, SIDE.bottom, FACE - 0.1, x1, SIDE.stripe - 0.16, FACE + 0.05, { uv: 4, sx: 24, skip: 'py' });
  b.shade((x, y, z) => (z > FACE - 0.2 && y < SIDE.stripe ? 0.55 + 0.45 * Math.min(1, Math.max(0, (y - SIDE.bottom) / (SIDE.stripe - SIDE.bottom))) : 1), ['hull']);
  // portholes: a brass rim, glass lit or dark
  const [u0, v0, u1, v1] = atlasRect('porthole', 4);
  for (const [row, y] of SIDE.ports.entries()) {
    for (let x = x0 + 0.7 + (row % 2) * 0.6; x < x1 - 0.4; x += SIDE.portPitch) {
      if (rng.chance(0.08)) continue;
      b.geo('paint', new THREE.RingGeometry(SIDE.portR, SIDE.portR + 0.06, 8, 1), { at: [x, y, FACE + 0.07], tint: 0x9a7a44 });
      const lit = rng.chance(row === 0 ? 0.45 : 0.3);
      const disc = new THREE.CircleGeometry(SIDE.portR, 8);
      const uv = disc.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
      b.geo(lit ? 'lit' : 'glass', disc, { at: [x, y, FACE + 0.065] });
    }
  }
}
