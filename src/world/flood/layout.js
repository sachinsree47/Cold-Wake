// layout.js - the shape of the room a flood stands in.
//
// world/flood/ was written for the hero's cabin and knew its walls, door, furniture, porthole and lamps by name.
// Everything it needs to know about a room is now one plain LAYOUT object, so that another room (the corridor of
// chapter 2, later the decks) can be flooded by the same code:  new FloodWater(game, { room, layout }).
// With no layout given, FloodWater uses cabinLayout(): the cabin floods exactly as before.
//
// A LAYOUT (all coordinates room-local; the room root is tilted by the level, the water stays level with the world)
//   name        for debugging
//   box         { halfX, halfZ, height, wall }   the room the water stands in: walls at x = +-halfX, z = +-halfZ.
//               The shoreline foam, the reflections of the walls and ceiling, where a leak's stream stops and
//               where debris may drift all come from this box.
//   regions     [{ minX, maxX, minZ, maxZ, cell }]   rectangles the surface mesh covers (cell = grid spacing)
//   door        { x0, x1, height, centerX, wallZ } | null   a doorway in the -Z wall with more water beyond it
//   beyond      { minX, maxX, minZ, maxZ } | null            that further region, seen through the door
//   surgeFrom   { x, z }        where a surge rolls in from when surge() is given no origin
//   contactGLSL string          GLSL statements for the solids the water meets (furniture): they narrow `d`, the
//               distance from floor point `p` to the nearest solid at water depth `depth` (see surfaceMaterial.js)
//   footprints  [{ minX, maxX, minZ, maxZ, top }]   furniture, for the floating debris (rest on / drift round)
//   lamp        { x, y, z }     the lamp the water is lit by until setLight() says otherwise
//   bedside     { x, y, z } | null   a second, fixed warm lamp
//   wardrobe    { z0, z1, height } | null   a tall dark piece against the +X wall, seen in the reflections
//   porthole    { x, y, z, radius } | null  a porthole in the +Z wall: a faint disc of night in the reflections

import { CABIN, CORRIDOR } from '../../config.js';

const CELL = 0.1; // surface grid spacing (m)
const f = (v) => v.toFixed(4);
const v2 = (x, y) => `vec2(${f(x)}, ${f(y)})`;

/**
 * GLSL for the cabin's furniture: distance from p to the solid footprints the water touches at this depth (only
 * outside matters). Each solid counts only while the surface lies within the solid's own height band, so furniture
 * that is fully under water, or open underneath (bed, armchair legs), draws no contact line.
 */
function cabinContact() {
  const F = CABIN.furniture;
  const B = CABIN.bed;
  const band = (y0, y1, dist) => `if (depth > ${f(y0)} && depth < ${f(y1)}) d = min(d, ${dist});`;
  const box = (x0, x1, z0, z1) => `sdBox(p, ${v2((x0 + x1) / 2, (z0 + z1) / 2)}, ${v2((x1 - x0) / 2, (z1 - z0) / 2)})`;
  const lines = [];
  for (const k of ['wardrobe', 'washstand', 'trunk']) {
    const o = F[k];
    lines.push(band(0, o.height, box(o.minX, o.maxX, o.minZ, o.maxZ)));
  }
  const n = F.nightstand;
  lines.push(band(0, n.height, box(n.minX + 0.02, n.maxX, n.minZ + 0.02, n.maxZ - 0.02)));
  // desk: drawer pedestal at the aft end, two square legs at the forward end, all under the top
  const k = F.desk;
  const deskTop = k.height - 0.03;
  lines.push(band(0, deskTop, box(k.minX + 0.01, k.maxX - 0.02, k.minZ + 0.02, k.minZ + 0.46)));
  for (const x of [k.minX + 0.04, k.maxX - 0.04]) lines.push(band(0, deskTop, box(x - 0.028, x + 0.028, k.maxZ - 0.07, k.maxZ - 0.014)));
  // armchair, turned 25 degrees: short legs, the upholstered base and arms, then only the back
  const a = F.armchair;
  const ac = v2((a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2);
  const ang = (25 * Math.PI) / 180;
  lines.push(`{ vec2 q = p - ${ac}; q = vec2(${f(Math.cos(ang))} * q.x - ${f(Math.sin(ang))} * q.y, ${f(Math.sin(ang))} * q.x + ${f(Math.cos(ang))} * q.y);`);
  lines.push(`  ${band(0, 0.08, 'length(abs(q) - vec2(0.25)) - 0.022')}`);
  lines.push(`  ${band(0.08, 0.66, 'sdBox(q, vec2(0.0), vec2(0.3))')}`);
  lines.push(`  ${band(0.66, a.height, 'sdBox(q, vec2(-0.24, 0.0), vec2(0.06, 0.3))')} }`);
  // iron bed: four posts all the way, the side rails, spring frame and mattress between 33 cm and the mattress top
  const bc = v2((B.minX + B.maxX) / 2, (B.minZ + B.maxZ) / 2);
  const bh = v2((B.maxX - B.minX) / 2 - 0.03, (B.maxZ - B.minZ) / 2 - 0.03);
  lines.push(band(0, 0.86, `length(abs(p - ${bc}) - ${bh}) - 0.024`));
  lines.push(band(0.33, B.mattressTopY, `sdBox(p, ${bc}, ${bh})`));
  return lines.join('\n    ');
}

/** The hero's cabin, with the stretch of corridor seen through its door (chapter 1 and the film). */
export function cabinLayout() {
  const { halfX, halfZ, height, wall, door, corridor: c, furniture, bed, porthole, anchors } = CABIN;
  const lip = 0.03; // tuck the edges into the walls so no gap shows
  const n = furniture.nightstand;
  return {
    name: 'cabin',
    box: { halfX, halfZ, height, wall },
    // (the corridor is only glimpsed through the door, so it gets a coarser grid)
    regions: [
      { minX: -halfX - lip, maxX: halfX + lip, minZ: -halfZ - lip, maxZ: halfZ + lip, cell: CELL },
      { minX: door.hingeX - 0.02, maxX: door.hingeX + door.width + 0.02, minZ: -halfZ - wall - 0.02, maxZ: -halfZ, cell: CELL },
      { minX: c.minX, maxX: c.maxX, minZ: c.minZ - lip, maxZ: c.maxZ + lip, cell: CELL * 2.5 },
    ],
    door: { x0: door.hingeX, x1: door.hingeX + door.width, height: door.height, centerX: door.centerX, wallZ: door.wallZ },
    beyond: { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ },
    surgeFrom: { x: door.centerX, z: door.wallZ },
    contactGLSL: cabinContact(),
    footprints: [
      { minX: bed.minX, maxX: bed.maxX, minZ: bed.minZ, maxZ: bed.maxZ, top: bed.mattressTopY },
      ...Object.values(furniture).map((o) => ({ minX: o.minX, maxX: o.maxX, minZ: o.minZ, maxZ: o.maxZ, top: o.height })),
    ],
    lamp: { x: anchors.ceilingLamp.x, y: anchors.ceilingLamp.y, z: anchors.ceilingLamp.z },
    // the glowing shade of the nightstand lamp: see the cabin's nightstand build
    bedside: { x: n.maxX - 0.15, y: n.height + 0.33, z: n.minZ + 0.13 },
    wardrobe: { z0: furniture.wardrobe.minZ, z1: furniture.wardrobe.maxZ, height: furniture.wardrobe.height },
    porthole: { x: porthole.x, y: porthole.y, z: porthole.z, radius: porthole.radius },
  };
}

/**
 * The C deck corridor of chapter 2: one long box, no furniture the water outlines, lit by the emergency lamp
 * nearest the middle until the level moves the light with setLight().
 */
export function corridorLayout() {
  const { halfX, halfZ, height, wall, lamps } = CORRIDOR;
  const lip = 0.03;
  // 40 m by 1.6 m: a coarser grid along the length keeps the mesh the size of the cabin's
  return {
    name: 'corridor',
    box: { halfX, halfZ, height, wall },
    regions: [{ minX: -halfX - lip, maxX: halfX + lip, minZ: -halfZ - lip, maxZ: halfZ + lip, cell: CELL * 1.6 }],
    door: null,
    beyond: null,
    surgeFrom: { x: halfX - 1, z: 0 }, // from the bow, unless surge() is told otherwise
    contactGLSL: '',
    footprints: [],
    lamp: { x: lamps[Math.floor(lamps.length / 2)], y: height - 0.12, z: 0 },
    bedside: null,
    wardrobe: null,
    porthole: null,
  };
}
