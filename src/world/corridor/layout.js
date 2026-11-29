// Derived layout of the chapter 2 corridor set, computed once from CORRIDOR in config.js so that the geometry
// builders, the moving set pieces and the colliders agree. Corridor-local frame (config.js): origin at the centre of
// the floor at mid-length, +X bow, +Y up, +Z starboard. Port wall face at z = -halfZ, starboard face at z = +halfZ.

import { CORRIDOR } from '../../config.js';

export const C = CORRIDOR;
export const HX = C.halfX;
export const HZ = C.halfZ;
export const H = C.height;
export const WT = C.wall;
export const D = C.door;
export const PORT = -HZ;
export const STBD = HZ;

/** The watertight bulkhead across the corridor: its corridor-side face. Nothing forward of it is built. */
export const SEALED = {
  x: C.sealedDoor.x,
  // the door in it: a rounded opening above a coaming
  openW: 0.74,
  openY0: 0.26,
  openY1: 1.92,
  leafProud: 0.05, // the shut leaf stands this far proud of the bulkhead face (toward the corridor)
  wheelY: 1.06,
};

/** The aft stairs: they climb toward the stern from footX; a landing at the top, a shaft up to the deck above. */
export const STAIRS = (() => {
  const footX = C.stairs.x;
  const steps = 13;
  const run = C.stairs.run;
  const rise = C.stairs.rise;
  const topX = footX - run;
  return {
    footX,
    topX,
    steps,
    tread: run / steps,
    riser: rise / steps,
    rise,
    landingX: topX - 1.4, // back wall of the landing (the stern end of the whole set)
    wellX: footX + 0.2, // the corridor ceiling stops here; above the stairs the shaft rises to the deck above
    topY: rise + H, // ceiling of the shaft / the deck above
    railH: 0.86, // handrail height above the step nosings
  };
})();

/** Where the corridor's ordinary ceiling, walls and floor run (x). */
export const RUN = { x0: STAIRS.wellX, x1: SEALED.x };

/**
 * Cabin doors as BUILT. One deviation from CORRIDOR.doors: C-38 (x = -14.3 in config) would stand right in the fire
 * doors' frame at x = -14 and under the port leaf when it swings open aft, so it is built just aft of them.
 */
export const DOOR_X_OVERRIDE = { 38: -15.45 };
export const DOORS = C.doors.map((d) => ({ n: d.n, side: d.side, x: DOOR_X_OVERRIDE[d.n] ?? d.x, configX: d.x }));

/** The two working doors are hinged on their aft edge AT the corridor face, so they can fold back against the wall. */
export const LEAF = {
  thickness: D.thickness,
  pivotInset: 0.005, // pivot this far behind the wall face (the shut leaf's corridor face sits nearly flush)
  handleX: 0.8, // along the leaf from the hinge (latch side, toward the bow)
  handleY: 1.0,
  openDeg: 168, // flung back against the wall (the leaf leans on its casing)
};

/** Hinge pivot of a starboard working door. */
export function leafPivot(x) {
  return { x: x - D.width / 2, z: STBD - LEAF.pivotInset };
}

/** Emergency lamps on the ceiling centreline, bow to stern (CORRIDOR.lamps), and the landing lamp of the stairs. */
export const LAMP_Y = H - 0.13;
export const LAMP_Z = 0.04;
export const LAMPS = C.lamps.map((x) => ({ x, y: LAMP_Y, z: LAMP_Z }));
export const LANDING_LAMP = { x: STAIRS.landingX + 0.14, y: STAIRS.rise + 1.75, z: 0.25 };

export const STEAM = { x: C.steam.x, y: C.steam.y, side: C.steam.side, z: C.steam.side * (HZ - 0.075) };
export const FIRE = { x: C.fireDoor.x, leafW: HZ - 0.035, leafH: 2.03, thick: 0.045, openDeg: 88, post: 0.035, reelX: C.fireDoor.x + 1.05 };
export const CART = { x: C.cart.x, L: 1.35, W: 0.62, H: 0.92, jamDeg: -64, aside: { x: C.cart.x - 0.12, z: STBD - 0.31 - 0.035, deg: 0 } };
export const TALLY = { x: C.tally.x, y: 1.32, side: C.tally.side, w: 0.74, h: 0.53 };
export const SIGN = { x: C.sign.x, side: C.sign.side, y: 1.625 };

/** Dead fittings of the main lighting circuit along the port wall (chapter 1's caged wall lamps, now dark). */
export const DEAD_WALL_LAMPS = [16.6, 10.45, 1.45, -3.05, -7.4, -11.4];
