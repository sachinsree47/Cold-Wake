// Derived numbers for the Part 5 set, the A deck passage past the burning galley (GALLEY in config.js). Everything
// is PASSAGE-LOCAL: origin on the floor at the middle of the aft end (the staircase doors), +X = bow = the way on,
// +Y up, +Z starboard; the floor flat at y = 0, the side walls at z = +-HZ. The blueprint numbers come from config.js;
// the rest (fittings, props, the galley's furniture) are this set's own and live here so the builders, the moving
// pieces and the tests agree.

import { GALLEY } from '../../config.js';

export const G = GALLEY;
export const L = G.length; // 18
export const HZ = G.halfZ; // 1.3
export const H = G.height; // 2.4
export const WT = G.wall; // 0.15
export const PORT = -HZ;
export const STBD = HZ;
export const AFT = 0;
export const BOW = L;

export const DADO = 1.0; // top of the mahogany dado (the wainscot texture is one 1 m bay high)
export const CORNICE = H - 0.1;
export const RAIL = { y: 0.9, off: 0.07, r: 0.019 }; // the brass handrail along both walls

// the glazed double doors to the grand staircase in the aft wall (shut)
export const STAIR_DOORS = { z: 0, w: 1.5, h: 2.1 };
// port wall, aft to bow
export const PANTRY = { x0: 1.55, x1: 2.4, h: 2.0 };
export const NOTICE = { x: 3.5, y: 1.48, w: 0.8, h: 0.56, spin: 0.07 };
export const RECESS = { x0: 4.96, x1: 6.1, y0: 0.6, y1: 1.98, depth: 0.27 };
export const REEL = { x: G.reel.x, y: G.reel.y, z: PORT - 0.14, r: 0.31, hub: 0.075, w: 0.17, coil: 0.245 };
export const HOOK = { x: 5.15, y: 1.66, z: PORT - 0.1 }; // the nozzle's hook, aft of the reel inside the recess
export const VALVE = { x: G.valve.x, y: G.valve.y, z: PORT + 0.2, r: 0.115 }; // the hand-wheel's centre
export const RISER = { x: G.valve.x, z: PORT + 0.075, r: 0.045 }; // the fire main, floor to ceiling
export const BUCKET = { x: 6.82, z: PORT + 0.17, r: 0.135, h: 0.3 };

// the galley behind the starboard wall
const GA = G.galley;
export const GAL = { x0: GA.x0, x1: GA.x1, z0: STBD + WT, z1: STBD + WT + GA.depth, h: H + 0.1 };
export const HATCH = GA.hatch; // x0 x1 y0 y1 in the starboard wall
export const SHUTTER = { low: 1.46, high: 1.62 }; // the jammed shutter's bottom edge at the aft / bow end of the hatch
export const COUNTER = { x0: HATCH.x0 - 0.06, x1: HATCH.x1 + 0.06, y: HATCH.y0, depth: 0.24 };
export const GDOOR = GA.door; // x0 x1 height
export const GDOOR_SWING = 0.72; // radians the hanging leaf has swung out into the passage (hinged at x0)

// the bulkhead across the passage and the doorway in it
const BHC = G.bulkhead;
export const BH = { x: BHC.x, x0: BHC.x - BHC.thick / 2, x1: BHC.x + BHC.thick / 2, hz: BHC.door.halfZ, h: BHC.door.height };

// beyond the bulkhead
export const BENCH = { x0: 13.75, x1: 14.95, depth: 0.42, seat: 0.45 }; // against the starboard wall
export const LIFEBELT = { x: 15.65, y: 1.32 }; // its rack on the port wall
export const WSIGN = { x: 14.35, y: 1.74 }; // painted WIRELESS sign with an arrow, starboard, over the bench
export const WDOOR = { x: L, z: G.wireless.z, w: G.wireless.width, h: G.wireless.height };

// knocked about on the passage floor (kept to the starboard side: the way stays clear to port)
export const TROLLEY = { x: 4.05, z: 0.86 };

// the ceiling fittings, aft to bow (two still alight)
export const LAMPS = [
  { x: 2.6, alive: true },
  { x: 5.4, alive: false },
  { x: 8.35, alive: false, hanging: true },
  { x: 13.3, alive: false },
  { x: 15.9, alive: true },
];

// the ceiling pipes along the port side and a cable tray to starboard
export const PIPES = [
  { z: PORT + 0.24, y: H - 0.09, r: 0.042, tint: 0x6a7a68 },
  { z: PORT + 0.4, y: H - 0.075, r: 0.028, tint: 0x8a6a4a },
];

// fire: where the flames are (the doorway fire is in the bulkhead doorway; the galley fire behind the starboard wall)
export const FIRE = {
  doorway: { x: BH.x, y: 1.0, z: 0 },
  galley: { x: 9.2, y: 1.1, z: GAL.z0 + 1.4 },
  galleyDoorTop: { x: (GDOOR.x0 + GDOOR.x1) / 2, y: GDOOR.height - 0.1, z: STBD },
};

export const clampZ = (z, m = 0) => Math.max(PORT + m, Math.min(STBD - m, z));
