// One-shot recipes. Each entry of SFX_DEFS is
//   { bus: 'sfx' | 'ui', room?: send to the small wooden room, wide?: send to the open-air reverb, gain?: trim,
//     build(p, o) -> seconds after p.t0 at which the sound has finished }
// where p is a Patch whose `out` the recipe plays into and o = { intensity 0..1, pitch (frequency factor) }.
// Every recipe draws its variation from p.rnd(), so no two calls sound identical (and an offline render with a
// fixed seed is repeatable).

import { clamp, lerp } from '../core/mathx.js';
import { INSTRUMENTS } from './instruments.js';
import { midiToFreq, noteToMidi } from './dsp.js';

const hz = (note) => midiToFreq(noteToMidi(note));
const nyq = (p, f) => Math.min(f, p.ctx.sampleRate * 0.45);

// ------------------------------------------------------------------------------------------ building blocks

/** A pitched thud: a sine that drops from f*drop to f, with an attack-decay envelope. */
function thud(p, { t = 0, f, drop = 1.6, glide = 0.06, amp, decay, attack = 0.004, dest = p.out, drive = 0 }) {
  const o = p.osc('sine', f * drop, { at: t, until: t + attack + decay + 0.05 });
  p.env(o.frequency, [[t, f * drop], [t + glide, f, 'e']]); // prettier-ignore
  const g = p.gain(0);
  p.ad(g.gain, t, amp, attack, decay);
  if (drive) p.chain(o, g, p.shaper(drive), dest);
  else p.chain(o, g, dest);
  return t + attack + decay + 0.05;
}

/** A filtered noise burst. `type` is a BiquadFilter type; `to` (optional) sweeps the filter over the decay. */
function burst(p, { t = 0, kind = 'white', type = 'bandpass', f, to, q = 1, amp, attack = 0.002, decay, dest = p.out, rate }) {
  const n = p.noise(kind, { at: t, until: t + attack + decay + 0.05, rate });
  const fl = p.filter(type, nyq(p, f), q);
  if (to) p.env(fl.frequency, [[t, nyq(p, f)], [t + attack + decay, nyq(p, to), 'e']]); // prettier-ignore
  const g = p.gain(0);
  p.ad(g.gain, t, amp, attack, decay);
  p.chain(n, fl, g, dest);
  return t + attack + decay + 0.05;
}

/** A sine ping (a ringing resonance). */
function ping(p, { t = 0, f, amp, decay, attack = 0.001, dest = p.out }) {
  if (f > p.ctx.sampleRate * 0.45) return t;
  const o = p.osc('sine', f, { at: t, until: t + attack + decay + 0.02 });
  const g = p.gain(0);
  p.ad(g.gain, t, amp, attack, decay);
  p.chain(o, g, dest);
  return t + attack + decay + 0.02;
}

/**
 * Many tiny clicks on ONE noise source and ONE gain: crackling, splintering, clattering. hits = [time, peak, decay][]
 * relative to p.t0; the noise is band-limited by a filter of `type` at `f`.
 */
function clicks(p, hits, { kind = 'white', type = 'bandpass', f = 2500, q = 1.2, dest = p.out }) {
  if (!hits.length) return 0;
  const first = Math.min(...hits.map((h) => h[0]));
  const last = Math.max(...hits.map((h) => h[0] + h[2]));
  const n = p.noise(kind, { at: first, until: last + 0.05 });
  const fl = p.filter(type, nyq(p, f), q);
  const g = p.gain(0);
  p.hits(g.gain, hits, 0.0008);
  p.chain(n, fl, g, dest);
  return last + 0.05;
}

/** Random hit times: `count` events spread over [t, t + span], denser at the start when `front` > 1. */
function scatter(p, t, span, count, peak, decay, front = 1) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const u = p.rnd() ** front;
    out.push([t + u * span, peak * p.rand(0.35, 1) * (1 - 0.6 * u), decay * p.rand(0.6, 1.4)]);
  }
  return out;
}

/**
 * Water bubbles on ONE oscillator: each blip is a short sine whose pitch rises as the bubble closes.
 * @returns end time
 */
function bubbleTrain(p, { t = 0, count, span, lo, hi, amp, dest = p.out, len = [0.02, 0.06] }) {
  const times = [];
  for (let i = 0; i < count; i++) times.push(t + p.rnd() * span);
  times.sort((a, b) => a - b);
  const o = p.osc('sine', lo, { at: t, until: t + span + 0.15 });
  const g = p.gain(0);
  const hits = [];
  for (let i = 0; i < times.length; i++) {
    const at = p.t0 + times[i];
    const f0 = lo * (hi / lo) ** p.rnd();
    const l = Math.min(p.rand(len[0], len[1]), (times[i + 1] ?? Infinity) - times[i] - 0.008);
    if (l < 0.008) continue;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f0 * p.rand(1.4, 2.2), at + l);
    hits.push([times[i], amp * p.rand(0.3, 1), l]);
  }
  p.hits(g.gain, hits, 0.002);
  p.chain(o, g, dest);
  return t + span + 0.15;
}

/** A wooden knock: a short low thud plus a resonant band of noise (the panel), pitched by `f`. */
function knock(p, { t = 0, f = 180, amp, decay = 0.12, dest = p.out }) {
  thud(p, { t, f: f * 0.55, drop: 1.4, glide: 0.03, amp: amp * 0.7, decay: decay * 0.8, dest });
  burst(p, { t, kind: 'pink', f, q: 4, amp: amp * 5, decay, dest });
  return t + decay + 0.05;
}

/** Shared stereo-ish strike of a hard object: hp noise click. */
function click(p, { t = 0, f = 3000, amp, decay = 0.01, dest = p.out }) {
  return burst(p, { t, type: 'highpass', f, q: 0.7, amp, decay, attack: 0.0005, dest });
}

// ---------------------------------------------------------------------------------------------- recipes

export const SFX_DEFS = {
  // ------------------------------------------------------------------------------------------- interface
  uiMove: {
    bus: 'ui',
    gain: 3.5,
    build(p, o) {
      click(p, { f: 2600 * o.pitch * p.vary(0.05), amp: 0.22, decay: 0.012 });
      return ping(p, { f: 1480 * o.pitch * p.vary(0.02), amp: 0.06, decay: 0.05 });
    },
  },
  uiConfirm: {
    bus: 'ui',
    build(p, o) {
      click(p, { f: 2200, amp: 0.2, decay: 0.014 });
      INSTRUMENTS.chime(p, { f: hz('A5') * o.pitch, vel: 0.45, dur: 0.5 });
      return INSTRUMENTS.chime(p, { t: 0.07, f: hz('E6') * o.pitch, vel: 0.3, dur: 0.6 });
    },
  },
  uiBack: {
    bus: 'ui',
    build(p, o) {
      click(p, { f: 1800, amp: 0.18, decay: 0.014 });
      INSTRUMENTS.chime(p, { f: hz('E5') * o.pitch, vel: 0.35, dur: 0.3 });
      return INSTRUMENTS.chime(p, { t: 0.08, f: hz('B4') * o.pitch, vel: 0.3, dur: 0.4 });
    },
  },
  prompt: {
    bus: 'ui',
    gain: 2.4,
    build(p, o) {
      // a muted desk bell: struck softly, damped with a finger after a moment
      knock(p, { f: 900, amp: 0.04, decay: 0.03 });
      return INSTRUMENTS.chime(p, { t: 0.005, f: hz('C6') * o.pitch * p.vary(0.004), vel: 0.32, dur: 0.7 });
    },
  },
  objective: {
    bus: 'ui',
    gain: 0.8,
    build(p, o) {
      const k = o.pitch;
      INSTRUMENTS.harp(p, { f: hz('D5') * k, vel: 0.5 });
      INSTRUMENTS.chime(p, { f: hz('D5') * k, vel: 0.35, dur: 1 });
      INSTRUMENTS.harp(p, { t: 0.16, f: hz('A5') * k, vel: 0.5 });
      INSTRUMENTS.chime(p, { t: 0.16, f: hz('A5') * k, vel: 0.4, dur: 1.4 });
      return INSTRUMENTS.strings(p, { t: 0.05, f: hz('F#4') * k, dur: 0.6, vel: 0.35, attack: 0.2, release: 0.9 });
    },
  },
  levelComplete: {
    bus: 'ui',
    wide: 0.25,
    build(p, o) {
      const k = o.pitch;
      const notes = [['D4', 0], ['F#4', 0.18], ['A4', 0.36], ['D5', 0.54], ['E5', 0.9], ['F#5', 1.2]]; // prettier-ignore
      for (const [n, t] of notes) INSTRUMENTS.harp(p, { t, f: hz(n) * k, vel: 0.5 });
      INSTRUMENTS.violin(p, { t: 0.54, f: hz('A5') * k, dur: 0.6, vel: 0.5 });
      INSTRUMENTS.violin(p, { t: 1.2, f: hz('F#5') * k, dur: 1.4, vel: 0.55 });
      let end = 0;
      for (const n of ['D3', 'A3', 'D4', 'F#4']) {
        end = INSTRUMENTS.strings(p, { t: 0.1, f: hz(n) * k, dur: 1.9, vel: 0.45, attack: 0.5, release: 0.9 });
      }
      INSTRUMENTS.chime(p, { t: 1.2, f: hz('D6') * k, vel: 0.25, dur: 1.4 });
      return end;
    },
  },
  gameOver: {
    bus: 'ui',
    wide: 0.3,
    build(p, o) {
      const k = o.pitch;
      const fall = [['A4', 0], ['G4', 0.7], ['F4', 1.4], ['E4', 2.1], ['D4', 2.9]]; // prettier-ignore
      for (const [n, t] of fall) INSTRUMENTS.piano(p, { t, f: hz(n) * k, dur: 0.8, vel: 0.5 });
      INSTRUMENTS.piano(p, { t: 2.9, f: hz('D3') * k, dur: 1.6, vel: 0.45 });
      for (const n of ['D2', 'A2', 'F3']) INSTRUMENTS.strings(p, { t: 0, f: hz(n) * k, dur: 3.4, vel: 0.5, attack: 0.9, release: 1.2, bright: 0.6 }); // prettier-ignore
      return INSTRUMENTS.drum(p, { t: 2.9, f: 41 * k, vel: 0.45 }) + 1.6;
    },
  },

  // ------------------------------------------------------------------------------------ exterior / cinema
  bell: {
    bus: 'sfx',
    wide: 0.45,
    build(p, o) {
      // A bronze ship's bell: the classic bell partial series (hum, prime, minor third, fifth, nominal ...), each
      // as a slightly beating pair. Upper partials die first, so the strike is bright and the ring mellows.
      const f0 = 680 * o.pitch * p.vary(0.012);
      const hard = 0.55 + 0.45 * o.intensity;
      const partials = [
        [0.5, 0.3, 3.4], [1, 0.7, 3.0], [1.183, 0.45, 2.4], [1.506, 0.35, 1.9], [2.0, 0.6, 1.7],
        [2.514, 0.42, 1.2], [2.662, 0.45, 1.1], [3.011, 0.38, 0.9], [4.166, 0.3, 0.6], [5.433, 0.22, 0.4], [6.79, 0.12, 0.25],
      ]; // prettier-ignore
      let end = 0;
      for (const [ratio, level, life] of partials) {
        const bright = ratio > 2.2 ? hard : 1;
        const f = f0 * ratio * p.vary(0.002);
        ping(p, { f, amp: 0.11 * level * bright, decay: life * p.vary(0.08) });
        end = Math.max(end, ping(p, { f: f + p.rand(0.4, 1.3), amp: 0.07 * level * bright, decay: life * 1.05 }));
      }
      click(p, { f: 3500, amp: 0.25 * hard, decay: 0.012 });
      burst(p, { f: f0 * 4, q: 3, amp: 0.6 * hard, decay: 0.05 });
      return end;
    },
  },
  horn: {
    bus: 'sfx',
    wide: 0.6,
    build(p, o) {
      // Two pipes a minor third apart sounding together, with a scooped attack, breath and a flutter.
      const len = 2.5;
      const lp = p.lp(1700, 0.8);
      const drive = p.shaper(1.8);
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.18, 1], [len - 0.55, 0.85], [len, 0]]); // prettier-ignore
      p.chain(lp, drive, g, p.out);
      const wave = p.core.wave('whistle');
      const base = 98 * o.pitch * p.vary(0.01);
      for (const [ratio, level] of [[1, 0.17], [1.19, 0.13], [2.01, 0.04]]) { // prettier-ignore
        const f = base * ratio;
        const osc = p.osc(wave, f, { until: len + 0.05 });
        p.env(osc.frequency, [[0, f * 0.9], [0.28, f, 'e'], [len - 0.3, f], [len, f * 0.96, 'e']]); // prettier-ignore
        p.lfo(p.rand(5.5, 7.5), f * 0.004, osc.frequency, 'sine', { until: len + 0.05 });
        const og = p.gain(level);
        p.chain(osc, og, lp);
      }
      // breath: steam noise through the pipes' resonances
      const n = p.noise('pink', { until: len + 0.05 });
      const air = p.bp(base * 2.4, 1.8);
      const ag = p.gain(0);
      p.env(ag.gain, [[0, 0], [0.06, 1.3], [0.3, 0.55], [len - 0.4, 0.45], [len, 0]]); // prettier-ignore
      p.chain(n, air, ag, lp);
      burst(p, { kind: 'pink', f: 900, q: 0.8, amp: 0.4, attack: 0.03, decay: 0.25 });
      return len + 0.05;
    },
  },
  sting: {
    bus: 'sfx',
    wide: 0.6,
    build(p, o) {
      // Low brass and timpani on a minor-ninth cluster, string tremolo above, everything decaying over 3 s.
      const k = o.pitch;
      const v = 0.6 + 0.4 * o.intensity;
      INSTRUMENTS.drum(p, { f: 41 * k, vel: 0.9 * v });
      INSTRUMENTS.drum(p, { t: 0.015, f: 55 * k, vel: 0.6 * v });
      for (const n of ['C2', 'C3', 'G2', 'Db3']) INSTRUMENTS.brass(p, { f: hz(n) * k, dur: 1.1, vel: 0.85 * v }); // prettier-ignore
      let end = 0;
      for (const n of ['C4', 'Db4', 'G4', 'Ab4']) {
        end = INSTRUMENTS.strings(p, { f: hz(n) * k, dur: 1.6, vel: 0.7 * v, attack: 0.03, release: 1.4, tremolo: 0.9, bright: 1.2 }); // prettier-ignore
      }
      burst(p, { kind: 'brown', type: 'lowpass', f: 300, amp: 1.6 * v, decay: 0.8 });
      return end;
    },
  },
  impact: {
    bus: 'sfx',
    wide: 0.5,
    build(p, o) {
      const v = 0.65 + 0.35 * o.intensity;
      const k = o.pitch * p.vary(0.04);
      // the boom and the sub drop
      thud(p, { f: 28 * k, drop: 2.6, glide: 1.4, amp: 0.9 * v, attack: 0.008, decay: 3.2, drive: 1.4 });
      thud(p, { f: 52 * k, drop: 1.8, glide: 0.3, amp: 0.5 * v, decay: 1.2 });
      burst(p, { kind: 'brown', type: 'lowpass', f: 420, to: 90, amp: 2.2 * v, attack: 0.004, decay: 1.6 });
      // tearing metal: noise through wandering resonances, saturated
      const tear = p.gain(0);
      p.env(tear.gain, [[0, 0], [0.03, 0.9 * v], [0.35, 0.6 * v], [1.6, 0.12 * v], [2.4, 0]]); // prettier-ignore
      const torn = p.shaper(3.5);
      const tl = p.lp(3800, 0.7);
      p.chain(tear, torn, tl, p.out);
      for (let i = 0; i < 3; i++) {
        const n = p.noise('white', { until: 2.45 });
        const f = p.rand(500, 1400) * k;
        const bp = p.bp(f, p.rand(9, 16));
        const pts = [[0, f]];
        for (let t = 0.15; t < 2.4; t += p.rand(0.12, 0.3)) pts.push([t, f * p.rand(0.55, 1.6), 'e']);
        p.env(bp.frequency, pts);
        const g = p.gain(2.2);
        p.chain(n, bp, g, tear);
      }
      // the rumbling tail
      const n = p.noise('brown', { until: 5 });
      const rl = p.lp(140, 0.9);
      const rg = p.gain(0);
      p.env(rg.gain, [[0, 0], [0.25, 1.6 * v], [1.5, 1.1 * v], [3.2, 0.5 * v], [4.8, 0]]); // prettier-ignore
      p.lfo(p.rand(2.5, 4), 0.35 * v, rg.gain, 'triangle', { until: 5 });
      p.chain(n, rl, rg, p.out);
      clicks(p, scatter(p, 0.05, 1.8, 26, 0.5 * v, 0.03, 2), { f: 2200, q: 1.5 });
      return 5;
    },
  },
  scrape: {
    bus: 'sfx',
    wide: 0.45,
    build(p, o) {
      // Ice grinding along the hull: stick-slip grain, a groaning steel plate and shrieking resonances that wander.
      const len = 5;
      const v = 0.65 + 0.35 * o.intensity;
      const k = o.pitch;
      const master = p.gain(0);
      p.env(master.gain, [[0, 0], [0.35, 0.7 * v], [1.4, 1 * v], [3.6, 0.9 * v], [len - 0.15, 0]]); // prettier-ignore
      p.chain(master, p.shaper(1.6), p.out);
      // grinding: noise, chopped by a fast irregular stick-slip, through moving band-passes
      const grain = p.gain(0.5);
      const chop = p.osc('sawtooth', 28, { until: len });
      const cp = [[0, 24]];
      for (let t = 0.2; t < len; t += p.rand(0.2, 0.45)) cp.push([t, p.rand(18, 55), 'e']);
      p.env(chop.frequency, cp);
      const cg = p.gain(0.45);
      p.chain(chop, cg, grain.gain);
      for (let i = 0; i < 3; i++) {
        const n = p.noise(i ? 'white' : 'pink', { until: len });
        const f = [380, 900, 2100][i] * k;
        const bp = p.bp(f, [2, 4, 6][i]);
        const pts = [[0, f]];
        for (let t = 0.3; t < len; t += p.rand(0.25, 0.6)) pts.push([t, f * p.rand(0.6, 1.5), 'e']);
        p.env(bp.frequency, pts);
        p.chain(n, bp, p.gain([0.9, 2.6, 3.2][i]), grain);
      }
      grain.connect(master);
      // the hull groaning: a low saw gliding in pitch, through a steel resonance
      const groan = p.osc('sawtooth', 62 * k, { until: len });
      const gp = [[0, 70 * k]];
      for (let t = 0.6; t < len; t += p.rand(0.6, 1.1)) gp.push([t, p.rand(42, 88) * k, 'e']);
      p.env(groan.frequency, gp);
      const gl = p.lp(320, 4);
      const gg = p.gain(0);
      p.env(gg.gain, [[0, 0], [0.8, 0.06], [2.5, 0.1], [4.2, 0.08], [len, 0]]); // prettier-ignore
      p.chain(groan, gl, gg, master);
      // shrieks: two high whistling resonances that come and go
      for (let i = 0; i < 2; i++) {
        const s = p.osc('triangle', 1500 * k, { until: len });
        const sp = [[0, p.rand(1100, 1600) * k]];
        for (let t = 0.3; t < len; t += p.rand(0.3, 0.7)) sp.push([t, p.rand(900, 2900) * k, 'e']);
        p.env(s.frequency, sp);
        p.lfo(p.rand(6, 11), p.rand(20, 45), s.frequency, 'sine', { until: len });
        const sg = p.gain(0);
        const pts = [[0, 0]];
        for (let t = 0.5 + i * 0.7; t < len - 0.5; t += p.rand(0.6, 1.3)) {
          pts.push([t, 0], [t + p.rand(0.08, 0.2), p.rand(0.06, 0.14) * v], [t + p.rand(0.35, 0.7), 0]);
        }
        p.env(sg.gain, pts);
        p.chain(s, p.bp(2000, 0.7), sg, master);
      }
      return len;
    },
  },
  iceCrack: {
    bus: 'sfx',
    wide: 0.5,
    build(p, o) {
      const v = 0.6 + 0.4 * o.intensity;
      click(p, { f: 2200, amp: 2.4 * v, decay: 0.025 });
      clicks(p, scatter(p, 0.004, 0.18, 14, 1.8 * v, 0.008, 2.2), { type: 'highpass', f: 1800, q: 0.7 });
      for (let i = 0; i < 3; i++) ping(p, { t: p.rand(0, 0.03), f: p.rand(1900, 4200) * o.pitch, amp: 0.08 * v, decay: p.rand(0.08, 0.2) });
      thud(p, { f: 90 * o.pitch, drop: 1.5, amp: 0.12 * v, decay: 0.2 });
      return burst(p, { kind: 'pink', f: 1100, q: 0.8, amp: 0.7 * v, decay: 0.35 });
    },
  },
  iceChunk: {
    bus: 'sfx',
    wide: 0.35,
    build(p, o) {
      const v = 0.6 + 0.4 * o.intensity;
      const k = o.pitch * p.vary(0.06);
      knock(p, { f: 160 * k, amp: 0.35 * v, decay: 0.2 });
      thud(p, { f: 70 * k, drop: 1.8, amp: 0.25 * v, decay: 0.25 });
      burst(p, { f: 1600 * k, q: 0.8, amp: 3.2 * v, decay: 0.1 });
      clicks(p, scatter(p, 0.03, 0.6, 22, 1.4 * v, 0.012, 1.6), { f: 3400, q: 1.4 });
      for (let i = 0; i < 5; i++) ping(p, { t: p.rand(0.05, 0.5), f: p.rand(2500, 5200), amp: 0.06 * v, decay: 0.06 });
      return 0.75;
    },
  },
  rumble: {
    bus: 'sfx',
    wide: 0.3,
    room: 0.2,
    build(p, o) {
      const len = 2.8 + 1.6 * o.intensity;
      const v = 0.6 + 0.4 * o.intensity;
      const n = p.noise('brown', { until: len });
      const lp = p.lp(110 * o.pitch, 1.2);
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [len * 0.3, 1.9 * v], [len * 0.6, 1.4 * v], [len, 0]]); // prettier-ignore
      p.lfo(p.rand(3, 6), 0.4 * v, g.gain, 'sine', { until: len });
      p.chain(n, lp, g, p.shaper(1.3), p.out);
      const sub = p.osc('sine', 34 * o.pitch, { until: len });
      const sg = p.gain(0);
      p.env(sg.gain, [[0, 0], [len * 0.35, 0.35 * v], [len, 0]]); // prettier-ignore
      p.chain(sub, sg, p.out);
      // loose fittings rattling
      const hits = [];
      for (let t = len * 0.15; t < len * 0.8; t += p.rand(0.03, 0.09)) hits.push([t, 0.18 * v * p.rand(0.3, 1), 0.02]);
      clicks(p, hits, { f: 1400, q: 2.5 });
      return len;
    },
  },
  steam: {
    bus: 'sfx',
    wide: 0.45,
    build(p, o) {
      const len = 1.6 + 2.4 * o.intensity;
      const v = 0.6 + 0.4 * o.intensity;
      const hiss = p.noise('white', { until: len });
      const hp = p.hp(900, 0.6);
      const peak = p.filter('peaking', 3000 * o.pitch, 1, 5);
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.05, 0.85 * v], [0.4, 0.7 * v], [len, 0, 'e']]); // prettier-ignore
      p.lfo(p.rand(14, 22), 0.08 * v, g.gain, 'sine', { until: len });
      p.chain(hiss, hp, peak, g, p.out);
      const roar = p.noise('pink', { until: len });
      const rl = p.lp(700, 0.7);
      const rg = p.gain(0);
      p.env(rg.gain, [[0, 0], [0.08, 1.2 * v], [len * 0.5, 0.5 * v], [len, 0]]); // prettier-ignore
      p.chain(roar, rl, rg, p.out);
      return len;
    },
  },
  // A distress rocket leaving its tube: a tearing whoosh that climbs away...
  rocket: {
    bus: 'sfx',
    wide: 0.5,
    build(p, o) {
      const len = 1.5 + 0.4 * o.intensity;
      const v = 0.5 + 0.5 * o.intensity;
      burst(p, { kind: 'pink', type: 'lowpass', f: 900, to: 220, q: 0.7, amp: 1.0 * v, attack: 0.01, decay: 0.45 });
      return burst(p, { kind: 'white', f: 520 * o.pitch, to: 3600 * o.pitch, q: 1.6, amp: 0.85 * v, attack: 0.03, decay: len });
    },
  },
  // ...and bursting high above: a flat crack, then the stars crackling as they sink.
  rocketBurst: {
    bus: 'sfx',
    wide: 0.7,
    build(p, o) {
      const v = 0.5 + 0.5 * o.intensity;
      thud(p, { f: 72 * o.pitch, drop: 2.2, glide: 0.05, amp: 0.9 * v, decay: 0.5 });
      burst(p, { kind: 'white', f: 1800, to: 500, q: 0.8, amp: 0.8 * v, attack: 0.001, decay: 0.7 });
      return clicks(p, scatter(p, 0.25, 2.2, 46, 0.3 * v, 0.03, 1.6), { f: 3200, q: 1.5 });
    },
  },

  // --------------------------------------------------------------------------------------------- cabin
  creak: {
    bus: 'sfx',
    room: 0.35,
    build(p, o) {
      // Stick-slip friction: a pulse train with a wandering rate, ringing a few wooden (or steel) resonances.
      const len = p.rand(0.35, 0.8) * (0.8 + 0.6 * o.intensity);
      const steel = p.chance(0.3);
      const rate = p.rand(18, 45) * (0.8 + 0.5 * o.intensity);
      const src = p.osc('sawtooth', rate, { until: len + 0.05 });
      const pts = [[0, rate]];
      for (let t = len / 4; t < len; t += len / 4) pts.push([t, rate * p.rand(0.6, 1.8), 'e']);
      p.env(src.frequency, pts);
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [len * 0.2, 1], [len * 0.7, 0.8], [len, 0]]); // prettier-ignore
      const out = p.gain(1);
      const base = (steel ? 260 : 520) * o.pitch * p.vary(0.2);
      for (const [r, q, a] of [[1, 9, 0.5], [1.7, 11, 0.35], [2.9, 8, 0.2]]) p.chain(src, p.bp(base * r, q), p.gain(a), g); // prettier-ignore
      p.chain(g, out, p.out);
      return len + 0.05;
    },
  },
  groan: {
    bus: 'sfx',
    room: 0.3,
    wide: 0.15,
    build(p, o) {
      const len = 3 * p.vary(0.1);
      const v = 0.6 + 0.4 * o.intensity;
      const f = p.rand(38, 55) * o.pitch;
      const saw = p.osc('sawtooth', f, { until: len });
      p.env(saw.frequency, [[0, f * 1.15], [len * 0.4, f], [len, f * 0.82, 'e']]); // prettier-ignore
      const lp = p.lp(260, 5);
      p.env(lp.frequency, [[0, 180], [len * 0.5, 360], [len, 150, 'e']]); // prettier-ignore
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.7, 0.4 * v], [len * 0.6, 0.35 * v], [len, 0]]); // prettier-ignore
      // the plates do not slide smoothly: an irregular amplitude flutter
      const flutter = p.gain(0.7);
      p.lfo(p.rand(9, 16), 0.3, flutter.gain, 'triangle', { until: len });
      p.chain(saw, lp, flutter, g, p.shaper(2), p.out);
      const n = p.noise('brown', { until: len });
      const nl = p.lp(200, 1);
      const ng = p.gain(0);
      p.env(ng.gain, [[0, 0], [1, 0.8 * v], [len, 0]]); // prettier-ignore
      p.chain(n, nl, ng, p.out);
      return len;
    },
  },
  lightFlicker: {
    bus: 'sfx',
    room: 0.2,
    gain: 2,
    build(p, o) {
      const len = p.rand(0.35, 0.7);
      const buzz = p.osc('sawtooth', 100 * o.pitch, { until: len });
      const bp = p.bp(1200, 1.2);
      const g = p.gain(0);
      const hits = [];
      for (let t = 0; t < len; t += p.rand(0.03, 0.09)) hits.push([t, p.rand(0.12, 0.28), p.rand(0.015, 0.05)]);
      p.hits(g.gain, hits, 0.001);
      p.chain(buzz, bp, g, p.out);
      clicks(p, hits.filter(() => p.chance(0.5)).map(([t]) => [t, 0.25, 0.004]), { f: 2500, q: 1.5 });
      return len + 0.06;
    },
  },
  drip: {
    bus: 'sfx',
    room: 0.5,
    gain: 2,
    build(p, o) {
      const f = p.rand(900, 1700) * o.pitch;
      const s = p.osc('sine', f, { until: 0.12 });
      p.env(s.frequency, [[0, f], [0.04, f * p.rand(1.5, 2.2), 'e']]); // prettier-ignore
      const g = p.gain(0);
      p.ad(g.gain, 0, 0.16, 0.002, 0.06);
      p.chain(s, g, p.out);
      click(p, { f: 4000, amp: 0.06, decay: 0.004 });
      return 0.13;
    },
  },
  splash: {
    bus: 'sfx',
    room: 0.35,
    build(p, o) {
      const v = 0.5 + 0.5 * o.intensity;
      const len = 0.4 + 0.5 * o.intensity;
      burst(p, { f: 1200 * o.pitch, to: 2800, q: 0.7, amp: 1.5 * v, attack: 0.01, decay: len });
      burst(p, { kind: 'pink', type: 'lowpass', f: 600, amp: 1.2 * v, attack: 0.005, decay: len * 0.6 });
      thud(p, { f: 90, drop: 1.3, amp: 0.3 * v, decay: 0.12 });
      return Math.max(len + 0.1, bubbleTrain(p, { t: 0.08, count: 6 + Math.round(8 * v), span: len, lo: 500, hi: 1600, amp: 0.05 }));
    },
  },
  stepDry: {
    bus: 'sfx',
    room: 0.2,
    gain: 1.3,
    build(p, o) {
      burst(p, { kind: 'pink', type: 'lowpass', f: 260 * o.pitch, amp: 0.9, attack: 0.006, decay: 0.07 });
      return burst(p, { kind: 'white', f: 2400, q: 0.8, amp: 0.08, attack: 0.01, decay: 0.07 });
    },
  },
  stepWet: {
    bus: 'sfx',
    room: 0.3,
    build(p, o) {
      const k = o.pitch * p.vary(0.1);
      thud(p, { f: 85 * k, drop: 1.3, amp: 0.2, decay: 0.08 });
      burst(p, { f: 1400 * k, to: 2600, q: 0.8, amp: 0.9, attack: 0.008, decay: 0.12 });
      burst(p, { t: 0.06, f: 2200 * k, q: 1, amp: 0.5, attack: 0.008, decay: 0.1 });
      return Math.max(0.25, bubbleTrain(p, { t: 0.04, count: 3, span: 0.15, lo: 700, hi: 1600, amp: 0.035 }));
    },
  },
  stepWade: {
    bus: 'sfx',
    room: 0.3,
    gain: 0.5,
    build(p, o) {
      const k = o.pitch * p.vary(0.08);
      const len = 0.55 * p.vary(0.15);
      const n = p.noise('pink', { until: len + 0.05 });
      const lp = p.lp(500 * k, 1.2);
      p.env(lp.frequency, [[0, 400 * k], [len * 0.35, 1600 * k, 'e'], [len, 500 * k, 'e']]); // prettier-ignore
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [len * 0.3, 1.3], [len, 0]]); // prettier-ignore
      p.chain(n, lp, g, p.out);
      burst(p, { t: len * 0.25, f: 1800 * k, q: 0.7, amp: 0.45, attack: 0.03, decay: 0.2 });
      return Math.max(len + 0.05, bubbleTrain(p, { t: 0.1, count: 5, span: len, lo: 350, hi: 1100, amp: 0.04 }));
    },
  },
  doorRattle: {
    bus: 'sfx',
    room: 0.4,
    build(p, o) {
      const v = 0.55 + 0.45 * o.intensity;
      const len = 0.7 * p.vary(0.15);
      // the handle: hard metallic clacks
      const hits = [];
      for (let t = 0; t < len; t += p.rand(0.06, 0.12) / (0.8 + 0.5 * o.intensity)) hits.push([t, 1.6 * v * p.rand(0.5, 1), 0.025]);
      clicks(p, hits, { f: 2900, q: 1.8 });
      for (const [t] of hits.slice(0, 8)) ping(p, { t, f: p.rand(1700, 2400), amp: 0.1 * v, decay: 0.06 });
      // the door shifting in its frame
      for (let t = 0.03; t < len; t += p.rand(0.12, 0.22)) knock(p, { t, f: p.rand(140, 200), amp: 0.16 * v, decay: 0.08 });
      return len + 0.15;
    },
  },
  doorThump: {
    bus: 'sfx',
    room: 0.45,
    build(p, o) {
      // A shoulder against solid timber. Intensity is how desperate the blow is: louder, harder, higher in pitch
      // (the panel is straining) and, past half way, the frame starts to splinter.
      const i = clamp(o.intensity);
      const v = 0.55 + 0.45 * i;
      const k = o.pitch * (1 + 0.18 * i) * p.vary(0.04);
      thud(p, { f: 62 * k, drop: 1.7, glide: 0.05, amp: 0.75 * v, attack: 0.003, decay: 0.32, drive: 1.5 + i });
      burst(p, { kind: 'brown', type: 'lowpass', f: 300 + 300 * i, amp: 2.4 * v, attack: 0.002, decay: 0.14 });
      burst(p, { kind: 'pink', f: 170 * k, q: 3.5, amp: 4.5 * v, decay: 0.24 });
      burst(p, { kind: 'pink', f: 410 * k, q: 4, amp: 1.6 * v, decay: 0.12 });
      // the frame and the latch rattling after the blow
      const rattle = [];
      for (let t = 0.03; t < 0.28 + 0.1 * i; t += p.rand(0.03, 0.06)) rattle.push([t, 0.35 * v * p.rand(0.4, 1), 0.015]);
      clicks(p, rattle, { f: 2600, q: 2 });
      if (i > 0.45) {
        const s = (i - 0.45) / 0.55;
        clicks(p, scatter(p, 0.005, 0.12 + 0.2 * s, Math.round(6 + 16 * s), 0.7 * s, 0.006, 2), { type: 'highpass', f: 1500 }); // prettier-ignore
        burst(p, { f: 1300, q: 1.2, amp: 1.2 * s, decay: 0.05 });
      }
      return 0.6;
    },
  },
  woodCrack: {
    bus: 'sfx',
    room: 0.45,
    build(p, o) {
      const v = 0.6 + 0.4 * o.intensity;
      burst(p, { f: 1800 * o.pitch, q: 0.8, amp: 5 * v, attack: 0.0008, decay: 0.035 });
      clicks(p, scatter(p, 0.01, 0.35, 26, 1.8 * v, 0.008, 2.5), { f: 2200, q: 0.9 });
      knock(p, { f: 220 * o.pitch, amp: 0.35 * v, decay: 0.12 });
      thud(p, { f: 80, drop: 1.4, amp: 0.15 * v, decay: 0.18 });
      return 0.5;
    },
  },
  doorBurst: {
    bus: 'sfx',
    room: 0.5,
    build(p, o) {
      const v = 0.75 + 0.25 * o.intensity;
      // the lock gives: a huge crack and splintering
      burst(p, { f: 1500 * o.pitch, q: 0.8, amp: 6 * v, attack: 0.0008, decay: 0.06 });
      clicks(p, scatter(p, 0, 0.4, 36, 2 * v, 0.01, 2), { f: 2000, q: 0.9 });
      thud(p, { f: 55, drop: 2, amp: 0.8 * v, decay: 0.45, drive: 2 });
      burst(p, { kind: 'brown', type: 'lowpass', f: 500, amp: 2.4 * v, decay: 0.3 });
      // the door slamming back against the wall
      thud(p, { t: 0.22, f: 70, drop: 1.6, amp: 0.85 * v, decay: 0.35, drive: 1.8 });
      knock(p, { t: 0.22, f: 150, amp: 0.8 * v, decay: 0.25 });
      // debris clattering and settling
      for (let n = 0; n < 9; n++) {
        const t = 0.35 + p.rnd() ** 1.4 * 1.3;
        knock(p, { t, f: p.rand(250, 700), amp: (0.35 * v * (1.7 - t)) / 1.7, decay: 0.06 });
      }
      clicks(p, scatter(p, 0.3, 1.2, 14, 0.3 * v, 0.01, 1.5), { f: 3000, q: 1.5 });
      return 1.9;
    },
  },
  // Knuckles on the far side of a cabin door: three quick raps, dull because the timber is between us and them.
  doorKnock: {
    bus: 'sfx',
    room: 0.5,
    build(p, o) {
      const v = 0.5 + 0.5 * o.intensity;
      const lp = p.lp(900, 0.7);
      p.chain(lp, p.out);
      let t = 0;
      for (let n = 0; n < 3; n++) {
        const k = o.pitch * p.vary(0.05);
        knock(p, { t, f: 210 * k, amp: 0.5 * v * (n === 0 ? 1 : 0.85), decay: 0.07, dest: lp });
        thud(p, { t, f: 95 * k, drop: 1.3, glide: 0.02, amp: 0.3 * v, decay: 0.09, dest: lp });
        t += p.rand(0.17, 0.21);
      }
      return t + 0.2;
    },
  },
  // One blow of a mallet driving a wooden wedge under a door, heard from inside the cabin: a hard knock on wood,
  // the floor answering, the door jumping in its frame.
  hammer: {
    bus: 'sfx',
    room: 0.5,
    build(p, o) {
      const v = 0.6 + 0.4 * o.intensity;
      const k = o.pitch * p.vary(0.04);
      const lp = p.lp(2400, 0.7);
      p.chain(lp, p.out);
      burst(p, { f: 1100 * k, q: 2.2, amp: 2.6 * v, attack: 0.0008, decay: 0.03, dest: lp });
      knock(p, { f: 320 * k, amp: 0.7 * v, decay: 0.08, dest: lp });
      thud(p, { f: 70 * k, drop: 1.8, glide: 0.04, amp: 0.6 * v, decay: 0.22, drive: 1.4, dest: lp });
      const rattle = [];
      for (let t = 0.04; t < 0.2; t += p.rand(0.03, 0.05)) rattle.push([t, 0.22 * v * p.rand(0.4, 1), 0.012]);
      clicks(p, rattle, { f: 2400, q: 2, dest: lp });
      return 0.45;
    },
  },
  // A stick of chalk dragged across a painted door: a dry, squeaking scrape in three strokes.
  chalk: {
    bus: 'sfx',
    room: 0.4,
    gain: 0.8,
    build(p, o) {
      const v = 0.5 + 0.5 * o.intensity;
      let t = 0;
      for (let n = 0; n < 3; n++) {
        const len = p.rand(0.16, 0.3);
        const src = p.noise('white', { at: t, until: t + len + 0.03 });
        const bp = p.bp(3400 * o.pitch * p.vary(0.1), 2.5);
        p.env(bp.frequency, [[t, 3000 * o.pitch], [t + len, 4200 * o.pitch * p.vary(0.1), 'e']]); // prettier-ignore
        const g = p.gain(0);
        p.env(g.gain, [[t, 0], [t + 0.02, 0.7 * v], [t + len * 0.7, 0.5 * v], [t + len, 0]]); // prettier-ignore
        p.chain(src, bp, g, p.out);
        // the chalk skipping on the grain of the paint
        clicks(p, scatter(p, t, len, 9, 0.5 * v, 0.004, 1), { type: 'highpass', f: 2600 });
        t += len + p.rand(0.07, 0.14);
      }
      return t + 0.05;
    },
  },
  // Thick glass under the weight of the sea: sharp ticks that come faster and faster, with a ringing edge.
  glassCrack: {
    bus: 'sfx',
    room: 0.35,
    build(p, o) {
      const v = 0.55 + 0.45 * o.intensity;
      const len = 1.1;
      // (scatter with front < 1 crowds the ticks toward the end: the cracks run)
      clicks(p, scatter(p, 0, len, 22, 1.5 * v, 0.004, 0.55), { type: 'highpass', f: 3800 * o.pitch, q: 0.8 });
      for (let n = 0; n < 5; n++) {
        const t = len * (0.15 + 0.85 * p.rnd() ** 0.6);
        ping(p, { t, f: p.rand(3100, 5200) * o.pitch, amp: 0.05 * v, decay: 0.09 });
      }
      burst(p, { t: 0, f: 2600, q: 1.5, amp: 1.6 * v, attack: 0.0006, decay: 0.02 });
      return len + 0.15;
    },
  },
  // The porthole gives way: the glass shatters inward and the sea comes through the hole as a solid column.
  glassBurst: {
    bus: 'sfx',
    room: 0.45,
    build(p, o) {
      const v = 0.7 + 0.3 * o.intensity;
      burst(p, { f: 4200 * o.pitch, type: 'highpass', q: 0.7, amp: 3.2 * v, attack: 0.0006, decay: 0.07 });
      clicks(p, scatter(p, 0.005, 0.5, 40, 1.8 * v, 0.006, 2.2), { type: 'highpass', f: 3200 });
      for (let n = 0; n < 7; n++) ping(p, { t: p.rnd() ** 2 * 0.45, f: p.rand(2600, 6200), amp: 0.07 * v, decay: p.rand(0.06, 0.2) });
      thud(p, { f: 58, drop: 2, amp: 0.7 * v, decay: 0.4, drive: 1.6 });
      // the water behind it
      const len = 1.6;
      const n = p.noise('white', { until: len });
      const bp = p.bp(700, 0.6);
      p.env(bp.frequency, [[0, 500], [0.2, 2200, 'e'], [len, 800, 'e']]); // prettier-ignore
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.08, 3 * v], [0.6, 2 * v], [len, 0]]); // prettier-ignore
      p.chain(n, bp, g, p.out);
      return len;
    },
  },
  // Hauling on a swollen wardrobe door: the handle taking the strain, the wood groaning, the leaf not moving.
  wardrobePull: {
    bus: 'sfx',
    room: 0.4,
    build(p, o) {
      const v = 0.55 + 0.45 * o.intensity;
      const k = o.pitch * (1 + 0.12 * o.intensity) * p.vary(0.05);
      knock(p, { f: 260 * k, amp: 0.4 * v, decay: 0.07 });
      // a short wooden groan: a narrow band of noise sliding upward
      const len = 0.28;
      const n = p.noise('pink', { until: len + 0.03 });
      const bp = p.bp(420 * k, 9);
      p.env(bp.frequency, [[0, 380 * k], [len, 620 * k, 'e']]); // prettier-ignore
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.03, 5 * v], [len * 0.7, 3.5 * v], [len, 0]]); // prettier-ignore
      p.chain(n, bp, g, p.out);
      clicks(p, scatter(p, 0.02, 0.2, 6, 0.5 * v, 0.008, 1.5), { f: 2000, q: 1.5 });
      return len + 0.1;
    },
  },
  // ...and it comes free: a wet crack, the leaf swinging and knocking against the side of the wardrobe.
  wardrobeOpen: {
    bus: 'sfx',
    room: 0.45,
    build(p, o) {
      const v = 0.6 + 0.4 * o.intensity;
      burst(p, { f: 1500 * o.pitch, q: 0.9, amp: 3.2 * v, attack: 0.0008, decay: 0.04 });
      clicks(p, scatter(p, 0.01, 0.18, 10, 0.9 * v, 0.008, 2), { f: 2100, q: 1 });
      knock(p, { f: 200 * o.pitch, amp: 0.5 * v, decay: 0.1 });
      knock(p, { t: 0.34, f: 240, amp: 0.3 * v, decay: 0.08 });
      knock(p, { t: 0.47, f: 250, amp: 0.14 * v, decay: 0.06 });
      return 0.7;
    },
  },
  waterSurge: {
    bus: 'sfx',
    room: 0.35,
    build(p, o) {
      const len = 2 * p.vary(0.08);
      const v = 0.6 + 0.4 * o.intensity;
      const n = p.noise('white', { until: len });
      const bp = p.bp(500 * o.pitch, 0.6);
      p.env(bp.frequency, [[0, 450], [0.3, 1700, 'e'], [len, 600, 'e']]); // prettier-ignore
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.15, 3.2 * v], [0.8, 2.4 * v], [len, 0]]); // prettier-ignore
      p.chain(n, bp, g, p.out);
      const r = p.noise('brown', { until: len });
      const rl = p.lp(220, 0.8);
      const rg = p.gain(0);
      p.env(rg.gain, [[0, 0], [0.2, 1.1 * v], [len, 0]]); // prettier-ignore
      p.chain(r, rl, rg, p.out);
      bubbleTrain(p, { t: 0.3, count: 16, span: len - 0.4, lo: 300, hi: 1200, amp: 0.05 * v });
      return len;
    },
  },
  gasp: {
    bus: 'sfx',
    room: 0.25,
    gain: 0.5,
    build(p, o) {
      // A sharp inhale: breath noise through two moving mouth formants, rising in brightness.
      const len = 0.42 * p.vary(0.1);
      const n = p.noise('pink', { until: len + 0.02 });
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.06, 1], [len * 0.6, 0.8], [len, 0]]); // prettier-ignore
      const k = o.pitch * p.vary(0.06);
      for (const [a, b, q, lvl] of [[600, 900, 5, 1.6], [1300, 1900, 6, 1.1], [2600, 3200, 3, 0.4]]) { // prettier-ignore
        const bp = p.bp(a * k, q);
        p.env(bp.frequency, [[0, a * k], [len, b * k, 'e']]); // prettier-ignore
        p.chain(n, bp, p.gain(lvl), g);
      }
      p.chain(g, p.hp(300), p.out);
      return len + 0.02;
    },
  },
  heartbeat: {
    bus: 'sfx',
    build(p, o) {
      const v = 0.6 + 0.4 * o.intensity;
      const f = 50 * o.pitch;
      INSTRUMENTS.pulse(p, { f, vel: 0.75 * v });
      return INSTRUMENTS.pulse(p, { t: 0.27 * p.vary(0.05), f: f * 0.88, vel: 0.5 * v });
    },
  },
  bubbles: {
    bus: 'sfx',
    room: 0.25,
    gain: 1.6,
    build(p, o) {
      const v = 0.5 + 0.5 * o.intensity;
      const span = 0.5 + 0.6 * o.intensity;
      const end = bubbleTrain(p, { count: Math.round(lerp(6, 16, o.intensity)), span, lo: 260 * o.pitch, hi: 1100 * o.pitch, amp: 0.12 * v }); // prettier-ignore
      bubbleTrain(p, { t: 0.05, count: 5, span: span * 0.8, lo: 600 * o.pitch, hi: 1800 * o.pitch, amp: 0.06 * v });
      burst(p, { kind: 'pink', type: 'lowpass', f: 400, amp: 0.12 * v, attack: 0.05, decay: span });
      return end;
    },
  },
  // ----------------------------------------------------------------------------------- chapter 3: fire, wireless
  // A cough: two or three short barks of breath through a throat formant.
  cough: {
    bus: 'sfx',
    room: 0.25,
    gain: 0.7,
    build(p, o) {
      const k = o.pitch * p.vary(0.08);
      const n = p.rnd() < 0.5 ? 3 : 2;
      let t = 0;
      for (let i = 0; i < n; i++) {
        burst(p, { t, kind: 'pink', type: 'bandpass', f: 520 * k, to: 320 * k, q: 2.2, amp: 1.1, attack: 0.008, decay: 0.11 });
        burst(p, { t, kind: 'white', type: 'bandpass', f: 1700 * k, q: 1.5, amp: 0.25, attack: 0.004, decay: 0.07 });
        t += p.rand(0.19, 0.27);
      }
      return t + 0.15;
    },
  },
  // A knuckle on wood, tapping out a rhythm: intensity below 0.5 is a tap (a dot), above it a tap and a drag (a dash).
  keyTap: {
    bus: 'sfx',
    room: 0.3,
    gain: 1.4,
    build(p, o) {
      knock(p, { f: 260 * o.pitch * p.vary(0.04), amp: 0.09, decay: 0.05 });
      if (o.intensity < 0.5) return 0.12;
      return burst(p, { t: 0.03, kind: 'pink', type: 'bandpass', f: 900, q: 1.2, amp: 0.05, attack: 0.03, decay: 0.26 });
    },
  },
  // A transmitter arcing over: a tearing electrical crack, a shower of small ones, and a buzz that dies.
  arc: {
    bus: 'sfx',
    room: 0.35,
    gain: 1.2,
    build(p, o) {
      const v = 0.6 + 0.4 * o.intensity;
      const len = 0.7 + 0.5 * o.intensity;
      click(p, { f: 4200, amp: 0.9 * v, decay: 0.02 });
      clicks(p, scatter(p, 0, len, Math.round(40 + 60 * o.intensity), 0.5 * v, 0.012, 1.6), { type: 'highpass', f: 2600, q: 0.8 });
      const osc = p.osc('sawtooth', 100 * o.pitch, { until: len });
      const g = p.gain(0);
      p.env(g.gain, [[0, 0], [0.01, 0.5 * v], [len * 0.6, 0.3 * v], [len, 0, 'e']]); // prettier-ignore
      p.lfo(47, 0.2 * v, g.gain, 'square', { until: len });
      p.chain(osc, p.hp(500, 0.7), g, p.out);
      return len;
    },
  },
};
