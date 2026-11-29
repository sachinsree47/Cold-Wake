// Measuring the score and the beds offline (nobody can listen from a terminal). Browser only: it renders the real
// engine on an OfflineAudioContext (offline.js) and judges the result with analysis.js. Used by
// tools/smoke/audio-render.mjs through the page:
//
//   const m = await import('/src/audio/scenecheck.js'); await m.measureScenes()
//
// Returns plain numbers:
//   states[state][energy]  the score alone: rms, peak (after the limiter), pre (before it), centroid, low, high,
//                          onsets per second, tempo period, bpm composed, notes per bar
//   places[place]          the bed alone (flood 0.5): rms, peak, pre, centroid, low, high, onsets per second
//   transitions[name]      the largest sample-to-sample step in the second around a change, against the largest in
//                          the steady stretches either side (a click shows as a ratio well above 1)
//   mix                    a peak score under the stair hall with an impact: how far the impact stands out, and how
//                          deep the music ducked under it

import { channelsOf } from './offline.js';
import { AudioCore } from './core.js';
import { MOODS, STATES } from './score.js';
import { detectOnsets, dominantPeriod, measure, toMono } from './analysis.js';

// 24 kHz keeps everything that matters here (spectra up to 12 kHz) and halves the work of the three reverbs.
const SR = 24000;

/**
 * Render with the real engine. Four channels come back: the finished mix (0, 1) and the mix before the safety
 * limiter (2, 3), so one render shows both what is heard and whether the limiter had any work to do.
 */
async function render({ seconds, setup, step, seed = 11 }) {
  const ctx = new OfflineAudioContext(4, Math.ceil(seconds * SR), SR);
  ctx.destination.channelInterpretation = 'discrete';
  const core = new AudioCore(ctx, { seed });
  const merger = ctx.createChannelMerger(4);
  merger.channelInterpretation = 'discrete';
  core.graph.output.disconnect();
  for (const [node, first] of [[core.graph.output, 0], [core.graph.compressor, 2]]) { // prettier-ignore
    const split = ctx.createChannelSplitter(2);
    node.connect(split);
    split.connect(merger, 0, first);
    split.connect(merger, 1, first + 1);
  }
  merger.connect(ctx.destination);
  setup(core);
  const stride = Math.round(0.05 / (128 / SR)) * (128 / SR);
  for (let t = stride; t < seconds - stride; t += stride) {
    ctx.suspend(t).then(() => {
      core.update(stride);
      step?.(core, ctx.currentTime);
      ctx.resume();
    });
  }
  const buffer = await ctx.startRendering();
  const all = channelsOf(buffer);
  const out = { channels: all.slice(0, 2), pre: all.slice(2, 4), core };
  core.dispose();
  return out;
}

const peakOf = (channels) => {
  let p = 0;
  for (const c of channels) for (const v of c) if (Math.abs(v) > p) p = Math.abs(v);
  return r(p);
};

const slice = (channels, a, b) => channels.map((c) => c.subarray(Math.floor(a * SR), Math.floor(b * SR)));
const r = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

function features(channels) {
  const m = measure(channels, SR);
  const mono = toMono(channels);
  const seconds = mono.length / SR;
  const { times, flux, hopSeconds } = detectOnsets(mono, SR, { minHz: 30, maxHz: 8000, sensitivity: 1.4 });
  let sq = 0;
  for (const v of mono) sq += v * v;
  // how much the level moves (surf and gusts swell, a hum does not): spread of the 100 ms RMS over its mean
  const win = Math.round(0.1 * SR);
  const env = [];
  for (let i = 0; i + win <= mono.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += mono[j] * mono[j];
    env.push(Math.sqrt(s / win));
  }
  const mean = env.reduce((a, b) => a + b, 0) / Math.max(1, env.length);
  const sd = Math.sqrt(env.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, env.length));
  // how wide it sits (an open place and a big hall spread out; a close room and a hum are narrow): 1 - L/R correlation
  let lr = 0;
  let ll = 0;
  let rr = 0;
  if (channels.length > 1) {
    const [L, R] = channels;
    for (let i = 0; i < L.length; i++) {
      lr += L[i] * R[i];
      ll += L[i] * L[i];
      rr += R[i] * R[i];
    }
  }
  return {
    fluct: r(mean > 0 ? sd / mean : 0, 3),
    width: r(channels.length > 1 && ll > 0 && rr > 0 ? 1 - lr / Math.sqrt(ll * rr) : 0, 3),
    rms: r(Math.sqrt(sq / mono.length)),
    peak: m.peak,
    centroid: m.centroid,
    low: m.low,
    high: m.high,
    onsets: r(times.length / seconds, 2),
    period: r(dominantPeriod(flux, hopSeconds, 0.2, 1.4), 3),
    nan: m.nan,
  };
}

/** The largest |x[i] - x[i-1]| over all channels in [a, b). */
function maxStep(channels, a, b) {
  let max = 0;
  for (const c of channels) {
    const i0 = Math.max(1, Math.floor(a * SR));
    const i1 = Math.min(c.length, Math.floor(b * SR));
    for (let i = i0; i < i1; i++) {
      const d = Math.abs(c[i] - c[i - 1]);
      if (d > max) max = d;
    }
  }
  return max;
}

/** Shortest-window RMS (50 ms) minimum over [a, b): finds silence. */
function quietest(channels, a, b) {
  const mono = toMono(slice(channels, a, b));
  const win = Math.round(0.05 * SR);
  let min = Infinity;
  for (let i = 0; i + win <= mono.length; i += win) {
    let sq = 0;
    for (let j = i; j < i + win; j++) sq += mono[j] * mono[j];
    min = Math.min(min, Math.sqrt(sq / win));
  }
  return r(min, 6);
}

const scene = (state, energy, key = 0) => ({ state, energy, key });

export const ENERGIES = [0.2, 0.5, 0.9];
export const PLACES = ['cabin', 'corridor', 'lobby', 'shaft', 'stairHall', 'drowned', 'wireless', 'roof', 'boatDeck', 'openSea'];

export async function measureScenes({ states = STATES, energies = ENERGIES, places = PLACES, seconds = 11.5, transitions = true } = {}) {
  const out = { sampleRate: SR, states: {}, places: {}, transitions: {}, mix: null };

  // ------------------------------------------------------------------------------- the score, state by state
  for (const state of states) {
    out.states[state] = {};
    for (const E of energies) {
      const setup = (core) => core.setScore(scene(state, E));
      const post = await render({ seconds, setup });
      const steady = slice(post.channels, 3.5, seconds);
      const f = features(steady);
      const bars = post.core.score.barLog.filter((b) => b.time > 3.5);
      out.states[state][E] = {
        ...f,
        pre: peakOf(post.pre),
        quietest: quietest(post.channels, 3.5, seconds),
        bpm: bars.length ? r(bars.reduce((s, b) => s + b.bpm, 0) / bars.length, 1) : 0,
        notesPerBar: bars.length ? r(bars.reduce((s, b) => s + b.notes, 0) / bars.length, 1) : 0,
        moodBpm: MOODS[state].bpm,
      };
    }
  }

  // ------------------------------------------------------------------------------------ the beds, place by place
  for (const place of places) {
    const setup = (core) => {
      core.setFlood(0.5);
      core.setAmbience(place, { fade: 0.01 });
    };
    const post = await render({ seconds: 8, setup });
    out.places[place] = { ...features(slice(post.channels, 1.5, 8)), pre: peakOf(post.pre), quietest: quietest(post.channels, 1.5, 8) };
  }

  // -------------------------------------------------------------------------------------------- transitions
  const T = 7;
  const changes = {
    'dread>peak': { a: (c) => c.setScore(scene('dread', 0.4)), b: (c) => c.setScore(scene('peak', 0.9)) },
    'peak>release': { a: (c) => c.setScore(scene('peak', 0.9)), b: (c) => c.setScore(scene('release', 0.4)) },
    'effort>wonder': { a: (c) => c.setScore(scene('effort', 0.6)), b: (c) => c.setScore(scene('wonder', 0.4)) },
    'clock>dread': { a: (c) => c.setScore(scene('clock', 0.7)), b: (c) => c.setScore(scene('dread', 0.3)) },
    'key change': { a: (c) => c.setScore(scene('creep', 0.5, 0)), b: (c) => c.setScore(scene('creep', 0.5, 3)) },
    'score off': { a: (c) => c.setScore(scene('effort', 0.7)), b: (c) => c.setScore(null) },
    'drowned>wireless': {
      a: (c) => (c.setFlood(0.5), c.setAmbience('drowned', { fade: 0.01 })),
      b: (c) => c.setAmbience('wireless', { fade: 3 }),
    },
    'lobby>shaft': { a: (c) => c.setAmbience('lobby', { fade: 0.01 }), b: (c) => c.setAmbience('shaft', { fade: 3 }) },
  };
  for (const [name, { a, b }] of transitions ? Object.entries(changes) : []) {
    let done = false;
    const { channels } = await render({
      seconds: 14,
      setup: a,
      step: (core, t) => {
        if (!done && t >= T) {
          done = true;
          b(core);
        }
      },
    });
    const before = maxStep(channels, 3.5, T - 0.3);
    const after = maxStep(channels, T + 4, 14);
    const around = maxStep(channels, T - 0.3, T + 4);
    out.transitions[name] = { before: r(before), around: r(around), after: r(after), ratio: r(around / Math.max(before, after, 1e-6), 3), quietest: quietest(channels, 3.5, 14) }; // prettier-ignore
  }

  // ------------------------------------------------------------------------------- a sound over the score
  const base = await render({
    seconds: 12,
    setup: (c) => {
      c.setFlood(0.5);
      c.setAmbience('stairHall', { fade: 0.01 });
      c.setScore(scene('peak', 0.9, 3));
    },
  });
  let duckMin = 1;
  const hit = await render({
    seconds: 12,
    setup: (c) => {
      c.setFlood(0.5);
      c.setAmbience('stairHall', { fade: 0.01 });
      c.setScore(scene('peak', 0.9, 3));
    },
    step: (core, t) => {
      if (t >= 6 && t < 6.06) core.play('impact', { intensity: 1 });
      if (t >= 6) duckMin = Math.min(duckMin, core.graph.duck.param.value);
    },
  });
  const level = (ch) => features(slice(ch, 6, 7.5)).rms;
  out.mix = { scoreAndBed: level(base.channels), withImpact: level(hit.channels), standsOutDb: r(20 * Math.log10(level(hit.channels) / level(base.channels)), 2), duckMin: r(duckMin, 3) }; // prettier-ignore

  return out;
}
