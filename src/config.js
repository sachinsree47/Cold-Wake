// =====================================================================================================
// COLD WAKE - central constants.
//
// Shared "blueprint" numbers live here so that independently built modules (ship exterior, cabin set,
// flood water, player, character animation, cinematic, level logic) agree with each other.
// All distances are metres, all angles radians unless a name says Deg, all times seconds.
//
// COORDINATE CONVENTIONS (used everywhere):
//   * three.js right-handed, Y up.
//   * SHIP-LOCAL and CABIN-LOCAL frames are parallel:  +X = toward the bow,  +Y = up,  +Z = starboard.
//     (Standing on deck facing the bow, starboard is on your right.)
//   * A character/Humanoid faces its local +Z; its LEFT hand is toward local +X.
//   * heading / yaw = Object3D.rotation.y : 0 faces +Z, +PI/2 faces +X, PI faces -Z.
//   * Ship attitude: list to starboard  = +rotation.x ;  trim by the bow (bow down) = -rotation.z.
//     Use core/attitude.js helpers instead of re-deriving this.
// =====================================================================================================

export const GAME = {
  title: 'COLD WAKE',
  tagline: 'A Shipwreck Story',
  chapter: 'Chapter One',
  levelName: 'The Cabin',
  nextLevelName: 'Someone Inside',
  version: '0.3-dev',
};

// The story, in order (docs/story.md). A PART is one scene, played by the game state `level<n>`; a CHAPTER is two
// parts (the last chapter has one). Inside a chapter one part runs straight into the next; the results screen
// comes after the chapter's last part. src/main.js registers the states that exist: the title screen's chapter
// list and the Continue button offer only those. A chapter's `state` is that of its first part.
export const PARTS = [
  { n: 1, chapter: 1, state: 'level1', title: 'The Cabin' },
  { n: 2, chapter: 1, state: 'level2', title: 'The Flooded Corridor' },
  { n: 3, chapter: 2, state: 'level3', title: 'The Lift Shaft' },
  { n: 4, chapter: 2, state: 'level4', title: 'The Waterfall' },
  { n: 5, chapter: 3, state: 'level5', title: 'The Drowned Deck' },
  { n: 6, chapter: 3, state: 'level6', title: 'The Wireless Room' },
  { n: 7, chapter: 4, state: 'level7', title: 'The Last Boat' },
  { n: 8, chapter: 4, state: 'level8', title: 'Cold Water' },
  { n: 9, chapter: 5, state: 'level9', title: 'The Flare' },
];
export const CHAPTERS = [
  { n: 1, state: 'level1', kicker: 'Chapter One', title: 'The Cabin', parts: [1, 2] },
  { n: 2, state: 'level3', kicker: 'Chapter Two', title: 'Someone Inside', parts: [3, 4] },
  { n: 3, state: 'level5', kicker: 'Chapter Three', title: 'The Message', parts: [5, 6] },
  { n: 4, state: 'level7', kicker: 'Chapter Four', title: 'The Last Boat', parts: [7, 8], hidden: true },
  // (Chapter Four of the outline, "The Last Boat", was cut on 29 November 2026: its states are not registered in
  // src/main.js, so nothing offers it. The game goes from the wireless room to the ice, and this is its fourth
  // chapter on screen. The entry above stays so that part and chapter numbers keep their places.)
  { n: 5, state: 'level7', kicker: 'Chapter Four', title: 'The Flare', parts: [9] }, // (begins with the boarding scene, 'level7', which runs on into 'level9')
];

/**
 * Where part n sits in the story: { part, chapter, next (the part after it in the SAME chapter, or null),
 * nextChapter (the chapter after its chapter, or null) }.
 */
export function partInfo(n) {
  const part = PARTS[n - 1];
  const chapter = CHAPTERS[part.chapter - 1];
  const after = PARTS[n];
  return { part, chapter, next: after && after.chapter === part.chapter ? after : null, nextChapter: CHAPTERS[part.chapter] || null };
}

// Canonical story facts. This is an ORIGINAL fictional setting: never reference real ships, people or
// existing games/films anywhere in text, names or visuals.
export const STORY = {
  shipName: 'S.S. Meridian',
  shipShortName: 'Meridian',
  departure: 'Port Halden',
  destination: 'Saint Corvin',
  sea: 'The Northern Sea',
  era: 'Winter, 1958',
  timeOfImpact: '11:52 PM',
  cabinNumber: 'C-47',
  // The player chooses a character and a first name (core/profile.js). The surname is fixed, so lines such as
  // "Ward! Open it!" always work. heroName is the default full name.
  heroName: 'Elias Ward',
  heroSurname: 'Ward',
  heroDefaultNames: { m: 'Elias', f: 'Elise' },
  passengers: 1200,
  daysAtSea: 4,
};

// The controls shown in the tutorial panel, the pause menu and the title footer (ui/dom.js reads this list).
// Inside a task each key is one part of the body: A / D the arms, W push, S pull, Shift brace, F the hands.
export const CONTROLS_HELP = [
  { id: 'move', keys: ['W', 'A', 'S', 'D'], altKeys: 'Arrow Keys', text: 'Move forward, backward, left and right' },
  { id: 'run', keys: ['Shift'], text: 'Sprint, or hold to brace' },
  { id: 'jump', keys: ['Space'], text: 'Jump' },
  { id: 'interact', keys: ['F'], text: 'Hands: use objects, grip, open doors' },
  { id: 'hand', keys: ['Mouse'], text: 'Look around (drag). In some tasks: your hand' },
];

// ----------------------------------------------------------------------------------------- art direction
// Target look: early-2000s console open-world game. Low-poly models, small hand-painted-looking textures
// (generated on canvases), simple Lambert/Phong lighting, strong fog, saturated-but-moody colour, bloom on lights.
export const PALETTE = {
  // exterior
  nightSky: 0x050a14,
  horizonGlow: 0x13233a,
  moon: 0xcfe0ff,
  sea: 0x0a1c2b,
  seaHighlight: 0x5f8fb0,
  fogSea: 0x0b1522,
  ice: 0xcfe6f2,
  iceShadow: 0x6f9fb8,
  hull: 0x141c28,
  hullStripe: 0xc9a24a,
  bootTopping: 0x7a2b22,
  superstructure: 0xe8e2d0,
  deckWood: 0x8a6a45,
  funnel: 0x9c2f2a,
  funnelBand: 0xe8e2d0,
  funnelCap: 0x101010,
  windowGlow: 0xffd48a,
  // interior
  woodDark: 0x4a2a1a,
  woodMid: 0x6e4226,
  woodLight: 0x9a6a3c,
  wallpaper: 0xcbbf9e,
  carpet: 0x5a1f24,
  brass: 0xc9a24a,
  linen: 0xe9e4d6,
  lampWarm: 0xffc77a,
  emergencyRed: 0xff3a22,
  floodWater: 0x1f4a4f,
  floodWaterDeep: 0x0a2226,
};

// --------------------------------------------------------------------------------------------- the ship
// Ship-local frame: origin on the centreline, amidships, AT THE WATERLINE.
export const SHIP = {
  length: 196,
  beam: 22,
  draft: 9,
  funnels: 3,
  deckY: {
    weather: 10.0, // hull top / forecastle + well decks
    promenade: 13.0, // covered promenade (A deck) with big windows - passengers stroll here
    boat: 16.2, // boat deck: lifeboats, funnel bases, bridge
    bridgeTop: 19.4,
  },
  funnelTopY: 33,
  mastTopY: 45,
  crowsNest: { x: 62, y: 27, z: 0 },
  // Where the iceberg strikes: starboard bow at the waterline.
  impactPoint: { x: 78, y: 0, z: 8.5 },
  // The hero's cabin (C-47): starboard side, C deck, forward of amidships. Its porthole centre in ship-local coords.
  heroPorthole: { x: 38, y: 4.6, z: 11.0 },
  cruiseSpeed: 11, // m/s (~21 knots)
};

// --------------------------------------------------------------------------------------------- the cabin
// Cabin-local frame: origin at the CENTRE OF THE FLOOR. Axes parallel to the ship's (see top of file).
// The +Z wall is the hull (porthole). The -Z wall is the inboard wall with the door to the corridor.
export const CABIN = {
  halfX: 2.6, // interior spans x in [-2.6, 2.6]
  halfZ: 2.2, // interior spans z in [-2.2, 2.2]
  height: 2.45,
  wall: 0.15, // wall thickness
  door: {
    centerX: -1.5,
    width: 0.9,
    height: 2.05,
    thickness: 0.05,
    wallZ: -2.2, // plane of the inboard wall's interior face
    hingeX: -1.95, // hinge edge; the leaf swings OUT into the corridor (toward -Z)
    handleX: -1.15,
    handleY: 1.0,
    maxOpenDeg: 100,
  },
  // Corridor running fore-aft outside the door (the next level starts here).
  corridor: { minX: -7.0, maxX: 5.0, minZ: -3.95, maxZ: -2.35, height: 2.3 },
  porthole: { x: 1.3, y: 1.6, z: 2.2, radius: 0.26 },
  // Bed against the hull wall, head toward +X.
  bed: { minX: 0.55, maxX: 2.55, minZ: 1.2, maxZ: 2.15, mattressTopY: 0.62, pillowX: 2.27 },
  // Suggested furniture footprints (min/max in x,z and height). The cabin builder may refine shapes but must keep
  // the free floor area and these rough positions so camera and tutorial tuning stay valid.
  furniture: {
    wardrobe: { minX: 1.95, maxX: 2.55, minZ: -2.15, maxZ: -0.9, height: 2.0 },
    nightstand: { minX: 2.1, maxX: 2.55, minZ: 0.6, maxZ: 1.1, height: 0.6 },
    desk: { minX: -2.55, maxX: -1.95, minZ: -0.7, maxZ: 0.6, height: 0.76 },
    deskChair: { minX: -1.95, maxX: -1.5, minZ: -0.3, maxZ: 0.2, height: 0.9 },
    armchair: { minX: -2.45, maxX: -1.65, minZ: 1.3, maxZ: 2.1, height: 0.9 },
    trunk: { minX: -0.35, maxX: 0.4, minZ: 1.55, maxZ: 2.1, height: 0.5 },
    washstand: { minX: 0.2, maxX: 1.0, minZ: -2.15, maxZ: -1.7, height: 0.85 },
  },
  // Named spots (room-local). ry = heading the hero faces when standing there.
  anchors: {
    bedStand: { x: 1.55, z: 0.92, ry: Math.PI }, // feet position right after getting out of bed, back to the bed
    doorStand: { x: -1.5, z: -1.62, ry: Math.PI }, // where the hero stands to work the door, facing it
    corridorExit: { x: -1.5, z: -3.15, ry: Math.PI }, // where he ends up after bursting through
    ceilingLamp: { x: 0, y: 2.3, z: 0 },
  },
  // Region the gameplay flood surface must cover (cabin + visible corridor), room-local.
  floodBounds: { minX: -7.0, maxX: 5.0, minZ: -3.95, maxZ: 2.2 },
};

// ------------------------------------------------------------------------------------------ the corridor
// Chapter 2, "The Flooded Corridor": the C deck corridor outside the hero's cabin, 40 m fore and aft, 1.6 m wide.
// CORRIDOR-LOCAL frame: origin at the CENTRE OF THE FLOOR at mid-length; axes parallel to the ship's (+X = bow,
// +Y = up, +Z = starboard). The floor is flat in this frame; the level tilts the whole set (bow down, a little to
// starboard), so the BOW END IS THE LOW END and the water climbs the slope toward the stern.
// The story runs along x: the hero comes out of C-47 (x = 6), goes forward to the sealed door (x = 19), comes back
// to C-49, and then runs aft - luggage, linen cart, steam, fire door - to the stairs at x = -18.
export const CORRIDOR = {
  halfX: 20, // x in [-20, 20]
  halfZ: 0.8, // z in [-0.8, 0.8]
  height: 2.3,
  wall: 0.15,
  trimDeg: { start: 5, end: 6.5 }, // bow down
  listDeg: 2.5, // starboard down
  door: { width: 0.9, height: 2.05, thickness: 0.05 },
  // Cabin doors. side: +1 = starboard wall (z = +halfZ), odd numbers; -1 = port wall, even numbers. They open
  // outward into the corridor, hinged on their AFT edge (as C-47 does in chapter 1).
  doors: [
    { n: 51, x: 15.0, side: 1 },
    { n: 49, x: 10.5, side: 1 }, // the knocking: wedged and marked CLEAR, full of water to the ceiling
    { n: 47, x: 6.0, side: 1 }, // the hero's cabin: burst open, its wedge in two pieces on the water
    { n: 45, x: 1.5, side: 1 },
    { n: 43, x: -3.0, side: 1 },
    { n: 41, x: -7.5, side: 1 },
    { n: 39, x: -12.0, side: 1 },
    { n: 50, x: 12.7, side: -1 },
    { n: 48, x: 8.2, side: -1 },
    { n: 46, x: 3.7, side: -1 },
    { n: 44, x: -0.8, side: -1 },
    { n: 42, x: -5.3, side: -1 },
    { n: 40, x: -9.8, side: -1 },
    { n: 38, x: -14.3, side: -1 },
  ],
  heroCabin: 47,
  knockCabin: 49,
  sign: { x: 6.0, side: -1 }, // BOAT DECK, arrow toward the bow, on the port wall opposite C-47
  sealedDoor: { x: 19.0 }, // a steel watertight door right across the corridor, shut: FLOODED. DO NOT OPEN. A.P.
  // the run aft, in the order the hero meets them
  luggage: [{ x: 3.0, z: -0.25 }, { x: 1.9, z: 0.3 }, { x: 0.6, z: -0.1 }], // floating cases (jumpable)
  cart: { x: -4.4 }, // a linen cart jammed across the corridor
  steam: { x: -9.0, side: -1, y: 1.15 }, // a burst pipe on the port wall, venting across the corridor
  fireDoor: { x: -14.0 }, // double fire doors, a hose tangled through the handles
  stairs: { x: -17.4, rise: 2.4, run: 2.6 }, // the foot of the aft stairs: they climb toward the stern from here
  tally: { x: -16.6, side: 1 }, // thirty-one chalk marks and C DECK CLEAR, A.P. on the starboard wall
  lamps: [18, 13, 8, 3, -2, -7, -12, -17], // emergency lamps along the ceiling, bow to stern (they die in this order)
  // Named spots (corridor-local). ry = heading the hero faces there (0 = +Z, PI / 2 = +X / the bow).
  anchors: {
    start: { x: 7.3, z: -0.1, ry: Math.PI / 2 }, // just forward of C-47's burst door, looking toward the bow
    sealedStand: { x: 18.0, z: 0, ry: Math.PI / 2 },
    knockStand: { x: 10.5, z: 0.18, ry: 0 }, // facing C-49's door
    cartStand: { x: -3.6, z: 0, ry: -Math.PI / 2 }, // shoulder to the cart, facing aft
    fireDoorStand: { x: -13.3, z: 0, ry: -Math.PI / 2 },
    stairsFoot: { x: -16.9, z: 0, ry: -Math.PI / 2 },
    pellStart: { x: -15.2, z: 0.1, ry: -Math.PI / 2 }, // where the steward is first seen, lantern in hand
    pellTop: { x: -19.4, z: 0, y: 2.2 }, // ...and where he goes out of sight up the stairs
  },
  floodBounds: { minX: -20, maxX: 20, minZ: -0.8, maxZ: 0.8 },
};

// ------------------------------------------------------------------------------------------ the lift lobby
// Part 3, "The Lift" (docs/story.md): the B deck lobby at the head of the aft stairs. Pitch dark.
// LOBBY-LOCAL frame: origin at the CENTRE OF THE FLOOR; +X = bow, +Y = up, +Z = starboard. The floor is flat at
// y = 0 in this frame (the level tilts the whole set a little).
export const LOBBY = {
  halfX: 4.0, // x in [-4, 4]
  halfZ: 3.0, // z in [-3, 3]
  height: 2.5,
  wall: 0.15,
  listDeg: 3, // starboard down
  trimDeg: 4, // bow down
  // The well of the aft stairs, in the aft port corner: the flight comes up toward the bow and lands at maxX.
  // A balustrade stands along its two open sides (the bow side is open only at the top step).
  stairwell: { minX: -3.85, maxX: -1.5, minZ: -2.85, maxZ: -1.45, railH: 1.0, depth: 3.0 },
  // The passenger lift, in the starboard wall. The shaft is behind the wall face (z from halfZ to halfZ + depth);
  // its landing gate is in the wall face. The cage is stuck `stuckBelow` metres under the lobby floor.
  // (28 Nov 2026, the second Part 3, "The Lift Shaft": the car is stuck two decks down and the hero climbs down
  // to it. `stuckBelow` and `shaftBottom` changed; `shaft` and `axe` are new; the winding gear and the attendant's
  // cupboard are no longer part of the story.)
  lift: { x: 0.6, width: 1.5, depth: 1.45, cageHeight: 2.2, stuckBelow: 5.6, shaftBottom: -9.0, gateHeight: 2.1 },
  // The well the car runs in. It is wider and deeper than the car: a service ladder runs down its BOW wall beside
  // the car, and the counterweight runs on its AFT wall. Heights are lobby-local y (B deck floor = 0).
  shaft: {
    x0: -0.6, // the aft wall of the well...
    x1: 1.8, // ...and its bow wall (the car is 1.32 wide, centred on lift.x)
    depth: 1.9, // from the starboard wall face (z = halfZ) outboard
    top: 5.6, // underside of the headgear beams
    deck: 2.6, // floor to floor: C deck is at -deck, A deck at +deck
    ladder: { z: 3.35, spacing: 0.3, top: 2.1 }, // on the bow wall: a rung every `spacing` from `top` down to the pit
    cGate: { y0: -2.6, y1: -0.5 }, // C deck's landing gate, in the lobby-side wall under B deck's: the sea pours through it
    aGate: { y0: 2.6, y1: 4.7 }, // A deck's landing gate, over B deck's: shut, with water running through it
    water: -6.4, // the water in the well when the part begins (the car's floor is at -lift.stuckBelow)
    jam: 0.9, // height of the car's floor where it jams on the way up (between B deck and A deck)
    joist: 4.35, // underside of the fallen joist that lies across the well: the car's crosshead runs into it
    view: { x: 5.6, z: 3.95 }, // a camera outside the bow wall, looking aft, sees the whole inside of the well
  },
  axe: { x: -0.6, y: 1.3 }, // the fire axe's glass case, on the port wall (z = -halfZ), where the cupboard was
  winder: { x: 1.78, y: 1.1 }, // (first Part 3) the emergency hand-winding gear on the starboard wall
  locker: { x: -0.6, width: 0.6, height: 1.9 }, // (first Part 3) the lift attendant's cupboard, on the port wall
  // Double doors in the bow wall (x = +halfX): to the grand staircase. `height` is the CLEAR opening: 2.7 m, so a
  // child riding an adult's shoulders (head about 2.3 m) goes through under the head (28 Nov 2026, the owner: the
  // boy's head went through the top of a 2.1 m frame). The staircase hall beyond is built to the same clear height.
  exit: { z: 0, width: 1.8, height: 2.7 },
  // The bow end of the lobby, in front of those doors, rises into a coved bay `height` high from x = x0 to the bow
  // wall (the rest of the ceiling stays at `height` above): the tall doors stand in it.
  bay: { x0: 2.13, height: 3.3 },
  lamp: { x: -2.6, y: 2.35, z: -0.6 }, // the one emergency lamp still alight, over the stairhead
  // Named spots. ry = heading the hero faces there (0 = +Z, PI / 2 = +X / the bow).
  anchors: {
    start: { x: -0.9, z: -2.15, ry: Math.PI / 2 }, // the top of the stairs, facing the bow
    gateStand: { x: 0.6, z: 2.1, ry: 0 }, // facing the lift gate
    lockerStand: { x: -0.6, z: -2.1, ry: Math.PI }, // facing the cupboard
    winderStand: { x: 1.78, z: 2.2, ry: 0 }, // at the winding gear
    tomOut: { x: 0.6, z: 1.45, ry: Math.PI }, // where the boy stands once he is out of the cage
    exitStand: { x: 3.1, z: 0, ry: Math.PI / 2 }, // in front of the doors to the staircase
    axeStand: { x: -0.6, z: -2.1, ry: Math.PI }, // facing the fire axe's case
    ladderTop: { x: 1.05, z: 2.55, ry: 0 }, // at the open gate, beside its bow post: from here on to the ladder
    landStand: { x: 0.85, z: 1.05, ry: Math.PI }, // where the hero comes to a stop after the leap out of the falling car
    boltStand: { x: 3.25, z: 0.3, ry: Math.PI / 2 }, // at the bolt of the doors to the staircase
  },
};

// ------------------------------------------------------------------------------------- the grand staircase
// Part 4, "The Waterfall" (docs/story.md): the grand staircase, B deck up to A deck in two flights with a half
// landing. The sea has come in on the deck above and pours down it.
// STAIR-LOCAL frame: origin on the hall floor at the FOOT OF THE FIRST FLIGHT's centre line; +X = bow = UP the
// stairs, +Y = up, +Z = starboard. Unlike every other set, the walking surface here HAS HEIGHT: it is given by
// stairHeightAt(x) in world/stair/profile.js, which the set is built to and the level walks the hero on.
export const STAIRCASE = {
  halfZ: 2.6, // the hall is 5.2 m wide
  hall: { minX: -4.0, maxX: 0 }, // the B deck hall floor (y = 0), from the lobby doors to the first step
  flight1: { x0: 0, steps: 12 }, // up to the half landing
  landing: { depth: 2.0 }, // the half landing
  flight2: { steps: 12 }, // up to A deck
  top: { depth: 2.8 }, // the A deck landing, to the doors
  rise: 0.17, // every step: 17 cm up...
  going: 0.3, // ...and 30 cm deep
  stairHalfZ: 1.9, // the flights and landings are 3.8 m wide between the banisters
  lanes: [-1.25, 0, 1.25], // where things washed down the stairs travel: port, middle, starboard
  railReach: 0.95, // within this of a banister the hero can hold on to it
  ceiling: 7.4, // the hall is two decks high, with a glass dome over the half landing
  chandelier: { fromTop: 1.2, y: 6.4, radius: 1.5 }, // (first Part 4) hung over the top landing; where it fell
  exit: { z: 0, width: 1.8, height: 2.1 }, // double doors at the bow end of the top landing: to A deck
  // (28 Nov 2026, the second Part 4.) The hall is under water when the part begins; the middle of the second
  // flight is torn out; the second chandelier hangs low over the gap on a slipped chain, and is swung across on.
  // the sea standing in the hall when the part begins: 0.45 m at the lobby doors, the same water the lobby side of
  // those doors has at the end of Part 3 (thigh-deep on the hero; it rises from there)
  pool: { start: 0.45 },
  gap: { from: 3, to: 9 }, // treads of the second flight (0 = its first) that go when it breaks: from <= index < to
  // pivot at the ceiling over x; `length` down to the grip ring. 2.2 m (it was 3.0: hanging from a ring that low, a
  // body at the forward end of the swing was down inside the far steps, and could not let go on to them feet first)
  // catchDeg / landDeg: the near and far ends of the swing as it is played (script4.js SWING: caught at -12, let go
  // from 19 to 27 degrees), which the set is checked against
  swing: { x: 7.4, length: 2.2, catchDeg: -12, landDeg: 27, landX: 9.5 },
  listDeg: 2.5,
  trimDeg: 2,
};

// ---------------------------------------------------------------------------------- the passage past the galley
// Part 5, "The Fire" (docs/story.md): the A deck passage from the grand staircase forward to the wireless room.
// The galley, on its starboard side, is burning; the smoke lies under the ceiling and comes down as time goes; a
// bulkhead doorway across the passage is full of flames, and a fire hose hangs on its reel a few metres short of it.
// PASSAGE-LOCAL frame: origin on the floor at the middle of the AFT end (the staircase doors); +X = bow = the way
// on, +Y up, +Z starboard. The floor is flat at y = 0. Walls at z = +-halfZ.
export const GALLEY = {
  length: 18, // x in [0, 18]: the staircase doors at 0, the wireless room's door at 18
  halfZ: 1.3,
  height: 2.4,
  wall: 0.15,
  listDeg: 4, // starboard down
  trimDeg: 3, // bow down
  // The fire hose: its reel in a recess of the port wall, the nozzle on a hook beside it, the wheel valve beyond.
  reel: { x: 5.6, y: 1.25 }, // centre of the reel on the wall face (z = -halfZ)
  valve: { x: 6.35, y: 1.05 }, // the hand-wheel
  hoseLength: 6.5, // metres of hose: how far from the reel the nozzle can go
  // The galley, behind the starboard wall: a serving hatch to see the fire through, and its door, burst open.
  galley: { x0: 7.0, x1: 11.2, depth: 3.2, hatch: { x0: 7.4, x1: 9.6, y0: 1.0, y1: 2.0 }, door: { x0: 10.0, x1: 10.9, height: 2.05 } },
  // The bulkhead across the passage and the doorway in it that the fire fills. Its steel door is hinged on the
  // port jamb and stands open against the port wall on the far (bow) side.
  bulkhead: { x: 11.5, thick: 0.12, door: { halfZ: 0.55, height: 2.05 } },
  // The smoke: a layer under the ceiling. `floor` is the height of the clear air under it (set by the level).
  smoke: { floorStart: 1.4, floorEnd: 0.7 },
  wireless: { z: 0, width: 0.85, height: 2.0 }, // the door in the bow wall (x = length)
  // Named spots. ry = heading the hero faces there (0 = +Z, PI / 2 = +X / the bow).
  anchors: {
    start: { x: 1.1, z: 0, ry: Math.PI / 2 }, // just inside the staircase doors
    reelStand: { x: 5.6, z: -0.6, ry: Math.PI }, // facing the reel
    valveStand: { x: 6.35, z: -0.6, ry: Math.PI }, // facing the hand-wheel
    hoseStand: { x: 8.7, z: -0.2, ry: Math.PI / 2 }, // where the hero plays the hose on the doorway from
    through: { x: 12.9, z: 0.25, ry: -Math.PI / 2 }, // beyond the bulkhead, turned back to shut its door
    wirelessStand: { x: 17.25, z: 0, ry: Math.PI / 2 }, // at the wireless room's door
  },
};

// ------------------------------------------------------------------------------------------ the drowned deck
// Part 5, "The Drowned Deck" (docs/story.md; it replaces "The Fire", whose passage is GALLEY above, no longer in the
// game). The A deck passage from the grand staircase forward. The ship is down by the bow, so forward is DOWNHILL:
// the sea stands in the passage, its edge a few metres in, and gets deeper with every step until the deck head is
// under it. The way on (since 28 Nov, WP30) is ON it: the boy cannot swim, so a wardrobe washed out of a cabin is
// turned over and paddled down the flooded passage to the lay-light well, whose glass is broken to climb out on to the
// deck above, beside the WIRELESS door. Nothing forward of the third bulkhead is visited any more.
// PASSAGE-LOCAL frame: origin on the floor at the middle of the AFT end (the staircase doors); +X = bow = the way on,
// +Y up, +Z starboard. The floor is flat at y = 0 and the deck head at `height`; the LEVEL tilts the room root by
// trimDeg, so the sea (level in the world) is a plane that climbs the passage toward the bow:
//   surface height over the floor at x  =  (x - waterline) * tan(trimDeg)
export const DROWNED = {
  length: 34, // x in [0, 34]: the staircase doors at 0, the foot of the stair up at 34
  halfZ: 1.3,
  height: 2.4,
  wall: 0.15,
  listDeg: 3, // starboard down
  trimDeg: 7, // bow down
  waterline: 7.6, // x where the sea meets the floor when the part begins (the level moves it aft as the sea rises)
  fuse: { x: 3.4, y: 1.45, count: 12 }, // the fuse board on the port wall (z = -halfZ), on the dry side: 12 switches
  cable: { x: 8.5, z: 0.35 }, // the broken cable hanging from the deck head, spitting sparks into the water
  bulkheads: [12, 19, 26], // x of the three bulkheads across the passage
  door: { halfZ: 0.5, sill: 0.12, top: 1.95 }, // the doorway in each (its door open or gone)
  well: { x0: 23.8, x1: 25.2, halfZ: 0.7, depth: 0.45 }, // a lay-light well in the deck head: air stays in it
  // the wardrobe that becomes the boat: 1.9 long, 0.86 wide (its folded door included), 0.55 high outside, walls
  // 2.5 cm; found face down and aground at `found` (x, z, heading ry); righted, it floats on its back with `freeboard`
  // .empty of side out of the water, .loaded with the two aboard
  boat: { length: 1.9, width: 0.86, height: 0.55, wall: 0.025, found: { x: 10.4, z: -0.28, ry: Math.PI / 2 - 0.22 }, freeboard: { empty: 0.42, loaded: 0.3 } },
  // the deck above round the lay-light: a small panelled lobby; the lay-light stands in its floor as a raised glazed
  // box (coaming top `coaming`), the WIRELESS door in its forward wall
  upper: { x0: 22.4, x1: 27.6, halfZ: 1.3, coaming: 2.93 },
  collapse: { x: 29.6 }, // the deck head has come down here: the passage is blocked, and the way round is the galley
  // the galley, on the starboard side of the last compartment: in by one door, out by another beyond the collapse;
  // the hood over its range holds air
  galley: { x0: 26.8, x1: 33.2, depth: 3.4, doorIn: { x: 27.6, halfW: 0.45 }, doorOut: { x: 32.4, halfW: 0.45 }, hood: { x0: 29.0, x1: 30.6, z0: 2.7, z1: 4.2, depth: 0.5 } },
  shop: { x0: 20.2, x1: 24.6, depth: 2.6 }, // the ship's shop, on the port side of the third compartment: its window is gone
  // the stair at the bow end: it doubles back and rises AFT, from its foot at x0 to the deck above (floor at `rise`)
  // at x1, where a landing runs aft to the door of the wireless room
  stairs: { x0: 34, x1: 30.4, rise: 2.6, landing: 2.4, halfZ: 0.6 },
  // Named spots. ry = heading faced there (0 = +Z, PI / 2 = +X / the bow).
  anchors: {
    start: { x: 1.1, z: 0, ry: Math.PI / 2 }, // just inside the staircase doors
    fuseStand: { x: 3.4, z: -0.6, ry: Math.PI }, // facing the fuse board
    edge: { x: 5.0, z: 0, ry: Math.PI / 2 }, // at the water's edge
  },
};

// --------------------------------------------------------------------------------------- the wireless room
// Part 6, "The Wireless Room" (docs/story.md): a small room on A deck. The operating desk with the Morse key along
// the bow wall, the transmitter (glowing valves, a spark gap) on the starboard wall, the accumulators on the port
// wall, the door in the aft wall. Hale, the operator, stands at the transmitter's ledge with a crushed hand.
// ROOM-LOCAL frame: origin at the centre of the floor; +X = bow, +Y up, +Z starboard. The floor is flat at y = 0.
export const WIRELESS = {
  halfX: 2.2,
  halfZ: 1.7,
  height: 2.3,
  wall: 0.12,
  listDeg: 4,
  trimDeg: 3.5,
  door: { z: 0.2, width: 0.85, height: 2.0 }, // in the aft wall (x = -halfX)
  desk: { z0: -1.35, z1: 0.75, depth: 0.62, top: 0.78 }, // along the bow wall (x from halfX - depth to halfX)
  key: { z: 0.1, y: 0.8 }, // the Morse key's knob: on the desk 0.2 m in from its front edge, under the right hand of someone at keyStand
  transmitter: { x0: -0.3, x1: 1.55, depth: 0.5, height: 1.95, ledge: 1.1 }, // on the starboard wall; its ledge is leaned on
  batteries: { x0: -1.9, x1: 0.2, depth: 0.4, height: 1.5 }, // the accumulator rack on the port wall
  clock: { z: 0.3, y: 1.85 }, // on the bow wall over the desk: stopped at 11:52
  chart: { z: -0.85, y: 1.5 }, // pinned to the bow wall: the position ringed in pencil
  // Named spots. ry = heading faced there (0 = +Z, PI / 2 = +X / the bow).
  anchors: {
    start: { x: -1.55, z: 0.2, ry: Math.PI / 2 }, // just inside the door
    keyStand: { x: 1.22, z: -0.25, ry: Math.PI / 2 }, // at the key
    haleStand: { x: 0.95, z: 0.92, ry: 0 }, // Hale, forearms on the transmitter's ledge
    tomStand: { x: -0.2, z: -0.75, ry: Math.PI / 4 }, // where Tom waits and watches
    doorStand: { x: -1.5, z: 0.2, ry: -Math.PI / 2 }, // at the door, leaving
    hatchStand: { x: 0.59, z: 0.72, ry: Math.PI }, // (WP35) at the top end of the fallen cabinet that lies on Hale, facing port
    ladderStand: { x: -0.9, z: -0.2, ry: Math.PI / 2 }, // at the foot of the rungs up to the skylight
  },
  // (28 Nov 2026, the second Part 6.) The steel hatch of the skylight has come down across the desk on the
  // operator's keying hand; the skylight it left open is the way up to the roof, where the aerial's lead-in has
  // torn loose and is whipping in the wind.
  skylight: { x: -0.9, z: 0.35, size: 0.8 }, // the opening in the deck head (its middle), with rungs on the port wall side
  // The roof of the wireless house, over the room: ROOF frame = the room's own x, z, with y measured from the ROOF's
  // surface (the level places the roof group at room y = height + 0.12).
  roof: {
    halfX: 3.4, // larger than the room under it
    halfZ: 2.6,
    rail: 0.9,
    post: { x: 1.3, z: 0.9, y: 1.25 }, // the lead-in's insulator post: where the wire has to be made fast (y = its top)
    wire: { reach: 2.1 }, // how high the hero's hand can go for the wire's end
    anchors: {
      up: { x: -0.9, z: 0.35, ry: Math.PI / 2 }, // out of the skylight
      postStand: { x: 0.75, z: 0.9, ry: Math.PI / 2 }, // at the insulator post
      wireStand: { x: 0.2, z: -0.2, ry: Math.PI / 2 }, // where the wire's end whips past
    },
  },
};

// --------------------------------------------------------------------------------------------- the boat deck
// BOATDECK (WP36). Part 7, "The Last Boat" (docs/story.md): the starboard side of the boat deck at night, from the
// stern rail forward to the wireless room's door. The ship is down by the bow and leaning to starboard; the hero
// comes out forward and goes UP the deck, aft, to the one lifeboat still hanging; at the end the bow goes under and the
// sea climbs the deck from forward while the hero runs on up it to the stern rail.
// DECK-LOCAL frame: origin on the deck planking; +X = bow (DOWNHILL), +Y up, +Z starboard = outboard. The deck is
// flat at y = 0 in this frame (the level tilts and sinks the room it is in). The deckhouse wall is at z = -halfZ, the
// ship's rail at z = +halfZ.
export const BOATDECK = {
  aftX: -30, // the stern rail (the taffrail) across the deck
  bowX: 17, // the forward end of the strip (a rail and the drop to the well deck)
  halfZ: 2.6,
  railH: 1.05,
  wallH: 2.5, // the deckhouse wall
  listDeg: 4, // starboard down
  trimDeg: 8, // bow down, when the part begins
  startDoor: { x: 14.2, width: 0.9 }, // in the deckhouse wall, forward: the passage from the wireless room
  rocket: { x: -13.2, z: 2.0 }, // the socket at the rail the last distress rocket is fired from (aft of the boat)
  stairDoor: { x: 2.6, width: 0.9, height: 2.0 }, // in the deckhouse wall: the stairs down to the deck below
  // the last boat, swung out on her two davits: her gunwale just under the deck's level, a gap of ~0.6 m between it
  // and the deck edge when she hangs still (she swings in and out on her falls)
  boat: { x0: -9.2, x1: -0.6, davitAft: -8.5, davitFwd: -1.3, z: 4.35, beam: 2.3 },
  // the davits (every pair the same): a short post at the deck edge and a long straight arm out over the side
  davit: { z: 2.4, postTop: 0.95, rootZ: 2.75, rootY: 1.25, headZ: 4.4, headY: 1.55 },
  stack: { x: -2.4 }, // the lashed stack of folded deck chairs against the wall (they come loose)
  loose: { x0: -21, x1: -14.2 }, // a collapsible boat lashed on the deckhouse roof's edge (it comes off at the end)
  // Named spots. ry = heading faced there (0 = +Z / outboard, PI / 2 = +X / the bow, -PI / 2 = aft / uphill).
  anchors: {
    start: { x: 14.2, z: -1.7, ry: -Math.PI / 2 }, // just out of the start door, facing aft (up the deck)
    officer: { x: -13.2, z: 1.5, ry: 0 }, // the officer with the rocket
    pellRope: { x: -8.3, z: 1.72, ry: -0.3 }, // Pell at the after davit, both hands on its fall above the cleat
    handRope: { x: -7.7, z: 0.25, ry: 0.9 }, // a man standing by the boat
    meet: { x: -3.1, z: 0.4, ry: -Math.PI / 2 }, // where the hero comes up to them
    davitStand: { x: -1.3, z: 1.85, ry: 0 }, // at the foot of the forward davit (the fouled one), facing out
    boatStand: { x: -4.9, z: 2.3, ry: 0 }, // at the deck edge amidships of the boat: Tom is let go into her here
    boatOfficer: { x: -6.4, z: 2.0, ry: Math.PI / 2 }, // the officer loading the boat, at the deck's edge
    doorStand: { x: 2.6, z: -1.95, ry: Math.PI }, // back against the stair door (facing it)
    railStand: { x: -29.35, z: 0.4, ry: -Math.PI / 2 }, // at the stern rail, facing aft
  },
};

// ------------------------------------------------------------------------------------------------ the open sea
// Part 8, "Cold Water" (docs/story.md): the stern rail of the sinking ship, then 250 m of open sea at night to a
// dark shape (the iceberg), with three pieces of wreckage on the way.
// WORLD frame of the sea sets: mean sea level y = 0. The swim goes along +X: the ship's stern is at the origin
// end, the iceberg at the far end.
export const OPENSEA = {
  // the top of the stern rail at sink 0 (the ship is posed from it). Part 8 begins at sink 0.8, standing nearly on end,
  // and with this x her stern rail is then over x = 0 (Level8Sea: HANG.k0)
  jump: { x: 26, y: 9, z: 0 },
  splash: { x: -3, z: 10 }, // where the hero comes down, beside her stern as she goes
  ship: { x: -62, heading: 0.35 }, // the ship (amidships), astern of the swimmer and going down by the bow
  pull: { radius: 70, seconds: 10 }, // the drag of the sinking ship: how far it reaches, how long it lasts
  wreckage: [
    { x: 62, z: 6, kind: 'hatch' },
    { x: 124, z: -9, kind: 'door' },
    { x: 186, z: 5, kind: 'table' },
  ],
  breakers: { from: 196, to: 244 }, // the swell breaks as it shoals on the ice
  berg: { x: 286, z: -6, radius: 34, height: 26 },
  lifeboat: { x: 250, z: -2 }, // the empty boat, fetched up against the ice: the end of the swim
  lastBoat: { x: 30, z: 72 }, // the last boat, with Tom in it, pulling away
};

// ---------------------------------------------------------------------------------- ICESHELF (Part 9, WP38)
// Part 9, "The Flare": a flat shelf on the iceberg at dawn (world/iceshelf/IceShelf.js). WORLD frame, sea level y = 0.
// The shelf's seaward edge is a near-vertical wall of ice facing -X at x = edgeX; the last lifeboat (Ward, Tom and the
// parrot) has fetched up against it, lying along it, her starboard side to the ice (`boat`: amidships, heading = her
// bow's direction, radians about +Y, 0 = +X). Ward climbs the wall from her gunwale at z = climbZ. The shelf top is
// level at y = top from the edge back to the berg behind it (+X). The Meridian's paint is scraped along the wall at
// the waterline beside the boat (`paint`: centred at z, `length` along the wall, from y0 to y1).
export const ICESHELF = {
  edgeX: 1.0,
  top: 3.4,
  halfZ: 15, // the shelf runs from z -halfZ to +halfZ along the edge
  depth: 30, // and back from the edge to x = edgeX + depth, where the berg rises
  berg: { x: 58, z: 6, radius: 34, height: 30 },
  climbZ: 0.5, // where Ward climbs the edge (over the boat's starboard side between her two aftermost thwarts)
  paint: { z: -3.6, length: 6.5, y0: 0.05, y1: 2.3 },
  boat: { x: -0.78, z: -1.0, heading: Math.PI / 2 },
};

// ----------------------------------------------------------------------------------------------- the hero
export const HERO = {
  height: 1.78,
  radius: 0.28, // collision radius
  eyeY: 1.66,
  mouthY: 1.56,
  shoulderY: 1.45,
};

// Sleep / wake-up contract between the cabin set and the Humanoid `sleep` + `wakeUp` clips.
// While those clips play, the Humanoid group stays at CABIN.anchors.bedStand (rotation.y = PI), i.e. its
// origin is the spot where the feet end up. Expressed in THE HUMANOID'S LOCAL FRAME the bed is behind it:
export const SLEEP = {
  mattressTopY: 0.62, // lying surface
  bodyLineZ: -0.755, // the sleeper lies along local X on this line (centre of the mattress)
  headX: -0.72, // head/pillow end (local -X, the character's right-hand side)
  feetX: 0.85,
  mattressMinX: -1.0,
  mattressMaxX: 1.0,
  mattressNearZ: -0.28, // bed edge closest to the stand spot
  mattressFarZ: -1.23,
};

// Door-work contract between the cabin set and the Humanoid `tryDoor` / `brace` / `ramDoor` / `burstThrough` clips.
// While those play, the Humanoid group stands at CABIN.anchors.doorStand facing the door (rotation.y = PI).
// Expressed in THE HUMANOID'S LOCAL FRAME (he faces +Z, his right hand is toward -X):
export const DOOR_POSE = {
  planeZ: 0.58, // the door's inner face is this far in front of him
  handleX: -0.35, // the handle is on his right...
  handleY: 1.0, // ...at this height
  hingeX: 0.45, // hinges on his left; the leaf swings away from him
  leadShoulder: 'right', // he barges with the right shoulder, near the jammed latch side
};

// Wardrobe contract between the cabin set and the Humanoid `gripHandle` / `pullHandle` / `donLifebelt` clips
// (chapter 1, beat 3). While those play, the Humanoid stands at Cabin.wardrobe.stand facing the wardrobe (+X).
// Expressed in THE HUMANOID'S LOCAL FRAME (facing +Z, the left hand toward +X):
export const WARDROBE_POSE = {
  knobX: 0.15, // the knob of the swollen door is a hand's breadth to the left...
  knobY: 1.06, // ...at this height...
  knobZ: 0.5, // ...and half a metre ahead: far enough back to be clear of the leaf when it swings open
  hookY: 1.5, // the lifebelt hangs on its hook inside at about this height
};

// ---------------------------------------------------------------------------------------- player tuning
export const PLAYER = {
  walkSpeed: 1.9,
  runSpeed: 3.8,
  accel: 16,
  decel: 20,
  turnLambda: 14, // exponential turn rate toward the move direction
  // Movement speed multiplier by water depth at the player's feet [depth, multiplier].
  waterSpeedCurve: [
    [0.0, 1.0],
    [0.15, 0.95],
    [0.5, 0.74],
    [0.95, 0.55],
    [1.35, 0.42],
    [1.7, 0.34],
  ],
  // Above this depth (mid-thigh) the walk/run clips are replaced by `wade`. Below it the walk itself grows heavier
  // with the depth (Humanoid.setWade), so knee-deep water - where chapter 1 begins - never flips between two gaits.
  wadeDepth: 0.72,
  stepLengthWalk: 0.75,
  stepLengthRun: 1.25,
  // The jump: a short hop to clear low obstacles. The hero always lands on the floor and can never stand on
  // anything (see player/movement.js and the `jumpable` flag in core/collision.js).
  jumpSpeed: 3.9, // m/s upward at take-off
  gravity: 14, // m/s^2  -> apex about 0.54 m, air time about 0.56 s
  jumpMaxDepth: 0.45, // no jumping in water deeper than this at the feet
  jumpBuffer: 0.1, // a press this long before landing still counts
  // How far the `jump` clip draws the feet up under the hero in the air (characters/clips.js). A jumpable box is
  // cleared when the FEET are above its top, so this counts: in shin-deep water the jump itself is low (the brief's
  // 1 - 0.6 * depth / jumpMaxDepth), and it is the tuck that lifts the feet over a suitcase standing in it.
  jumpTuck: 0.2,
  jumpableMaxHeight: 0.4, // a jumpable obstacle is no taller than this...
  jumpableMaxDepth: 0.45, // ...and no thicker than this along the direction of travel, so a walking jump clears it
};

export const CAMERA = {
  fov: 58,
  near: 0.08,
  far: 400,
  distance: 2.65,
  minDistance: 0.55,
  targetHeight: 1.42, // look-at height above the player's feet
  pitch: 0.2, // radians above horizontal, looking slightly down at the hero
  pitchMin: -0.35,
  pitchMax: 0.75,
  followLambda: 9,
  heightLambda: 6, // how quickly the view follows the hero's height (a jump): damped, so it never bobs or snaps
  autoAlignLambda: 1.6, // how quickly the camera swings behind the player while moving
  dragSensitivity: 0.0042, // radians per pixel
  collisionRadius: 0.18,
};

// -------------------------------------------------------------------------------------------- the flood
// Water level = height of the (world-horizontal) surface above the cabin floor CENTRE, vs seconds of gameplay.
export const FLOOD = {
  timeline: [
    [0, 0.3],
    [60, 0.6],
    [120, 0.95],
    [180, 1.3],
    [240, 1.65],
    [300, 2.05],
  ],
  // The ship's attitude as the level progresses (degrees). Starboard/bed side and the bow end go down.
  listDeg: { start: 2.2, end: 5.5 },
  trimDeg: { start: 0.8, end: 2.4 },
  attitudeSeconds: 300,
  drownDepth: 1.6, // depth at the hero's position at which he can no longer breathe
  breathSeconds: 14, // time he can hold his breath before the level is lost
  breathRecoverPerSec: 0.35,
  // During the pre-wake shot the water creeps in from this level to timeline[0].
  seepStart: 0.0,
};

// ----------------------------------------------------------------------------------------------- health
// The hero's health runs from 0 to `max` and starts every chapter full (core/health.js). All starting values.
export const HEALTH = {
  max: 100,
  regenDelay: 6, // seconds without damage before it starts to come back
  regenPerSec: 3,
  retryMin: 60, // a retry returns to the last checkpoint with at least this much (or what was saved there, if more)
  // one-off damage, by cause
  damage: {
    knockdown: 10, // knocked down by a wave, surge or lurch while not braced
    thrownBack: 8, // thrown back from the door by a surge
    slip: 5, // a small slip in a task: a dropped cartridge, a lost rung, a missed grab
    furniture: 10, // hit by sliding deck furniture
    steam: 15, // caught by the steam (plus a shove backward)
    flatLanding: 15, // hitting the sea flat on the leap
  },
  // damage per second while a meter is empty
  drain: {
    breath: 25,
    cold: 6,
  },
};

// --------------------------------------------------------------------------------- the stuck-door challenge
export const DOOR_MASH = {
  perPress: 0.043, // progress per F press (about 24 presses with no decay)
  decayPerSec: 0.1, // progress lost per second once the player stops hammering
  decayDelay: 0.45, // grace period after a press before decay starts
  stages: [0.34, 0.67, 1.0], // progress can never decay below the last stage reached
  interactRadius: 1.15, // how close to CABIN.anchors.doorStand the hero must be to use the door
  minPressInterval: 0.045, // presses closer together than this are ignored (key bounce)
};

export const TUTORIAL = {
  dirSeconds: 0.22, // how long each direction must be held (while actually moving) to tick it off
  runSeconds: 0.9, // how long the player must run to tick off the run step
};

// --------------------------------------------------------------------------------------------- rendering
export const QUALITY = {
  maxPixelRatio: 2,
  maxPixels: 2_600_000, // internal resolution budget (about 1080p x 1.25)
  post: true, // bloom + output pass
  msaa: 4,
  shadows: true,
  shadowMapSize: 1024,
};
