// =====================================================================================================
// AudioEngine - ALL game audio, synthesised procedurally with the Web Audio API (there are no audio files).
//
// The AudioContext is created lazily by unlock() (and automatically on the first keydown / pointerdown). Until
// then, and for ever where Web Audio is missing (Node, a refusing browser), every method is a silent no-op that
// still records the requested STATE (ambience, loops, music, music intensity, flood, underwater, mute, volume);
// that state is applied the moment the context starts. One-shots requested before then are dropped.
// The synthesis itself lives in AudioCore (core.js), which runs on any BaseAudioContext; the sandbox renders it
// offline to measure every sound (offline.js).
//
// CONTRACT
//   new AudioEngine(game)
//   unlock(): Promise<boolean>        Create/resume the AudioContext. Safe to call any number of times and before a user
//                                     gesture (must never throw; the engine also unlocks itself on the first key/pointer event).
//   unlocked: boolean (getter)
//   muted: boolean (getter)           setMuted(bool)        setMasterVolume(0..1)
//   setPaused(bool)                   Suspend / resume the whole mix (pause menu, tab hidden).
//   play(name, opts?)                 Fire a one-shot from SFX. opts: { volume = 1, pitch = 1, pan = 0 (-1..1),
//                                     intensity = 0.5 (0..1, sound-specific: how hard / big), delay = 0 (seconds) }.
//                                     Unknown names warn once and never throw.
//   startLoop(name, opts?)            Start (or re-target) a continuous layer from LOOPS. opts: { volume = 1, fade = 1 }
//   stopLoop(name, opts?)             opts: { fade = 1 }
//   setLoopVolume(name, volume, fade = 0.5)
//   playMusic(track, opts?)           Cross-fade to a track from MUSIC. opts: { fade = 2, volume = 1 }
//   stopMusic(opts?)                  opts: { fade = 2 }
//   setMusicIntensity(0..1)           Adaptive layer amount (the 'flood' track builds as the water rises).
//   setAmbience(name, opts?)          Cross-fade the environmental bed to a preset from AMBIENCES. opts: { fade = 2 }
//   setUnderwater(bool)               Muffle the whole mix (camera below the surface).
//   setFlood(0..1)                    How flooded the cabin is - drives the interior water bed in 'cabinFlood'.
//   stopAll(opts?)                    Fade everything out (state changes). opts: { fade = 0.5 }. Also silences speech.
//   say(text, opts?)                  Speak a line of narration or dialogue (voice.js: the browser's speech synthesis,
//                                     no audio files). opts: { role?, speaker?, urgent?, onStart?, onEnd? }. role 'hero'
//                                     speaks with a woman's or a man's voice to match the player's chosen character; with
//                                     no role and no speaker the narrator speaks. onStart / onEnd(how) report when the
//                                     line becomes audible and when it is over (UI.showSubtitle hangs the text on them).
//                                     Never throws; silent while muted.
//   stopSpeech()                      Cut speech off (film skipped, state change).      speaking: a line is spoken / waiting
//   voice: VoiceOver                  The speech component (voice.log lists the last lines requested, for tests).
//   update(dt)
//
// THE SCENE (scenes.js, director.js, score.js; all optional for callers)
//   setContext({ part, beat, phase }) What the level is doing, once a frame (PartBase._beginFrame calls it with
//                                     part = the state name, 'level5'). Parts 1 and 2, which predate PartBase, are
//                                     read from game.state.level by update(). While a scene is reported:
//                                     - the adaptive score (score.js) plays instead of the underscore tracks 'tension'
//                                       and 'flood' (the waltz, a gramophone in the story, plays with the score kept low
//                                       under it; 'title' and 'triumph' are untouched); stopMusic() still silences it;
//                                     - the place's bed (ambiences.js 'drowned', 'shaft' ...) plays instead of the
//                                       requested ambience, and every sound effect rings in that place's reverb;
//                                     - setMusicIntensity() nudges the energy within the scene's state;
//                                     - stingers play on beat and phase changes (the table names them);
//                                     - 'sting', 'objective', 'levelComplete', 'gameOver' are pitched into the score's
//                                       key (and the first three placed on its half beat when one is near); 'impact',
//                                       'rumble', 'groan' nudged onto its chord; loud effects duck the music.
//                                     The requested state (music, ambience, history) reads exactly as before.
//                                     stopAll() forgets the scene. Unknown parts, beats and phases fall back (scenes.js).
//   scene                             { part, beat, phase, state, place, energy, key } or null
//   cue(name, opts?)                  A stinger: 'done' | 'near' | 'scare' | 'end' | 'death' (score.js CUES).
//
// ADDITIONS
//   dispose()                         Close the context and remove the unlock listeners.
//   history: string[]                 Last 200 requests, newest last ('sfx:bell', 'loop:ocean', 'music:waltz',
//                                     'ambience:deck') - lets tests assert that sounds were requested.
//   ambience / music / musicIntensity / flood / underwater / loops (Map name -> volume): the requested state.
//   core: AudioCore | null            The live engine once the context exists (for debugging and the sandbox).
//
// NOTES
//   - Loops started with startLoop() are independent of the loops inside an ambience preset (a preset filters
//     its layers for its space, e.g. the alarm muffled through the cabin walls).
//   - stopAll() leaves interface sounds (uiMove ... levelComplete, gameOver) to finish, so a stinger fired just
//     before a state change is not cut off.
//   - 'triumph' plays once (about 9 s) and then ends by itself; the other tracks loop.
//   - The music clock queues notes LOOKAHEAD (0.2 s) ahead of the audio clock from update(dt).
// =====================================================================================================

import { clamp } from '../core/mathx.js';
import { DEBUG } from '../core/debug.js';
import { AudioCore } from './core.js';
import { VoiceOver } from './voice.js';
import { SceneDirector } from './director.js';
import { CUES } from './score.js';

/** Underscore tracks the adaptive score stands in for while a level reports its scene (the waltz, the title and the
 * triumph are left alone: the waltz is a gramophone in the story, and the score keeps low under it). */
const UNDERSCORE = new Set(['tension', 'flood']);

/** One-shot sound names accepted by play(). */
export const SFX = [
  // interface
  'uiMove', 'uiConfirm', 'uiBack', 'objective', 'prompt',
  // exterior / cinematic
  'bell', 'horn', 'sting', 'impact', 'scrape', 'iceCrack', 'iceChunk', 'rumble', 'steam', 'rocket', 'rocketBurst',
  // cabin
  'creak', 'groan', 'lightFlicker', 'drip', 'splash', 'stepDry', 'stepWet', 'stepWade',
  'doorRattle', 'doorThump', 'woodCrack', 'doorBurst', 'waterSurge', 'gasp', 'heartbeat', 'bubbles',
  'doorKnock', 'hammer', 'chalk', 'glassCrack', 'glassBurst', 'wardrobePull', 'wardrobeOpen',
  // chapter 3: the fire, the wireless room
  'cough', 'keyTap', 'arc',
  // stingers
  'levelComplete', 'gameOver',
];

/** Continuous layers accepted by startLoop(). */
export const LOOPS = [
  'ocean', 'wind', 'engine', 'crowd', 'panic', 'alarm', 'waterRush', 'drips', 'fire', 'hose', 'spark',
  // the places of the ship (scenes.js beds)
  'hull', 'lap', 'falls', 'valve', 'crackle', 'rigging', 'shaft',
]; // prettier-ignore

/** Music tracks accepted by playMusic(). */
export const MUSIC = ['title', 'waltz', 'tension', 'flood', 'triumph'];

/**
 * Ambience presets accepted by setAmbience():
 *   silence     nothing
 *   title       soft sea and wind under the title screen
 *   sea         open ocean at night seen from off the ship: waves, wind, distant engine thrum
 *   deck        on the promenade: sea, wind, engine hum, murmur of passengers
 *   seaAfter    after the collision: engines stopped, wind, waves, venting steam, far-off alarm bell
 *   cabinCalm   inside the cabin before the collision: muffled engine hum, faint creaks
 *   cabinFlood  the flooding cabin: rushing water (scaled by setFlood), groaning hull, muffled alarm and shouting, drips
 */
export const AMBIENCES = [
  'silence', 'title', 'sea', 'deck', 'seaAfter', 'cabinCalm', 'cabinFlood',
  // the places of the ship (the scene table picks them; scenes.js)
  'cabin', 'corridor', 'lobby', 'lobbyFlood', 'shaft', 'stairHall', 'drowned', 'wireless', 'roof', 'boatDeck', 'openSea',
  'dawn', 'dawnHush',
]; // prettier-ignore

const audioContextClass = () =>
  typeof window === 'undefined' ? null : window.AudioContext || window.webkitAudioContext || null;

/** Browsers only let a context start after a user gesture; creating one earlier just logs a warning. */
const mayStart = () =>
  typeof navigator === 'undefined' || !navigator.userActivation || navigator.userActivation.hasBeenActive;

export class AudioEngine {
  constructor(game) {
    this.game = game;
    this.history = [];
    this.ctx = null;
    /** @type {AudioCore | null} */
    this.core = null;
    this._Ctor = audioContextClass();
    this._muted = false;
    this._volume = 1;
    this._paused = false;
    this._unlocked = false;
    this._warned = new Set();
    this.ambience = 'silence';
    this.music = null;
    this._musicVolume = 1;
    this.musicIntensity = 0;
    this.flood = 0;
    this.underwater = false;
    /** @type {Map<string, number>} */
    this.loops = new Map();
    /** What the level is doing, turned into a score state and a bed (director.js, scenes.js). */
    this.director = new SceneDirector();
    this._frame = 0;
    this._ctxFrame = -1;
    this._stoppedLevel = null;
    this.voice = new VoiceOver();
    // No voices: the story is told in subtitles (the owner's decision). The speech code stays, behind ?voice=1.
    this.voice.enabled = DEBUG.voice === true;

    this._onGesture = () => {
      this.unlock();
    };
    if (this._Ctor) {
      for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, this._onGesture, true);
    }
  }

  _note(kind, name) {
    this.history.push(`${kind}:${name}`);
    if (this.history.length > 200) this.history.shift();
  }

  _known(list, kind, name) {
    if (list.includes(name)) return true;
    if (!this._warned.has(`${kind}:${name}`)) {
      this._warned.add(`${kind}:${name}`);
      console.warn(`[audio] unknown ${kind} "${name}"`);
    }
    return false;
  }

  async unlock() {
    if (!this._Ctor) return false;
    try {
      if (!this.ctx) {
        if (!mayStart()) return false;
        this.ctx = new this._Ctor({ latencyHint: 'interactive' });
        this.core = new AudioCore(this.ctx);
        this._applyState();
      }
      if (this._paused) await this.ctx.suspend();
      else if (this.ctx.state !== 'running') await this.ctx.resume();
      this._unlocked = this.ctx.state === 'running' || this._paused;
    } catch {
      this._unlocked = false;
    }
    if (this._unlocked) this._removeListeners();
    return this._unlocked;
  }

  /** Bring a freshly created core up to the state requested so far. */
  _applyState() {
    const core = this.core;
    core.setMasterGain(this._muted ? 0 : this._volume, 0);
    core.setFlood(this.flood);
    core.setMusicIntensity(this.musicIntensity);
    if (this.underwater) core.setUnderwater(true, 0);
    const plan = this.director.plan;
    core.setAmbience(this._bedFor(plan), { fade: 1.5 });
    for (const [name, volume] of this.loops) core.startLoop(name, { volume, fade: 1.5 });
    if (this.music && !(plan && UNDERSCORE.has(this.music))) core.playMusic(this.music, { volume: this._musicVolume, fade: 1.5 });
    this._sync(plan);
  }

  // ------------------------------------------------------------------------------------------- the scene

  /**
   * What the level is doing: { part, beat, phase }. Called once a frame (PartBase._beginFrame). part may be a number
   * or a state name ('level5'). While a level reports its scene the adaptive score stands in for the underscore
   * tracks ('tension', 'flood') and the place's bed for the requested ambience; every other call works as before,
   * and the requested state (music, ambience, history) reads exactly as it did. Never throws.
   */
  setContext(ctx) {
    try {
      this.director.setContext(ctx);
      this._ctxFrame = this._frame;
    } catch {
      /* a context is never worth a crash */
    }
  }

  /** The scene being played: { part, beat, phase, state, place, energy, key } or null. */
  get scene() {
    return this.director.plan;
  }

  /** A stinger from the score, in its key and on its beat: 'done' | 'near' | 'scare' | 'end' | 'death'. */
  cue(name, opts = {}) {
    if (!CUES.includes(name)) return;
    this._note('cue', name);
    if (this._live()) this.core.cue(name, opts);
  }

  _bedFor(plan) {
    return plan && plan.place && AMBIENCES.includes(plan.place) ? plan.place : this.ambience;
  }

  /** Bring the core's music and bed into line with the requested state and the scene. */
  _sync(plan) {
    const core = this.core;
    if (!core) return;
    const req = this.music;
    const underscore = req !== null && UNDERSCORE.has(req);
    // `hold` (an ending): the score plays on although the level has stopped its music
    if (plan && (underscore || (plan.hold && req === null))) {
      // whatever track was playing gives way (as playMusic() always made the last track give way)
      if (core.music && !core.music.finished) core.stopMusic({ fade: 2.5 });
      // `quiet`: something must be found by ear (Part 9's helicopter): thin and low
      core.setScore(plan, { under: !!plan.quiet });
    } else {
      // no scene (or the level asked for silence, or for another track): the requested track as before
      if (underscore && !core.music) core.playMusic(req, { volume: this._musicVolume, fade: 2 });
      core.setScore(plan && req ? plan : null, { under: true });
    }
    core.setAmbience(this._bedFor(plan), { fade: 3 });
  }

  _removeListeners() {
    if (typeof window === 'undefined') return;
    for (const type of ['keydown', 'pointerdown']) window.removeEventListener(type, this._onGesture, true);
  }

  get unlocked() {
    return this._unlocked;
  }

  get muted() {
    return this._muted;
  }

  setMuted(muted) {
    this._muted = !!muted;
    this.voice.setMuted(this._muted);
    this.core?.setMasterGain(this._muted ? 0 : this._volume, 0.15);
  }

  setMasterVolume(v) {
    this._volume = clamp(Number(v) || 0);
    this.voice.setVolume(this._volume);
    if (!this._muted) this.core?.setMasterGain(this._volume, 0.1);
  }

  setPaused(paused) {
    this._paused = !!paused;
    this.voice.setPaused(this._paused);
    if (!this.ctx) return;
    const done = this._paused ? this.ctx.suspend() : this._unlocked ? this.ctx.resume() : null;
    done?.catch(() => {});
  }

  play(name, opts = {}) {
    if (!this._known(SFX, 'sfx', name)) return;
    this._note('sfx', name);
    if (!this._live()) return;
    this.core.play(name, opts);
    // the score's own stingers under the interface's: a chapter's end, a death
    if (this.director.plan) {
      if (name === 'levelComplete') this.core.cue('end', { intensity: 0.8 });
      else if (name === 'gameOver') this.core.cue('death', { intensity: 0.8 });
    }
  }

  startLoop(name, opts = {}) {
    if (!this._known(LOOPS, 'loop', name)) return;
    this._note('loop', name);
    this.loops.set(name, opts.volume ?? 1);
    this.core?.startLoop(name, opts);
  }

  stopLoop(name, opts = {}) {
    this.loops.delete(name);
    this.core?.stopLoop(name, opts);
  }

  setLoopVolume(name, volume, fade = 0.5) {
    if (!this.loops.has(name)) return;
    this.loops.set(name, volume);
    this.core?.setLoopVolume(name, volume, fade);
  }

  playMusic(track, opts = {}) {
    if (!this._known(MUSIC, 'music', track)) return;
    this._note('music', track);
    this.music = track;
    this._musicVolume = opts.volume ?? 1;
    const plan = this.director.plan;
    if (!(plan && UNDERSCORE.has(track))) this.core?.playMusic(track, opts);
    if (plan) this._sync(plan);
  }

  stopMusic(opts = {}) {
    this.music = null;
    this.core?.stopMusic(opts);
    if (this.director.plan) this._sync(this.director.plan);
  }

  setMusicIntensity(v) {
    this.musicIntensity = clamp(Number(v) || 0);
    this.core?.setMusicIntensity(this.musicIntensity);
  }

  setAmbience(name, opts = {}) {
    if (!this._known(AMBIENCES, 'ambience', name)) return;
    this._note('ambience', name);
    this.ambience = name;
    const plan = this.director.plan;
    if (!(plan && plan.place)) this.core?.setAmbience(name, opts);
  }

  setUnderwater(on) {
    this.underwater = !!on;
    this.core?.setUnderwater(this.underwater);
  }

  setFlood(v) {
    this.flood = clamp(Number(v) || 0);
    this.core?.setFlood(this.flood);
  }

  stopAll(opts = {}) {
    this.loops.clear();
    this.music = null;
    this.ambience = 'silence';
    this.voice.stop();
    // the level is being left: forget its scene, and do not pick it up again from the level while it fades
    this.director.clear();
    this._stoppedLevel = this.game?.state?.level ?? null;
    this.core?.stopAll(opts);
  }

  /** Speak a line (see voice.js). Returns true when it was accepted for speaking. */
  say(text, opts = {}) {
    const spoken = this.voice.say(text, opts);
    const last = this.voice.log[this.voice.log.length - 1];
    if (last) this._note('voice', last.role);
    return spoken;
  }

  stopSpeech() {
    this.voice.stop();
  }

  /** A line is being spoken or waiting its turn. */
  get speaking() {
    return this.voice.speaking;
  }

  update(dt) {
    this._updateScene(dt);
    if (this.core && this.ctx.state === 'running') this.core.update(dt);
    // a one-shot track ('triumph') ended (an underscore track replaced by the score is still requested)
    if (this.music && this.core && !this.core.music && !(this.director.plan && UNDERSCORE.has(this.music))) this.music = null;
  }

  _updateScene(dt) {
    try {
      // Parts 1 and 2 predate PartBase and report nothing: read their beat and phase from the running state
      if (this._ctxFrame !== this._frame) {
        const g = this.game;
        const level = g?.state?.level;
        if (level && level !== this._stoppedLevel && !level._disposed && typeof level.beat === 'string' && /^level\d+$/.test(g.stateName || '')) {
          this.director.setContext({ part: g.stateName, beat: level.beat, phase: level.phase });
        }
      }
      const had = !!this.director.plan;
      const plan = this.director.update(dt, this.musicIntensity);
      if (plan || had) this._sync(plan);
      for (const c of this.director.takeCues()) {
        this._note('cue', c.name);
        if (this._live()) this.core.cue(c.name, { intensity: c.intensity });
      }
    } catch (err) {
      if (!this._warned.has('scene')) {
        this._warned.add('scene');
        console.warn('[audio] scene', err);
      }
    }
    this._frame++;
  }

  _live() {
    return !!this.core && this._unlocked && this.ctx.state === 'running';
  }

  dispose() {
    this._removeListeners();
    this.voice.dispose();
    this.core?.dispose();
    this.ctx?.close().catch(() => {});
    this.core = null;
    this.ctx = null;
    this._unlocked = false;
  }
}
