// Music: original compositions as data, and the look-ahead sequencer that plays them.
//
// A track is { bpm, meter (beats per bar), bars (loop length), loop, gain, lp?, room?, wide?, layers?, bar(index, I) }
// where bar() returns the notes of bar `index` (counted from 0, wrapping at `bars`) for music intensity I:
//   { b: beat in the bar, i: instrument (INSTRUMENTS), n: note name or MIDI number, d: length in beats,
//     v: velocity 0..1, l?: layer, ...extra instrument fields (attack, release, bright, tremolo) }
// `layers` maps a layer name to gain(I): the adaptive mix. Layers fade continuously while their notes are only
// generated once a layer is close to audible, so intensity changes are always smooth.
//
// TrackPlayer generates one bar as soon as its downbeat comes within the look-ahead window, then starts each
// note when its time enters the window (LOOKAHEAD seconds ahead of ctx.currentTime): timing is sample-exact
// whatever the frame rate.

import { smoothstep } from '../core/mathx.js';
import { midiToFreq, noteToMidi } from './dsp.js';
import { Fader } from './graph.js';
import { INSTRUMENTS } from './instruments.js';
import { Patch } from './patch.js';

export const LOOKAHEAD = 0.2;

const midi = (n) => (typeof n === 'number' ? n : noteToMidi(n));
const up = (n, semis) => midi(n) + semis;
const notes = (list, extra) => list.map(([b, n, d, v = 0.7]) => ({ b, n, d, v, ...extra }));
const chord = (b, list, d, v, extra) => list.map((n) => ({ b, n, d, v, ...extra }));

// ----------------------------------------------------------------------------------------------- title
// D minor, 66 bpm. A spare piano line over a slow string pad; the second time round it thins out and an echo
// an octave up answers each phrase.
const TITLE_HARMONY = [
  ['D2', ['D4', 'F4', 'A4']],
  ['Bb1', ['D4', 'F4', 'A4']],
  ['A1', ['C4', 'F4', 'A4']],
  ['G1', ['Bb3', 'E4', 'G4']],
  ['F2', ['A3', 'D4', 'F4']],
  ['Bb1', ['Bb3', 'D4', 'F4']],
  ['G1', ['Bb3', 'D4', 'G4']],
  ['A1', ['A3', 'D4', 'E4']],
];
const TITLE_MELODY = [
  [[0, 'A4', 1], [1, 'D5', 1], [2, 'E5', 2]],
  [[0, 'F5', 1.5], [1.5, 'E5', 0.5], [2, 'D5', 2]],
  [[0, 'C5', 1], [1, 'A4', 1], [2, 'C5', 1], [3, 'D5', 1]],
  [[0, 'E5', 3]],
  [[0, 'A4', 1], [1, 'D5', 1], [2, 'F5', 1.5], [3.5, 'E5', 0.5]],
  [[0, 'D5', 1], [1, 'F4', 1], [2, 'Bb4', 2]],
  [[0, 'A4', 1.5], [1.5, 'G4', 0.5], [2, 'Bb4', 2]],
  [[0, 'A4', 4]],
]; // prettier-ignore

const title = {
  bpm: 66,
  meter: 4,
  bars: 16,
  loop: true,
  gain: 1,
  room: 0,
  wide: 0.55,
  bar(index) {
    const k = index % 8;
    const second = index >= 8;
    const [bass, pad] = TITLE_HARMONY[k];
    const out = [];
    out.push(...chord(0, pad, 4, 0.32, { i: 'strings', attack: 1.4, release: 2.4, bright: 0.45 }));
    out.push({ b: 0, i: 'piano', n: bass, d: 3.5, v: 0.45 });
    out.push({ b: 1.5, i: 'piano', n: up(pad[0], -12), d: 2, v: 0.3 });
    const line = TITLE_MELODY[k].filter((_, j, all) => !second || j === 0 || j === all.length - 1);
    out.push(...notes(line.map(([b, n, d]) => [b, n, d, second ? 0.42 : 0.5]), { i: 'piano' }));
    if (second && k % 2 === 1) out.push({ b: 3.5, i: 'piano', n: up(line[line.length - 1][1], 12), d: 1, v: 0.22 });
    return out;
  },
};

// ----------------------------------------------------------------------------------------------- waltz
// A salon waltz in F, 168 bpm, 3/4. First strain (violin) in F, second strain (flute and violin) in B flat,
// then back round. Bass on the downbeat alternating root and fifth, piano "pah-pah" on beats two and three,
// a soft viola pad. Played through a gentle low-pass and a lot of the open reverb: heard from along the deck.
const WALTZ_VOICING = {
  F: ['F2', 'C3', ['A3', 'C4', 'F4']],
  F7: ['F2', 'C3', ['A3', 'Eb4', 'F4']],
  C7: ['C3', 'G2', ['G3', 'Bb3', 'E4']],
  Bb: ['Bb1', 'F2', ['F3', 'Bb3', 'D4']],
  Gm: ['G2', 'D3', ['G3', 'Bb3', 'D4']],
  Eb: ['Eb2', 'Bb2', ['G3', 'Bb3', 'Eb4']],
  G7: ['G2', 'D3', ['G3', 'B3', 'F4']],
  Cm: ['C3', 'G2', ['G3', 'C4', 'Eb4']],
};
const WALTZ_A = [
  ['F', [[0, 'C5', 1], [1, 'F5', 1], [2, 'A5', 1]]],
  ['F', [[0, 'G5', 2], [2, 'F5', 1]]],
  ['C7', [[0, 'E5', 1], [1, 'G5', 1], [2, 'Bb5', 1]]],
  ['C7', [[0, 'A5', 2], [2, 'G5', 1]]],
  ['C7', [[0, 'G5', 1], [1, 'E5', 1], [2, 'C5', 1]]],
  ['C7', [[0, 'D5', 2], [2, 'E5', 1]]],
  ['F', [[0, 'F5', 1], [1, 'A5', 1], [2, 'C6', 1]]],
  ['F', [[0, 'A5', 3]]],
  ['F', [[0, 'C5', 1], [1, 'F5', 1], [2, 'A5', 1]]],
  ['F7', [[0, 'C6', 2], [2, 'A5', 1]]],
  ['Bb', [[0, 'Bb5', 1], [1, 'D6', 1], [2, 'Bb5', 1]]],
  ['Gm', [[0, 'G5', 2], [2, 'Bb5', 1]]],
  ['F', [[0, 'A5', 1], [1, 'F5', 1], [2, 'A5', 1]]],
  ['C7', [[0, 'G5', 1.5], [1.5, 'E5', 0.5], [2, 'C5', 1]]],
  ['F', [[0, 'F5', 2], [2, 'C5', 1]]],
  ['F', [[0, 'F5', 2]]],
]; // prettier-ignore
const WALTZ_B = [
  ['Bb', [[0, 'D5', 2], [2, 'F5', 1]]],
  ['Bb', [[0, 'Bb5', 3]]],
  ['F7', [[0, 'A5', 1], [1, 'G5', 1], [2, 'F5', 1]]],
  ['F7', [[0, 'Eb5', 3]]],
  ['F7', [[0, 'C5', 2], [2, 'Eb5', 1]]],
  ['F7', [[0, 'A5', 2], [2, 'G5', 1]]],
  ['Bb', [[0, 'F5', 1], [1, 'D5', 1], [2, 'Bb4', 1]]],
  ['Bb', [[0, 'D5', 3]]],
  ['Eb', [[0, 'G5', 2], [2, 'Bb5', 1]]],
  ['Eb', [[0, 'Eb6', 2], [2, 'D6', 1]]],
  ['Bb', [[0, 'D6', 1], [1, 'Bb5', 1], [2, 'F5', 1]]],
  ['G7', [[0, 'B5', 2], [2, 'G5', 1]]],
  ['Cm', [[0, 'C6', 1], [1, 'G5', 1], [2, 'Eb5', 1]]],
  ['F7', [[0, 'D5', 1], [1, 'Eb5', 1], [2, 'A5', 1]]],
  ['Bb', [[0, 'Bb5', 3]]],
  ['C7', [[0, 'G5', 1], [1, 'Bb5', 1], [2, 'E5', 1]]],
]; // prettier-ignore

const waltz = {
  bpm: 168,
  meter: 3,
  bars: 32,
  loop: true,
  gain: 1,
  lp: 3400,
  wide: 0.75,
  bar(index) {
    const second = index >= 16;
    const [name, line] = (second ? WALTZ_B : WALTZ_A)[index % 16];
    const [root, fifth, stab] = WALTZ_VOICING[name];
    const out = [];
    out.push({ b: 0, i: 'bass', n: index % 2 ? fifth : root, d: 1, v: 0.9 });
    out.push({ b: 0, i: 'piano', n: up(root, 12), d: 0.6, v: 0.34 });
    for (const b of [1, 2]) out.push(...chord(b, stab, 0.4, b === 1 ? 0.26 : 0.22, { i: 'piano' }));
    if (index % 2 === 0) out.push(...chord(0, stab.slice(0, 2), 5.6, 0.22, { i: 'strings', attack: 0.5, release: 0.7, bright: 0.5 })); // prettier-ignore
    out.push(...notes(line.map(([b, n, d]) => [b, n, d * 0.95, b === 0 ? 0.68 : 0.58]), { i: 'violin' }));
    if (second) out.push(...notes(line.map(([b, n, d]) => [b, n, d * 0.9, 0.5]), { i: 'flute' }));
    return out;
  },
};

// --------------------------------------------------------------------------------------------- tension
// 60 bpm: a low D drone, a slow timpani pulse that doubles in the second half, and clusters that swell in
// every other bar, gaining notes until they grind against the drone.
const TENSION_SWELLS = [['D4', 'Eb4'], ['D4', 'Eb4', 'A4'], ['C#4', 'D4', 'Eb4', 'Ab4'], ['C#4', 'D4', 'Eb4', 'G#4', 'A4']];

const tension = {
  bpm: 60,
  meter: 4,
  bars: 8,
  loop: true,
  gain: 1,
  wide: 0.5,
  bar(index) {
    const out = chord(0, ['D2', 'A2'], 4.2, 0.45, { i: 'strings', attack: 1, release: 1.4, bright: 0.4 });
    const late = index >= 4;
    for (const b of late ? [0, 2] : [0]) out.push({ b, i: 'drum', n: 'F#1', d: 1, v: late ? 0.55 : 0.45 });
    if (index === 7) out.push({ b: 3, i: 'drum', n: 'F#1', d: 1, v: 0.5 }, { b: 3.5, i: 'drum', n: 'F#1', d: 1, v: 0.6 });
    if (index % 2 === 0) {
      const cluster = TENSION_SWELLS[index / 2];
      out.push(...chord(0.5, cluster, 3.4, 0.3 + 0.08 * (index / 2), { i: 'strings', attack: 2.8, release: 0.9, bright: 0.7, tremolo: index >= 4 ? 0.5 : 0 })); // prettier-ignore
    }
    if (index === 6) out.push(...chord(0, ['D2', 'Eb2'], 6, 0.45, { i: 'brass' }));
    if (late) for (let b = 0; b < 4; b += index >= 6 ? 0.5 : 1) out.push({ b, i: 'tick', n: 'B6', d: 0.1, v: b % 1 ? 0.3 : 0.45 });
    return out;
  },
};

// ----------------------------------------------------------------------------------------------- flood
// Adaptive underscore for the flooding cabin, 100 bpm over Dm - Bb - Gm - A. Intensity (setMusicIntensity)
// brings in, in order: ticking, a spiccato ostinato, rising string clusters and finally pounding drums and brass.
const FLOOD_HARMONY = [
  ['D2', 'A2', ['D3', 'F3', 'A3']],
  ['Bb1', 'F2', ['Bb2', 'D3', 'F3']],
  ['G1', 'D2', ['G2', 'Bb2', 'D3']],
  ['A1', 'E2', ['A2', 'C#3', 'E3']],
];
const OSTINATO = [0, 0, 1, 0, 2, 0, 1, 0];

const flood = {
  bpm: 100,
  meter: 4,
  bars: 4,
  loop: true,
  gain: 1,
  room: 0.15,
  wide: 0.35,
  layers: {
    drone: (I) => 0.85 + 0.15 * I,
    pulse: (I) => 1 - 0.5 * smoothstep(0.6, 0.9, I),
    tick: (I) => smoothstep(0.1, 0.35, I) * (1 - 0.4 * smoothstep(0.7, 1, I)),
    ostinato: (I) => smoothstep(0.28, 0.5, I),
    clusters: (I) => smoothstep(0.45, 0.7, I),
    pound: (I) => smoothstep(0.68, 0.95, I),
  },
  bar(index, I) {
    const [root, fifth, triad] = FLOOD_HARMONY[index % 4];
    const out = chord(0, [root, fifth], 4.1, 0.4 + 0.15 * I, { i: 'strings', l: 'drone', attack: 0.9, release: 1.2, bright: 0.3 + 0.4 * I }); // prettier-ignore
    // heartbeat
    for (const b of I > 0.3 ? [0, 2] : [0]) {
      out.push({ b, i: 'pulse', n: 'G1', d: 0.3, v: 0.6 + 0.3 * I, l: 'pulse' }, { b: b + 0.45, i: 'pulse', n: 'F#1', d: 0.3, v: 0.42 + 0.2 * I, l: 'pulse' }); // prettier-ignore
    }
    if (I > 0.06) {
      const step = I > 0.3 ? 0.5 : 1;
      for (let b = 0; b < 4; b += step) out.push({ b, i: 'tick', n: b % 1 ? 'A6' : 'D7', d: 0.1, v: b % 2 ? 0.4 : 0.55, l: 'tick' }); // prettier-ignore
    }
    if (I > 0.22) {
      for (let s = 0; s < 8; s++) out.push({ b: s / 2, i: 'spicc', n: triad[OSTINATO[s]], d: 0.4, v: (s % 2 ? 0.45 : 0.6) + 0.3 * I, l: 'ostinato' }); // prettier-ignore
    }
    if (I > 0.4 && index % 2 === 0) {
      const base = 62 + Math.round(I * 7);
      out.push(...chord(0, [base, base + 1, base + 5], 7.5, 0.35 + 0.25 * I, { i: 'strings', l: 'clusters', attack: 2.4, release: 1.2, bright: 1.1, tremolo: I })); // prettier-ignore
    }
    if (I > 0.62) {
      for (let b = 0; b < 4; b++) out.push({ b, i: 'drum', n: 'F1', d: 1, v: b === 0 ? 0.85 : 0.65, l: 'pound' });
      if (I > 0.8) out.push({ b: 3.5, i: 'drum', n: 'F1', d: 1, v: 0.6, l: 'pound' });
      if (I > 0.78) out.push(...chord(0, [up(root, 12), up(root, 13)], 1.2, 0.6, { i: 'brass', l: 'pound' }));
    }
    return out;
  },
};

// --------------------------------------------------------------------------------------------- triumph
// A brief warm resolution, B flat - C - F, then it lets the last chord ring out. Does not loop.
const triumph = {
  bpm: 72,
  meter: 4,
  bars: 3,
  loop: false,
  gain: 1,
  wide: 0.6,
  bar(index) {
    const pads = [['Bb2', 'F3', 'D4'], ['C3', 'G3', 'E4'], ['F2', 'C3', 'A3', 'F4']];
    const harps = [['Bb3', 'D4', 'F4', 'Bb4'], ['C4', 'E4', 'G4', 'C5'], ['F3', 'A3', 'C4', 'F4', 'A4', 'C5']];
    const lines = [[[0, 'D5', 2], [2, 'F5', 2]], [[0, 'E5', 1.5], [1.5, 'G5', 0.5], [2, 'A5', 2]], [[0, 'F5', 5]]];
    const last = index === 2;
    const out = chord(0, pads[index], last ? 6 : 4, 0.4, { i: 'strings', attack: 0.6, release: last ? 2.5 : 0.8, bright: 0.6 }); // prettier-ignore
    harps[index].forEach((n, j) => out.push({ b: j * 0.5, i: 'harp', n, d: 1, v: 0.5 }));
    out.push(...notes(lines[index].map(([b, n, d]) => [b, n, d, 0.6]), { i: 'violin' }));
    if (last) out.push({ b: 0, i: 'chime', n: 'F6', d: 2, v: 0.3 }, { b: 0, i: 'bass', n: 'F1', d: 2, v: 0.6 });
    return out;
  },
};

export const TRACKS = { title, waltz, tension, flood, triumph };

/** Plays one track into the music bus. Created by AudioCore.playMusic(). */
export class TrackPlayer {
  /**
   * @param {import('./core.js').AudioCore} core
   * @param {string} name
   * @param {{ volume?: number, fade?: number, intensity?: number }} o
   */
  constructor(core, name, o = {}) {
    const ctx = core.ctx;
    const def = (this.def = TRACKS[name]);
    this.core = core;
    this.name = name;
    this.spb = 60 / def.bpm;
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
    this.level.to((o.volume ?? 1) * def.gain, now, o.fade ?? 2);
    let head = this.out;
    if (def.lp) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = def.lp;
      lp.Q.value = 0.5;
      this._nodes.push(lp);
      this.out.connect(lp);
      head = lp;
    }
    head.connect(bus.input);
    for (const kind of ['room', 'wide']) {
      if (!def[kind]) continue;
      const s = gain(def[kind]);
      head.connect(s);
      s.connect(bus.sends[kind]);
    }
    this.layers = {};
    this.intensity = o.intensity ?? 0;
    for (const [layer, fn] of Object.entries(def.layers || { main: () => 1 })) {
      const g = gain(fn(this.intensity));
      g.connect(this.out);
      this.layers[layer] = { node: g, fader: new Fader(g.gain, fn(this.intensity)), fn };
    }
    this.defaultLayer = Object.keys(this.layers)[0];
    this.bar = 0;
    this.barTime = now + 0.06;
    this.queue = [];
    this.voices = [];
    this.stopTime = Infinity;
    this.finished = false;
  }

  setIntensity(I, now) {
    this.intensity = I;
    for (const layer of Object.values(this.layers)) layer.fader.to(layer.fn(I), now, 1.2);
  }

  setVolume(volume, now, fade) {
    this.level.to(volume * this.def.gain, now, fade);
  }

  /** Fade out and let the queue run dry; released by pump() once silent. */
  stop(now, fade = 2) {
    if (this.stopTime < Infinity) return;
    this.level.to(0, now, fade);
    this.stopTime = now + fade + 0.05;
  }

  /** Generate and start everything due before `horizon`; release finished notes. */
  pump(now, horizon = now + LOOKAHEAD) {
    if (this.finished) return;
    const def = this.def;
    const barLen = def.meter * this.spb;
    while (this.barTime <= horizon && this.barTime < this.stopTime && (def.loop || this.bar < def.bars)) {
      for (const note of def.bar(this.bar % def.bars, this.intensity)) this.queue.push([this.barTime + note.b * this.spb, note]);
      this.bar++;
      this.barTime += barLen;
    }
    this.queue.sort((a, b) => a[0] - b[0]);
    while (this.queue.length && this.queue[0][0] <= horizon) {
      const [time, note] = this.queue.shift();
      if (time < this.stopTime) this._start(time, note);
    }
    this.voices = this.voices.filter((v) => {
      if (v.end > now) return true;
      v.release();
      return false;
    });
    const drained = !def.loop && this.bar >= def.bars && !this.queue.length && !this.voices.length;
    if (now >= this.stopTime || drained) this.dispose();
  }

  _start(time, note) {
    const p = new Patch(this.core, time);
    const { b, i, n, d, v, l, ...extra } = note;
    const vel = Math.min(1, v * (0.94 + 0.12 * this.core.rnd()));
    const end = INSTRUMENTS[i](p, { ...extra, f: midiToFreq(midi(n)), dur: d * this.spb, vel });
    p.out.connect((this.layers[l] || this.layers[this.defaultLayer]).node);
    p.start();
    p.finish(end);
    this.voices.push(p);
  }

  dispose() {
    for (const v of this.voices) v.release();
    this.voices.length = 0;
    this.queue.length = 0;
    for (const n of this._nodes) n.disconnect();
    this._nodes.length = 0;
    this.finished = true;
  }
}
