// SceneDirector: turns what the level is doing (part, beat, phase, and its own music intensity) into what the score
// and the bed should be, frame by frame, and decides when a stinger is due. Pure logic (no Web Audio): AudioEngine
// applies the plan to the sound engine, and the tests drive it directly.
//
//   setContext({ part, beat, phase })   once a frame from the level (PartBase._beginFrame); never throws
//   clear()                             forget the context (stopAll: the level is being left)
//   update(dt, intensity) -> plan | null
//     plan = { part, beat, phase, state, place, energy, key }   (null: no level is reporting, the old behaviour)
//   takeCues() -> [{ name, intensity }]  stingers that became due this frame
//
// Energy never sits still for long: within a beat it grows slowly (the longer a danger lasts the harder it presses)
// and drifts on two slow waves, so no part holds one level throughout.

import { resolveScene } from './scenes.js';

/** Seconds without a setContext after which the context is dropped (a safety net: stopAll clears it anyway). */
const STALE = 2;
/** Least seconds between two stingers. */
const CUE_GAP = 2;

export class SceneDirector {
  constructor() {
    this.context = null;
    this.plan = null;
    this._age = 0;
    this._t = 0;
    this._inBeat = 0;
    this._last = null; // the context of the previous update
    this._cues = [];
    this._lastCue = -Infinity;
    this._lastScare = -Infinity;
  }

  setContext(ctx) {
    if (!ctx || typeof ctx !== 'object') return;
    this.context = {
      part: ctx.part,
      beat: typeof ctx.beat === 'string' ? ctx.beat : ctx.beat == null ? '' : String(ctx.beat),
      phase: typeof ctx.phase === 'string' ? ctx.phase : ctx.phase == null ? '' : String(ctx.phase),
    };
    this._age = 0;
  }

  clear() {
    this.context = null;
    this.plan = null;
    this._last = null;
    this._cues.length = 0;
  }

  /** A stinger wanted by name (audio.cue). */
  want(name, intensity = 0.7) {
    this._cues.push({ name, intensity });
  }

  takeCues() {
    return this._cues.splice(0);
  }

  update(dt, intensity = 0.5) {
    dt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this._t += dt;
    this._age += dt;
    if (!this.context || this._age > STALE) {
      this.plan = null;
      this._last = null;
      return null;
    }
    const ctx = this.context;
    let res;
    try {
      res = resolveScene(ctx, intensity);
    } catch {
      res = { part: 0, state: 'creep', place: null, energy: 0.5, key: 0, known: {} };
    }
    const last = this._last;
    const samePart = last && last.part === res.part;
    if (samePart && (last.beat !== ctx.beat || last.phase !== ctx.phase)) {
      this._inBeat = 0;
      if (ctx.phase !== 'dead' && ctx.phase !== 'complete') {
        // a phase that names a stinger wins; otherwise a new beat plays its own (or 'done')
        let cue;
        if (last.phase !== ctx.phase && res.phaseCue) cue = res.phaseCue;
        else if (last.beat !== ctx.beat) cue = res.beatCue === undefined ? 'done' : res.beatCue;
        if (cue) this._fire(cue, res.energy);
      }
    } else if (!samePart) this._inBeat = 0;
    this._inBeat += dt;
    this._last = { part: res.part, beat: ctx.beat, phase: ctx.phase };

    const t = this._t;
    const grow = Math.min(0.12, this._inBeat / 150);
    const drift = 0.05 * Math.sin((2 * Math.PI * t) / 47) + 0.03 * Math.sin((2 * Math.PI * t) / 29 + 1.3);
    const energy = Math.min(1, Math.max(0, res.energy + grow + drift));
    this.plan = { part: res.part, beat: ctx.beat, phase: ctx.phase, state: res.state, place: res.place, energy, key: res.key || 0, quiet: !!res.quiet, hold: !!res.hold }; // prettier-ignore
    return this.plan;
  }

  _fire(name, energy) {
    const t = this._t;
    if (t - this._lastCue < CUE_GAP && name !== 'scare') return;
    if (name === 'done' && t - this._lastScare < CUE_GAP) return;
    this._lastCue = t;
    if (name === 'scare') this._lastScare = t;
    this._cues.push({ name, intensity: 0.5 + 0.5 * energy });
  }
}
