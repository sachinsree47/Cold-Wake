// AudioCore: the whole sound engine on one BaseAudioContext - the mix graph, shared tables, one-shot voices,
// loops, ambience presets, music and the underwater state. AudioEngine wraps it for the game (lazy context,
// unlock, state remembered before the context exists); the sandbox drives it on an OfflineAudioContext to
// render and measure every sound.

import { clamp, mulberry32 } from '../core/mathx.js';
import { makeNoise, saturationCurve } from './dsp.js';
import { Fader, MixGraph, REVERB_KINDS, UNDERWATER_HZ } from './graph.js';
import { WAVES } from './instruments.js';
import { Patch } from './patch.js';
import { SFX_DEFS } from './sfx.js';
import { LOOP_DEFS } from './loops.js';
import { AMBIENCE_DEFS } from './ambiences.js';
import { TRACKS, TrackPlayer, LOOKAHEAD } from './music.js';
import { ScorePlayer } from './score.js';

/** Sounds that land in the score's key when it is playing: name -> pitch class the recipe is written in. */
const KEYED = { sting: 0, gameOver: 2, levelComplete: 2, objective: 2 };
/** Low sounds nudged (at most two semitones) onto the score's chord root or fifth: name -> their base frequency. */
const TUNED = { impact: 28, rumble: 34, groan: 46.5 };
/** Musical sounds placed on the score's half-beat when one is under 0.16 s away. */
const ON_BEAT = new Set(['sting', 'objective', 'levelComplete']);
/** Loud sounds that tell the player something: the music ducks under them, and the score answers with an accent. */
const DUCK = { impact: 0.65, waterSurge: 0.5, doorBurst: 0.55, glassBurst: 0.35, rumble: 0.35, sting: 0.3, arc: 0.3, splash: 0.2, groan: 0.15 }; // prettier-ignore
const ACCENT = new Set(['impact', 'doorBurst', 'waterSurge', 'glassBurst']);

/** Most one-shots sounding at once; the oldest is faded out to make room. */
export const MAX_VOICES = 24;

/** Seconds of the shared noise buffers. */
const NOISE_SECONDS = 3;

export class AudioCore {
  /**
   * @param {BaseAudioContext} ctx
   * @param {{ seed?: number }} [o]  a seed makes every random choice repeatable (offline renders)
   */
  constructor(ctx, o = {}) {
    this.ctx = ctx;
    this.rnd = o.seed === undefined ? Math.random : mulberry32(o.seed);
    this.graph = new MixGraph(ctx);
    this.noise = {};
    const length = Math.round(ctx.sampleRate * NOISE_SECONDS);
    ['white', 'pink', 'brown'].forEach((kind, i) => {
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      buffer.getChannelData(0).set(makeNoise(kind, length, ctx.sampleRate, 101 + i));
      this.noise[kind] = buffer;
    });
    this._curves = new Map();
    this._waves = new Map();
    this._controls = new Map();

    /** @type {Patch[]} one-shots still sounding */
    this.voices = [];
    /** @type {Patch[]} one-shots cut short to make room, fading out */
    this.dying = [];
    /** @type {Map<string, LoopVoice>} loops started with startLoop() */
    this.loops = new Map();
    /** @type {{ name: string, layers: LoopVoice[], timers: number[] } | null} */
    this.ambience = null;
    /** @type {LoopVoice[]} layers of earlier ambiences, fading out */
    this.fading = [];
    /** @type {TrackPlayer | null} */
    this.music = null;
    /** @type {TrackPlayer[]} */
    this.oldMusic = [];
    this.musicIntensity = 0;
    this.flood = 0;
    this.underwater = false;
    this._hum = this._makeHum();
    /** The adaptive score (score.js): silent until setScore() turns it on. */
    this.score = new ScorePlayer(this);
    this._duckUntil = 0;
    this._duckDepth = 0;
  }

  // --------------------------------------------------------------------------------------- shared tables

  saturation(drive) {
    const key = Math.round(drive * 100);
    if (!this._curves.has(key)) this._curves.set(key, saturationCurve(drive));
    return this._curves.get(key);
  }

  /** A PeriodicWave from a harmonic recipe in WAVES (cached). */
  wave(name) {
    if (!this._waves.has(name)) {
      const harmonics = WAVES[name];
      const imag = new Float32Array(harmonics.length + 1);
      imag.set(harmonics, 1);
      this._waves.set(name, this.ctx.createPeriodicWave(new Float32Array(imag.length), imag));
    }
    return this._waves.get(name);
  }

  /** A control-table buffer (one channel per table) built once per key. */
  controlBuffer(key, build) {
    if (!this._controls.has(key)) {
      const tables = build();
      const buffer = this.ctx.createBuffer(tables.length, tables[0].length, this.ctx.sampleRate);
      tables.forEach((t, i) => buffer.getChannelData(i).set(t));
      this._controls.set(key, buffer);
    }
    return this._controls.get(key);
  }

  // -------------------------------------------------------------------------------------------- one-shots

  /**
   * @param {string} name  a key of SFX_DEFS
   * @param {{ volume?: number, pitch?: number, pan?: number, intensity?: number, delay?: number }} o
   * @returns {Patch | null}
   */
  play(name, o = {}) {
    const def = SFX_DEFS[name];
    if (!def) return null;
    const now = this.ctx.currentTime;
    o = this._fitToScore(name, o, now);
    const t0 = now + 0.01 + Math.max(0, o.delay || 0);
    if (this.voices.length >= MAX_VOICES) this._steal(now);
    const p = new Patch(this, t0);
    const end = def.build(p, { intensity: clamp(o.intensity ?? 0.5), pitch: o.pitch ?? 1 });
    p.out.gain.value = (o.volume ?? 1) * (def.gain ?? 1);
    p.bus = def.bus;
    this._route(p, p.out, def.bus, clamp(o.pan ?? 0, -1, 1), def);
    p.start();
    p.finish(end + 0.02);
    this.voices.push(p);
    if (DUCK[name] && def.bus === 'sfx') {
      const i = clamp(o.intensity ?? 0.5);
      this.duck(DUCK[name] * (0.6 + 0.6 * i), t0, name === 'impact' || name === 'rumble' ? 1.8 : 1.1);
      if (ACCENT.has(name) && i >= 0.6) this.score.accent(now, i);
    }
    return p;
  }

  /** Key, tune and place a one-shot against the score while it plays (never when the caller chose a pitch). */
  _fitToScore(name, o, now) {
    const s = this.score;
    if (!s.audible || o.pitch !== undefined) return o;
    const out = { ...o };
    if (name in KEYED) {
      let shift = (((s.tonicPc() - KEYED[name]) % 12) + 12) % 12;
      if (shift > 6) shift -= 12;
      out.pitch = 2 ** (shift / 12);
    } else if (name in TUNED) {
      const base = TUNED[name];
      let best = Infinity;
      for (const m of s.chordTones()) {
        for (let oct = -3; oct <= 3; oct++) {
          const ratio = (440 * 2 ** ((m + 12 * oct - 69) / 12)) / base;
          if (Math.abs(Math.log2(ratio)) < Math.abs(Math.log2(best))) best = ratio;
        }
      }
      if (Math.abs(12 * Math.log2(best)) <= 2) out.pitch = best;
    }
    if (ON_BEAT.has(name)) {
      const wait = s.grid(now + (o.delay || 0), 0.5) - now - 0.01;
      if (wait - (o.delay || 0) < 0.16) out.delay = Math.max(o.delay || 0, wait);
    }
    return out;
  }

  /**
   * Dip the music by `depth` (0..1) at `t`, back over `back` seconds, and the bed by a little over half as much; a
   * deeper dip in progress wins.
   */
  duck(depth, t, back = 1.2) {
    const ducks = this.graph.ducks;
    if (!ducks) return;
    depth = clamp(depth, 0, 0.7);
    const now = this.ctx.currentTime;
    if (now < this._duckUntil && depth <= (this._duckDepth || 0)) return;
    const from = now < this._duckUntil ? this._duckDepth * 0.5 : 0;
    const low = Math.max(now + 0.03, t + 0.03);
    for (const [bus, share] of [['music', 1], ['ambience', 0.6]]) {
      const g = ducks[bus]?.param;
      if (!g) continue;
      g.cancelScheduledValues(now);
      g.setValueAtTime(1 - from * share, now);
      g.linearRampToValueAtTime(1 - depth * share, low);
      g.linearRampToValueAtTime(1 - depth * share * 0.5, low + back * 0.4);
      g.linearRampToValueAtTime(1, low + back);
    }
    this._duckDepth = depth;
    this._duckUntil = low + back;
  }

  // ------------------------------------------------------------------------------------------------ score

  /**
   * Drive the adaptive score. scene: { state, energy, key } or null (the score fades away);
   * o.under: another track is playing over it (it keeps low and thin).
   */
  setScore(scene, o = {}) {
    const now = this.ctx.currentTime;
    if (scene) this.score.setScene(scene.state, scene.energy, scene.key, now);
    this.score.setActive(!!scene, now, !!o.under);
  }

  /** A stinger from the score (score.js CUES). */
  cue(name, o = {}) {
    return this.score.cue(name, this.ctx.currentTime, o);
  }

  /** node -> panner -> bus, plus the reverb sends named in sends ({ room, wide, hall }); nodes belong to patch p. */
  _route(p, node, bus, pan, sends) {
    const b = this.graph.buses[bus];
    const out = p.pan(pan);
    node.connect(out);
    out.connect(b.input);
    for (const kind of REVERB_KINDS) {
      if (sends[kind]) p.chain(out, p.gain(sends[kind]), b.sends[kind]);
    }
  }

  _steal(now) {
    const oldest = this.voices.shift();
    const g = oldest.out.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0, now, 0.012);
    oldest.stopAt(now + 0.08);
    this.dying.push(oldest);
  }

  // ------------------------------------------------------------------------------------------------ loops

  /** Create a loop voice: recipe -> optional filters -> level fader -> bus (and reverb sends). */
  _loop(name, { volume = 1, fade = 1, lp, hp, room = 0, wide = 0, hall = 0, amount } = {}) {
    const now = this.ctx.currentTime;
    const p = new Patch(this, now + 0.01);
    const controls = LOOP_DEFS[name](p, { amount }) || {};
    let head = p.out;
    if (hp) head = p.chain(head, p.hp(hp, 0.6));
    if (lp) head = p.chain(head, p.lp(lp, 0.6));
    const level = p.gain(0);
    p.chain(head, level);
    this._route(p, level, 'ambience', 0, { room, wide, hall });
    p.start();
    const voice = { name, patch: p, level: new Fader(level.gain, 0), controls };
    voice.level.to(volume, now, fade);
    return voice;
  }

  _fadeOut(voice, fade) {
    const now = this.ctx.currentTime;
    voice.level.to(0, now, fade);
    voice.patch.stopAt(now + fade + 0.05);
  }

  startLoop(name, o = {}) {
    if (!LOOP_DEFS[name]) return;
    const fade = o.fade ?? 1;
    const existing = this.loops.get(name);
    if (existing) {
      existing.level.to(o.volume ?? 1, this.ctx.currentTime, fade);
      return;
    }
    this.loops.set(name, this._loop(name, { volume: o.volume ?? 1, fade, amount: name === 'waterRush' ? 0.75 : undefined }));
  }

  stopLoop(name, o = {}) {
    const voice = this.loops.get(name);
    if (!voice) return;
    this.loops.delete(name);
    this._fadeOut(voice, o.fade ?? 1);
    this.fading.push(voice);
  }

  setLoopVolume(name, volume, fade = 0.5) {
    this.loops.get(name)?.level.to(volume, this.ctx.currentTime, fade);
  }

  // -------------------------------------------------------------------------------------------- ambience

  setAmbience(name, o = {}) {
    const def = AMBIENCE_DEFS[name];
    if (!def || this.ambience?.name === name) return;
    const fade = o.fade ?? 2;
    if (this.ambience) {
      for (const layer of this.ambience.layers) {
        this._fadeOut(layer, fade);
        this.fading.push(layer);
      }
    }
    const layers = def.layers.map((l) => {
      const voice = this._loop(l.loop, { ...l, volume: this._layerGain(l), fade, amount: l.flood ? this.flood : l.amount });
      voice.def = l;
      return voice;
    });
    // the place's acoustics for every sound effect (presets without a `space` add none)
    const now = this.ctx.currentTime;
    for (const kind of REVERB_KINDS) this.graph.space[kind].to(def.space?.[kind] ?? 0, now, Math.max(0.3, fade));
    // first scattered events arrive within the first interval
    const timers = def.scatter.map((s) => s.every[0] * 0.5 + this.rnd() * (s.every[1] - s.every[0]));
    this.ambience = { name, def, layers, timers };
  }

  _layerGain(l) {
    return typeof l.gain === 'function' ? l.gain(this.flood) : l.gain;
  }

  setFlood(v) {
    this.flood = clamp(v);
    if (!this.ambience) return;
    const now = this.ctx.currentTime;
    for (const layer of this.ambience.layers) {
      if (typeof layer.def.gain === 'function') layer.level.to(this._layerGain(layer.def), now, 0.6);
      if (layer.def.flood) layer.controls.amount?.(this.flood, now, 0.6);
    }
  }

  _scatter(dt) {
    const amb = this.ambience;
    if (!amb) return;
    amb.def.scatter.forEach((s, i) => {
      amb.timers[i] -= dt * (s.rate ? s.rate(this.flood) : 1);
      if (amb.timers[i] > 0) return;
      amb.timers[i] = s.every[0] + this.rnd() * (s.every[1] - s.every[0]);
      const r = (a) => a[0] + this.rnd() * (a[1] - a[0]);
      this.play(s.sfx, { volume: r(s.volume), intensity: r(s.intensity), pan: (this.rnd() * 2 - 1) * (s.pan ?? 0) });
    });
  }

  // ------------------------------------------------------------------------------------------------ music

  playMusic(track, o = {}) {
    if (!TRACKS[track]) return;
    const fade = o.fade ?? 2;
    if (this.music && this.music.name === track && !this.music.finished) {
      this.music.setVolume(o.volume ?? 1, this.ctx.currentTime, fade);
      return;
    }
    this.stopMusic({ fade });
    this.music = new TrackPlayer(this, track, { volume: o.volume ?? 1, fade, intensity: this.musicIntensity });
    this.music.pump(this.ctx.currentTime);
  }

  stopMusic(o = {}) {
    if (!this.music) return;
    this.music.stop(this.ctx.currentTime, o.fade ?? 2);
    this.oldMusic.push(this.music);
    this.music = null;
  }

  setMusicIntensity(v) {
    this.musicIntensity = clamp(v);
    this.music?.setIntensity(this.musicIntensity, this.ctx.currentTime);
  }

  // --------------------------------------------------------------------------------------------- the mix

  /** A low pressure hum that joins the mix after the underwater filters. */
  _makeHum() {
    const p = new Patch(this, this.ctx.currentTime);
    const hum = p.osc('sine', 52);
    p.lfo(0.13, 4, hum.frequency);
    p.chain(hum, p.gain(0.08), p.out);
    p.chain(p.noise('brown'), p.lp(120, 0.7), p.gain(0.35), p.out);
    p.out.gain.value = 0;
    p.out.connect(this.graph.underwater.input);
    p.start();
    return { patch: p, level: new Fader(p.out.gain, 0) };
  }

  setUnderwater(on, fade = 0.25) {
    this.underwater = !!on;
    const now = this.ctx.currentTime;
    const u = this.graph.underwater;
    u.dry.to(on ? 0 : 1, now, fade);
    u.wet.to(on ? 1.4 : 0, now, fade);
    // going under, the muffling closes in over a moment rather than all at once
    for (const c of u.cutoff) {
      if (on) {
        c.to(1600, now, 0);
        c.to(UNDERWATER_HZ, now, fade * 3);
      } else c.to(UNDERWATER_HZ, now, 0);
    }
    this._hum.level.to(on ? 1 : 0, now, fade * 2);
  }

  /** Master level (mute and volume are combined by the caller). */
  setMasterGain(v, fade = 0.15) {
    this.graph.masterFader.to(v, this.ctx.currentTime, fade);
  }

  /** Fade out loops, ambience, music and world one-shots. Interface sounds (the ui bus) are left to finish. */
  stopAll(o = {}) {
    const fade = o.fade ?? 0.5;
    for (const name of [...this.loops.keys()]) this.stopLoop(name, { fade });
    this.setAmbience('silence', { fade });
    this.stopMusic({ fade });
    const now = this.ctx.currentTime;
    this.score.stop(now, fade);
    for (const v of this.voices) {
      if (v.bus === 'ui') continue;
      v.out.gain.cancelScheduledValues(now);
      v.out.gain.setTargetAtTime(0, now, fade / 4);
    }
  }

  update(dt) {
    const now = this.ctx.currentTime;
    this._scatter(dt);
    this.music?.pump(now, now + LOOKAHEAD);
    if (this.music?.finished) this.music = null;
    this.score.pump(now, now + LOOKAHEAD);
    this.oldMusic = this.oldMusic.filter((m) => {
      m.pump(now, now + LOOKAHEAD);
      return !m.finished;
    });
    const alive = (v) => {
      if (v.end > now) return true;
      v.release();
      return false;
    };
    this.voices = this.voices.filter(alive);
    this.dying = this.dying.filter(alive);
    this.fading = this.fading.filter((l) => {
      if (l.patch.end > now) return true;
      l.patch.release();
      return false;
    });
  }

  dispose() {
    for (const v of [...this.voices, ...this.dying]) v.release();
    for (const l of this.loops.values()) l.patch.release();
    for (const l of this.fading) l.patch.release();
    for (const l of this.ambience?.layers || []) l.patch.release();
    this.music?.dispose();
    for (const m of this.oldMusic) m.dispose();
    this.score.dispose();
    this._hum.patch.release();
    this.graph.dispose();
    this.voices = [];
    this.dying = [];
    this.loops.clear();
    this.fading = [];
    this.ambience = null;
    this.music = null;
    this.oldMusic = [];
  }
}

/** @typedef {{ name: string, patch: Patch, level: Fader, controls: { amount?: Function }, def?: object }} LoopVoice */
