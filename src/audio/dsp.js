// Pure-JS signal data for the audio engine: noise, reverb impulse responses, shaper curves and slow control curves.
// Nothing in this file touches Web Audio, so it imports (and is unit-tested) under Node.

import { mulberry32, clamp } from '../core/mathx.js';

export const midiToFreq = (m) => 440 * 2 ** ((m - 69) / 12);

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'A4' -> 69, 'C#3' -> 49, 'Bb2' -> 46. Throws on malformed names (compositions are validated by the smoke test). */
export function noteToMidi(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note name "${name}"`);
  return NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

// ------------------------------------------------------------------------------------------------ noise

/** RMS every noise colour is normalised to, so recipes can reason about levels without caring which colour they use. */
export const NOISE_RMS = 0.25;

/**
 * A loopable block of noise.
 * @param {'white'|'pink'|'brown'} kind
 * @param {number} length      samples
 * @param {number} sampleRate  brown noise needs it to place its low corner (about 20 Hz)
 */
export function makeNoise(kind, length, sampleRate = 48000, seed = 1) {
  const rnd = mulberry32(seed);
  const fade = Math.min(4096, length >> 2);
  const warm = 4096; // let the filter states settle before recording
  const total = length + fade;
  const raw = new Float32Array(total);

  if (kind === 'white') {
    for (let i = 0; i < total; i++) raw[i] = rnd() * 2 - 1;
  } else if (kind === 'pink') {
    // Paul Kellet's filter bank: -3 dB / octave within half a dB over the audible range.
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; // prettier-ignore
    for (let i = -warm; i < total; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      if (i >= 0) raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    }
  } else {
    // Brown: leaky integrator, -6 dB / octave above a 20 Hz corner (a pure integrator would wander off to DC).
    const pole = Math.exp((-2 * Math.PI * 20) / sampleRate);
    let acc = 0;
    for (let i = -warm; i < total; i++) {
      acc = acc * pole + (rnd() * 2 - 1);
      if (i >= 0) raw[i] = acc;
    }
  }

  // Cross-fade the extra tail into the head: the sample after the last one is then the first one, with no click.
  const out = new Float32Array(length);
  out.set(raw.subarray(0, length));
  for (let i = 0; i < fade; i++) {
    const x = i / fade;
    out[i] = raw[i] * Math.sqrt(x) + raw[length + i] * Math.sqrt(1 - x);
  }

  let mean = 0;
  for (let i = 0; i < length; i++) mean += out[i];
  mean /= length;
  let sq = 0;
  for (let i = 0; i < length; i++) {
    out[i] -= mean;
    sq += out[i] * out[i];
  }
  const k = NOISE_RMS / Math.sqrt(sq / length || 1);
  for (let i = 0; i < length; i++) out[i] *= k;
  return out;
}

// ------------------------------------------------------------------------------------- impulse responses

/**
 * Reverb recipes. rt60 = time for the tail to fall 60 dB; `bright` -> `dark` is the low-pass corner of the tail
 * at its start and end (high frequencies die first); `build` is how long the diffuse field takes to arrive;
 * `early` are discrete reflections as [milliseconds, gain]; `modes` are faint room resonances [Hz, gain].
 */
export const REVERBS = {
  // The cabin: small, wood-panelled, carpeted. Short, dense, boxy.
  room: {
    length: 0.6,
    rt60: 0.42,
    predelay: 0.002,
    build: 0.004,
    bright: 5200,
    dark: 900,
    early: [[2.1, 0.55], [3.7, -0.5], [5.9, 0.42], [8.3, -0.36], [11.2, 0.3], [14.9, -0.24], [19.3, 0.2], [24.1, -0.15]], // prettier-ignore
    modes: [[142, 0.05], [213, 0.04], [297, 0.03]], // prettier-ignore
  },
  // The open sea at night: no walls, so this is drama rather than physics - a slow, dark, very wide bloom.
  wide: {
    length: 3.2,
    rt60: 2.9,
    predelay: 0.028,
    build: 0.09,
    bright: 4200,
    dark: 600,
    early: [[41, 0.22], [67, -0.18], [103, 0.15], [149, -0.11], [221, 0.09], [307, -0.06]], // prettier-ignore
    modes: [],
  },
  // A big hard interior: the grand staircase, the lift lobby, the steel well of the shaft. Marble, glass and plating:
  // early reflections from walls metres away, a long bright-then-dark tail and a couple of low hall modes.
  hall: {
    length: 3.4,
    rt60: 2.7,
    predelay: 0.018,
    build: 0.04,
    bright: 5200,
    dark: 700,
    early: [[19, 0.38], [31, -0.3], [47, 0.27], [64, -0.22], [88, 0.17], [117, -0.13], [151, 0.1], [196, -0.07]], // prettier-ignore
    modes: [[71, 0.025], [97, 0.02], [131, 0.015]], // prettier-ignore
  },
};

/**
 * Generate a stereo impulse response.
 * @returns {[Float32Array, Float32Array]} left and right channels (decorrelated, which is what makes it wide)
 */
export function makeImpulseResponse(kind, sampleRate, seed = 7) {
  const cfg = REVERBS[kind];
  if (!cfg) throw new Error(`unknown reverb "${kind}"`);
  const n = Math.ceil(cfg.length * sampleRate);
  const channels = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c++) {
    const rnd = mulberry32(seed + c * 7919);
    const data = channels[c];
    const start = Math.floor(cfg.predelay * sampleRate);
    let lp = 0;
    for (let i = start; i < n; i++) {
      const t = (i - start) / sampleRate;
      const env = Math.exp((-6.908 * t) / cfg.rt60) * Math.min(1, t / cfg.build);
      const fc = cfg.dark + (cfg.bright - cfg.dark) * Math.exp(-t / (cfg.rt60 * 0.3));
      const a = 1 - Math.exp((-2 * Math.PI * fc) / sampleRate);
      const w = (rnd() + rnd() + rnd() - 1.5) * 1.4; // roughly gaussian
      lp += a * (w - lp);
      data[i] = lp * env;
    }
    for (const [ms, gain] of cfg.early) {
      const i = Math.round(((ms * (c ? 1.13 : 1) + (c ? 0.4 : 0)) / 1000) * sampleRate);
      if (i < n) data[i] += gain;
    }
    for (const [hz, gain] of cfg.modes) {
      const f = hz * (c ? 1.02 : 1);
      for (let i = 0; i < n; i++) {
        const t = i / sampleRate;
        data[i] += gain * Math.sin(2 * Math.PI * f * t) * Math.exp((-6.908 * t) / (cfg.rt60 * 0.8));
      }
    }
    // The last few milliseconds fade to exactly zero, and a one-pole high-pass keeps the tail from carrying DC.
    const tail = Math.min(n, Math.floor(0.02 * sampleRate));
    for (let i = 0; i < tail; i++) data[n - 1 - i] *= i / tail;
    const hp = Math.exp((-2 * Math.PI * 60) / sampleRate);
    let x1 = 0;
    let y1 = 0;
    for (let i = 0; i < n; i++) {
      const x = data[i];
      y1 = hp * (y1 + x - x1);
      x1 = x;
      data[i] = y1;
    }
  }
  return channels;
}

// ------------------------------------------------------------------------------------------ shaper curves

/** Symmetric tanh saturation curve for a WaveShaper; `drive` 1 = gentle, 8 = fuzz. Unity peak output. */
export function saturationCurve(drive = 2, n = 1025) {
  const curve = new Float32Array(n);
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

/** Shape of the safety limiter: transparent below `knee`, then bending over so the output can never reach `ceiling`. */
export const LIMITER = { range: 2, knee: 0.62, ceiling: 0.97 };

/** Transfer function of the safety limiter for one sample of amplitude `a` (also used by the tests). */
export function limit(a) {
  const { knee, ceiling } = LIMITER;
  const m = Math.abs(a);
  if (m <= knee) return a;
  return Math.sign(a) * (knee + (ceiling - knee) * (1 - Math.exp(-(m - knee) / (ceiling - knee))));
}

/** WaveShaper table for limit(). The shaper's input must be pre-scaled by 1 / LIMITER.range. */
export function limiterCurve(n = 8193) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = limit(((i / (n - 1)) * 2 - 1) * LIMITER.range);
  return curve;
}

// ------------------------------------------------------------------------------------------ control curves
// Slow modulation is stored as tiny looping tables and played back far below audio rate (see Patch.control()),
// so loops evolve by themselves without any per-frame scheduling.

/**
 * Periodic smooth random curve: `knots` random values spread over the loop, cosine-interpolated.
 * The end joins the start seamlessly.
 */
export function wander(frames, knots, seed, lo = 0, hi = 1) {
  const rnd = mulberry32(seed);
  const pts = new Float32Array(knots);
  for (let i = 0; i < knots; i++) pts[i] = rnd();
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const x = (i / frames) * knots;
    const k = Math.floor(x);
    const u = (1 - Math.cos(Math.PI * (x - k))) / 2;
    out[i] = lo + (hi - lo) * (pts[k % knots] * (1 - u) + pts[(k + 1) % knots] * u);
  }
  return out;
}

/**
 * A train of asymmetric swells (fast rise, slow fall) at irregular intervals - breaking waves, gusts.
 * @param {number} frames   table length
 * @param {number} rate     frames per second
 * @param {{ seed: number, gap: [number, number], rise: [number, number], fall: [number, number],
 *           floor?: number, height?: [number, number] }} o   times in seconds
 */
export function swells(frames, rate, o) {
  const rnd = mulberry32(o.seed);
  const range = ([a, b]) => a + (b - a) * rnd();
  const seconds = frames / rate;
  const floor = o.floor ?? 0.1;
  const out = new Float32Array(frames).fill(floor);
  for (let t = range(o.gap) * rnd(); t < seconds; t += range(o.gap)) {
    const rise = range(o.rise);
    const fall = range(o.fall);
    const height = range(o.height ?? [0.6, 1]) - floor;
    const span = Math.ceil((rise + fall * 5) * rate);
    const first = Math.floor((t - rise) * rate);
    for (let j = 0; j < span; j++) {
      const dt = (first + j) / rate - t; // seconds relative to the crest
      let v;
      if (dt < 0) {
        const u = clamp(1 + dt / rise);
        v = u * u * (3 - 2 * u);
      } else v = Math.exp(-dt / fall);
      const i = (((first + j) % frames) + frames) % frames; // wraps: the loop stays seamless
      out[i] = Math.max(out[i], floor + height * v);
    }
  }
  return out;
}

/**
 * Bubble / drip events for one oscillator lane: returns matched [frequencyHz, gain] tables. Each event is a short
 * sine blip whose pitch rises as the bubble closes - the sound of water.
 * @param {{ seed: number, perSecond: [number, number], freq: [number, number], length: [number, number],
 *           rise?: [number, number], burst?: number }} o
 */
export function blips(frames, rate, o) {
  const rnd = mulberry32(o.seed);
  const range = ([a, b]) => a + (b - a) * rnd();
  const freq = new Float32Array(frames).fill(Math.sqrt(o.freq[0] * o.freq[1]));
  const gain = new Float32Array(frames);
  const seconds = frames / rate;
  let t = rnd() / o.perSecond[1];
  while (t < seconds - 0.2) {
    const len = range(o.length);
    const f0 = o.freq[0] * (o.freq[1] / o.freq[0]) ** rnd(); // log-uniform
    const f1 = f0 * range(o.rise ?? [1.3, 2.1]);
    const level = 0.35 + 0.65 * rnd() * rnd();
    const first = Math.round(t * rate);
    const count = Math.max(3, Math.round(len * rate));
    for (let j = 0; j <= count && first + j < frames; j++) {
      const u = j / count;
      freq[first + j] = f0 * (f1 / f0) ** u;
      // two-frame attack (the table is interpolated on playback), exponential decay, exactly zero at the end
      gain[first + j] = j === 0 ? level * 0.5 : level * Math.exp(-4.5 * u) * (1 - u);
    }
    // now and then the next drop follows straight away (a double drip)
    const interval = o.burst && rnd() < o.burst ? 0 : 1 / range(o.perSecond);
    t += Math.max(interval, len + 3 / rate);
  }
  return [freq, gain];
}

/**
 * Speech-like control tracks for one synthetic talker: [pitchCents, formant1Hz, formant2Hz, amplitude].
 * Phrases of syllables separated by pauses; nothing here is language, only its rhythm and melody.
 * @param {{ seed: number, syllable: [number, number], phrase: [number, number], pause: [number, number],
 *           pitchSpan: number, rising?: boolean, formantScale?: number }} o
 */
export function speech(frames, rate, o) {
  const rnd = mulberry32(o.seed);
  const range = ([a, b]) => a + (b - a) * rnd();
  // (first formant, second formant) of a few vowels
  const vowels = [[730, 1150], [520, 1750], [320, 2200], [480, 900], [360, 820], [500, 1450], [640, 1650]]; // prettier-ignore
  const fs = o.formantScale ?? 1;
  const pitch = new Float32Array(frames);
  const f1 = new Float32Array(frames).fill(500 * fs);
  const f2 = new Float32Array(frames).fill(1450 * fs);
  const amp = new Float32Array(frames);
  const seconds = frames / rate;
  let t = range(o.pause) * rnd();
  let last = vowels[5];
  while (t < seconds - 0.8) {
    const syllables = Math.max(1, Math.round(range(o.phrase)));
    const contour = o.rising ? 1 : -1;
    let joinIn = 0; // level the voice holds across the boundary into this syllable (0 = a full stop)
    for (let s = 0; s < syllables && t < seconds - 0.8; s++) {
      const len = range(o.syllable);
      const vowel = vowels[Math.floor(rnd() * vowels.length)];
      const stress = 0.55 + 0.45 * rnd();
      const drift = contour * o.pitchSpan * (s / Math.max(1, syllables - 1) - 0.5) + (rnd() - 0.5) * o.pitchSpan * 0.5;
      const first = Math.round(t * rate);
      const count = Math.max(4, Math.round(len * rate));
      const joinOut = s < syllables - 1 && rnd() < 0.55 ? 0.2 + 0.3 * rnd() : 0;
      for (let j = 0; j < count && first + j < frames; j++) {
        const u = j / count;
        const i = first + j;
        const open = clamp(u / 0.3) * clamp((1 - u) / 0.3);
        const shape = open * open * (3 - 2 * open);
        amp[i] = stress * shape + (1 - shape) * (u < 0.5 ? joinIn : joinOut);
        const glide = clamp(u / 0.35); // formants slide over from the previous vowel
        f1[i] = (last[0] + (vowel[0] - last[0]) * glide) * fs;
        f2[i] = (last[1] + (vowel[1] - last[1]) * glide) * fs;
        pitch[i] = drift + 40 * Math.sin(u * Math.PI);
      }
      joinIn = joinOut;
      last = vowel;
      t += len;
    }
    const first = Math.min(frames, Math.round(t * rate));
    const gap = range(o.pause);
    const next = Math.min(frames, Math.round((t + gap) * rate));
    for (let i = first; i < next; i++) {
      f1[i] = last[0] * fs;
      f2[i] = last[1] * fs;
      pitch[i] = pitch[Math.max(0, first - 1)];
    }
    t += gap;
  }
  // Voices glide between pitches rather than jumping: a 40 ms slew.
  const k = 1 - Math.exp(-1 / (0.04 * rate));
  let y = pitch[0];
  for (let i = 0; i < frames; i++) {
    y += k * (pitch[i] - y);
    pitch[i] = y;
  }
  return [pitch, f1, f2, amp];
}

/**
 * Footfalls heard through a ceiling: bursts of quick thumps separated by gaps. Returns an amplitude table.
 * @param {{ seed: number, burst: [number, number], gap: [number, number], pace: [number, number] }} o
 */
export function footfalls(frames, rate, o) {
  const rnd = mulberry32(o.seed);
  const range = ([a, b]) => a + (b - a) * rnd();
  const out = new Float32Array(frames);
  const seconds = frames / rate;
  let t = range(o.gap) * rnd();
  while (t < seconds - 0.3) {
    const until = Math.min(seconds - 0.3, t + range(o.burst));
    const pace = range(o.pace);
    const level = 0.45 + 0.55 * rnd();
    while (t < until) {
      const first = Math.round(t * rate);
      const count = Math.round(0.09 * rate);
      const hit = level * (0.6 + 0.4 * rnd());
      for (let j = 0; j < count && first + j < frames; j++) {
        out[first + j] = Math.max(out[first + j], hit * Math.exp((-5 * j) / count) * (1 - j / count));
      }
      t += (1 / pace) * (0.85 + 0.3 * rnd());
    }
    t += range(o.gap);
  }
  return out;
}
