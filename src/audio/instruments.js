// The orchestra. Every instrument is a function (patch, note) that adds ONE note to a patch and returns the
// time, in seconds after patch.t0, at which that note has finished sounding.
//
//   note = { t?: start in seconds after patch.t0 (0), f: frequency in Hz, dur: how long the note is held in
//            seconds, vel?: 0..1 loudness / brightness, dest?: node to play into (patch.out) }
//
// They are small subtractive / additive voices in the spirit of an early-2000s console sound chip: a few
// oscillators, one filter, one envelope. Used by the music sequencer and by the musical one-shots.

import { clamp } from '../core/mathx.js';

/** Harmonic recipes for PeriodicWave oscillators (amplitude of harmonic 1, 2, 3 ...). */
export const WAVES = {
  // struck string: strong low harmonics, a dip around the hammer's strike point
  piano: [1, 0.56, 0.34, 0.22, 0.14, 0.1, 0.05, 0.035, 0.04, 0.03, 0.018, 0.012, 0.008],
  // open pipe: nearly pure, a little second and third
  flute: [1, 0.32, 0.11, 0.04, 0.015],
  // steam whistle: an organ-pipe tone with some edge
  whistle: [1, 0.52, 0.36, 0.14, 0.11, 0.05, 0.035, 0.02],
  // the voice source: a soft glottal pulse (about -12 dB per octave)
  glottal: [1, 0.5, 0.26, 0.17, 0.11, 0.08, 0.06, 0.047, 0.037, 0.03, 0.025, 0.021, 0.018, 0.015, 0.013, 0.011],
  // one piston stroke: a lopsided pulse rather than a sine
  throb: [1, 0.55, 0.3, 0.14, 0.06],
};

const top = (p, hz) => Math.min(hz, p.ctx.sampleRate * 0.42);

export const INSTRUMENTS = {
  /** Felt-hammer piano: two slightly mistuned strings, bright at the attack and mellowing as it rings. */
  piano(p, { t = 0, f, dur, vel = 0.7, dest = p.out }) {
    const ring = clamp(4.6 * (180 / f) ** 0.45, 0.6, 6); // seconds an undamped string takes to fall 60 dB
    const hold = Math.max(dur, 0.05);
    const release = 0.2;
    const amp = 0.2 * vel;
    const level = (x) => amp * (0.4 * Math.exp(-x / 0.05) + 0.6 * 10 ** ((-3 * x) / ring));
    const lp = p.lp(top(p, f * (2.5 + 9 * vel)), 0.6);
    p.env(lp.frequency, [[t, top(p, f * (2.5 + 9 * vel))], [t + 0.5, top(p, f * (1.8 + 2.6 * vel)), 'e']]); // prettier-ignore
    const g = p.gain(0);
    const points = [[t, 0], [t + 0.004, amp]]; // prettier-ignore
    if (hold > 0.14) points.push([t + 0.1, level(0.1), 'e']);
    points.push([t + hold, level(hold), 'e'], [t + hold + release, 0, 'e']);
    p.env(g.gain, points);
    const end = t + hold + release + 0.02;
    const wave = p.core.wave('piano');
    for (const cents of [-2.5, 3]) p.osc(wave, f, { at: t, until: end, detune: cents }).connect(lp);
    p.chain(lp, g, dest);
    // the hammer: a soft thump of noise under the attack
    const n = p.noise('pink', { at: t, until: t + 0.06 });
    const thump = p.lp(top(p, f * 3), 0.7);
    const tg = p.gain(0);
    p.ad(tg.gain, t, amp * 1.6, 0.002, 0.03);
    p.chain(n, thump, tg, dest);
    return end;
  },

  /**
   * String section: three detuned saws, slow bow, gentle vibrato.
   * Extra note fields: attack (0.35), release (0.6), bright (1), tremolo (0..1 bow shake).
   */
  strings(p, { t = 0, f, dur, vel = 0.6, dest = p.out, attack = 0.35, release = 0.6, bright = 1, tremolo = 0 }) {
    const amp = 0.085 * vel;
    const hold = Math.max(dur, attack);
    const end = t + hold + release;
    const lp = p.lp(top(p, (520 + 2600 * vel) * bright + f), 0.5);
    const g = p.gain(0);
    p.env(g.gain, [[t, 0], [t + attack, amp], [t + hold, amp * 0.9], [end, 0]]); // prettier-ignore
    const vib = p.osc('sine', p.rand(4.9, 5.6), { at: t, until: end });
    const depth = p.gain(0);
    p.env(depth.gain, [[t, 0], [t + Math.min(0.7, hold), 7]]); // prettier-ignore
    vib.connect(depth);
    for (const cents of [-9, 0, 8]) {
      const o = p.osc('sawtooth', f, { at: t, until: end + 0.02, detune: cents + p.rand(-2, 2) });
      depth.connect(o.detune);
      o.connect(lp);
    }
    let tail = p.chain(lp, g);
    if (tremolo > 0) {
      const shake = p.gain(1 - tremolo * 0.4);
      p.lfo(p.rand(9.5, 12.5), tremolo * 0.4, shake.gain);
      tail = p.chain(tail, shake);
    }
    tail.connect(dest);
    return end + 0.02;
  },

  /** Solo violin: saws through a body resonance, vibrato arriving once the note has settled. */
  violin(p, { t = 0, f, dur, vel = 0.7, dest = p.out }) {
    const attack = 0.07;
    const release = 0.14;
    const hold = Math.max(dur, attack + 0.02);
    const end = t + hold + release;
    const amp = 0.1 * vel;
    const body = p.filter('peaking', 540, 1.2, 4);
    const lp = p.lp(top(p, 1500 + f * 2.4), 0.7);
    const g = p.gain(0);
    p.env(g.gain, [[t, 0], [t + attack, amp], [t + hold, amp * 0.75], [end, 0]]); // prettier-ignore
    const a = p.osc('sawtooth', f, { at: t, until: end + 0.02 });
    const b = p.osc('sawtooth', f, { at: t, until: end + 0.02, detune: 6 });
    const bg = p.gain(0.45);
    a.connect(body);
    p.chain(b, bg, body);
    p.chain(body, lp, g, dest);
    if (hold > 0.3) {
      const vib = p.osc('sine', p.rand(5.3, 5.9), { at: t, until: end });
      const depth = p.gain(0);
      p.env(depth.gain, [[t, 0], [t + 0.16, 0], [t + Math.min(hold, 0.5), 17]]); // prettier-ignore
      vib.connect(depth);
      depth.connect(a.detune);
      depth.connect(b.detune);
    }
    return end + 0.02;
  },

  /** Flute: an almost pure pipe tone with breath in it. */
  flute(p, { t = 0, f, dur, vel = 0.6, dest = p.out }) {
    const attack = 0.045;
    const release = 0.1;
    const hold = Math.max(dur, attack + 0.02);
    const end = t + hold + release;
    const amp = 0.13 * vel;
    const g = p.gain(0);
    p.env(g.gain, [[t, 0], [t + attack, amp], [t + hold, amp * 0.85], [end, 0]]); // prettier-ignore
    const o = p.osc(p.core.wave('flute'), f, { at: t, until: end + 0.02 });
    p.lfo(5, f * 0.004, o.frequency);
    o.connect(g);
    const n = p.noise('pink', { at: t, until: end + 0.02 });
    const air = p.bp(top(p, f * 2), 2.5);
    const ag = p.gain(0);
    p.env(ag.gain, [[t, 0], [t + 0.02, 2.2], [t + 0.09, 0.7]]); // prettier-ignore
    p.chain(n, air, ag, g);
    g.connect(dest);
    return end + 0.02;
  },

  /** Plucked double bass. */
  bass(p, { t = 0, f, vel = 0.7, dest = p.out }) {
    const ring = clamp(0.95 * (80 / f) ** 0.3, 0.4, 1.2);
    const amp = 0.42 * vel;
    const lp = p.lp(f * 6, 0.8);
    p.env(lp.frequency, [[t, f * 7], [t + 0.14, f * 2.2, 'e']]); // prettier-ignore
    const g = p.gain(0);
    p.ad(g.gain, t, amp, 0.006, ring);
    const end = t + ring + 0.03;
    p.osc('triangle', f, { at: t, until: end }).connect(lp);
    const sub = p.osc('sine', f, { at: t, until: end });
    const sg = p.gain(0.5);
    p.chain(sub, sg, lp);
    p.chain(lp, g, dest);
    return end;
  },

  /** A short bowed note (spiccato): the ticking ostinato of the low strings. */
  spicc(p, { t = 0, f, vel = 0.6, dest = p.out }) {
    const amp = 0.13 * vel;
    const lp = p.lp(top(p, 1300 + f * 3 * vel), 0.7);
    const g = p.gain(0);
    p.ad(g.gain, t, amp, 0.012, 0.17);
    const end = t + 0.2;
    for (const cents of [-6, 7]) p.osc('sawtooth', f, { at: t, until: end, detune: cents }).connect(lp);
    p.chain(lp, g, dest);
    return end;
  },

  /** Low brass: saws behind a filter that opens with the breath. */
  brass(p, { t = 0, f, dur, vel = 0.7, dest = p.out }) {
    const attack = 0.06;
    const release = 0.22;
    const hold = Math.max(dur, attack + 0.02);
    const end = t + hold + release;
    const amp = 0.11 * vel;
    const lp = p.lp(f * 1.2, 1.1);
    p.env(lp.frequency, [[t, f * 1.2], [t + attack + 0.03, top(p, f * (2.5 + 5 * vel)), 'e'], [t + hold, top(p, f * (2 + 2.5 * vel)), 'e'], [end, f * 1.2, 'e']]); // prettier-ignore
    const g = p.gain(0);
    p.env(g.gain, [[t, 0], [t + attack, amp], [t + hold, amp * 0.8], [end, 0]]); // prettier-ignore
    for (const cents of [-6, 6]) p.osc('sawtooth', f, { at: t, until: end + 0.02, detune: cents }).connect(lp);
    p.chain(lp, g, dest);
    return end + 0.02;
  },

  /** Kettle drum / bass drum: a pitched thud. `f` is the note the skin settles on. */
  drum(p, { t = 0, f = 55, vel = 0.8, dest = p.out }) {
    const ring = 0.45 + 0.35 * vel;
    const amp = 0.5 * vel;
    const o = p.osc('sine', f, { at: t, until: t + ring + 0.05 });
    p.env(o.frequency, [[t, f * 1.7], [t + 0.035, f, 'e']]); // prettier-ignore
    const g = p.gain(0);
    p.ad(g.gain, t, amp, 0.003, ring);
    const fifth = p.osc('sine', f * 1.5, { at: t, until: t + 0.25 });
    const fg = p.gain(0);
    p.ad(fg.gain, t, amp * 0.3, 0.003, 0.18);
    const drive = p.shaper(1.6);
    p.chain(o, g, drive, dest);
    p.chain(fifth, fg, drive);
    const n = p.noise('brown', { at: t, until: t + 0.08 });
    const stick = p.lp(520, 0.7);
    const ng = p.gain(0);
    p.ad(ng.gain, t, amp * 2.4, 0.002, 0.045);
    p.chain(n, stick, ng, dest);
    return t + ring + 0.06;
  },

  /** A soft, felt thump - one half of a heartbeat. */
  pulse(p, { t = 0, f = 48, vel = 0.7, dest = p.out }) {
    const amp = 0.55 * vel;
    const o = p.osc('sine', f, { at: t, until: t + 0.3 });
    p.env(o.frequency, [[t, f * 1.35], [t + 0.05, f, 'e']]); // prettier-ignore
    const g = p.gain(0);
    p.ad(g.gain, t, amp, 0.012, 0.22);
    p.chain(o, g, p.shaper(1.5), dest);
    return t + 0.3;
  },

  /** Clock tick: a tiny woody click with a hint of pitch. */
  tick(p, { t = 0, f = 1900, vel = 0.6, dest = p.out }) {
    const amp = 0.3 * vel;
    const n = p.noise('white', { at: t, until: t + 0.05 });
    const bp = p.bp(3200, 3);
    const g = p.gain(0);
    p.ad(g.gain, t, amp * 2, 0.0008, 0.016);
    p.chain(n, bp, g, dest);
    const o = p.osc('sine', f, { at: t, until: t + 0.06 });
    const og = p.gain(0);
    p.ad(og.gain, t, amp * 0.5, 0.001, 0.035);
    p.chain(o, og, dest);
    return t + 0.07;
  },

  /** Celesta / small bell: a warm fundamental with two quick inharmonic partials for the strike. */
  chime(p, { t = 0, f, dur = 0, vel = 0.6, dest = p.out }) {
    const ring = Math.max(dur, clamp(1.15 * (880 / f) ** 0.35, 0.5, 1.8));
    const amp = 0.3 * vel;
    for (const [ratio, level, life] of [[1, 1, 1], [2, 0.16, 0.6], [2.76, 0.2, 0.22], [5.4, 0.07, 0.09]]) { // prettier-ignore
      if (f * ratio > p.ctx.sampleRate * 0.45) continue;
      const o = p.osc('sine', f * ratio, { at: t, until: t + ring * life + 0.03 });
      const g = p.gain(0);
      p.ad(g.gain, t, amp * level, 0.002, ring * life);
      p.chain(o, g, dest);
    }
    return t + ring + 0.03;
  },

  /** Harp: a plucked string, bright for an instant, then round. */
  harp(p, { t = 0, f, vel = 0.6, dest = p.out }) {
    const ring = clamp(1.6 * (330 / f) ** 0.4, 0.7, 2.6);
    const amp = 0.3 * vel;
    const lp = p.lp(top(p, f * 7), 0.7);
    p.env(lp.frequency, [[t, top(p, f * 8)], [t + 0.2, top(p, f * 2.4), 'e']]); // prettier-ignore
    const g = p.gain(0);
    p.ad(g.gain, t, amp, 0.004, ring);
    const end = t + ring + 0.03;
    p.osc('triangle', f, { at: t, until: end }).connect(lp);
    const second = p.osc('sine', f * 2, { at: t, until: end });
    const sg = p.gain(0.3);
    p.chain(second, sg, lp);
    p.chain(lp, g, dest);
    return end;
  },
};
