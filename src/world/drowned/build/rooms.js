// The rooms off the passage (Part 5): the ship's shop (port, third compartment), the galley (starboard, last
// compartment) with its range and hood, the collapse that blocks the passage, the stair in its well to port of the
// passage's end and the deck above it: the upper landing (all of it under water and no longer visited since WP30).
// Static geometry into a GeoBatch.
//
//   buildShop(b, rng)  buildGalley(b, rng)  buildCollapse(b, rng)  buildStair(b)
//   POT_HOOKS          where the galley's hanging pots hang from (Galley pots in Props.js)

import * as THREE from 'three';
import { L, HZ, H, END, RISE, SHOP, GALLEY, COLLAPSE, STAIR, WIRELESS_DOOR, tread } from '../layout.js';
import { datlasRect, goodsRect } from '../paint.js';

const ceil = (b, x0, x1, z0, z1, key = 'ceiling', y = H, tint) => {
  if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
  b.quad(key, '-y', (x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 1, tint, seg: [Math.max(1, Math.round((x1 - x0) / 0.8)), Math.max(1, Math.round((z1 - z0) / 0.8))] });
};

// ------------------------------------------------------------------------------------------------ the shop
export function buildShop(b, rng) {
  const { x0, x1, z0, z1, win, door } = SHOP;
  const xc = (x0 + x1) / 2;
  const zc = (z0 + z1) / 2;
  // floor (parquet), walls, deck head
  b.quad('wood', '+y', xc, 0, zc, x1 - x0, z1 - z0, { uv: [0.5, 0.12], tint: 0x8a5a36, seg: [6, 4] });
  b.quad('wainscot', '+z', xc, 0.475, z0, x1 - x0, 0.95, { uv: [0.6, 1] });
  b.quad('wall', '+z', xc, 1.67, z0, x1 - x0, 1.46, { uv: [0.9, 1.34], off: [0, -0.95 / 1.34] });
  for (const [x, f] of [
    [x0, '+x'],
    [x1, '-x'],
  ]) {
    b.quad('wainscot', f, x, 0.475, zc, z1 - z0, 0.95, { uv: [0.6, 1] });
    b.quad('wall', f, x, 1.67, zc, z1 - z0, 1.46, { uv: [0.9, 1.34], off: [0, -0.95 / 1.34] });
  }
  // the inside of the front wall, round the window and the door
  const fz = z1;
  const front = (a, c, y0, y1) => {
    if (c - a < 0.01 || y1 - y0 < 0.01) return;
    b.quad('wall', '-z', (a + c) / 2, (y0 + y1) / 2, fz, c - a, y1 - y0, { uv: [0.9, 1.34] });
  };
  front(x0, win.x0, 0, H);
  front(win.x0, win.x1, 0, win.y0);
  front(win.x0, win.x1, win.y1, H);
  front(win.x1, door.x0, 0, H);
  front(door.x0, door.x1, door.top, H);
  front(door.x1, x1, 0, H);
  // the window's reveal (the wall's thickness) and its frame on both faces
  const t0 = -HZ - 0.15;
  const t1 = -HZ;
  b.box('wood', win.x0 - 0.06, win.y0 - 0.06, t0 - 0.02, win.x1 + 0.06, win.y0, t1 + 0.02, { uv: 0.5, tint: 0x4a2414 });
  b.box('wood', win.x0 - 0.06, win.y1, t0 - 0.02, win.x1 + 0.06, win.y1 + 0.06, t1 + 0.02, { uv: 0.5, tint: 0x4a2414 });
  b.box('wood', win.x0 - 0.06, win.y0, t0 - 0.02, win.x0, win.y1, t1 + 0.02, { uv: 0.5, tint: 0x4a2414 });
  b.box('wood', win.x1, win.y0, t0 - 0.02, win.x1 + 0.06, win.y1, t1 + 0.02, { uv: 0.5, tint: 0x4a2414 });
  b.box('wood', (win.x0 + win.x1) / 2 - 0.03, win.y0, t0, (win.x0 + win.x1) / 2 + 0.03, win.y1, t1, { uv: 0.5, tint: 0x4a2414 });
  // what is left of the plate glass: jagged teeth in the corners of the frame
  const shard = (x, y, w, h, flipX, flipY) => {
    const g = new THREE.BufferGeometry();
    const sx = flipX ? -1 : 1;
    const sy = flipY ? -1 : 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, sx * w, 0, 0, 0, sy * h, 0, sx * w * 0.35, sy * h * 0.45, 0], 3));
    g.setIndex(flipX !== flipY ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]);
    g.computeVertexNormals();
    b.geo('glass', g, { at: [x, y, -HZ - 0.075] });
  };
  shard(win.x0, win.y0, 0.32, 0.5, false, false);
  shard(win.x1 - 0.01, win.y1, 0.4, 0.28, true, true);
  shard((win.x0 + win.x1) / 2 + 0.03, win.y0, 0.22, 0.36, false, false);
  shard((win.x0 + win.x1) / 2 - 0.03, win.y1, 0.3, 0.42, true, true);
  // the shop door, shut: frame, two glazed panels
  b.box('wood', door.x0, 0, t0, door.x1, door.top, t0 + 0.05, { uv: [0.25, 1], tint: 0x5a2a16 });
  b.box('glass', door.x0 + 0.08, 0.9, t0 + 0.05, door.x1 - 0.08, door.top - 0.1, t0 + 0.06, { uv: 1 });
  b.box('wood', door.x0, 0, t1 - 0.05, door.x1, door.top, t1, { uv: [0.25, 1], tint: 0x5a2a16 });
  b.box('brass', door.x0 + 0.05, 0.98, t1 - 0.02, door.x0 + 0.1, 1.04, t1 + 0.04, { uv: 0.2, tint: 0xe0c070 });
  // the sign over the window, in the passage
  b.box('wood', win.x0 - 0.06, 2.07, -HZ, win.x1 + 0.06, 2.38, -HZ + 0.03, { uv: 0.3, tint: 0x1a120c });
  b.quad('atlas', '+z', (win.x0 + win.x1) / 2, 2.225, -HZ + 0.033, win.x1 - win.x0 - 0.04, 0.28, { rect: datlasRect('shop') });
  // deck head with a dead lamp
  ceil(b, x0, x1, z0, z1);
  b.geo('brass', new THREE.TorusGeometry(0.17, 0.013, 6, 18).rotateX(Math.PI / 2), { at: [xc, H - 0.08, zc], tint: 0xc8a050 });
  b.geo('glass', new THREE.SphereGeometry(0.16, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.5, 1), { at: [xc, H - 0.08, zc] });

  // shelves along the back wall, full of goods
  const sx0 = x0 + 0.2;
  const sx1 = x1 - 0.2;
  const sz0 = z0;
  const sz1 = z0 + 0.36;
  b.box('wood', sx0, 0, sz0, sx1, 0.25, sz1, { uv: 0.5, tint: 0x5a2a16, skip: 'ny nz' });
  b.box('wood', sx0 - 0.04, 0, sz0, sx0, 2.1, sz1, { uv: 0.5, tint: 0x4a2010, skip: 'nz' });
  b.box('wood', sx1, 0, sz0, sx1 + 0.04, 2.1, sz1, { uv: 0.5, tint: 0x4a2010, skip: 'nz' });
  b.box('wood', sx0 - 0.04, 2.1, sz0, sx1 + 0.04, 2.16, sz1 + 0.04, { uv: 0.5, tint: 0x4a2010, skip: 'nz' });
  for (const y of [0.62, 1.0, 1.38, 1.76]) {
    b.box('wood', sx0, y - 0.025, sz0, sx1, y, sz1, { uv: 0.5, tint: 0x6a3420, skip: 'nz' });
    // goods: boxes and tins in ranks, some knocked over, gaps where they fell
    let x = sx0 + 0.04;
    while (x < sx1 - 0.15) {
      const w = rng.range(0.1, 0.22);
      const h = rng.range(0.1, 0.28);
      const d = rng.range(0.14, 0.26);
      if (rng.chance(0.18)) {
        x += w + 0.05;
        continue;
      }
      const i = rng.int(0, 7);
      const lying = rng.chance(0.12);
      const bw = Math.min(w, sx1 - 0.05 - x);
      if (lying) b.geo('atlas', new THREE.BoxGeometry(h, bw * 0.8, d), { at: [x + h / 2, y + bw * 0.4, sz1 - d / 2 - 0.02], rect: goodsRect(i) });
      else b.geo('atlas', new THREE.BoxGeometry(bw, h, d), { at: [x + bw / 2, y + h / 2, sz1 - d / 2 - 0.02], rect: goodsRect(i), rot: [0, rng.range(-0.15, 0.15), 0] });
      x += bw + rng.range(0.01, 0.04);
    }
  }
  // the counter, glass-fronted, a till on it
  const cz0 = z0 + 1.05;
  const cz1 = cz0 + 0.5;
  b.box('wood', x0 + 0.6, 0, cz0, x1 - 1.0, 0.95, cz1, { uv: 0.5, tint: 0x5a2a16 });
  b.box('wood', x0 + 0.56, 0.95, cz0 - 0.03, x1 - 0.96, 0.99, cz1 + 0.03, { uv: 0.5, tint: 0x7a4024 });
  b.box('glass', x0 + 0.65, 0.4, cz1 + 0.001, x1 - 1.05, 0.9, cz1 + 0.01, { uv: 1 });
  b.box('brass', x0 + 1.0, 0.99, cz0 + 0.1, x0 + 1.34, 1.2, cz0 + 0.4, { uv: 0.2, tint: 0xc8a050 });
  b.box('brass', x0 + 1.03, 1.2, cz0 + 0.12, x0 + 1.31, 1.3, cz0 + 0.25, { uv: 0.2, tint: 0xb89040 });
  for (let i = 0; i < 6; i++) b.geo('atlas', new THREE.BoxGeometry(0.16, 0.06, 0.12), { at: [x0 + 1.6 + i * 0.28, 0.6, cz1 - 0.15], rect: goodsRect((i * 3) % 8) });
  // hat stands by the window, each with its hat: a homburg, a lady's cloche with a ribbon, a boater, a silk topper
  // (no figures: the owner, 29 Nov 2026)
  const hatAt = (x, y, z, kind, tint) => {
    if (kind === 'boater') {
      b.geo('cloth', new THREE.CylinderGeometry(0.17, 0.17, 0.008, 18), { at: [x, y, z], tint });
      b.geo('cloth', new THREE.CylinderGeometry(0.095, 0.095, 0.07, 16), { at: [x, y + 0.038, z], tint });
      b.geo('cloth', new THREE.CylinderGeometry(0.097, 0.097, 0.022, 16, 1, true), { at: [x, y + 0.02, z], tint: 0x1a1a3a });
    } else if (kind === 'cloche') {
      b.geo('cloth', new THREE.SphereGeometry(0.105, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1.05), { at: [x, y, z], tint });
      b.geo('cloth', new THREE.CylinderGeometry(0.135, 0.12, 0.03, 16, 1, true), { at: [x, y - 0.01, z], tint });
      b.geo('cloth', new THREE.CylinderGeometry(0.108, 0.108, 0.022, 16, 1, true), { at: [x, y + 0.02, z], tint: 0xc8a050 });
    } else if (kind === 'topper') {
      b.geo('cloth', new THREE.CylinderGeometry(0.15, 0.15, 0.008, 18), { at: [x, y, z], tint });
      b.geo('cloth', new THREE.CylinderGeometry(0.094, 0.09, 0.16, 16), { at: [x, y + 0.084, z], tint });
    } else {
      b.geo('cloth', new THREE.CylinderGeometry(0.16, 0.16, 0.008, 18).scale(1, 1, 0.9), { at: [x, y, z], tint });
      b.geo('cloth', new THREE.CylinderGeometry(0.085, 0.1, 0.11, 16).scale(1, 1, 1.15), { at: [x, y + 0.058, z], tint });
      b.geo('cloth', new THREE.CylinderGeometry(0.101, 0.101, 0.024, 16, 1, true).scale(1, 1, 1.15), { at: [x, y + 0.016, z], tint: 0x141414 });
    }
  };
  for (const [x, z, h, kind, tint] of [
    [win.x0 + 0.35, z1 - 0.55, 1.42, 'homburg', 0x3a3a34],
    [win.x0 + 1.25, z1 - 0.6, 1.3, 'cloche', 0x6a1e2a],
    [win.x0 + 2.2, z1 - 0.5, 1.48, 'boater', 0xd8c890],
  ]) {
    b.geo('brass', new THREE.CylinderGeometry(0.16, 0.19, 0.04, 16), { at: [x, 0.02, z], tint: 0x9a7a3a });
    b.cyl('brass', 0.014, [x, 0.04, z], [x, h, z], { seg: 6, tint: 0xb89040 });
    b.geo('brass', new THREE.SphereGeometry(0.07, 10, 8).scale(1, 0.7, 1), { at: [x, h + 0.02, z], tint: 0x8a6a30 }); // the hat block
    hatAt(x, h + 0.04, z, kind, tint);
  }
  // a topper on the counter, on its block
  b.geo('brass', new THREE.SphereGeometry(0.06, 10, 8).scale(1, 0.7, 1), { at: [x0 + 2.1, 1.03, z0 + 1.3], tint: 0x8a6a30 });
  hatAt(x0 + 2.1, 1.05, z0 + 1.3, 'topper', 0x0e0e10);
  // one stand down on the floor, a hat box and a scatter of fallen boxes
  b.geo('brass', new THREE.CylinderGeometry(0.16, 0.19, 0.04, 16), { at: [xc + 1.2, 0.17, z1 - 0.9], rot: [0, 0, 1.4], tint: 0x9a7a3a });
  b.cyl('brass', 0.014, [xc + 1.18, 0.16, z1 - 0.9], [xc + 0.2, 0.06, z1 - 1.1], { seg: 6, tint: 0xb89040 });
  b.geo('cloth', new THREE.CylinderGeometry(0.2, 0.2, 0.22, 16), { at: [x0 + 0.5, 0.11, z0 + 0.7], tint: 0x6a2a3a });
  for (let i = 0; i < 9; i++) {
    b.geo('atlas', new THREE.BoxGeometry(0.18, 0.1, 0.14), {
      at: [x0 + 0.4 + rng.range(0, x1 - x0 - 0.8), 0.05, z0 + 0.5 + rng.range(0, 0.45)],
      rot: [0, rng.range(0, 3), rng.chance(0.3) ? Math.PI / 2 : 0],
      rect: goodsRect(rng.int(0, 7)),
    });
  }
  // a rail of evening gowns on the bow wall, hanging limp
  b.cyl('brass', 0.012, [x1 - 0.12, 1.85, z0 + 0.5], [x1 - 0.12, 1.85, z1 - 0.4], { seg: 6, tint: 0xc8a050 });
  for (let i = 0; i < 5; i++) {
    const z = z0 + 0.62 + i * 0.3;
    const tint = [0x5a1018, 0x1a2a4a, 0x0e0e12, 0x6a5a2a, 0x2a4a3a][i];
    b.geo('cloth', new THREE.CylinderGeometry(0.06, 0.2, 1.15, 8, 1, true), { at: [x1 - 0.14, 1.25, z], tint, rot: [0.05 * i, 0, 0] });
  }
}

// ---------------------------------------------------------------------------------------------- the galley
export const POT_HOOKS = [];
{
  const z = GALLEY.z0 + 0.7;
  for (let x = GALLEY.doorIn.x1 + 0.35; x < GALLEY.doorOut.x0 - 0.2; x += 0.42) POT_HOOKS.push({ x, z, y: H - 0.2 });
  for (let x = GALLEY.hood.x0 - 1.4; x < GALLEY.hood.x0 - 0.2; x += 0.4) POT_HOOKS.push({ x, z: GALLEY.hood.z0 + 0.6, y: H - 0.2 });
}
export const HAM = { x: GALLEY.x1 - 0.55, z: GALLEY.z0 + 1.7, y: H - 0.05 };

export function buildGalley(b, rng) {
  const { x0, x1, z0, z1, doorIn, doorOut, doorTop, hood, range } = GALLEY;
  const xc = (x0 + x1) / 2;
  const zc = (z0 + z1) / 2;
  // quarry-tile floor, tiled walls
  b.quad('tiles', '+y', xc, 0, zc, x1 - x0, z1 - z0, { uv: 0.6, tint: 0xb0644a, seg: [8, 4] });
  const tw = (f, x, z, w, y0 = 0, y1 = H) => b.quad('tiles', f, x, (y0 + y1) / 2, z, w, y1 - y0, { uv: 0.6, seg: [Math.max(1, Math.round(w / 0.6)), 3] });
  tw('-z', xc, z1, x1 - x0);
  tw('+x', x0, zc, z1 - z0);
  tw('-x', x1, zc, z1 - z0);
  // the wall shared with the passage, round its two doors
  const inner = (a, c, y0, y1) => {
    if (c - a < 0.01) return;
    b.quad('tiles', '+z', (a + c) / 2, (y0 + y1) / 2, z0, c - a, y1 - y0, { uv: 0.6, seg: [Math.max(1, Math.round((c - a) / 0.6)), 2] });
  };
  inner(x0, doorIn.x0, 0, H);
  inner(doorIn.x0, doorIn.x1, doorTop, H);
  inner(doorIn.x1, doorOut.x0, 0, H);
  inner(doorOut.x0, doorOut.x1, doorTop, H);
  inner(doorOut.x1, x1, 0, H);
  // a dark band of tiles at the foot of the walls
  b.box('paint', x0, 0, z1 - 0.01, x1, 0.15, z1, { uv: 0.4, tint: 0x3a2a20, skip: 'pz ny' });
  // door frames and reveals (both doors), the leaves swung back inside against the wall
  for (const d of [doorIn, doorOut]) {
    b.box('paint', d.x0 - 0.05, 0, HZ - 0.02, d.x0, doorTop + 0.05, z0 + 0.02, { uv: 0.4, tint: 0xd8d4c8 });
    b.box('paint', d.x1, 0, HZ - 0.02, d.x1 + 0.05, doorTop + 0.05, z0 + 0.02, { uv: 0.4, tint: 0xd8d4c8 });
    b.box('paint', d.x0 - 0.05, doorTop, HZ - 0.02, d.x1 + 0.05, doorTop + 0.05, z0 + 0.02, { uv: 0.4, tint: 0xd8d4c8 });
    b.box('paint', d.x0, 0, HZ, d.x1, 0.03, z0, { uv: 0.4, tint: 0x8a8070, skip: 'ny' });
    const hx = d === doorIn ? d.x0 + 0.02 : d.x1 - 0.06;
    b.box('paint', hx, 0.02, z0, hx + 0.04, doorTop - 0.02, z0 + 0.86, { uv: 0.4, tint: 0xe4e0d4 });
    b.geo('chrome', new THREE.TorusGeometry(0.1, 0.02, 6, 16).rotateY(Math.PI / 2), { at: [hx + 0.02, 1.5, z0 + 0.43], tint: 0xc0c0b8 });
    b.geo('glass', new THREE.CircleGeometry(0.09, 14).rotateY(Math.PI / 2), { at: [hx + 0.045, 1.5, z0 + 0.43] });
  }
  b.quad('atlas', '-z', (doorIn.x0 + doorIn.x1) / 2, 2.17, HZ - 0.012, 0.48, 0.18, { rect: datlasRect('galley') });

  // the deck head, round the hood
  ceil(b, x0, hood.x0, z0, z1, 'paint', H, 0xe8e4da);
  ceil(b, hood.x1, x1, z0, z1, 'paint', H, 0xe8e4da);
  ceil(b, hood.x0, hood.x1, z0, hood.z0, 'paint', H, 0xe8e4da);
  ceil(b, hood.x0, hood.x1, hood.z1, z1, 'paint', H, 0xe8e4da);
  // the hood: a stainless canopy over the range, its skirt hanging below the deck head, its throat up into the deck,
  // the flue's black mouth at the top (the air in it: Water.js)
  {
    const { x0: hx0, x1: hx1, z0: hz0, z1: hz1, top, lip } = hood;
    const hxc = (hx0 + hx1) / 2;
    const hzc = (hz0 + hz1) / 2;
    const tint = 0xc8c8c0;
    // skirt (both faces)
    for (const [f, x, z, w] of [
      ['-x', hx1, hzc, hz1 - hz0],
      ['+x', hx0, hzc, hz1 - hz0],
      ['-z', hxc, hz1, hx1 - hx0],
      ['+z', hxc, hz0, hx1 - hx0],
    ]) {
      b.quad('chrome', f, x, (lip + top) / 2, z, w, top - lip, { uv: 0.5, tint, seg: [3, 2] });
    }
    for (const [f, x, z, w] of [
      ['+x', hx1 + 0.01, hzc, hz1 - hz0 + 0.02],
      ['-x', hx0 - 0.01, hzc, hz1 - hz0 + 0.02],
      ['+z', hxc, hz1 + 0.01, hx1 - hx0 + 0.02],
      ['-z', hxc, hz0 - 0.01, hx1 - hx0 + 0.02],
    ]) {
      b.quad('chrome', f, x, (lip + H) / 2, z, w, H - lip, { uv: 0.5, tint });
    }
    for (const [a, c, d, e] of [
      [hx0 - 0.03, hx1 + 0.03, hz0 - 0.03, hz0 + 0.01],
      [hx0 - 0.03, hx1 + 0.03, hz1 - 0.01, hz1 + 0.03],
      [hx0 - 0.03, hx0 + 0.01, hz0, hz1],
      [hx1 - 0.01, hx1 + 0.03, hz0, hz1],
    ]) b.box('chrome', a, lip - 0.03, d, c, lip, e, { uv: 0.5, tint: 0xd8d8d0 });
    b.quad('chrome', '-y', hxc, top, hzc, hx1 - hx0, hz1 - hz0, { uv: 0.5, tint: 0xa0a098 });
    b.quad('paint', '-y', hxc, top - 0.004, hzc, 0.36, 0.36, { uv: 0.5, tint: 0x060606 });
    // grease filters in the throat, slanting
    for (const s of [-1, 1]) b.geo('chrome', new THREE.BoxGeometry(hx1 - hx0 - 0.1, 0.02, 0.36), { at: [hxc, H + 0.12, hzc + s * 0.4], rot: [s * 0.6, 0, 0], tint: 0x7a7a70 });
  }
  // the range: a black cast-iron island, brass rail, oven doors, hot plates
  {
    const { x0: rx0, x1: rx1, z0: rz0, z1: rz1, h } = range;
    b.box('paint', rx0, 0, rz0, rx1, h, rz1, { uv: 0.4, tint: 0x1c1a18 });
    b.box('paint', rx0 - 0.02, h, rz0 - 0.02, rx1 + 0.02, h + 0.04, rz1 + 0.02, { uv: 0.4, tint: 0x2a2826 });
    for (const s of [-1, 1]) {
      const zr = s < 0 ? rz0 - 0.07 : rz1 + 0.07;
      b.cyl('brass', 0.016, [rx0, h - 0.06, zr], [rx1, h - 0.06, zr], { seg: 8, tint: 0xd0a850 });
      for (const xr of [rx0 + 0.05, rx1 - 0.05]) b.cyl('brass', 0.01, [xr, h - 0.06, zr], [xr, h - 0.06, s < 0 ? rz0 : rz1], { seg: 5, tint: 0xc8a050 });
      for (let i = 0; i < 3; i++) {
        const xo = rx0 + 0.12 + i * ((rx1 - rx0 - 0.24) / 3);
        const fz = s < 0 ? rz0 - 0.01 : rz1 + 0.01;
        b.box('paint', xo, 0.15, Math.min(fz, fz + s * 0.02), xo + 0.36, 0.62, Math.max(fz, fz + s * 0.02), { uv: 0.4, tint: 0x2e2c2a });
        b.cyl('chrome', 0.012, [xo + 0.05, 0.58, fz + s * 0.05], [xo + 0.31, 0.58, fz + s * 0.05], { seg: 6, tint: 0xd0d0c8 });
      }
    }
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) b.geo('paint', new THREE.CylinderGeometry(0.13, 0.13, 0.02, 16), { at: [rx0 + 0.25 + i * 0.3, h + 0.05, (rz0 + rz1) / 2 + s * 0.25], tint: 0x0e0e0e });
    }
    // a stock pot left on it, a frying pan slid to the edge
    b.geo('chrome', new THREE.CylinderGeometry(0.17, 0.16, 0.34, 14, 1, true), { at: [rx0 + 0.4, h + 0.23, (rz0 + rz1) / 2 - 0.2], tint: 0xb0b0a8 });
    b.geo('chrome', new THREE.CylinderGeometry(0.17, 0.16, 0.02, 14), { at: [rx0 + 0.4, h + 0.07, (rz0 + rz1) / 2 - 0.2], tint: 0x8a8a84 });
  }
  // steel tables along the outer wall, racks on the end walls, a sink
  const table = (tx0, tx1, tz0, tz1) => {
    b.box('chrome', tx0, 0.88, tz0, tx1, 0.92, tz1, { uv: 0.6, tint: 0xc8c8c0 });
    b.box('chrome', tx0 + 0.04, 0.2, tz0 + 0.04, tx1 - 0.04, 0.23, tz1 - 0.04, { uv: 0.6, tint: 0x9a9a94 });
    for (const lx of [tx0 + 0.04, tx1 - 0.04]) for (const lz of [tz0 + 0.04, tz1 - 0.04]) b.cyl('chrome', 0.02, [lx, 0, lz], [lx, 0.88, lz], { seg: 6, tint: 0xa8a8a0 });
  };
  table(x0 + 0.2, x0 + 2.0, z1 - 0.72, z1 - 0.05);
  table(x1 - 2.2, x1 - 0.4, z1 - 0.72, z1 - 0.05);
  // on the tables: bowls, a cleaver, a tray
  b.geo('chrome', new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), { at: [x0 + 0.7, 1.08, z1 - 0.4], tint: 0xb8b8b0, flip: false });
  b.box('chrome', x0 + 1.1, 0.92, z1 - 0.6, x0 + 1.7, 0.94, z1 - 0.2, { uv: 0.4, tint: 0x9a9a92 });
  b.box('chrome', x1 - 1.6, 0.92, z1 - 0.5, x1 - 1.35, 0.95, z1 - 0.38, { uv: 0.2, tint: 0xd0d0c8 });
  const rack = (rx0, rx1, rz0, rz1) => {
    for (const y of [0.3, 0.8, 1.3, 1.8]) {
      b.box('chrome', rx0, y, rz0, rx1, y + 0.02, rz1, { uv: 0.5, tint: 0xa0a098 });
      // plates on edge in ranks
      for (let z = rz0 + 0.06; z < rz1 - 0.06; z += 0.035) {
        if (rng.chance(0.25)) continue;
        b.geo('paint', new THREE.CylinderGeometry(0.11, 0.11, 0.012, 12).rotateX(Math.PI / 2), { at: [(rx0 + rx1) / 2, y + 0.12, z], tint: 0xf0ece0 });
      }
    }
    for (const lx of [rx0, rx1]) for (const lz of [rz0, rz1]) b.cyl('chrome', 0.015, [lx, 0, lz], [lx, 2.1, lz], { seg: 5, tint: 0x9a9a92 });
  };
  rack(x0 + 0.02, x0 + 0.34, z0 + 0.6, z0 + 2.2);
  rack(x1 - 0.34, x1 - 0.02, z0 + 0.9, z0 + 2.3);
  b.box('chrome', x1 - 0.62, 0.7, z1 - 0.62, x1 - 0.02, 0.92, z1 - 0.02, { uv: 0.5, tint: 0xb0b0a8 });
  b.box('paint', x1 - 0.6, 0, z1 - 0.6, x1 - 0.04, 0.7, z1 - 0.04, { uv: 0.5, tint: 0x6a6a62 });
  // the pot rail under the deck head (the pots: Props.js), the ham's hook
  const rz = POT_HOOKS[0].z;
  b.cyl('chrome', 0.016, [POT_HOOKS[0].x - 0.3, H - 0.2, rz], [POT_HOOKS[POT_HOOKS.length - 6].x + 0.3, H - 0.2, rz], { seg: 6, tint: 0xa0a098 });
  for (const x of [POT_HOOKS[0].x - 0.25, POT_HOOKS[POT_HOOKS.length - 6].x + 0.25]) b.cyl('chrome', 0.01, [x, H - 0.2, rz], [x, H, rz], { seg: 5, tint: 0x8a8a84 });
  const r2 = POT_HOOKS[POT_HOOKS.length - 1];
  b.cyl('chrome', 0.016, [POT_HOOKS[POT_HOOKS.length - 3].x - 0.3, H - 0.2, r2.z], [r2.x + 0.3, H - 0.2, r2.z], { seg: 6, tint: 0xa0a098 });
  b.cyl('chrome', 0.01, [HAM.x, H, HAM.z], [HAM.x, HAM.y - 0.02, HAM.z], { seg: 5, tint: 0x6a6a64 });
  void L;
}

// --------------------------------------------------------------------------------------------- the collapse
export function buildCollapse(b, rng) {
  const { x0, x1 } = COLLAPSE;
  const xc = (x0 + x1) / 2;
  // a black void behind everything so nothing shows through the heap
  b.box('paint', xc - 0.18, 0, -HZ, xc + 0.18, H, HZ, { uv: 0.5, tint: 0x060504 });
  // the hole in the deck head: torn plate edges, darkness above
  b.quad('paint', '-y', xc, RISE + 0.02, 0, x1 - x0 - 0.4, HZ * 2, { uv: 0.5, tint: 0x040404 });
  for (const s of [-1, 1]) b.quad('paint', s < 0 ? '+x' : '-x', xc + s * (x1 - x0 - 0.5) / 2, H + 0.1, 0, HZ * 2, 0.2, { uv: 0.5, tint: 0x1a1612 });
  // deck beams down at angles, from the hole to the floor
  const beam = (ax, ay, az, bx, by, bz, w, tint = 0x4a3a2e) => {
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1));
    b.geo('paint', new THREE.BoxGeometry(w, len, w * 1.6), { matrix: m, tint });
  };
  beam(x0 + 0.2, 2.6, -1.2, x1 - 0.1, 0.1, 0.9, 0.16);
  beam(x1 - 0.2, 2.5, -0.4, x0 + 0.1, 0.05, 1.1, 0.14, 0x3e3026);
  beam(xc, 2.55, 1.2, xc + 0.3, 0.1, -1.1, 0.15);
  beam(x0 + 0.15, 2.3, 0.6, x0 + 0.4, 0.0, -0.3, 0.12, 0x5a4a3a);
  beam(x1 - 0.1, 2.35, 1.1, x1 - 0.3, 0.0, 0.1, 0.12);
  // broken deck-head boards and wall panels, tilted, leaning in the heap
  for (let i = 0; i < 9; i++) {
    const w = rng.range(0.5, 1.1);
    const h = rng.range(0.4, 0.8);
    const g = new THREE.BoxGeometry(w, 0.03, h);
    b.geo(i % 3 === 0 ? 'wall' : 'ceiling', g, {
      at: [xc + rng.range(-0.45, 0.45), rng.range(0.25, 2.1), rng.range(-1.0, 1.0)],
      rot: [rng.range(-1.2, 1.2), rng.range(0, 3), rng.range(-1.2, 1.2)],
    });
  }
  // pipes bent down from above, a cable, a lamp bowl hanging by its flex
  b.cyl('paint', 0.05, [x0 - 0.4, H - 0.17, HZ - 0.12], [xc, 1.3, 0.6], { seg: 8, tint: 0xd0c8b4 });
  b.cyl('paint', 0.05, [xc, 1.3, 0.6], [x1 + 0.3, 0.3, 0.1], { seg: 8, tint: 0xd0c8b4 });
  b.cyl('paint', 0.032, [x1 + 0.4, H - 0.1, HZ - 0.27], [xc + 0.1, 0.6, -0.9], { seg: 8, tint: 0xa84a2a });
  b.cyl('paint', 0.012, [xc - 0.3, H + 0.1, -0.3], [xc - 0.45, 0.9, -0.6], { seg: 5, tint: 0x1a1a1a });
  b.geo('glass', new THREE.SphereGeometry(0.15, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.5, 1), { at: [xc - 0.45, 0.88, -0.6], rot: [0.5, 0, 0.3] });
  // rubble on the floor: splintered wood, a fallen cabin door, plaster
  b.geo('atlas', new THREE.BoxGeometry(0.76, 2.0, 0.05), { at: [x0 - 0.1, 0.55, -0.2], rot: [-0.3, 0.2, 1.2], rect: datlasRect('doorWood') });
  for (let i = 0; i < 14; i++) {
    const s = rng.range(0.08, 0.3);
    b.geo(rng.chance(0.5) ? 'wood' : 'paint', new THREE.BoxGeometry(s * 2.5, s * 0.4, s), {
      at: [xc + rng.range(-0.75, 0.75), s * 0.2 + rng.range(0, 0.3), rng.range(-1.15, 1.15)],
      rot: [rng.range(0, 3), rng.range(0, 3), rng.range(0, 3)],
      tint: rng.chance(0.5) ? 0x6a4a30 : 0xb8b0a0,
    });
  }
  // the heap's faces: dense layers of boards packed from floor to deck head on both sides
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const y = 0.2 + k * 0.38;
      b.geo(k % 2 ? 'ceiling' : 'wood', new THREE.BoxGeometry(0.04, 0.5, 2.4), {
        at: [xc + s * (0.3 + rng.range(0, 0.15)), y, rng.range(-0.1, 0.1)],
        rot: [rng.range(-0.3, 0.3), rng.range(-0.25, 0.25), s * rng.range(0.1, 0.5)],
        tint: k % 2 ? 0xd8d0c0 : 0x6a3a20,
      });
    }
  }
}

// ---------------------------------------------------------------------------------- the stair and the deck above
export function buildStair(b) {
  const { foot, top, z0, z1, zc, landX0, x1: xb, ceil: yc } = STAIR;
  const w = z1 - z0;
  // the lower landing at the foot (steel deck plate) and the cross lobby's opening to it
  b.quad('paint', '+y', (foot + xb) / 2, 0.002, zc, xb - foot, w, { uv: 0.3, tint: 0x4a4a44 });
  b.quad('paint', '+y', (L + xb) / 2, 0.001, (z1 - HZ) / 2, xb - L, -HZ - z1, { uv: 0.3, tint: 0x4a4a44 });
  // the treads: teak on steel, brass nosings, steel risers; closed underneath (a steel stringer plate either side)
  for (let k = 1; k <= 12; k++) {
    const t = tread(k);
    b.box('wood', t.x0, t.y - 0.04, z0 + 0.04, t.x1, t.y, z1 - 0.04, { uv: [0.5, 0.12], tint: 0xa06a3a, skip: 'ny nz pz' });
    b.box('brass', t.x1 - 0.035, t.y - 0.012, z0 + 0.04, t.x1 + 0.005, t.y + 0.003, z1 - 0.04, { uv: 0.3, tint: 0xd0a850 });
    b.quad('paint', '+x', t.x1, t.y - STAIR.r / 2, zc, w - 0.08, STAIR.r, { uv: 0.3, tint: 0x5a5a52 });
  }
  b.quad('paint', '+x', top, RISE - STAIR.r / 2, zc, w - 0.08, STAIR.r, { uv: 0.3, tint: 0x5a5a52 });
  // stringers along both walls, sloping
  for (const s of [-1, 1]) {
    const z = s < 0 ? z0 + 0.04 : z1 - 0.04;
    const len = Math.hypot(foot - top, RISE);
    const ang = Math.atan2(RISE, foot - top);
    b.geo('paint', new THREE.BoxGeometry(len + 0.2, 0.28, 0.04), { at: [(foot + top) / 2, RISE / 2 + 0.06, z], rot: [0, 0, -ang], tint: 0x4a4a42 });
  }
  // brass handrail on the outer wall up the stair and along the landing
  {
    const z = z0 + 0.08;
    const ang = Math.atan2(RISE, foot - top);
    b.cyl('brass', 0.021, [foot + 0.3, 0.92, z], [top, RISE + 0.92, z], { seg: 8, tint: 0xd8b060 });
    b.cyl('brass', 0.021, [top, RISE + 0.92, z], [landX0 + 0.3, RISE + 0.92, z], { seg: 8, tint: 0xd8b060 });
    for (let i = 0; i <= 4; i++) {
      const x = foot + 0.1 - i * ((foot - top) / 4);
      const y = 0.92 + (foot + 0.3 - x) * Math.tan(ang) - 0.03;
      b.cyl('brass', 0.009, [x, y, z], [x, y, z0], { seg: 5, tint: 0xc8a050 });
    }
  }
  // walls of the well: steel below the deck above, the bow end; the landing panelled (first class)
  const steelWall = (f, x, z, ww, y0, y1) => b.quad('steel', f, x, (y0 + y1) / 2, z, ww, y1 - y0, { uv: 1, seg: [Math.max(1, Math.round(ww)), Math.max(1, Math.round(y1 - y0))] });
  steelWall('+z', (top + xb) / 2, z0, xb - top, 0, yc);
  steelWall('-z', (top + L) / 2, z1, L - top, 0, yc);
  steelWall('-z', (L + xb) / 2, z1, xb - L, H, yc);
  steelWall('-x', xb, zc, w, 0, yc);
  // the cross lobby's bow wall continues across to the well
  b.quad('steel', '-x', xb, H / 2, (z1 - HZ) / 2, -HZ - z1, H, { uv: 1 });
  // where the stair passes up through the deck: the deck's cut edge
  b.box('paint', top, H, z1 - 0.01, xb, RISE, z1, { uv: 0.3, tint: 0x3a3a34, skip: 'pz' });
  // the deck above: the landing's floor (linoleum, wet), its panelled walls, the deck head over the whole well
  b.quad('lino', '+y', (landX0 + top) / 2, RISE, zc, top - landX0, w, { uv: 0.6 });
  for (const [f, z] of [
    ['+z', z0],
    ['-z', z1],
  ]) {
    b.quad('wainscot', f, (landX0 + top) / 2, RISE + 0.475, z, top - landX0, 0.95, { uv: [0.6, 1], off: [0, -RISE] });
    b.quad('wall', f, (landX0 + top) / 2, RISE + 1.65, z, top - landX0, 1.4, { uv: [0.9, 1.34], off: [0, -(RISE + 0.95) / 1.34] });
    b.box('wood', landX0, RISE, z - (f === '+z' ? 0 : 0.02), top, RISE + 0.13, z + (f === '+z' ? 0.02 : 0), { uv: 0.5, tint: 0x5a3020 });
  }
  ceil(b, landX0, xb, z0, z1, 'ceiling', yc);
  // the landing's aft end wall, panelled (the WIRELESS door is on the lobby round the lay-light since WP30)
  b.quad('wall', '+x', landX0, RISE + H / 2, zc, w, H, { uv: [0.9, 1.34] });
  void WIRELESS_DOOR;
  // a dead lamp on the landing's deck head
  b.geo('brass', new THREE.TorusGeometry(0.15, 0.012, 6, 16).rotateX(Math.PI / 2), { at: [(landX0 + top) / 2, yc - 0.08, zc], tint: 0xc8a050 });
  b.geo('glass', new THREE.SphereGeometry(0.14, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.5, 1), { at: [(landX0 + top) / 2, yc - 0.08, zc] });}
