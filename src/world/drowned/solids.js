// What a swimmer and a walker run into (Part 5).
//
//   buildSolids()                  -> [{ id, min: {x,y,z}, max: {x,y,z}, enabled }]: every solid thing in the passage,
//                                     as axis-aligned boxes (the WIRELESS door's is added by DrownedDeck)
//   resolveSphere(solids, p, r)    pushes a sphere of radius r out of every enabled box (in place); returns p
//   buildWalkColliders(col)        the 2D colliders for someone walking or wading (CollisionWorld boxes, full height,
//                                  tags: wall, bulkhead, shop, collapse, galley, stair, landing; camera-only floor and
//                                  deck head); returns {}. (The deck above round the lay-light has its own: Upper.js.)

import { L, HZ, H, END, RISE, WT, BULKHEADS, BH, DOOR, WELL, SHOP, GALLEY, COLLAPSE, STAIR, WIRELESS_DOOR, tread } from './layout.js';

const TOP = H + 0.8; // the deck head's boxes are deep enough to wall a recess in them

export function buildSolids() {
  const out = [];
  const box = (id, x0, y0, z0, x1, y1, z1) => {
    out.push({ id, min: { x: Math.min(x0, x1), y: Math.min(y0, y1), z: Math.min(z0, z1) }, max: { x: Math.max(x0, x1), y: Math.max(y0, y1), z: Math.max(z0, z1) }, enabled: true });
  };
  const zw = HZ + WT; // 1.45
  // floor under everything, the aft end, the bow end
  box('floor', -1, -0.4, -4.4, END + 0.4, 0, 5.2);
  box('aftWall', -0.4, 0, -zw, 0, TOP, zw);
  box('bowWall', END, 0, STAIR.z0 - 0.2, END + 0.4, STAIR.ceil + 0.3, zw);
  // the passage's deck head, round the lay-light well; the well's own top
  box('deckHead', 0, H, -zw, WELL.x0, TOP, zw);
  box('deckHead', WELL.x1, H, -zw, END, TOP, zw);
  box('deckHead', WELL.x0, H, -zw, WELL.x1, TOP, WELL.z0);
  box('deckHead', WELL.x0, H, WELL.z1, WELL.x1, TOP, zw);
  box('wellTop', WELL.x0, WELL.top, WELL.z0, WELL.x1, TOP, WELL.z1);
  // the port wall (with the shop's window open), the starboard wall (with the galley's doors open)
  const w = SHOP.win;
  box('portWall', 0, 0, -zw, SHOP.x0, H, -HZ);
  box('shopFront', SHOP.x0, 0, -zw, w.x0, H, -HZ);
  box('shopFront', w.x0, 0, -zw, w.x1, w.y0, -HZ);
  box('shopFront', w.x0, w.y1, -zw, w.x1, H, -HZ);
  box('shopFront', w.x1, 0, -zw, SHOP.x1, H, -HZ);
  box('portWall', SHOP.x1, 0, -zw, L, H, -HZ);
  const gi = GALLEY.doorIn;
  const go = GALLEY.doorOut;
  box('stbdWall', 0, 0, HZ, gi.x0, H, zw);
  box('stbdWall', gi.x0, GALLEY.doorTop, HZ, gi.x1, H, zw);
  box('stbdWall', gi.x1, 0, HZ, go.x0, H, zw);
  box('stbdWall', go.x0, GALLEY.doorTop, HZ, go.x1, H, zw);
  box('stbdWall', go.x1, 0, HZ, END, H, zw);
  // the three bulkheads, their doorways open
  for (const x of BULKHEADS) {
    const a = x - BH.half - BH.flange;
    const c = x + BH.half + BH.flange;
    box(`bulkhead${x}`, a, 0, -HZ, c, H, -DOOR.halfZ);
    box(`bulkhead${x}`, a, 0, DOOR.halfZ, c, H, HZ);
    box(`bulkhead${x}`, a, DOOR.top, -DOOR.halfZ, c, H, DOOR.halfZ);
    box(`bulkhead${x}`, a, 0, -DOOR.halfZ, c, DOOR.sill, DOOR.halfZ);
  }
  // the shop: its walls, deck head, shelves, counter
  box('shop', SHOP.x0 - WT, 0, SHOP.z0 - WT, SHOP.x1 + WT, TOP, SHOP.z0);
  box('shop', SHOP.x0 - WT, 0, SHOP.z0, SHOP.x0, TOP, -HZ);
  box('shop', SHOP.x1, 0, SHOP.z0, SHOP.x1 + WT, TOP, -HZ);
  box('shop', SHOP.x0, H, SHOP.z0, SHOP.x1, TOP, -zw);
  box('shopShelves', SHOP.x0 + 0.16, 0, SHOP.z0, SHOP.x1 - 0.16, 2.16, SHOP.z0 + 0.4);
  box('shopCounter', SHOP.x0 + 0.56, 0, SHOP.z0 + 1.02, SHOP.x1 - 0.96, 0.99, SHOP.z0 + 1.58);
  // the galley: walls, deck head round the hood, the hood's top and skirt, furniture
  const { x0: gx0, x1: gx1, z0: gz0, z1: gz1, hood, range } = GALLEY;
  box('galley', gx0 - WT, 0, HZ, gx0, TOP, gz1 + WT);
  box('galley', gx1, 0, HZ, gx1 + WT, TOP, gz1 + WT);
  box('galley', gx0, 0, gz1, gx1, TOP, gz1 + WT);
  box('galleyDeckHead', gx0, H, gz0, hood.x0, TOP, gz1);
  box('galleyDeckHead', hood.x1, H, gz0, gx1, TOP, gz1);
  box('galleyDeckHead', hood.x0, H, gz0, hood.x1, TOP, hood.z0);
  box('galleyDeckHead', hood.x0, H, hood.z1, hood.x1, TOP, gz1);
  box('hoodTop', hood.x0, hood.top, hood.z0, hood.x1, TOP, hood.z1);
  const sk = 0.03;
  box('hoodSkirt', hood.x0 - sk, hood.lip, hood.z0 - sk, hood.x1 + sk, H, hood.z0);
  box('hoodSkirt', hood.x0 - sk, hood.lip, hood.z1, hood.x1 + sk, H, hood.z1 + sk);
  box('hoodSkirt', hood.x0 - sk, hood.lip, hood.z0, hood.x0, H, hood.z1);
  box('hoodSkirt', hood.x1, hood.lip, hood.z0, hood.x1 + sk, H, hood.z1);
  box('range', range.x0 - 0.1, 0, range.z0 - 0.1, range.x1 + 0.1, range.h + 0.45, range.z1 + 0.1);
  box('table', gx0 + 0.2, 0, gz1 - 0.72, gx0 + 2.0, 0.95, gz1);
  box('table', gx1 - 2.2, 0, gz1 - 0.72, gx1 - 0.4, 0.95, gz1);
  box('rack', gx0, 0, gz0 + 0.58, gx0 + 0.36, 2.1, gz0 + 2.22);
  box('rack', gx1 - 0.36, 0, gz0 + 0.88, gx1, 2.1, gz0 + 2.32);
  box('sink', gx1 - 0.62, 0, gz1 - 0.62, gx1, 0.92, gz1);
  box('galleyDoor', gi.x0, 0, gz0, gi.x0 + 0.08, GALLEY.doorTop, gz0 + 0.86);
  box('galleyDoor', go.x1 - 0.08, 0, gz0, go.x1, GALLEY.doorTop, gz0 + 0.86);
  // the collapse: the passage blocked floor to deck head
  box('collapse', COLLAPSE.x0, 0, -HZ, COLLAPSE.x1, RISE, HZ);
  // the stair's well: its outer wall, the wall it shares with the passage above the passage's deck head, the landing
  // and the void under it, the treads, the deck head of the deck above, the end wall with the WIRELESS door
  const { z0: sz0, z1: sz1, landX0, ceil: yc } = STAIR;
  box('well', landX0 - 0.2, 0, sz0 - WT, END + 0.4, yc + 0.3, sz0);
  box('well', landX0 - 0.2, H, sz1, END, yc + 0.3, -HZ);
  box('well', landX0 - 0.2, 0, sz1, L, H, -HZ); // (the passage's port wall, seen from the well)
  box('landing', landX0 - 0.2, 0, sz0, STAIR.top, RISE, sz1);
  for (let k = 1; k <= 12; k++) {
    const t = tread(k);
    box(`tread${k}`, t.x0, 0, sz0, t.x1, t.y, sz1);
  }
  box('wellDeckHead', landX0 - 0.2, yc, sz0 - WT, END + 0.4, yc + 0.3, zw);
  box('endWall', landX0 - 0.15, RISE, sz0, landX0, yc, sz1); // (the WIRELESS door is on the lobby round the lay-light now)
  void WIRELESS_DOOR;
  return out;
}

/** Push a sphere out of every enabled box (in place). A few passes so corners resolve. */
export function resolveSphere(solids, p, r) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return p;
  const rr = Number.isFinite(r) && r > 0 ? r : 0.3;
  for (let it = 0; it < 5; it++) {
    let moved = false;
    for (let i = 0; i < solids.length; i++) {
      const b = solids[i];
      if (b.enabled === false) continue;
      const mn = b.min;
      const mx = b.max;
      if (p.x < mn.x - rr || p.x > mx.x + rr || p.y < mn.y - rr || p.y > mx.y + rr || p.z < mn.z - rr || p.z > mx.z + rr) continue;
      const cx = p.x < mn.x ? mn.x : p.x > mx.x ? mx.x : p.x;
      const cy = p.y < mn.y ? mn.y : p.y > mx.y ? mx.y : p.y;
      const cz = p.z < mn.z ? mn.z : p.z > mx.z ? mx.z : p.z;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const dz = p.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= rr * rr) continue;
      if (d2 > 1e-12) {
        const dd = Math.sqrt(d2);
        const k = (rr - dd) / dd;
        p.x += dx * k;
        p.y += dy * k;
        p.z += dz * k;
      } else {
        // the centre is inside: leave by the nearest face
        const f = [p.x - mn.x, mx.x - p.x, p.y - mn.y, mx.y - p.y, p.z - mn.z, mx.z - p.z];
        let m = 0;
        for (let j = 1; j < 6; j++) if (f[j] < f[m]) m = j;
        if (m === 0) p.x = mn.x - rr;
        else if (m === 1) p.x = mx.x + rr;
        else if (m === 2) p.y = mn.y - rr;
        else if (m === 3) p.y = mx.y + rr;
        else if (m === 4) p.z = mn.z - rr;
        else p.z = mx.z + rr;
      }
      moved = true;
    }
    if (!moved) break;
  }
  return p;
}

export function buildWalkColliders(col) {
  const B = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
  const zw = HZ + WT;
  const Y = [-1, 9];
  const box = (x0, z0, x1, z1, tag, extra) => B([x0, Y[0], z0], [x1, Y[1], z1], tag, extra);
  box(-0.4, -zw, 0, zw, 'wall');
  box(0, -zw, SHOP.x0, -HZ, 'wall');
  box(SHOP.x0, -zw, SHOP.x1, -HZ, 'shop'); // the shop's front: the window is waist high, the door shut
  box(SHOP.x1, -zw, L, -HZ, 'wall');
  const gi = GALLEY.doorIn;
  const go = GALLEY.doorOut;
  box(0, HZ, gi.x0, zw, 'wall');
  box(gi.x1, HZ, go.x0, zw, 'wall');
  box(go.x1, HZ, END, zw, 'wall');
  box(END, STAIR.z0 - 0.2, END + 0.4, zw, 'wall');
  for (const x of BULKHEADS) {
    const a = x - BH.half - BH.flange;
    const c = x + BH.half + BH.flange;
    box(a, -HZ, c, -DOOR.halfZ, 'bulkhead');
    box(a, DOOR.halfZ, c, HZ, 'bulkhead');
  }
  box(COLLAPSE.x0, -HZ, COLLAPSE.x1, HZ, 'collapse');
  // the galley
  const { x0: gx0, x1: gx1, z0: gz0, z1: gz1, range } = GALLEY;
  box(gx0 - WT, HZ, gx0, gz1 + WT, 'galley');
  box(gx1, HZ, gx1 + WT, gz1 + WT, 'galley');
  box(gx0, gz1, gx1, gz1 + WT, 'galley');
  box(range.x0 - 0.1, range.z0 - 0.1, range.x1 + 0.1, range.z1 + 0.1, 'galley');
  box(gx0 + 0.2, gz1 - 0.72, gx0 + 2.0, gz1, 'galley');
  box(gx1 - 2.2, gz1 - 0.72, gx1 - 0.4, gz1, 'galley');
  box(gx0, gz0 + 0.58, gx0 + 0.36, gz0 + 2.22, 'galley');
  box(gx1 - 0.36, gz0 + 0.88, gx1, gz0 + 2.32, 'galley');
  box(gx1 - 0.62, gz1 - 0.62, gx1, gz1, 'galley');
  box(gi.x0, gz0, gi.x0 + 0.08, gz0 + 0.86, 'galley');
  box(go.x1 - 0.08, gz0, go.x1, gz0 + 0.86, 'galley');
  // the stair's well and the landing: outer wall, the end wall round the door, the door itself
  const { z0: sz0, z1: sz1, landX0 } = STAIR;
  box(landX0 - 0.2, sz0 - WT, END + 0.4, sz0, 'stair');
  box(landX0 - 0.15, sz0, landX0, sz1, 'landing');
  // camera-only: the floor and the deck heads
  const cam = { blocksPlayer: false };
  B([-0.4, -0.5, STAIR.z0 - 0.2], [END + 0.4, 0, 5.1], 'floor', cam);
  B([0, H, -zw], [END, H + 0.3, zw], 'deckHead', cam);
  B([landX0, STAIR.ceil, sz0], [END, STAIR.ceil + 0.3, sz1], 'deckHead', cam);
  col.bounds = { minX: 0.12, maxX: END - 0.12, minZ: SHOP.z0, maxZ: GALLEY.z1 };
  return {};
}
