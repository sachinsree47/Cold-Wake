// Ambience presets: recipes of loops (LOOP_DEFS) with levels and filtering, plus one-shots scattered at random
// intervals. setAmbience() cross-fades from one preset to the next.
//
//   layers:  { loop, gain: number | (flood) => number, lp?: Hz, hp?: Hz, room?: send, wide?: send, hall?: send,
//              flood?: true, amount?: fixed amount for loops that take one }
//            `flood` layers also receive setFlood() as their loop's `amount`.
//   space:   optional { room, wide, hall }: how much every sound effect rings while this preset plays (the place's
//            acoustics); presets without it add nothing (the film and the title are as they were).
//   scatter: { sfx, every: [min, max] seconds, volume: [min, max], intensity: [min, max], pan?: spread,
//              rate?: (flood) => factor on the frequency of events }

const between = (a, b) => (f) => a + (b - a) * f;

export const AMBIENCE_DEFS = {
  silence: { layers: [], scatter: [] },

  title: {
    layers: [
      { loop: 'ocean', gain: 0.5, lp: 1500, wide: 0.35 },
      { loop: 'wind', gain: 0.28, wide: 0.3 },
    ],
    scatter: [],
  },

  sea: {
    layers: [
      { loop: 'ocean', gain: 0.8, wide: 0.25 },
      { loop: 'wind', gain: 0.4, wide: 0.25 },
      { loop: 'engine', gain: 0.22, lp: 220 },
    ],
    scatter: [],
  },

  deck: {
    layers: [
      { loop: 'ocean', gain: 0.5, lp: 2200, wide: 0.2 },
      { loop: 'wind', gain: 0.32, wide: 0.2 },
      { loop: 'engine', gain: 0.36, lp: 260 },
      { loop: 'crowd', gain: 0.42, wide: 0.3 },
    ],
    scatter: [],
  },

  seaAfter: {
    layers: [
      { loop: 'ocean', gain: 0.8, wide: 0.25 },
      { loop: 'wind', gain: 0.55, wide: 0.25 },
      { loop: 'alarm', gain: 0.12, lp: 2400, wide: 0.9 },
      { loop: 'panic', gain: 0.18, lp: 1200, wide: 0.7 },
    ],
    scatter: [
      { sfx: 'steam', every: [3, 6], volume: [0.25, 0.4], intensity: [0.8, 1], pan: 0.5 },
      { sfx: 'groan', every: [9, 18], volume: [0.25, 0.4], intensity: [0.3, 0.7], pan: 0.6 },
    ],
  },

  cabinCalm: {
    layers: [
      { loop: 'engine', gain: 0.55, lp: 280, room: 0.1 },
      { loop: 'ocean', gain: 0.18, lp: 320 },
    ],
    scatter: [{ sfx: 'creak', every: [5, 12], volume: [0.12, 0.25], intensity: [0.1, 0.4], pan: 0.8 }],
  },

  // ------------------------------------------------------------------------------------ the places (scenes.js)
  // Each has `space`: how much every sound effect rings in it ({ room, wide, hall } reverb sends).

  /** Part 1 as a place: the flooding cabin with the hull working round it. */
  cabin: {
    space: { room: 0.3 },
    layers: [
      { loop: 'waterRush', gain: between(0.35, 0.65), flood: true, room: 0.3 },
      { loop: 'drips', gain: between(0.7, 0.35), room: 0.6 },
      { loop: 'hull', gain: 0.4, lp: 500, room: 0.3 },
      { loop: 'alarm', gain: 0.1, lp: 650, room: 0.3 },
      { loop: 'panic', gain: 0.28, lp: 700, room: 0.2 },
    ],
    scatter: [
      { sfx: 'creak', every: [3, 7], volume: [0.25, 0.5], intensity: [0.3, 0.9], pan: 0.8, rate: between(1, 1.6) },
      { sfx: 'groan', every: [8, 16], volume: [0.35, 0.6], intensity: [0.3, 1], pan: 0.5, rate: between(0.8, 1.8) },
      { sfx: 'drip', every: [1.5, 4], volume: [0.3, 0.6], intensity: [0, 1], pan: 0.9, rate: between(1, 0.5) },
    ],
  },

  /** Part 2: a long panelled passage. The bell carries down it; the water churns ahead; doors bang far off. */
  corridor: {
    space: { room: 0.35, hall: 0.12 },
    layers: [
      { loop: 'waterRush', gain: between(0.3, 0.6), flood: true, room: 0.4, hall: 0.15 },
      { loop: 'drips', gain: 0.35, room: 0.5 },
      { loop: 'alarm', gain: 0.3, lp: 2800, room: 0.4, hall: 0.3 },
      { loop: 'panic', gain: 0.24, lp: 950, room: 0.3, hall: 0.2 },
      { loop: 'hull', gain: 0.35, lp: 400 },
    ],
    scatter: [
      { sfx: 'creak', every: [3, 8], volume: [0.2, 0.45], intensity: [0.3, 0.9], pan: 0.8 },
      { sfx: 'groan', every: [9, 18], volume: [0.3, 0.55], intensity: [0.3, 1], pan: 0.6 },
      { sfx: 'doorThump', every: [10, 22], volume: [0.08, 0.16], intensity: [0.2, 0.6], pan: 0.9 },
    ],
  },

  /** Part 3, the lift lobby: dark, hard and high, the open well breathing, the sea behind the doors. */
  lobby: {
    space: { room: 0.1, hall: 0.4 },
    layers: [
      { loop: 'hull', gain: 0.5, lp: 600, hall: 0.2 },
      { loop: 'shaft', gain: 0.22, lp: 900, hall: 0.3 },
      { loop: 'drips', gain: 0.35, room: 0.2, hall: 0.35 },
      { loop: 'waterRush', gain: 0.22, lp: 600, amount: 0.5, hall: 0.2 },
      { loop: 'alarm', gain: 0.07, lp: 500, hall: 0.4 },
      { loop: 'panic', gain: 0.12, lp: 500, hall: 0.3 },
    ],
    scatter: [
      { sfx: 'groan', every: [7, 15], volume: [0.3, 0.55], intensity: [0.3, 0.9], pan: 0.7 },
      { sfx: 'creak', every: [5, 11], volume: [0.15, 0.35], intensity: [0.2, 0.7], pan: 0.8 },
      { sfx: 'drip', every: [2, 5], volume: [0.25, 0.5], intensity: [0, 1], pan: 0.9 },
    ],
  },

  /** Part 3 after the doors burst: the lobby with the sea in it. */
  lobbyFlood: {
    space: { room: 0.1, hall: 0.4 },
    layers: [
      { loop: 'waterRush', gain: between(0.45, 0.75), flood: true, hall: 0.35 },
      { loop: 'hull', gain: 0.45, lp: 600, hall: 0.2 },
      { loop: 'drips', gain: 0.3, hall: 0.35 },
      { loop: 'alarm', gain: 0.1, lp: 700, hall: 0.4 },
      { loop: 'panic', gain: 0.2, lp: 700, hall: 0.3 },
    ],
    scatter: [
      { sfx: 'groan', every: [5, 11], volume: [0.35, 0.6], intensity: [0.4, 1], pan: 0.6 },
      { sfx: 'creak', every: [3, 7], volume: [0.25, 0.45], intensity: [0.3, 0.9], pan: 0.8 },
    ],
  },

  /** Part 3, inside the lift well: a steel tube, the draught up it, water far below, every drip ringing. */
  shaft: {
    space: { room: 0.1, hall: 0.55 },
    layers: [
      { loop: 'shaft', gain: 0.85, hall: 0.25 },
      { loop: 'hull', gain: 0.5, lp: 600, hall: 0.3 },
      { loop: 'drips', gain: 0.5, hall: 0.55 },
      { loop: 'waterRush', gain: 0.16, lp: 380, amount: 0.6, hall: 0.3 },
    ],
    scatter: [
      { sfx: 'groan', every: [5, 10], volume: [0.35, 0.6], intensity: [0.4, 1], pan: 0.5 },
      { sfx: 'creak', every: [4, 9], volume: [0.2, 0.4], intensity: [0.3, 0.9], pan: 0.6 },
      { sfx: 'drip', every: [1.5, 3.5], volume: [0.3, 0.55], intensity: [0, 1], pan: 0.7 },
    ],
  },

  /** Part 4, the grand staircase: a marble hall with the sea pouring down its flights. */
  stairHall: {
    space: { hall: 0.6, wide: 0.05 },
    layers: [
      { loop: 'falls', gain: 0.5, hall: 0.45, wide: 0.1 },
      { loop: 'waterRush', gain: between(0.22, 0.45), flood: true, hall: 0.3 },
      { loop: 'drips', gain: 0.3, hall: 0.45 },
      { loop: 'hull', gain: 0.3, lp: 500, hall: 0.2 },
      { loop: 'panic', gain: 0.14, lp: 900, hall: 0.35 },
      { loop: 'alarm', gain: 0.06, lp: 900, hall: 0.5 },
    ],
    scatter: [
      { sfx: 'groan', every: [7, 14], volume: [0.3, 0.55], intensity: [0.3, 1], pan: 0.6 },
      { sfx: 'creak', every: [4, 9], volume: [0.2, 0.4], intensity: [0.3, 0.8], pan: 0.8 },
      { sfx: 'splash', every: [4, 9], volume: [0.15, 0.3], intensity: [0.3, 0.8], pan: 0.9 },
    ],
  },

  /** Part 5, the drowned passage: close and low, water slapping wood, steel groaning, drips everywhere. */
  drowned: {
    space: { room: 0.45, hall: 0.05 },
    layers: [
      { loop: 'lap', gain: 0.85, room: 0.4 },
      { loop: 'drips', gain: 0.7, room: 0.5 },
      { loop: 'hull', gain: 0.6, lp: 500, room: 0.2 },
      { loop: 'waterRush', gain: between(0.1, 0.35), flood: true, lp: 900, room: 0.3 },
    ],
    scatter: [
      { sfx: 'groan', every: [6, 12], volume: [0.4, 0.65], intensity: [0.4, 1], pan: 0.6 },
      { sfx: 'creak', every: [3, 8], volume: [0.2, 0.45], intensity: [0.3, 0.9], pan: 0.8 },
      { sfx: 'drip', every: [1.2, 3], volume: [0.3, 0.6], intensity: [0, 1], pan: 0.9 },
      { sfx: 'bubbles', every: [5, 11], volume: [0.15, 0.3], intensity: [0.2, 0.6], pan: 0.7 },
    ],
  },

  /** Part 6, the wireless room: the valves humming, loose current crackling, the gale outside the skylight. */
  wireless: {
    space: { room: 0.3 },
    layers: [
      { loop: 'valve', gain: 0.6, room: 0.3 },
      { loop: 'crackle', gain: 0.35, room: 0.2 },
      { loop: 'hull', gain: 0.3, lp: 400 },
      { loop: 'wind', gain: 0.14, lp: 600, room: 0.2 },
      { loop: 'drips', gain: 0.18, room: 0.4 },
    ],
    scatter: [
      { sfx: 'lightFlicker', every: [7, 15], volume: [0.2, 0.4], intensity: [0.2, 0.7], pan: 0.5 },
      { sfx: 'creak', every: [5, 11], volume: [0.15, 0.35], intensity: [0.2, 0.7], pan: 0.8 },
      { sfx: 'groan', every: [10, 20], volume: [0.25, 0.45], intensity: [0.3, 0.8], pan: 0.6 },
    ],
  },

  /** Part 6, the roof of the wireless house: the gale, the rigging, the sea, the boats far below. */
  roof: {
    space: { wide: 0.45 },
    layers: [
      { loop: 'wind', gain: 0.55, wide: 0.3 },
      { loop: 'rigging', gain: 0.55, wide: 0.3 },
      { loop: 'ocean', gain: 0.55, lp: 1800, wide: 0.25 },
      { loop: 'panic', gain: 0.12, lp: 1100, wide: 0.6 },
      { loop: 'alarm', gain: 0.05, lp: 1600, wide: 0.7 },
    ],
    scatter: [{ sfx: 'groan', every: [10, 20], volume: [0.2, 0.35], intensity: [0.3, 0.8], pan: 0.7 }],
  },

  /** Part 7, the boat deck: the crowd, the wind, the sea, the falls creaking in their blocks. */
  boatDeck: {
    space: { wide: 0.35 },
    layers: [
      { loop: 'ocean', gain: 0.6, wide: 0.25 },
      { loop: 'wind', gain: 0.45, wide: 0.25 },
      { loop: 'rigging', gain: 0.4, wide: 0.3 },
      { loop: 'panic', gain: 0.45, lp: 1800, wide: 0.4 },
      { loop: 'alarm', gain: 0.1, lp: 2400, wide: 0.8 },
    ],
    scatter: [
      { sfx: 'steam', every: [4, 8], volume: [0.2, 0.35], intensity: [0.7, 1], pan: 0.5 },
      { sfx: 'groan', every: [8, 16], volume: [0.3, 0.5], intensity: [0.3, 0.9], pan: 0.6 },
    ],
  },

  /** Part 8 and on: the open sea at night, the ship dying somewhere behind. */
  openSea: {
    space: { wide: 0.6 },
    layers: [
      { loop: 'ocean', gain: 1, wide: 0.3 },
      { loop: 'wind', gain: 0.5, wide: 0.3 },
      { loop: 'hull', gain: 0.15, lp: 200, wide: 0.4 },
    ],
    scatter: [
      { sfx: 'groan', every: [12, 24], volume: [0.15, 0.3], intensity: [0.3, 0.8], pan: 0.8 },
      { sfx: 'iceCrack', every: [18, 35], volume: [0.08, 0.18], intensity: [0.2, 0.6], pan: 0.9 },
    ],
  },

  /** Part 9: dawn at the foot of the iceberg. A calm swell slapping the boat and the ice, a light wind, the ice
   * creaking and calving now and then. Nothing of the ship is left. */
  dawn: {
    space: { wide: 0.5 },
    layers: [
      { loop: 'ocean', gain: 0.55, lp: 1600, wide: 0.3 },
      { loop: 'lap', gain: 0.35, wide: 0.2 },
      { loop: 'wind', gain: 0.22, wide: 0.3 },
    ],
    scatter: [
      { sfx: 'iceCrack', every: [9, 18], volume: [0.12, 0.25], intensity: [0.2, 0.6], pan: 0.8 },
      { sfx: 'iceChunk', every: [20, 40], volume: [0.1, 0.2], intensity: [0.2, 0.5], pan: 0.9 },
    ],
  },

  /** Part 9 while the helicopter must be found by ear: the dawn turned right down, no events, so the level's
   * 'engine' loop (louder the more squarely Ward faces it) is what stands out. */
  dawnHush: {
    space: { wide: 0.4 },
    layers: [
      { loop: 'ocean', gain: 0.28, lp: 900, wide: 0.3 },
      { loop: 'wind', gain: 0.1, wide: 0.3 },
    ],
    scatter: [],
  },

  cabinFlood: {
    layers: [
      { loop: 'waterRush', gain: between(0.35, 0.65), flood: true, room: 0.3 },
      { loop: 'drips', gain: between(0.7, 0.35), room: 0.6 },
      { loop: 'alarm', gain: 0.1, lp: 650, room: 0.3 },
      { loop: 'panic', gain: 0.3, lp: 700, room: 0.2 },
    ],
    scatter: [
      { sfx: 'creak', every: [3, 7], volume: [0.25, 0.5], intensity: [0.3, 0.9], pan: 0.8, rate: between(1, 1.6) },
      { sfx: 'groan', every: [8, 16], volume: [0.35, 0.6], intensity: [0.3, 1], pan: 0.5, rate: between(0.8, 1.8) },
      { sfx: 'drip', every: [1.5, 4], volume: [0.3, 0.6], intensity: [0, 1], pan: 0.9, rate: between(1, 0.5) },
    ],
  },
};
