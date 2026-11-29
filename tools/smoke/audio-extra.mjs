// Extra tests for the audio module (run: node tools/smoke.mjs audio-extra).
// Node has no Web Audio, so the DSP tables and compositions are checked directly, and AudioCore is driven on a
// tiny mock context that records nodes - enough to check routing, the voice cap, clean-up and state replay.

import { AudioEngine, SFX, LOOPS, MUSIC, AMBIENCES } from '../../src/audio/AudioEngine.js';
import { AudioCore, MAX_VOICES } from '../../src/audio/core.js';
import { SFX_DEFS } from '../../src/audio/sfx.js';
import { LOOP_DEFS } from '../../src/audio/loops.js';
import { AMBIENCE_DEFS } from '../../src/audio/ambiences.js';
import { TRACKS, LOOKAHEAD } from '../../src/audio/music.js';
import { INSTRUMENTS } from '../../src/audio/instruments.js';
import { makeNoise, makeImpulseResponse, limit, LIMITER, noteToMidi, NOISE_RMS } from '../../src/audio/dsp.js';
import { detectOnsets, gridFit, measure } from '../../src/audio/analysis.js';

// ------------------------------------------------------------------------------------------- mock context

class Param {
  constructor(v = 0) {
    this.value = v;
    this.events = 0;
  }
  setValueAtTime(v, t) {
    if (!Number.isFinite(v) || !Number.isFinite(t)) throw new Error(`bad setValueAtTime(${v}, ${t})`);
    this.events++;
  }
  linearRampToValueAtTime(v, t) {
    this.setValueAtTime(v, t);
  }
  exponentialRampToValueAtTime(v, t) {
    if (!(v > 0)) throw new Error(`exponential ramp to ${v}`);
    this.setValueAtTime(v, t);
  }
  setTargetAtTime(v, t) {
    this.setValueAtTime(v, t);
  }
  cancelScheduledValues() {}
}

class Node {
  constructor(ctx, params = []) {
    this.ctx = ctx;
    this.outputs = 0;
    for (const p of params) this[p] = new Param(p === 'gain' || p === 'playbackRate' ? 1 : 0);
    ctx.live.add(this);
  }
  connect(target) {
    if (!target) throw new Error('connect(undefined)');
    this.outputs++;
    return target;
  }
  disconnect() {
    this.outputs = 0;
    this.ctx.live.delete(this);
  }
  start(t) {
    if (this.started) throw new Error('started twice');
    if (!Number.isFinite(t ?? 0)) throw new Error('bad start time');
    this.started = true;
  }
  stop() {
    if (!this.started) throw new Error('stop before start');
  }
  setPeriodicWave() {}
}

export class MockContext {
  constructor() {
    this.sampleRate = 8000;
    this.currentTime = 0;
    this.live = new Set();
    this.destination = new Node(this);
  }
  createGain() {
    return new Node(this, ['gain']);
  }
  createOscillator() {
    return new Node(this, ['frequency', 'detune']);
  }
  createBufferSource() {
    return new Node(this, ['playbackRate']);
  }
  createBiquadFilter() {
    return new Node(this, ['frequency', 'Q', 'gain']);
  }
  createWaveShaper() {
    return new Node(this);
  }
  createDelay() {
    return new Node(this, ['delayTime']);
  }
  createStereoPanner() {
    return new Node(this, ['pan']);
  }
  createConvolver() {
    return new Node(this);
  }
  createChannelSplitter() {
    return new Node(this);
  }
  createDynamicsCompressor() {
    return new Node(this, ['threshold', 'knee', 'ratio', 'attack', 'release']);
  }
  createPeriodicWave() {
    return {};
  }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { numberOfChannels: channels, length, duration: length / sampleRate, getChannelData: (i) => data[i] };
  }
}

export default async function (t) {
  // ---------------------------------------------------------------------------------------- catalogue
  for (const n of SFX) t.ok(typeof SFX_DEFS[n]?.build === 'function', `sfx recipe "${n}"`);
  for (const n of LOOPS) t.ok(typeof LOOP_DEFS[n] === 'function', `loop recipe "${n}"`);
  for (const n of MUSIC) t.ok(!!TRACKS[n], `music track "${n}"`);
  for (const n of AMBIENCES) t.ok(!!AMBIENCE_DEFS[n], `ambience preset "${n}"`);
  for (const [n, def] of Object.entries(AMBIENCE_DEFS)) {
    for (const l of def.layers) t.ok(LOOPS.includes(l.loop), `${n} layer "${l.loop}" is a loop`);
    for (const s of def.scatter) t.ok(SFX.includes(s.sfx), `${n} scatters "${s.sfx}"`);
  }

  // ------------------------------------------------------------------------------------- compositions
  for (const [name, track] of Object.entries(TRACKS)) {
    let bad = 0;
    let count = 0;
    for (const I of [0, 0.5, 1]) {
      for (let bar = 0; bar < track.bars; bar++) {
        for (const note of track.bar(bar, I)) {
          count++;
          const midiOk = typeof note.n === 'number' || Number.isFinite(noteToMidi(note.n));
          if (!midiOk || !INSTRUMENTS[note.i] || !(note.b >= 0 && note.b < track.meter) || !(note.d > 0) || !(note.v > 0 && note.v <= 1)) bad++; // prettier-ignore
          if (note.l && !(track.layers && note.l in track.layers)) bad++;
        }
      }
    }
    t.ok(count > 0 && bad === 0, `${name}: ${count} notes, all valid (${bad} bad)`);
  }
  t.eq(TRACKS.waltz.meter, 3, 'the waltz is in 3/4');
  const downbeats = Array.from({ length: TRACKS.waltz.bars }, (_, b) => TRACKS.waltz.bar(b, 0).some((n) => n.b === 0 && n.i === 'bass'));
  t.ok(downbeats.every(Boolean), 'every waltz bar has its bass on the downbeat');
  const layers = TRACKS.flood.layers;
  t.ok(layers.pound(0) === 0 && layers.pound(1) > 0.95 && layers.tick(0) === 0, 'flood layers build with intensity');
  const notesAt = (I) => [0, 1, 2, 3].reduce((s, b) => s + TRACKS.flood.bar(b, I).length, 0);
  t.ok(notesAt(1) > notesAt(0.5) && notesAt(0.5) > notesAt(0) * 2, `flood gets denser (${notesAt(0)} / ${notesAt(0.5)} / ${notesAt(1)} notes)`); // prettier-ignore
  t.ok(LOOKAHEAD >= 0.1 && LOOKAHEAD <= 0.3, 'music look-ahead about 0.2 s');

  // ---------------------------------------------------------------------------------------------- dsp
  const pink = makeNoise('pink', 16384, 48000, 3);
  let sq = 0;
  let mean = 0;
  for (const v of pink) {
    sq += v * v;
    mean += v;
  }
  t.near(Math.sqrt(sq / pink.length), NOISE_RMS, 1e-3, 'noise normalised to NOISE_RMS');
  t.near(mean / pink.length, 0, 1e-4, 'noise has no DC');
  t.ok(Math.abs(pink[0] - pink[pink.length - 1]) < 0.5, 'noise loops without a jump');
  const [left, right] = makeImpulseResponse('room', 22050);
  t.ok(left.every(Number.isFinite) && right.every(Number.isFinite), 'impulse response is finite');
  t.ok(Math.abs(left[left.length - 1]) < 1e-6, 'impulse response fades to zero');
  let monotonic = true;
  for (let a = 0; a < LIMITER.range; a += 0.01) if (limit(a + 0.01) < limit(a) || limit(a) >= LIMITER.ceiling) monotonic = false;
  t.ok(monotonic && limit(0.3) === 0.3, 'limiter is transparent, monotonic and below its ceiling');

  // --------------------------------------------------------------------------------------- analysis
  const sr = 8000;
  const clicks = new Float32Array(sr * 4);
  for (let k = 0; k < 16; k++) {
    const at = Math.round((0.25 + k * 0.25) * sr);
    for (let j = 0; j < 80; j++) clicks[at + j] = Math.sin(j * 0.9) * Math.exp(-j / 20);
  }
  const { times } = detectOnsets(clicks, sr, { size: 512, hop: 128 });
  const fit = gridFit(times, 0.25);
  t.ok(times.length >= 14 && fit.onGrid > 0.9, `onset detector finds a click train on its grid (${times.length}, ${fit.rmsMs} ms)`);
  const m = measure([clicks], sr);
  t.ok(m.peak > 0.5 && !m.nan && Math.abs(m.dc) < 0.01, 'measure() reports peak / dc / nan');

  // ------------------------------------------------------------------------------- AudioCore on a mock
  const ctx = new MockContext();
  const core = t.noThrow(() => new AudioCore(ctx, { seed: 3 }), 'AudioCore builds on a mock context');
  if (!core) return;
  const base = ctx.live.size;
  t.noThrow(() => {
    for (const n of SFX) for (const i of [0, 1]) core.play(n, { intensity: i, pitch: 1.1, pan: 0.4, delay: 0.01 });
  }, 'every recipe schedules without errors at both intensities');
  t.ok(core.voices.length <= MAX_VOICES, `polyphony capped at ${MAX_VOICES} (${core.voices.length})`);
  t.noThrow(() => {
    for (const n of LOOPS) core.startLoop(n, { volume: 0.5, fade: 0.1 });
    for (const n of AMBIENCES) core.setAmbience(n, { fade: 0.1 });
    core.setFlood(0.7);
    core.setUnderwater(true);
    for (const n of MUSIC) core.playMusic(n, { fade: 0.1 });
    core.playMusic('flood', { fade: 0.1 }); // 'triumph' (played last above) ends by itself
    core.setMusicIntensity(1);
  }, 'loops, ambiences and music start on a mock context');
  for (let i = 0; i < 1200; i++) {
    ctx.currentTime += 1 / 60;
    core.update(1 / 60);
  }
  t.ok(core.music && core.music.bar >= 8, `music keeps sequencing for 20 s (${core.music?.bar} bars of ${core.music?.name})`);
  t.noThrow(() => core.stopAll({ fade: 0.2 }), 'stopAll');
  for (let i = 0; i < 600; i++) {
    ctx.currentTime += 1 / 60;
    core.update(1 / 60);
  }
  t.ok(core.voices.length + core.dying.length === 0 && core.fading.length === 0 && !core.music, 'everything is released after stopAll');
  t.ok(ctx.live.size <= base + 10, `no node leak after stopAll (${ctx.live.size - base} extra nodes)`);
  core.dispose();
  t.ok(ctx.live.size <= 1, `dispose disconnects everything (${ctx.live.size} left)`);

  // ------------------------------------------------------------------------- engine state before unlock
  const audio = new AudioEngine(t.game());
  audio.setAmbience('cabinFlood');
  audio.startLoop('alarm', { volume: 0.4 });
  audio.playMusic('flood');
  audio.setMusicIntensity(0.6);
  audio.setFlood(0.3);
  audio.setUnderwater(true);
  t.ok(audio.ambience === 'cabinFlood' && audio.loops.get('alarm') === 0.4 && audio.music === 'flood', 'state is remembered before unlock'); // prettier-ignore
  t.ok(audio.musicIntensity === 0.6 && audio.flood === 0.3 && audio.underwater, 'parameters are remembered before unlock');
  audio.stopAll();
  t.ok(audio.ambience === 'silence' && audio.loops.size === 0 && audio.music === null, 'stopAll clears the requested state');
  t.ok(audio.history.includes('music:flood') && audio.history.includes('ambience:cabinFlood'), 'history records requests');
}
