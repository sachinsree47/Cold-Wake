// Continuous layers. Each entry of LOOP_DEFS is build(p, o) -> controls, where p is an endless Patch (its `out`
// is faded by the engine) and o = { amount } for the layers that have a variable character. The returned object
// may have amount(value, now, fade) - so far only waterRush, whose character goes from a trickle to a roar.
//
// Slow movement (swells, gusts, voices, footfalls) is read from small looping control tables (dsp.js) played
// back far below audio rate, so every loop evolves by itself without per-frame work. Table lengths differ between
// layers so the combined pattern does not audibly repeat.

import { blips, footfalls, speech, swells, wander } from './dsp.js';
import { Fader } from './graph.js';

/** Control-table frame rate. */
const RATE = 50;
const frames = (seconds) => Math.round(seconds * RATE);

/** Pink or brown noise through a filter whose cutoff and level follow tables; used by the sea and the wind. */
function movingNoise(p, { kind, type, q, base, sweep, level, table, dest = p.out, pan = 0 }) {
  const n = p.noise(kind);
  const f = p.filter(type, base, q);
  const g = p.gain(0);
  p.chain(n, f, g, p.pan(pan), dest);
  const ctl = p.control(table.key, table.build, RATE);
  ctl.to(0, g.gain, level);
  ctl.to(0, f.frequency, sweep);
  return { filter: f, gain: g };
}

/** One synthetic talker (glottal pulse through two moving formants), driven by a speech() table. */
function talker(p, { seed, pitch, span, formantScale = 1, rising = false, syllable, phrase, pause, level, dest }) {
  const key = `speech:${seed}:${rising}:${formantScale}`;
  const ctl = p.control(key, () => speech(frames(23 + (seed % 7)), RATE, { seed, syllable, phrase, pause, pitchSpan: span, rising, formantScale }), RATE); // prettier-ignore
  const src = p.osc(p.core.wave('glottal'), pitch);
  src.detune.value = 0;
  ctl.to(0, src.detune);
  const amp = p.gain(0);
  ctl.to(3, amp.gain, level);
  for (const [index, q, lvl] of [[1, 6, 1], [2, 9, 0.6]]) { // prettier-ignore
    const bp = p.bp(500, q);
    bp.frequency.value = 0;
    ctl.to(index, bp.frequency);
    p.chain(src, bp, p.gain(lvl), amp);
  }
  amp.connect(dest);
}

export const LOOP_DEFS = {
  ocean(p) {
    // Two decorrelated sheets of surf (left / right) breaking at irregular intervals over a deep swell.
    for (const [i, pan] of [[0, -0.5], [1, 0.5]]) { // prettier-ignore
      const seed = 31 + i * 17;
      movingNoise(p, {
        kind: 'pink',
        type: 'lowpass',
        q: 0.6,
        base: 260,
        sweep: 1500,
        level: 0.95,
        pan,
        table: { key: `swell:${seed}`, build: () => [swells(frames(47 + i * 6), RATE, { seed, gap: [3.5, 7.5], rise: [1, 2.2], fall: [1.2, 2.6], floor: 0.12 })] }, // prettier-ignore
      });
    }
    // the hiss of foam, trailing behind the crests
    movingNoise(p, {
      kind: 'white',
      type: 'highpass',
      q: 0.5,
      base: 2500,
      sweep: 0,
      level: 0.16,
      table: { key: 'foam', build: () => [swells(frames(53), RATE, { seed: 77, gap: [3.5, 7], rise: [1.6, 2.5], fall: [2, 3.5], floor: 0.1 })] }, // prettier-ignore
    });
    const deep = p.noise('brown');
    p.chain(deep, p.lp(140, 0.7), p.gain(0.3), p.out);
    return {};
  },

  wind(p) {
    movingNoise(p, {
      kind: 'pink',
      type: 'bandpass',
      q: 1.4,
      base: 380,
      sweep: 700,
      level: 1.6,
      pan: -0.2,
      table: { key: 'gust', build: () => [swells(frames(41), RATE, { seed: 5, gap: [2.5, 6], rise: [0.8, 2], fall: [1, 2.5], floor: 0.3 })] }, // prettier-ignore
    });
    // a thin whistle in the rigging that rises with the gusts
    movingNoise(p, {
      kind: 'white',
      type: 'bandpass',
      q: 14,
      base: 900,
      sweep: 700,
      level: 0.9,
      pan: 0.35,
      table: { key: 'rigging', build: () => [wander(frames(37), 9, 13, 0, 1)] },
    });
    return {};
  },

  engine(p) {
    // Reciprocating engines heard through the hull: a low firing note, its throb, a deep rumble, valve ticks.
    const lp = p.lp(380, 0.7);
    lp.connect(p.out);
    const throb = p.gain(0.55);
    p.lfo(1.55, 0.4, throb.gain, 'sine');
    const firing = p.lp(320, 1.5);
    p.chain(firing, p.gain(0.55), throb, lp);
    p.chain(p.osc('sawtooth', 46), firing);
    p.chain(p.osc('sawtooth', 69, { detune: 7 }), p.gain(0.35), firing);
    p.chain(p.osc('sine', 46), p.gain(0.1), throb);
    const rum = p.noise('brown');
    p.chain(rum, p.lp(140, 0.8), p.gain(0.3), throb);
    const tick = p.noise('white');
    const tg = p.gain(0.05);
    p.lfo(6.2, 0.05, tg.gain, 'square');
    p.chain(tick, p.bp(1300, 3), tg, lp);
    return {};
  },

  crowd(p) {
    // Relaxed conversation on deck: several talkers with slow, falling phrases, a babble bed and the odd glass.
    const bus = p.gain(1);
    p.chain(bus, p.lp(2600, 0.6), p.out);
    const voices = [[101, 118, 0.85], [211, 205, 1.15], [307, 132, 0.9], [401, 228, 1.2], [503, 104, 0.8], [601, 182, 1.1]]; // prettier-ignore
    for (const [seed, pitch, fs] of voices) {
      const place = p.pan((seed % 5) / 2.5 - 0.8);
      place.connect(bus);
      talker(p, { seed, pitch, span: 260, formantScale: fs, syllable: [0.12, 0.26], phrase: [3, 9], pause: [0.8, 3], level: 0.5, dest: place }); // prettier-ignore
    }
    const babble = p.noise('pink');
    const bp = p.bp(700, 1.2);
    p.chain(babble, bp, p.gain(0.5), bus);
    const glass = p.control('glass', () => blips(frames(29), RATE * 4, { seed: 9, perSecond: [0.15, 0.4], freq: [2600, 4200], length: [0.08, 0.16], rise: [1, 1.01] }), RATE * 4); // prettier-ignore
    const clink = p.osc('sine', 0);
    clink.frequency.value = 0;
    glass.to(0, clink.frequency);
    const cg = p.gain(0);
    glass.to(1, cg.gain, 0.05);
    p.chain(clink, cg, bus);
    return {};
  },

  panic(p) {
    // Distant shouting and running heard through decks: raised voices, footfalls and a churning commotion.
    const bus = p.gain(1);
    p.chain(bus, p.lp(1800, 0.7), p.out);
    const voices = [[1103, 190, 1.1], [1207, 260, 1.25], [1301, 150, 1], [1409, 310, 1.3], [1511, 220, 1.15]]; // prettier-ignore
    for (const [seed, pitch, fs] of voices) {
      talker(p, { seed, pitch, span: 520, formantScale: fs, rising: seed % 2 === 0, syllable: [0.14, 0.35], phrase: [1, 4], pause: [0.6, 2.4], level: 0.7, dest: bus }); // prettier-ignore
    }
    const feet = p.control('feet', () => [footfalls(frames(31), RATE * 4, { seed: 3, burst: [1.5, 4], gap: [0.5, 2.5], pace: [3.5, 5.5] })], RATE * 4); // prettier-ignore
    const thump = p.noise('brown');
    const tg = p.gain(0);
    feet.to(0, tg.gain, 2.2);
    p.chain(thump, p.lp(260, 1), tg, bus);
    movingNoise(p, {
      kind: 'pink',
      type: 'bandpass',
      q: 1,
      base: 380,
      sweep: 500,
      level: 0.7,
      dest: bus,
      table: { key: 'commotion', build: () => [swells(frames(43), RATE, { seed: 21, gap: [1.5, 4], rise: [0.4, 1], fall: [0.8, 2], floor: 0.35 })] }, // prettier-ignore
    });
    return {};
  },

  alarm(p) {
    // An electric alarm bell: a gong struck about 17 times a second by its hammer, ringing in long bursts.
    const strike = p.gain(0.5);
    p.lfo(17, -0.45, strike.gain, 'sawtooth');
    const cadence = p.gain(0);
    const table = p.control('alarmCadence', () => {
      const out = new Float32Array(frames(3.5));
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        out[i] = Math.min(1, t / 0.04) * Math.min(1, Math.max(0, (2.6 - t) / 0.12));
      }
      return [out];
    }, RATE);
    table.to(0, cadence.gain);
    for (const [f, a] of [[1180, 0.22], [2730, 0.12], [3310, 0.08], [4760, 0.04], [590, 0.06]]) p.chain(p.osc('sine', f), p.gain(a), strike); // prettier-ignore
    p.chain(strike, cadence, p.out);
    return {};
  },

  waterRush(p, o) {
    // Water pouring and churning in a closed space. `amount` 0..1 goes from a trickle to a roar: the thin pour
    // fills out into a broad churn, the low roar arrives, and the bubbling thickens.
    const pour = p.gain(0);
    const pourF = p.bp(2400, 0.9);
    p.chain(p.noise('white'), pourF, pour, p.out);
    p.lfo(7.3, 0.08, pour.gain);
    const churn = p.gain(0);
    const churnF = p.lp(400, 0.9);
    p.chain(p.noise('pink'), churnF, churn, p.out);
    const churnMove = p.control('churn', () => [wander(frames(19), 23, 41, 0, 1)], RATE);
    churnMove.to(0, churnF.frequency, 500);
    const roar = p.gain(0);
    p.chain(p.noise('brown'), p.lp(180, 0.8), roar, p.out);
    const bub = p.control('rushBubbles', () => blips(frames(17), RATE * 8, { seed: 61, perSecond: [6, 14], freq: [300, 1300], length: [0.02, 0.06] }), RATE * 8); // prettier-ignore
    const bo = p.osc('sine', 0);
    bo.frequency.value = 0;
    bub.to(0, bo.frequency);
    const bg = p.gain(0);
    const bl = p.gain(0);
    bub.to(1, bg.gain);
    p.chain(bo, bg, bl, p.out);
    const faders = {
      pour: new Fader(pour.gain, 0),
      pourF: new Fader(pourF.frequency, 2400, { exp: true }),
      churn: new Fader(churn.gain, 0),
      churnF: new Fader(churnF.frequency, 400, { exp: true }),
      roar: new Fader(roar.gain, 0),
      bubbles: new Fader(bl.gain, 0),
    };
    const amount = (a, now, fade = 0.5) => {
      faders.pour.to(0.35 + 0.9 * a, now, fade);
      faders.pourF.to(2600 - 1200 * a, now, fade);
      faders.churn.to(0.2 + 2.2 * a ** 1.2, now, fade);
      faders.churnF.to(300 + 1100 * a, now, fade);
      faders.roar.to(3.2 * a ** 1.6, now, fade);
      faders.bubbles.to(0.04 + 0.1 * a, now, fade);
    };
    amount(o.amount ?? 0.7, p.t0, 0);
    return { amount };
  },

  drips(p) {
    // Water dripping in a small room: two lanes of drops with different rhythm and pitch.
    for (const [seed, rate, lo, hi, lvl] of [[71, [0.5, 1.4], 800, 1700, 0.45], [83, [0.25, 0.8], 1300, 2600, 0.3]]) { // prettier-ignore
      const ctl = p.control(`drip:${seed}`, () => blips(frames(13 + seed % 5), RATE * 10, { seed, perSecond: rate, freq: [lo, hi], length: [0.03, 0.06], rise: [1.5, 2.2], burst: 0.15 }), RATE * 10); // prettier-ignore
      const o = p.osc('sine', 0);
      o.frequency.value = 0;
      ctl.to(0, o.frequency);
      const g = p.gain(0);
      ctl.to(1, g.gain, lvl);
      p.chain(o, g, p.pan(seed % 2 ? -0.4 : 0.4), p.out);
    }
    return {};
  },
  fire(p) {
    // A room on fire heard from the passage outside it: a low roar that breathes, a rushing hiss, wood crackling.
    movingNoise(p, { kind: 'brown', type: 'lowpass', q: 0.7, base: 220, sweep: 260, level: 1.6, table: { key: 'fireRoar', build: () => [wander(frames(23), 7, 19, 0.45, 1)] } }); // prettier-ignore
    movingNoise(p, { kind: 'pink', type: 'bandpass', q: 0.9, base: 700, sweep: 500, level: 0.5, pan: 0.3, table: { key: 'fireHiss', build: () => [wander(frames(17), 11, 29, 0.3, 1)] } }); // prettier-ignore
    const crackle = p.control('fireCrackle', () => blips(frames(19), RATE * 10, { seed: 47, perSecond: [5, 16], freq: [1800, 5200], length: [0.004, 0.02], burst: 0.3 }), RATE * 10); // prettier-ignore
    const cg = p.gain(0);
    crackle.to(1, cg.gain, 0.5);
    p.chain(p.noise('white'), p.hp(1500, 0.7), cg, p.out);
    return {};
  },

  hose(p) {
    // A fire hose running: the hiss of the jet and the drumming of the water where it lands.
    p.chain(p.noise('white'), p.bp(3200, 0.8), p.gain(0.5), p.out);
    movingNoise(p, { kind: 'pink', type: 'lowpass', q: 0.8, base: 500, sweep: 600, level: 1.1, table: { key: 'hoseDrum', build: () => [wander(frames(13), 5, 8, 0.6, 1)] } }); // prettier-ignore
    return {};
  },

  // ---------------------------------------------------------------------------------- the places of the ship
  hull(p) {
    // Steel under strain: a low band of noise that heaves in slow swells, a moaning plate whose resonance wanders,
    // and the sub-rumble of the hull working.
    movingNoise(p, { kind: 'brown', type: 'bandpass', q: 4, base: 70, sweep: 90, level: 1.5, table: { key: 'hullSwell', build: () => [swells(frames(59), RATE, { seed: 141, gap: [4, 9], rise: [1.5, 3], fall: [2, 4], floor: 0.15 })] } }); // prettier-ignore
    const moan = p.osc('sawtooth', 52);
    p.lfo(0.07, 5, moan.frequency);
    const mbp = p.bp(240, 9);
    p.control('hullMoan', () => [wander(frames(43), 9, 151, 0, 1)], RATE).to(0, mbp.frequency, 260);
    const mg = p.gain(0);
    p.control('hullMoanLevel', () => [swells(frames(67), RATE, { seed: 157, gap: [6, 14], rise: [2, 4], fall: [2, 5], floor: 0 })], RATE).to(0, mg.gain, 0.1); // prettier-ignore
    p.chain(moan, mbp, mg, p.out);
    p.chain(p.noise('brown'), p.lp(90, 0.7), p.gain(0.35), p.out);
    return {};
  },

  lap(p) {
    // Water lapping against wood in a close space: two sloshes on their own rhythms and the hollow knock of a
    // floating panel against the frame.
    for (const [seed, pan, len] of [[171, -0.3, 29], [173, 0.3, 31]]) { // prettier-ignore
      movingNoise(p, { kind: 'pink', type: 'bandpass', q: 1.5, base: 380, sweep: 750, level: 1.1, pan, table: { key: `lap:${seed}`, build: () => [swells(frames(len), RATE, { seed, gap: [0.9, 2.3], rise: [0.15, 0.35], fall: [0.25, 0.6], floor: 0.04 })] } }); // prettier-ignore
    }
    const knock = p.control('lapKnock', () => blips(frames(23), RATE * 10, { seed: 179, perSecond: [0.35, 1.1], freq: [140, 290], length: [0.05, 0.1], rise: [0.9, 1.02] }), RATE * 10); // prettier-ignore
    const o = p.osc('triangle', 0);
    o.frequency.value = 0;
    knock.to(0, o.frequency);
    const g = p.gain(0);
    knock.to(1, g.gain, 0.7);
    p.chain(o, p.lp(700, 0.7), g, p.out);
    return {};
  },

  falls(p) {
    // A waterfall indoors: a broad roar in two decorrelated sheets, the spray hissing over it, the thunder under it.
    for (const [seed, pan] of [[181, -0.55], [183, 0.55]]) { // prettier-ignore
      movingNoise(p, { kind: 'pink', type: 'lowpass', q: 0.6, base: 900, sweep: 700, level: 0.9, pan, table: { key: `falls:${seed}`, build: () => [wander(frames(17 + (seed % 5)), 11, seed, 0, 1)] } }); // prettier-ignore
    }
    p.chain(p.noise('white'), p.bp(3600, 0.6), p.gain(0.55), p.out);
    movingNoise(p, { kind: 'brown', type: 'lowpass', q: 0.8, base: 140, sweep: 60, level: 1.4, table: { key: 'fallsThunder', build: () => [wander(frames(23), 7, 187, 0.55, 1)] } }); // prettier-ignore
    return {};
  },

  valve(p) {
    // A transmitter's valves warm and humming: mains hum and its harmonics, a transformer's buzz, valve hiss.
    const hum = p.gain(1);
    p.lfo(0.31, 0.12, hum.gain);
    for (const [f, a] of [[50, 0.14], [100, 0.2], [150, 0.07], [200, 0.035], [300, 0.015]]) p.chain(p.osc('sine', f), p.gain(a), hum); // prettier-ignore
    p.chain(hum, p.out);
    p.chain(p.osc('sawtooth', 100), p.bp(1250, 2.2), p.gain(0.025), p.out);
    p.chain(p.noise('white'), p.hp(5000, 0.7), p.gain(0.02), p.out);
    return {};
  },

  crackle(p) {
    // Electricity loose in a wet room: sparse spits and crackles, now and then a longer zap.
    const fine = p.control('crackleFine', () => blips(frames(19), RATE * 20, { seed: 191, perSecond: [1.5, 6], freq: [1, 2], length: [0.003, 0.012], burst: 0.45 }), RATE * 20); // prettier-ignore
    const fg = p.gain(0);
    fine.to(1, fg.gain, 0.9);
    p.chain(p.noise('white'), p.hp(2500, 0.7), fg, p.out);
    const zap = p.control('crackleZap', () => blips(frames(37), RATE * 20, { seed: 193, perSecond: [0.08, 0.3], freq: [1, 2], length: [0.03, 0.09] }), RATE * 20); // prettier-ignore
    const zg = p.gain(0);
    zap.to(1, zg.gain, 0.7);
    p.chain(p.noise('white'), p.bp(1700, 1.2), zg, p.out);
    return {};
  },

  rigging(p) {
    // Wind in the rigging: two thin whistles, ropes creaking on their blocks, a halyard slapping a mast.
    for (const [f, seed, pan] of [[1250, 197, -0.4], [1750, 199, 0.45]]) { // prettier-ignore
      movingNoise(p, { kind: 'white', type: 'bandpass', q: 18, base: f, sweep: f * 0.5, level: 0.7, pan, table: { key: `rig:${seed}`, build: () => [wander(frames(29), 8, seed, 0, 1)] } }); // prettier-ignore
    }
    const creak = p.control('ropeCreak', () => blips(frames(31), RATE * 10, { seed: 211, perSecond: [0.2, 0.6], freq: [80, 140], length: [0.15, 0.4], rise: [0.8, 1.25] }), RATE * 10); // prettier-ignore
    const saw = p.osc('sawtooth', 0);
    saw.frequency.value = 0;
    creak.to(0, saw.frequency);
    const cg = p.gain(0);
    creak.to(1, cg.gain, 0.5);
    p.chain(saw, p.bp(900, 3), cg, p.out);
    const slap = p.control('halyard', () => blips(frames(17), RATE * 20, { seed: 223, perSecond: [0.3, 1], freq: [1, 2], length: [0.01, 0.02], burst: 0.4 }), RATE * 20); // prettier-ignore
    const sg = p.gain(0);
    slap.to(1, sg.gain, 0.9);
    p.chain(p.noise('pink'), p.bp(1900, 1.5), sg, p.out);
    return {};
  },

  shaft(p) {
    // A lift well: the hollow draught up the shaft, its tube resonances, and the far clank of loose metal.
    movingNoise(p, { kind: 'pink', type: 'bandpass', q: 3, base: 150, sweep: 120, level: 1.6, table: { key: 'shaftDraught', build: () => [swells(frames(41), RATE, { seed: 227, gap: [3, 7], rise: [1, 2.5], fall: [1.5, 3], floor: 0.3 })] } }); // prettier-ignore
    for (const [f, q, a] of [[95, 14, 0.6], [190, 16, 0.35]]) p.chain(p.noise('brown'), p.bp(f, q), p.gain(a), p.out); // prettier-ignore
    const clank = p.control('shaftClank', () => blips(frames(29), RATE * 10, { seed: 229, perSecond: [0.1, 0.3], freq: [420, 1100], length: [0.03, 0.07], rise: [0.97, 1.0] }), RATE * 10); // prettier-ignore
    const o = p.osc('sine', 0);
    o.frequency.value = 0;
    clank.to(0, o.frequency);
    const g = p.gain(0);
    clank.to(1, g.gain, 0.3);
    p.chain(o, g, p.out);
    return {};
  },

  spark(p) {
    // The note of a spark transmitter while its key is down: a rasping buzz (the level opens and shuts it with
    // setLoopVolume, mark by mark).
    const buzz = p.gain(0.5);
    p.lfo(120, 0.3, buzz.gain, 'square');
    p.chain(p.osc('sawtooth', 520), p.bp(1100, 1.4), buzz, p.out);
    p.chain(p.osc('square', 260), p.lp(900, 0.8), p.gain(0.12), p.out);
    p.chain(p.noise('white'), p.hp(4000, 0.7), p.gain(0.06), p.out);
    return {};
  },
};
