// Scenes: what the score and the bed should be at each moment of the game, keyed by part, beat and phase.
//
//   SCENES[part] = { key, base, beats: { [beat]: entry }, phases: { [phase]: entry } }
//   entry        = { state?, place?, energy?, cue? }
//     state   a score state (score.js MOODS): dread creep clock effort peak release wonder
//     place   a bed (ambiences.js): cabin corridor lobby lobbyFlood shaft stairHall drowned wireless roof boatDeck openSea
//     energy  0..1 where the state sits; the level's own setMusicIntensity is mixed in (a nudge, see resolveScene)
//     cue     the stinger played on ENTERING this beat or phase: done near scare end death, or null for none.
//             A beat change with no cue named plays 'done' (a beat moves on when a step has been done).
//   key       semitones from D for the part (each part has its own key, so the score does not sit in one for the game)
//
// A phase entry overrides the beat's; the beat's overrides the part's base. COMMON_PHASES apply to every part
// unless the part names the phase itself.
//
// FALLBACKS (beat and phase names are being changed by the people rewriting the levels): resolveScene never throws
// and never returns a silent scene. An unknown beat takes the part's base state and place, promoted to 'peak' when
// the level's own intensity is very high and lowered to 'dread' when it is very low. An unknown phase changes
// nothing. An unknown part takes its state from the level's intensity alone and no place (the level's own
// ambience goes on playing).

/** Phases every part shares, unless the part's own table says otherwise. */
export const COMMON_PHASES = {
  intro: { state: 'dread', energy: 0.2, cue: null },
  dead: { cue: null },
  complete: { state: 'release', energy: 0.3, cue: null },
  shock: { state: 'peak', energy: 0.9, cue: 'scare' },
  fall: { state: 'peak', energy: 0.95, cue: 'scare' },
  burst: { state: 'peak', energy: 1, cue: 'scare' },
  washed: { cue: 'near' },
  bump: { cue: 'near' },
  blown: { state: 'peak', energy: 0.85, cue: 'scare' },
  landed: { state: 'release', energy: 0.4, cue: 'done' },
  freed: { state: 'release', energy: 0.35, cue: 'done' },
  made: { state: 'release', energy: 0.45, cue: 'done' },
};

export const SCENES = {
  // Part 1, the cabin: the water never stops rising, so it is a clock from the first moment.
  1: {
    key: 0,
    base: { state: 'clock', place: 'cabin', energy: 0.45 },
    beats: {
      knock: { state: 'creep', energy: 0.3 },
      explore: { state: 'clock', energy: 0.35 },
      wardrobe: { state: 'effort', energy: 0.45 },
      porthole: { state: 'peak', energy: 0.6, cue: 'scare' },
      door: { state: 'clock', energy: 0.55 },
      force1: { state: 'effort', energy: 0.6 },
      force2: { state: 'effort', energy: 0.75 },
      force3: { state: 'peak', energy: 0.9 },
      escape: { state: 'peak', energy: 1 },
    },
    phases: { intro: { state: 'dread', energy: 0.2, cue: null }, escape: { state: 'peak', energy: 1, cue: null } },
  },

  // Part 2, the flooded corridor: quiet and wrong, then the mistake, then a run with the sea behind.
  2: {
    key: 0,
    base: { state: 'clock', place: 'corridor', energy: 0.6 },
    beats: {
      sign: { state: 'dread', energy: 0.2 },
      sealed: { state: 'creep', energy: 0.3 },
      knocking: { state: 'creep', energy: 0.45 },
      wedge: { state: 'effort', energy: 0.45 },
      mistake: { state: 'peak', energy: 0.95, cue: 'scare' },
      run: { state: 'clock', energy: 0.85, cue: null },
      luggage: { state: 'effort', energy: 0.8 },
      cart: { state: 'effort', energy: 0.85 },
      steam: { state: 'peak', energy: 0.85 },
      firedoor: { state: 'effort', energy: 0.95 },
      steward: { state: 'clock', energy: 0.85 },
      stairs: { state: 'peak', energy: 1 },
      climb: { state: 'release', energy: 0.4 },
    },
    phases: { mistake: { state: 'peak', energy: 1, cue: null } },
  },

  // Part 3, the lift shaft: a dark lobby, a voice below, a climb, a boy, a ride, a fall, and the sea at the doors.
  3: {
    key: -2,
    base: { state: 'creep', place: 'lobby', energy: 0.4 },
    beats: {
      arrive: { state: 'dread', place: 'lobby', energy: 0.2 },
      gate: { state: 'creep', place: 'lobby', energy: 0.35 },
      axe: { state: 'creep', place: 'lobby', energy: 0.45 },
      lock: { state: 'effort', place: 'lobby', energy: 0.5 },
      climb: { state: 'effort', place: 'shaft', energy: 0.55 },
      hatch: { state: 'creep', place: 'shaft', energy: 0.5 },
      brake: { state: 'effort', place: 'shaft', energy: 0.75 },
      ride: { state: 'peak', place: 'shaft', energy: 1, cue: null },
      lobby: { state: 'release', place: 'lobby', energy: 0.35 },
      doors: { state: 'clock', place: 'lobby', energy: 0.65, cue: 'scare' },
    },
    phases: {
      talk: { state: 'release', energy: 0.3, cue: 'done' },
      land: { state: 'release', energy: 0.45, cue: 'near' },
      bolt: { state: 'clock', energy: 0.7, cue: null },
      burst: { state: 'peak', place: 'lobbyFlood', energy: 1, cue: 'scare' },
      leaving: { state: 'clock', place: 'lobbyFlood', energy: 0.8, cue: null },
    },
  },

  // Part 4, the waterfall: a hall under a pouring staircase, surges, a boy snatched and caught, a chandelier.
  4: {
    key: 3,
    base: { state: 'effort', place: 'stairHall', energy: 0.6 },
    beats: {
      hall: { state: 'clock', energy: 0.5 },
      foot: { state: 'effort', energy: 0.6 },
      flight1: { state: 'effort', energy: 0.7 },
      sweep: { state: 'peak', energy: 0.95, cue: 'scare' },
      landing: { state: 'release', energy: 0.4 },
      break: { state: 'peak', energy: 0.9, cue: 'scare' },
      swing: { state: 'effort', energy: 0.85 },
      top: { state: 'wonder', energy: 0.4 },
      exit: { state: 'release', energy: 0.5 },
    },
    phases: {
      sweep: { state: 'peak', energy: 1, cue: null },
      swing: { state: 'effort', energy: 0.9, cue: null },
    },
  },

  // Part 5, the drowned deck: live water, a fuse board, a wardrobe for a boat, dummies, the deck head coming down.
  5: {
    key: -1,
    base: { state: 'creep', place: 'drowned', energy: 0.5 },
    beats: {
      passage: { state: 'dread', energy: 0.25 },
      fuses: { state: 'effort', energy: 0.45 },
      wardrobe: { state: 'effort', energy: 0.5 },
      launch: { state: 'effort', energy: 0.55 },
      ride: { state: 'creep', energy: 0.6 },
      ceiling: { state: 'clock', energy: 0.9 },
      well: { state: 'peak', energy: 0.85 },
      out: { state: 'effort', energy: 0.9, cue: 'scare' },
      door: { state: 'release', energy: 0.4 },
      // the first build's names (Level5Dive), still in the tree
      wade: { state: 'creep', energy: 0.5 },
      gap: { state: 'clock', energy: 0.65 },
      under: { state: 'clock', energy: 0.85 },
      galley: { state: 'peak', energy: 0.9 },
      stairs: { state: 'effort', energy: 0.8 },
    },
    phases: {
      fuses: { state: 'effort', energy: 0.45, cue: null },
      push: { state: 'effort', energy: 0.55, cue: null },
      board: { state: 'effort', energy: 0.5, cue: null },
      crawl: { state: 'clock', energy: 0.9, cue: null },
      glass: { state: 'effort', energy: 0.85, cue: null },
      hang: { state: 'peak', energy: 1, cue: null },
      swim: { state: 'clock', energy: 0.75, cue: null },
      haul: { state: 'effort', energy: 0.85, cue: null },
    },
  },

  // Part 6, the wireless room and its roof: a pinned man, a gale, a wire, a key, a reply, the mast.
  6: {
    key: 2,
    base: { state: 'effort', place: 'wireless', energy: 0.55 },
    beats: {
      enter: { state: 'creep', place: 'wireless', energy: 0.3 },
      hatch: { state: 'effort', place: 'wireless', energy: 0.55 },
      roof: { state: 'wonder', place: 'roof', energy: 0.5 },
      sos: { state: 'clock', place: 'wireless', energy: 0.6 },
      position: { state: 'clock', place: 'wireless', energy: 0.85, cue: null },
      reply: { state: 'wonder', place: 'wireless', energy: 0.5 },
      leave: { state: 'effort', place: 'wireless', energy: 0.6, cue: null },
    },
    phases: {
      tie: { state: 'effort', energy: 0.7, cue: null },
      yank: { state: 'peak', energy: 0.9, cue: 'scare' }, // (the wire snatches her off her feet down the slope)
      send: { state: 'clock', cue: null },
    },
  },

  // Part 7, the last boat (being rebuilt): the boat deck in its last minutes.
  7: {
    key: 0,
    base: { state: 'clock', place: 'boatDeck', energy: 0.6 },
    beats: {
      deck: { state: 'creep', energy: 0.4 },
      crowd: { state: 'clock', energy: 0.55 },
      rope: { state: 'effort', energy: 0.65 },
      pell: { state: 'dread', energy: 0.35 },
      tom: { state: 'release', energy: 0.35 },
      door: { state: 'effort', energy: 0.65, cue: 'scare' },
      hold: { state: 'peak', energy: 0.95 },
      run: { state: 'peak', energy: 1 },
      rail: { state: 'clock', energy: 0.7 },
    },
    phases: { away: { state: 'wonder', energy: 0.3, cue: null }, end: { state: 'release', energy: 0.3, cue: null } },
  },

  // Part 8, cold water (being rebuilt): the stern, the jump, the swim.
  8: {
    key: -2,
    base: { state: 'effort', place: 'openSea', energy: 0.6 },
    beats: {
      rail: { state: 'clock', place: 'boatDeck', energy: 0.6 },
      pull: { state: 'peak', place: 'openSea', energy: 1, cue: 'scare' },
      open: { state: 'effort', energy: 0.55 },
      breakers: { state: 'peak', energy: 0.9, cue: null },
      last: { state: 'clock', energy: 0.7, cue: null },
      boat: { state: 'wonder', energy: 0.35 },
    },
    phases: { rest: { state: 'wonder', energy: 0.3, cue: null }, swim: { cue: null }, haul: { state: 'effort', energy: 0.7, cue: null } },
  },

  // Part 9, the flare (not built yet): the open sea and the dawn.
  9: {
    key: 0,
    base: { state: 'wonder', place: 'openSea', energy: 0.4 },
    beats: {},
    phases: {},
  },
};

/** The part number from a number, '5', 'level5' or 'Level5Boat'; 0 when it cannot be read. */
export function partNumber(part) {
  if (typeof part === 'number' && Number.isFinite(part)) return Math.round(part);
  if (typeof part === 'string') {
    const m = /(\d+)/.exec(part);
    if (m) return Number(m[1]);
  }
  return 0;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * What the score and the bed should be for a context.
 * @param {{ part?: number|string, beat?: string, phase?: string }} ctx
 * @param {number} intensity  the level's own music intensity (0..1)
 * @returns {{ part: number, state: string, place: string|null, energy: number, key: number, cue: string|null|undefined,
 *             known: { part: boolean, beat: boolean, phase: boolean } }}
 *   cue: the stinger of the PHASE entry if it names one, else of the beat entry (undefined: none named)
 */
export function resolveScene(ctx, intensity = 0.5) {
  const I = clamp01(Number.isFinite(intensity) ? intensity : 0.5);
  const n = partNumber(ctx?.part);
  const P = SCENES[n];
  const beat = typeof ctx?.beat === 'string' ? ctx.beat : '';
  const phase = typeof ctx?.phase === 'string' ? ctx.phase : '';
  if (!P) {
    const state = I < 0.25 ? 'dread' : I < 0.5 ? 'creep' : I < 0.75 ? 'effort' : 'peak';
    const ph = COMMON_PHASES[phase];
    return { part: n, state: ph?.state || state, place: null, energy: I, key: 0, cue: ph?.cue, beatCue: undefined, known: { part: false, beat: false, phase: !!ph } }; // prettier-ignore
  }
  const b = Object.prototype.hasOwnProperty.call(P.beats, beat) ? P.beats[beat] : null;
  const ph = (Object.prototype.hasOwnProperty.call(P.phases, phase) ? P.phases[phase] : null) || COMMON_PHASES[phase] || null;
  let state = P.base.state;
  let place = P.base.place;
  let energy = P.base.energy;
  if (b) {
    state = b.state || state;
    place = b.place || place;
    energy = b.energy ?? energy;
  } else {
    // a beat this table does not know (renamed today): the part's own sound, steered by the level's intensity
    if (I >= 0.9) state = 'peak';
    else if (I <= 0.2) state = 'dread';
    energy = I;
  }
  if (ph) {
    state = ph.state || state;
    place = ph.place || place;
    energy = ph.energy ?? energy;
  }
  // the level's own intensity is a nudge within the scene's state
  energy = clamp01(0.55 * energy + 0.45 * I);
  return {
    part: n,
    state,
    place,
    energy,
    key: P.key || 0,
    cue: ph && 'cue' in ph ? ph.cue : b && 'cue' in b ? b.cue : undefined,
    beatCue: b && 'cue' in b ? b.cue : undefined,
    phaseCue: ph && 'cue' in ph ? ph.cue : undefined,
    known: { part: true, beat: !!b, phase: !!ph },
  };
}
