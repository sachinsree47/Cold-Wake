// Derived layout of the Part 3 set, "The Lift Shaft", computed once from LOBBY in config.js so that the geometry
// builders, the moving set pieces and the colliders agree. Lobby-local frame (config.js): origin at the centre of the
// floor, +X bow, +Y up, +Z starboard. Port wall face at z = -halfZ, starboard face at z = +halfZ, aft face at
// x = -halfX, bow face at x = +halfX. The lobby floor (B deck) is flat at y = 0.

import { LOBBY } from '../../config.js';

export const L = LOBBY;
export const HX = L.halfX;
export const HZ = L.halfZ;
export const H = L.height;
export const WT = L.wall;
export const PORT = -HZ;
export const STBD = HZ;
export const AFT = -HX;
export const BOW = HX;

/** Heights of the wall finish: mahogany wainscot to the dado rail, wallpaper above, a white cornice. */
export const DADO = 1.0;
export const CORNICE = 2.38;

/**
 * The bay at the bow end (LOBBY.bay): from x0 to the bow wall the ceiling is at `h`, not H, so that the tall doors to
 * the grand staircase stand in a wall high enough for them, their casing and the board over them. Its cornice is
 * `cornice` high. The step in the ceiling at x0 has a painted face (a fascia) looking toward the bow.
 */
export const BAY = { x0: L.bay.x0, h: L.bay.height, cornice: L.bay.height - (H - CORNICE) };
/** Height of the ceiling over lobby-local x. */
export const ceilingAt = (x) => (x >= BAY.x0 ? BAY.h : H);

/**
 * The well of the aft stairs (LOBBY.stairwell). The flight comes up toward the bow and its top nosing is the well's
 * bow edge (x1). Steps go down toward -X; past the aft wall of the well (x0) they run on under the floor slab.
 */
export const WELL = (() => {
  const s = L.stairwell;
  const riser = 0.185;
  const going = 0.26;
  const bottom = -s.depth;
  const steps = Math.ceil(-bottom / riser);
  return {
    x0: s.minX,
    x1: s.maxX,
    z0: s.minZ,
    z1: s.maxZ,
    railH: s.railH,
    depth: s.depth,
    bottom,
    riser,
    going,
    steps,
    slab: 0.3, // floor slab thickness seen at the well's edges
    railZ: s.maxZ + 0.035, // centre line of the balustrade on the open (starboard) side
    /** Tread height of step i (0 = the first step down from the lobby floor). */
    treadY: (i) => -(i + 1) * riser,
    /** Nosing x of step i. */
    nosingX: (i) => s.maxX - i * going,
  };
})();

/**
 * The lift well (LOBBY.shaft): x from x0 (aft wall) to x1 (bow wall), z from the starboard wall face to z1, y from the
 * pit floor to y1 (the top plate, above the headgear). The lobby-side plating is at `front` (facing +Z, into the
 * well), with the three landing openings in it: C deck under B, B deck (the lobby's own), A deck over B.
 */
export const SHAFT = (() => {
  const s = L.shaft;
  const l = L.lift;
  const deck = s.deck;
  const gx0 = l.x - 0.6;
  const gx1 = l.x + 0.6;
  return {
    x0: s.x0,
    x1: s.x1,
    z0: STBD,
    z1: STBD + s.depth,
    y0: l.shaftBottom,
    y1: s.top + 1.75, // the top plate: the sheave stands on the beams under it
    top: s.top, // underside of the headgear beams
    beamH: 0.24,
    front: STBD + 0.06, // inner face of the lobby-side plating
    gateZ: STBD + 0.025, // the plane of every landing gate's lattice
    deck,
    /** Landing openings in the front plating: x0..x1 across, y0..y1 (sill .. head). */
    landings: {
      C: { x0: gx0, x1: gx1, y0: s.cGate.y0, y1: s.cGate.y1 },
      B: { x0: gx0, x1: gx1, y0: 0, y1: l.gateHeight },
      A: { x0: gx0, x1: gx1, y0: s.aGate.y0, y1: s.aGate.y1 },
    },
    water: s.water,
    jam: s.jam,
    joistY: s.joist,
    view: { ...s.view },
    pitFloor: l.shaftBottom,
  };
})();

/** The passenger car and its gear. All car-local numbers are from the middle of the car's floor. */
export const LIFT = (() => {
  const l = L.lift;
  const s = L.shaft;
  const x = l.x;
  const open = { x0: x - 0.6, x1: x + 0.6, h: l.gateHeight }; // B deck's opening in the lobby wall face
  const cage = { w: 1.32, d: 1.2, h: l.cageHeight };
  const cageZ = STBD + 0.1 + cage.d / 2; // centre of the car (its gate side 10 cm behind the landing gates)
  const roofT = 0.05; // the roof deck plate
  const roofTop = cage.h + roofT; // car-local y of the top of the roof
  // The crosshead must meet the fallen joist when the car's floor is at shaft.jam.
  const crossTop = s.joist - s.jam;
  return {
    x,
    width: l.width,
    depth: l.depth,
    open,
    cage,
    cageZ,
    roofT,
    roofTop,
    crossTop, // car-local y of the top of the crosshead (3.45 with the shipped numbers: 1.2 m over the roof)
    crossH: 0.16,
    slingX: cage.w / 2 + 0.06, // the sling's uprights, either side of the car
    stuckY: -l.stuckBelow, // the car's floor at the start
    minY: l.shaftBottom + 0.9, // lowest the car's floor can go (on the pit buffers)
    maxY: s.jam, // highest (the crosshead against the joist)
    landingGateZ: STBD + 0.025,
    toeZ: STBD + 0.06,
    deckGap: s.deck, // floor to floor (the indicator dial's scale)
    gateHeight: l.gateHeight,
    // car-local, on the roof: the hatch in the lobby-side half (-z), centred in x, hinged on its aft edge; the safety
    // brake's shoe on the bow guide rail at the roof's bow edge, 0.2 .. 0.42 m over the roof
    hatch: { x: 0, z: -0.32, size: 0.54 },
    brake: { x: 0.77, y0: 0.2, y1: 0.42, z: 0 },
  };
})();

/** Guide rails of the car, on the aft and bow walls at the car's centre line, and the counterweight's own. */
export const RAILS = {
  z: LIFT.cageZ,
  // x of the blade tip (where the car's guide shoes run) and of the flange on the wall side
  aft: { wall: SHAFT.x0, flange: SHAFT.x0 + 0.18, tip: SHAFT.x0 + 0.44 },
  bow: { wall: SHAFT.x1, flange: SHAFT.x1 - 0.18, tip: SHAFT.x1 - 0.44 },
  bracketEvery: 1.3,
  bracketY0: SHAFT.y0 + 0.45,
};

/** The counterweight on the aft wall: a frame of stacked iron weights, its bottom at `bottomFor(carFloorY)`. */
export const CW = (() => {
  const x = SHAFT.x0 + 0.06 + 0.125 + 0.02;
  const z = 4.38;
  const h = 1.4;
  // bottom = k - carFloorY: chosen so that it passes the car (their middles level) halfway up the car's ride
  const mid = (LIFT.stuckY + L.shaft.jam) / 2;
  const k = 2 * mid + LIFT.cage.h / 2 - h / 2;
  return {
    x,
    z,
    w: 0.6, // along z
    t: 0.25, // through x
    h,
    railZ: [z - 0.36, z + 0.36],
    k,
    bottomFor(carY) {
      return k - carY;
    },
  };
})();

/**
 * The traction sheave in the headgear: one wheel in the vertical plane through the two rope drops (the car's hitch
 * and the counterweight's), so the ropes come off it plumb at both ends.
 */
export const SHEAVE = (() => {
  const car = { x: LIFT.x, z: LIFT.cageZ };
  const cw = { x: CW.x, z: CW.z };
  const dx = cw.x - car.x;
  const dz = cw.z - car.z;
  const len = Math.hypot(dx, dz);
  const r = len / 2;
  const d = { x: dx / len, z: dz / len }; // from the car's drop toward the counterweight's
  const n = { x: -d.z, z: d.x }; // the axle
  const y = SHAFT.top + SHAFT.beamH + 0.42;
  return { car, cw, r, d, n, cx: (car.x + cw.x) / 2, cz: (car.z + cw.z) / 2, y, ropeOff: [-0.045, 0, 0.045] };
})();

/** The service ladder on the bow wall. */
export const LADDER = (() => {
  const a = L.shaft.ladder;
  return {
    x: SHAFT.x1 - 0.16, // the rungs' line, 16 cm off the wall (toe room)
    z: a.z,
    half: 0.19, // stiles at z +- half
    spacing: a.spacing,
    top: a.top,
    stileTop: a.top + 0.32,
    bottom: SHAFT.y0 + 0.3, // the lowest rung
    r: 0.0125,
  };
})();

/** The fallen joist: a steel I-beam lying slantwise across the well, in plan along `dir` through `cross`. */
export const JOIST = (() => {
  // where it lies over the crosshead's line (z = the car's centre), and its heading in plan (45 degrees)
  const cross = { x: LIFT.x + 0.5, z: LIFT.cageZ };
  const dir = { x: Math.SQRT1_2, z: -Math.SQRT1_2 }; // toward the bow end (bow wall, lobby side)
  const toBow = (SHAFT.x1 - cross.x) / dir.x;
  const toOut = (SHAFT.z1 - cross.z) / -dir.z; // the other way, to the outboard wall
  return {
    cross,
    dir,
    sBow: Math.min(toBow, (cross.z - SHAFT.z0) / -dir.z),
    sOut: -toOut,
    under: L.shaft.joist, // underside at `cross`
    slope: 0.1, // m of rise per m toward the bow end
    depth: 0.26,
    flange: 0.14,
    /** Underside y at signed distance s from `cross` (+ toward the bow end). */
    underAt(s) {
      return L.shaft.joist + 0.1 * s;
    },
  };
})();

/** The fire axe's case on the port wall (LOBBY.axe), where the attendant's cupboard was. */
export const AXE_CASE = { x: L.axe.x, y: L.axe.y, z: PORT, w: 0.36, h: 1.18, d: 0.13, header: 0.17 };

/** The double doors in the bow wall (LOBBY.exit), the short vestibule beyond them, the brass slide bolt. */
export const EXIT = {
  z: L.exit.z,
  w: L.exit.width,
  h: L.exit.height,
  leafW: L.exit.width / 2,
  thick: 0.045,
  openDeg: 172, // thrown open TOWARD the lobby, back against the bow wall
  hallX: HX + WT + 1.45, // the far side of the vestibule, where the staircase hall's glow is
  boltY: 1.15,
};

/** The one emergency lamp still alight (LOBBY.lamp): the globe centre. */
export const LAMP = { ...L.lamp };

/** The red bulkhead lamp in the well (on its aft wall, by the lobby-side plating), shadowless and dim: its globe. */
export const WELL_LAMP = { x: SHAFT.x0 + 0.07, y: -0.4, z: STBD + 0.36 };

/** Furniture as placed (x, z centre on the floor; ry heading of the piece's local +Z). */
export const SOFA = { x: 3.0, z: 2.5, ry: Math.PI + 0.1, L: 1.8, D: 0.78 }; // slid back against the starboard wall, clear of the exit's leaves
export const PALM = { x: -3.35, z: 2.45 };
export const SIDE_TABLE = { x: 2.55, z: -1.15 };
export const CONSOLE = { x: 2.45, w: 0.95, d: 0.38, h: 0.78 };
export const CLOCK = { x: BOW, y: 1.78, z: -2.35 };
export const DECK_PLAN = { x: 1.05, y: 1.5, z: PORT, tilt: -0.075 };
export const B_PLATE = { x: -2.65, y: 1.62, z: PORT };
export const DIAL = { x: L.lift.x, y: 2.24, z: STBD, r: 0.17 };
export const CALL = { x: L.lift.x - 0.88, y: 1.18, z: STBD };
/** The interlock on the landing gate's bow jamb (lobby face), centre. */
export const LOCK = { x: LIFT.open.x1 + 0.05, y: 1.1, z: STBD - 0.075 };
/** Dead fittings of the lobby's main lighting (ceiling bowls). */
export const DEAD_LIGHTS = [{ x: 1.4, z: 0.1 }, { x: -1.05, z: 0.55 }];
