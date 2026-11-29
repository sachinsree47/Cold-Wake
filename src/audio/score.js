// Score: the adaptive underscore that follows the scene. It is not a loop. Every bar is composed when its downbeat
// comes into the look-ahead window, from the scene's STATE (a mood: tempo, mode, register, which layers play) and
// its ENERGY (0..1: how hard, how dense, how loud, a little faster), with chords chosen by a weighted walk and
// patterns re-drawn every phrase, so it never repeats a bar in the same order for long.
//
//   STATES (MOODS below)
//     dread    stillness and dread      50 bpm, minor, a low drone, lonely high piano notes, a distant bell
//     creep    creeping tension         66 bpm, phrygian (the semitone above the tonic), heartbeat, cluster swells
//     clock    a clock running out      104 bpm, harmonic minor, ticking, spiccato ostinato, pulse
//     effort   a task in hand           92 bpm, dorian, driving low strings, drums, brass fifths
//     peak     the danger at its height 128 bpm, phrygian, sixteenth ostinato, pounding drums, brass seconds
//     release  after a rescue or a task 72 bpm, the relative major, harp, a violin line, warm strings
//     wonder   the roof at night, the sea 56 bpm in 3/4, lydian, celesta, high strings, open fifths
//
//   CUES (stingers, in the key and on the beat of the score; cue(name))
//     done     a task completed or a rescue: a harp lifting to the tonic major
//     near     a near miss: a stab, a string shriek, a breath out
//     scare    a scare: drums, low brass cluster, string tremolo, the score sucked out for a moment
//     end      a chapter's end: a timpani roll into a full major chord
//     death    a death: a low dark cluster under the game-over theme
//
// Layer gains cross-fade over the state's `xfade` seconds; tempo glides at bar lines; a key or mode change waits for
// the next chord. The whole score has one level fader (silence <-> playing, and loudness with energy) and a
// "suck" gain that dips it under a scare. Cues bypass both, so a stinger sounds even after the level has stopped the
// music (a death, the end of a chapter).

import { clamp } from '../core/mathx.js';
import { midiToFreq } from './dsp.js';
import { Fader } from './graph.js';
import { INSTRUMENTS } from './instruments.js';
import { Patch } from './patch.js';

const LOOKAHEAD = 0.2;
/** Overall trim of the score against the beds and the sound effects. */
const HEADROOM = 0.75;

export const SCALES = {
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
};
const MINOR = new Set(['aeolian', 'phrygian', 'dorian', 'harmonic']);

/** Every layer the score can play. */
export const LAYERS = ['drone', 'pad', 'swell', 'pulse', 'ostinato', 'tick', 'perc', 'brass', 'motif', 'melody', 'arp', 'bell'];

/**
 * The states. bpm (at energy 0; +10 % at energy 1), meter, scale, shift (semitones from the part's tonic: release
 * goes to the relative major), chordBars [min, max] per chord, level (the score's gain at full energy), walk (the
 * chord degrees and their weights), layers (gain of each layer), xfade (seconds the layers take to come round).
 */
export const MOODS = {
  dread: {
    bpm: 50, meter: 4, scale: 'aeolian', shift: 0, chordBars: [2, 3], level: 0.85, xfade: 5,
    walk: [[0, 5], [5, 2], [3, 2], [1, 1], [6, 1]],
    layers: { drone: 1, pad: 0.45, swell: 0.55, motif: 0.9, bell: 0.6, pulse: 0.3 },
  },
  creep: {
    bpm: 66, meter: 4, scale: 'phrygian', shift: 0, chordBars: [2, 2], level: 0.9, xfade: 4,
    walk: [[0, 4], [1, 3], [5, 1], [3, 1]],
    layers: { drone: 1, pad: 0.3, swell: 0.85, pulse: 0.9, ostinato: 0.4, motif: 0.5, tick: 0.3 },
  },
  clock: {
    bpm: 104, meter: 4, scale: 'harmonic', shift: 0, chordBars: [1, 2], level: 0.95, xfade: 3,
    walk: [[0, 3], [5, 2], [3, 2], [4, 2], [1, 1]],
    layers: { drone: 0.8, pulse: 0.7, ostinato: 1, tick: 1, swell: 0.55, perc: 0.4, brass: 0.3 },
  },
  effort: {
    bpm: 92, meter: 4, scale: 'dorian', shift: 0, chordBars: [1, 2], level: 0.95, xfade: 2.5,
    walk: [[0, 3], [3, 2], [6, 2], [4, 1], [2, 1]],
    layers: { drone: 0.7, pad: 0.35, ostinato: 0.95, perc: 0.9, brass: 0.55, swell: 0.3, tick: 0.2 },
  },
  peak: {
    bpm: 128, meter: 4, scale: 'phrygian', shift: 0, chordBars: [1, 1], level: 0.85, xfade: 1.2,
    walk: [[0, 3], [1, 3], [5, 2], [6, 1], [4, 1]],
    layers: { drone: 1, ostinato: 1, perc: 1, brass: 1, swell: 0.85, tick: 0.45, pulse: 0.45 },
  },
  release: {
    bpm: 72, meter: 4, scale: 'major', shift: 3, chordBars: [2, 2], level: 0.85, xfade: 2.5,
    walk: [[0, 3], [3, 2], [4, 2], [5, 2], [1, 1]],
    layers: { pad: 1, arp: 0.85, melody: 0.8, drone: 0.35, bell: 0.35 },
  },
  wonder: {
    bpm: 56, meter: 3, scale: 'lydian', shift: 0, chordBars: [2, 3], level: 0.85, xfade: 4,
    walk: [[0, 4], [1, 3], [4, 1], [5, 1]],
    layers: { pad: 0.85, bell: 1, arp: 0.5, drone: 0.3, melody: 0.45 },
  },
}; // prettier-ignore

export const STATES = Object.keys(MOODS);

/** Ostinato figures: indices into [root, third, fifth, octave], one per step. */
const OSTINATI = [
  [0, 0, 1, 0, 2, 0, 1, 0],
  [0, 1, 2, 1, 0, 1, 2, 3],
  [0, 2, 0, 2, 1, 2, 1, 2],
  [0, 0, 0, 1, 0, 0, 2, 0],
  [0, 3, 2, 1, 0, 3, 2, 1],
  [0, 2, 1, 2, 0, 2, 3, 2],
];
/** Rhythm cells for the violin line: [beat, length in beats]. */
const CELLS = [
  [[0, 1], [1, 1], [2, 2]],
  [[0, 1.5], [1.5, 0.5], [2, 2]],
  [[0, 2], [2, 1], [3, 1]],
  [[0, 3], [3, 1]],
  [[0, 1], [1, 0.5], [1.5, 0.5], [2, 2]],
]; // prettier-ignore

const mod = (n, m) => ((n % m) + m) % m;
/** Shift a MIDI note by octaves into [lo, hi]. */
const fit = (m, lo, hi) => {
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
};

// --------------------------------------------------------------------------------------------- the layers
// Each takes (score, bar) and returns notes { b: beat, i: instrument, n: MIDI, d: beats, v: 0..1, ...extra }.
// bar = { E, chord, meter, first (a new chord starts), index, breath (a thin bar at the end of a phrase), state }.

const tones = (c) => [c.root, c.root + c.third, c.root + c.fifth, c.root + 12];

const GEN = {
  drone(s, { E, chord, first, meter, state }) {
    if (!first) return [];
    const r = fit(chord.root, 33, 45);
    const d = meter * s.chordLen + 0.3;
    const out = [r, r + 7].map((n) => ({ b: 0, i: 'strings', n, d, v: 0.32 + 0.22 * E, attack: 1.1, release: 1.6, bright: 0.25 + 0.35 * E }));
    if (state === 'wonder' || state === 'release') out.push({ b: 0, i: 'strings', n: r + 19, d, v: 0.18, attack: 2, release: 2, bright: 0.4 });
    return out;
  },

  pad(s, { E, chord, first, meter, state }) {
    if (!first) return [];
    const warm = state === 'release' || state === 'wonder';
    // wonder floats high (the night sky); release sits warm in the middle; the tense states lie low
    const lo = state === 'wonder' ? 62 : warm ? 55 : 50;
    const d = meter * s.chordLen + 0.2;
    return tones(chord)
      .slice(0, 3)
      .map((n) => ({ b: 0, i: 'strings', n: fit(n, lo, lo + 12), d, v: 0.22 + 0.14 * E, attack: warm ? 1.2 : 1.8, release: 1.4, bright: warm ? 0.65 : 0.35 })); // prettier-ignore
  },

  swell(s, { E, chord, index, meter, state }) {
    if (index % 2) return [];
    const r = fit(chord.root, 60, 71);
    const tense = state === 'dread' || state === 'creep';
    const cluster = tense ? [r, r + 1, r + 6] : [r, r + 1, r + 5];
    if (E > 0.7) cluster.push(r + 11);
    const attack = meter * s.spb * (tense ? 1.4 : 0.9);
    return cluster.map((n) => ({ b: 0.5, i: 'strings', n, d: meter * 2 - 0.8, v: 0.22 + 0.3 * E, attack, release: 1, bright: 0.7 + 0.4 * E, tremolo: E > 0.55 ? E - 0.35 : 0 })); // prettier-ignore
  },

  pulse(s, { E, chord, meter }) {
    const n = fit(chord.root, 29, 35);
    const out = [];
    for (const b of E > 0.45 ? [0, meter / 2] : [0]) {
      out.push({ b, i: 'pulse', n, d: 0.3, v: 0.55 + 0.35 * E }, { b: b + 0.45, i: 'pulse', n: n - 1, d: 0.3, v: 0.38 + 0.22 * E });
    }
    return out;
  },

  ostinato(s, { E, chord, meter, breath, state }) {
    if (breath) return [];
    const fast = (state === 'peak' && E > 0.45) || (state === 'clock' && E > 0.72);
    const step = fast ? 0.25 : 0.5;
    const t = tones(chord).map((n) => fit(n, 50, 66));
    const out = [];
    for (let k = 0, b = 0; b < meter - 1e-6; k++, b += step) {
      const accent = b % 1 === 0 ? 1.15 : 1;
      out.push({ b, i: 'spicc', n: t[s.pattern[k % s.pattern.length]], d: step * 0.8, v: Math.min(1, (0.38 + 0.35 * E) * accent * (fast ? 0.9 : 1)) }); // prettier-ignore
    }
    return out;
  },

  tick(s, { E, meter, breath }) {
    if (breath && E < 0.6) return [];
    const step = E < 0.35 ? 1 : 0.5;
    const out = [];
    for (let b = 0; b < meter - 1e-6; b += step) out.push({ b, i: 'tick', n: b % 1 ? 93 : 98, d: 0.1, v: b % 2 ? 0.35 : 0.5 });
    return out;
  },

  perc(s, { E, chord, meter, breath, state, phraseEnd }) {
    if (breath && state !== 'peak') return [];
    const n = fit(chord.root, 29, 34);
    const tom = fit(chord.root + 7, 36, 43);
    const hits = [];
    const rnd = () => s.core.rnd();
    if (state === 'peak') {
      for (let b = 0; b < meter; b++) hits.push([b, b === 0 ? 0.95 : 0.7, n]);
      if (E > 0.8) hits.push([meter - 0.5, 0.65, tom]);
      if (phraseEnd) for (let b = meter - 1; b < meter - 0.01; b += 0.25) hits.push([b, 0.45 + 0.4 * (b - meter + 1), tom]);
    } else if (state === 'effort') {
      hits.push([0, 0.9, n], [meter / 2 + (meter % 2 ? 0.5 : 0), 0.75, n]);
      if (rnd() < 0.5) hits.push([1.5, 0.45, tom]);
      if (rnd() < 0.4 + 0.3 * E) hits.push([meter - 0.5, 0.5, tom]);
    } else {
      hits.push([0, 0.75, n]);
      if (E > 0.6) hits.push([meter - 0.5, 0.5, tom]);
    }
    // hits on the same beat would overlap (a drum is one envelope per note, so that is fine) but keep it tidy
    const seen = new Set();
    return hits
      .filter(([b]) => b >= 0 && b < meter && !seen.has(b) && seen.add(b))
      .map(([b, v, note]) => ({ b, i: 'drum', n: note, d: 1, v: Math.min(1, v * (0.6 + 0.45 * E)) }));
  },

  brass(s, { E, chord, index, breath, state, meter }) {
    if (breath) return [];
    const r = fit(chord.root, 40, 51);
    if (state === 'peak') {
      const out = [r, r + 1].map((n) => ({ b: 0, i: 'brass', n, d: 1, v: 0.5 + 0.4 * E }));
      if (E > 0.7) out.push(...[r + 12, r + 13].map((n) => ({ b: meter - 1.5, i: 'brass', n, d: 0.5, v: 0.45 + 0.35 * E })));
      return out;
    }
    if (index % 2) return E > 0.75 ? [{ b: meter - 1.5, i: 'brass', n: r + 12, d: 0.75, v: 0.45 + 0.3 * E }] : [];
    return [r, r + 7].map((n) => ({ b: 0, i: 'brass', n, d: Math.min(2, meter - 0.5), v: 0.38 + 0.32 * E }));
  },

  motif(s, { E, chord, meter, state }) {
    // lonely piano notes: never the same twice, never more than three in a bar, and some bars say nothing
    const creep = state === 'creep';
    if (s.core.rnd() < (creep ? 0.35 : 0.25)) return [];
    const [lo, hi] = creep ? [57, 72] : [69, 86];
    const out = [];
    for (let b = 0; b < meter && out.length < 3; b += 0.5) {
      if (s.core.rnd() > 0.1 + 0.08 * E) continue;
      const deg = Math.floor(s.core.rnd() * 7);
      const n = fit(chord.tonic + chord.scale[deg], lo, hi);
      out.push({ b, i: 'piano', n, d: 1.5 + s.core.rnd() * 1.5, v: 0.24 + 0.16 * E });
      // a falling semitone answers now and then: the sound of something going wrong
      if (creep && b + 1 < meter && s.core.rnd() < 0.35) out.push({ b: b + 1, i: 'piano', n: n - 1, d: 2, v: 0.2 + 0.12 * E });
    }
    if (!out.length) out.push({ b: Math.floor(s.core.rnd() * meter), i: 'piano', n: fit(chord.root + chord.fifth, lo, hi), d: 2.5, v: 0.22 }); // prettier-ignore
    return out;
  },

  melody(s, { E, chord, meter, breath }) {
    const out = [];
    const cell = breath ? [[0, meter]] : CELLS[Math.floor(s.core.rnd() * CELLS.length)].filter(([b]) => b < meter);
    const scale = chord.scale.map((x) => chord.tonic + x);
    const chordPcs = new Set(tones(chord).map((n) => mod(n, 12)));
    for (const [b, d] of cell) {
      // step through the scale, leaning on chord tones at the strong beats
      const cand = [];
      for (let m = s.mel - 4; m <= s.mel + 4; m++) {
        if (!scale.some((x) => mod(x - m, 12) === 0)) continue;
        let w = 1 / (1 + Math.abs(m - s.mel));
        if (b % 2 === 0 && chordPcs.has(mod(m, 12))) w *= 3;
        if (m === s.mel) w *= 0.3;
        if (m < 67 || m > 84) w *= 0.1;
        cand.push([m, w]);
      }
      const total = cand.reduce((a, [, w]) => a + w, 0);
      let r = s.core.rnd() * total;
      for (const [m, w] of cand) {
        r -= w;
        if (r <= 0) {
          s.mel = m;
          break;
        }
      }
      out.push({ b, i: 'violin', n: s.mel, d: Math.min(d, meter - b) * 0.95, v: 0.42 + 0.2 * E });
    }
    return out;
  },

  arp(s, { E, chord, meter, state }) {
    const r = fit(chord.root, 50, 61);
    const up = [r, r + chord.third, r + chord.fifth, r + 12, r + 12 + chord.third, r + 12 + chord.fifth, r + 24];
    const step = state === 'wonder' ? 1 : 0.5;
    const out = [];
    const down = s.core.rnd() < 0.3;
    for (let k = 0, b = 0; b < meter - 1e-6; k++, b += step) {
      const i = down ? up.length - 1 - (k % up.length) : k % up.length;
      out.push({ b, i: 'harp', n: up[i], d: 1, v: 0.32 + 0.16 * E });
    }
    return out;
  },

  bell(s, { E, chord, meter, state, first }) {
    if (state === 'dread') {
      // a single far-off bell, now and then
      return first && s.core.rnd() < 0.6 ? [{ b: 0, i: 'chime', n: fit(chord.root, 57, 69), d: 3, v: 0.2 }] : [];
    }
    const t = tones(chord);
    const out = [];
    const count = 1 + (s.core.rnd() < 0.5 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const b = Math.floor(s.core.rnd() * meter * 2) / 2;
      out.push({ b, i: 'chime', n: fit(t[Math.floor(s.core.rnd() * 4)], 79, 96), d: 2, v: 0.2 + 0.12 * E });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------------------------- the cues

function cueNotes(name, s, o) {
  const T = 48 + s.tonicPc(); // the tonic in octave 3
  const i = clamp(o.intensity ?? 0.7);
  const v = 0.6 + 0.4 * i;
  const low = fit(T, 29, 34);
  const notes = [];
  const add = (t, inst, n, d, vel, extra = {}) => notes.push({ t, i: inst, n, d, v: Math.min(1, vel), sec: true, ...extra });
  switch (name) {
    case 'done': {
      // up through the tonic MAJOR chord: the lift of a thing done
      [T + 12, T + 16, T + 19, T + 24, T + 28].forEach((n, k) => add(k * 0.11, 'harp', n, 1, 0.5 * v));
      for (const n of [T, T + 7, T + 16]) add(0.05, 'strings', n, 1.6, 0.42 * v, { attack: 0.25, release: 1.3, bright: 0.7 });
      add(0.44, 'chime', T + 24, 1.4, 0.32 * v);
      break;
    }
    case 'near': {
      add(0, 'drum', low, 1, 0.8 * v);
      for (const n of [T, T + 1]) add(0, 'brass', n, 0.45, 0.7 * v);
      for (const n of [T + 12, T + 13, T + 18]) add(0, 'strings', n, 0.35, 0.55 * v, { attack: 0.02, release: 1, bright: 1.2, tremolo: 0.9 });
      for (const n of [T + 7, T + 12]) add(0.9, 'strings', n, 1.2, 0.3 * v, { attack: 0.4, release: 1.1, bright: 0.5 });
      break;
    }
    case 'scare': {
      add(0, 'drum', low, 1, 0.95 * v);
      add(0.015, 'drum', fit(T + 7, 36, 43), 1, 0.6 * v);
      for (const n of [T - 12, T - 11, T - 5]) add(0, 'brass', n, 1, 0.85 * v);
      for (const n of [T + 24, T + 25, T + 31]) add(0, 'strings', n, 1.2, 0.65 * v, { attack: 0.02, release: 1.4, bright: 1.3, tremolo: 0.9 });
      break;
    }
    case 'end': {
      for (let k = 0; k < 8; k++) add(k * 0.12, 'drum', low, 1, (0.3 + 0.07 * k) * v);
      for (const n of [T - 12, T - 5, T]) add(1, 'brass', n, 2.2, 0.62 * v);
      for (const n of [T + 12, T + 16, T + 19, T + 24]) add(1, 'strings', n, 2.6, 0.48 * v, { attack: 0.3, release: 1.6, bright: 0.8 });
      [T + 12, T + 16, T + 19, T + 24, T + 28, T + 31].forEach((n, k) => add(1 + k * 0.08, 'harp', n, 1, 0.45 * v));
      add(1, 'chime', T + 24, 2, 0.3 * v);
      add(1, 'bass', T - 12, 2, 0.6 * v);
      break;
    }
    case 'death': {
      add(0, 'drum', low, 1, 0.9 * v);
      for (const n of [T - 12, T - 11, T - 6]) add(0, 'strings', n, 2.2, 0.5 * v, { attack: 0.05, release: 2, bright: 0.45 });
      add(0, 'piano', T - 24, 3, 0.5 * v);
      break;
    }
    default:
      break;
  }
  return notes;
}

export const CUES = ['done', 'near', 'scare', 'end', 'death'];

// ------------------------------------------------------------------------------------------- the player

export class ScorePlayer {
  /** @param {import('./core.js').AudioCore} core */
  constructor(core) {
    const ctx = core.ctx;
    this.core = core;
    this.ctx = ctx;
    const now = ctx.currentTime;
    this._nodes = [];
    const gain = (v) => {
      const g = ctx.createGain();
      g.gain.value = v;
      this._nodes.push(g);
      return g;
    };
    const bus = core.graph.buses.music;
    this.out = gain(0);
    this.level = new Fader(this.out.gain, 0);
    this.suck = gain(1);
    this.out.connect(this.suck);
    this.suck.connect(bus.input);
    for (const [kind, v] of [['wide', 0.45], ['hall', 0.1]]) {
      const send = gain(v);
      this.suck.connect(send);
      send.connect(bus.sends[kind]);
    }
    // stingers skip the level fader and the suck: they sound whatever the score is doing
    this.cueOut = gain(1);
    this.cueOut.connect(bus.input);
    const cueSend = gain(0.5);
    this.cueOut.connect(cueSend);
    cueSend.connect(bus.sends.wide);

    this.layers = {};
    for (const l of LAYERS) {
      const g = gain(0);
      g.connect(this.out);
      this.layers[l] = { node: g, fader: new Fader(g.gain, 0) };
    }

    this.state = null;
    this.mood = null;
    this.energy = 0.3;
    this.key = 0;
    this._pendingKey = 0;
    this.active = false;
    this.under = false;
    this._quietAt = 0;
    this.bpm = 60;
    this.meter = 4;
    this.spb = 1;
    this.barTime = now + 0.1;
    this.barStart = now;
    this.bar = 0;
    this.degree = 0;
    this.chord = null;
    this.chordLen = 1;
    this.chordLeft = 0;
    this.phraseLeft = 0;
    this.breath = false;
    this.pattern = OSTINATI[0];
    this.mel = 74;
    this._tonicNext = true;
    this.queue = [];
    this.voices = [];
    this._lastAccent = -Infinity;
    /** Cues played, newest last (for tests): { name, time }. */
    this.cueLog = [];
    /** Bars composed (for tests): { time, state, bpm, energy, root, notes }. */
    this.barLog = [];
  }

  // ----------------------------------------------------------------------------------------- control

  /** Point the score at a state with an energy and a key (semitones from D). Safe to call every frame. */
  setScene(state, energy, key, now) {
    const mood = MOODS[state] || MOODS.creep;
    if (!MOODS[state]) state = 'creep';
    if (state !== this.state) {
      const first = !this.state;
      this.state = state;
      this.mood = mood;
      for (const l of LAYERS) this.layers[l].fader.to(mood.layers[l] ?? 0, now, first ? 0.05 : mood.xfade);
      this.chordLeft = 0;
      this.phraseLeft = 0;
      this._tonicNext = true;
      if (first) {
        this.bpm = mood.bpm;
        this.meter = mood.meter;
        this.spb = 60 / this.bpm;
      }
    }
    this.energy = clamp(Number.isFinite(energy) ? energy : 0.4);
    this._pendingKey = Number.isFinite(key) ? Math.round(key) : 0;
    this._applyLevel(now, 1.5);
  }

  /** Play (on) or fade away (off). `under`: something else is playing (the gramophone): keep low and thin. */
  setActive(on, now, under = false) {
    on = !!on;
    under = !!under;
    if (on === this.active && under === this.under) return;
    if (on && !this.active && now >= this._quietAt) {
      // starting from silence: begin on a fresh downbeat
      this.barTime = Math.max(this.barTime, now + 0.08);
      if (this.barTime > now + 0.5) this.barTime = now + 0.08;
      this.chordLeft = 0;
      this.phraseLeft = 0;
      this._tonicNext = true;
    }
    this.active = on;
    this.under = under;
    if (!on) this._quietAt = now + 2.6;
    this._applyLevel(now, on ? 3 : 2.5);
  }

  /** The level the score is heading for. */
  get target() {
    return this.level.target;
  }

  /** Loud enough to matter (tuning sounds to it, accents). */
  get audible() {
    return this.active && !!this.state;
  }

  _applyLevel(now, fade) {
    const m = this.mood;
    // (HEADROOM keeps the score under the sound effects that tell the player something: measured, scenecheck.js)
    const target = this.active && m ? HEADROOM * m.level * (0.42 + 0.58 * this.energy) * (this.under ? 0.3 : 1) : 0;
    if (Math.abs(target - this.level.target) > 0.012 || (target === 0) !== (this.level.target === 0)) this.level.to(target, now, fade);
  }

  /** Pitch class (0..11) of the current tonic. */
  tonicPc() {
    return mod(2 + this.key + (this.mood?.shift || 0), 12);
  }

  /** The current chord root and fifth as MIDI notes (or the tonic before any chord). */
  chordTones() {
    if (!this.chord) return [36 + this.tonicPc(), 43 + this.tonicPc()];
    return [this.chord.root, this.chord.root + this.chord.fifth];
  }

  /** Context time of the next line of a grid of `beats` beats (at least 25 ms ahead). */
  grid(now, beats = 1) {
    if (!this.state || !this.active) return now + 0.025;
    const len = beats * this.spb;
    const k = Math.ceil((now + 0.025 - this.barTime) / len);
    return this.barTime + k * len;
  }

  /** A stinger, in key, on the next beat (a scare and a death at once). */
  cue(name, now, o = {}) {
    const notes = cueNotes(name, this, o);
    if (!notes.length) return false;
    let at = now + 0.03;
    if (name !== 'scare' && name !== 'death' && this.audible) {
      at = this.grid(now, 1);
      if (at - now > 0.45) at = this.grid(now, 0.5);
    }
    for (const n of notes) this.queue.push([at + n.t, n, 'cue']);
    this.cueLog.push({ name, time: at });
    if (this.cueLog.length > 50) this.cueLog.shift();
    if (name === 'scare' || name === 'death') this._suckOut(now, name === 'death' ? 3 : 1.4);
    return true;
  }

  /** The score answers a loud event: a drum (and a brass stab at the peak) on the next half beat. */
  accent(now, intensity = 0.7) {
    if (!this.audible || now - this._lastAccent < 0.9) return;
    this._lastAccent = now;
    const at = this.grid(now, 0.5);
    const [root] = this.chordTones();
    const v = 0.45 + 0.35 * clamp(intensity);
    this.queue.push([at, { i: 'drum', n: fit(root, 29, 34), d: 0.9, v, sec: true }, 'cue']);
    if (this.state === 'peak' || this.state === 'effort') this.queue.push([at, { i: 'brass', n: fit(root, 40, 51) + 12, d: 0.4, v: v * 0.8, sec: true }, 'cue']); // prettier-ignore
  }

  _suckOut(now, back) {
    const g = this.suck.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(1, now);
    g.linearRampToValueAtTime(0.18, now + 0.06);
    g.linearRampToValueAtTime(0.18, now + 0.5);
    g.linearRampToValueAtTime(1, now + back);
  }

  // ----------------------------------------------------------------------------------------- the clock

  pump(now, horizon = now + LOOKAHEAD) {
    const playing = !!this.state && (this.active || now < this._quietAt);
    if (playing) {
      // after a stall (a hidden tab, a long frame) do not compose the bars that were missed
      if (this.barTime < now - 0.05) this.barTime = now + 0.05;
      let guard = 0;
      while (this.barTime <= horizon && guard++ < 4) this._bar();
      this._hushed = false;
    } else if (!this._hushed) {
      // faded right out: long notes begun during the fade (a drone lasts several bars) need not ring on unheard
      this._hushed = true;
      for (const v of this.voices) if (!v.cue && v.end > now + 0.05) v.stopAt(now + 0.05);
    }
    if (this.queue.length) {
      this.queue.sort((a, b) => a[0] - b[0]);
      while (this.queue.length && this.queue[0][0] <= horizon) {
        const [time, note, layer] = this.queue.shift();
        if (layer !== 'cue' && !playing) continue;
        this._start(Math.max(time, now), note, layer);
      }
    }
    this.voices = this.voices.filter((v) => {
      if (v.end > now) return true;
      v.release();
      return false;
    });
  }

  _nextDegree() {
    if (this._tonicNext) {
      this._tonicNext = false;
      return 0;
    }
    const walk = this.mood.walk.filter(([d]) => d !== this.degree || d === 0);
    const total = walk.reduce((a, [, w]) => a + (w || 0), 0);
    let r = this.core.rnd() * total;
    for (const [d, w] of walk) {
      r -= w;
      if (r <= 0) return d;
    }
    return 0;
  }

  _makeChord() {
    const sc = SCALES[this.mood.scale] || SCALES.aeolian;
    const d = this.degree;
    const tone = (k) => sc[(d + k) % 7] + 12 * Math.floor((d + k) / 7);
    const tonic = 36 + this.tonicPc();
    const r = tone(0);
    return { tonic, root: tonic + r, third: tone(2) - r, fifth: tone(4) - r, scale: sc, minor: MINOR.has(this.mood.scale) };
  }

  _bar() {
    const m = this.mood;
    const E = this.energy;
    const target = m.bpm * (1 + 0.1 * E);
    this.bpm += (target - this.bpm) * 0.5;
    if (Math.abs(target - this.bpm) < 0.6) this.bpm = target;
    this.spb = 60 / this.bpm;
    this.meter = m.meter;
    if (this.phraseLeft <= 0) {
      this.phraseLeft = 4 + Math.floor(this.core.rnd() * 5);
      this.pattern = OSTINATI[Math.floor(this.core.rnd() * OSTINATI.length)];
      this.breath = this.core.rnd() < 0.55;
    }
    let first = false;
    if (this.chordLeft <= 0) {
      this.key = this._pendingKey;
      this.degree = this._nextDegree();
      const [a, b] = m.chordBars;
      this.chordLen = E > 0.85 ? a : a + Math.floor(this.core.rnd() * (b - a + 1));
      this.chordLeft = this.chordLen;
      this.chord = this._makeChord();
      first = true;
    }
    const bar = {
      E,
      chord: this.chord,
      meter: this.meter,
      first,
      index: this.bar,
      state: this.state,
      phraseEnd: this.phraseLeft === 1,
      breath: this.phraseLeft === 1 && this.breath,
    };
    let count = 0;
    for (const l of LAYERS) {
      const f = this.layers[l].fader;
      if (f.target < 0.02 && f.valueAt(this.barTime) < 0.02) continue;
      for (const note of GEN[l](this, bar)) {
        this.queue.push([this.barTime + note.b * this.spb, note, l]);
        count++;
      }
    }
    this.barLog.push({ time: this.barTime, state: this.state, bpm: Math.round(this.bpm * 10) / 10, energy: Math.round(E * 100) / 100, root: this.chord.root, notes: count }); // prettier-ignore
    if (this.barLog.length > 64) this.barLog.shift();
    this.barStart = this.barTime;
    this.barTime += this.meter * this.spb;
    this.bar++;
    this.chordLeft--;
    this.phraseLeft--;
  }

  _start(time, note, layer) {
    const inst = INSTRUMENTS[note.i];
    if (!inst) return;
    const p = new Patch(this.core, time);
    const { b, t, i, n, d, v, sec, ...extra } = note;
    const vel = Math.min(1, v * (0.94 + 0.12 * this.core.rnd()));
    const end = inst(p, { ...extra, f: midiToFreq(n), dur: sec ? d : d * this.spb, vel });
    p.out.connect(layer === 'cue' ? this.cueOut : this.layers[layer].node);
    p.start();
    p.finish(end);
    p.cue = layer === 'cue';
    this.voices.push(p);
  }

  /** Fade out at once and stop composing (stopAll). Cues already queued are dropped. */
  stop(now, fade = 0.5) {
    this.active = false;
    this.under = false;
    this._quietAt = now + fade + 0.05;
    this.level.to(0, now, fade);
    this.queue = this.queue.filter(([, , l]) => l !== 'cue');
    const g = this.cueOut.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(1, now);
    g.linearRampToValueAtTime(0, now + fade);
    g.linearRampToValueAtTime(1, now + fade + 4);
    for (const v of this.voices) if (v.end > now + fade + 0.1) v.stopAt(now + fade + 0.1);
  }

  dispose() {
    for (const v of this.voices) v.release();
    this.voices.length = 0;
    this.queue.length = 0;
    for (const n of this._nodes) {
      try {
        n.disconnect();
      } catch {
        /* already */
      }
    }
    this._nodes.length = 0;
  }
}
