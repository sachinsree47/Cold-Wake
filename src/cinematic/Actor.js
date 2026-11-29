// Actor - drives one Humanoid from a cue sheet so that its pose is a function of the film time.
//
//   const a = new Actor(humanoid, [{ t: 0, clip: 'stroll' }, { t: 4.2, clip: 'stumble', once: true }])
//   a.sync(t, jump)      t = film seconds. jump = true after a seek or a cut: the active cue is restarted without a
//                        blend and the clip is advanced to where it would be had it played from its cue time.
//                        During normal playback a new cue cross-fades in when the playhead crosses it.
//   a.update(dt)         advance the animation (call every frame the actor is on screen)
//
// One-shots resolve their promises internally; nothing here awaits them, so tearing the film down mid-clip is safe.

export class Actor {
  /**
   * @param {import('../characters/Humanoid.js').Humanoid} humanoid
   * @param {Array<{ t: number, clip: string, once?: boolean, fade?: number, speed?: number }>} cues sorted by t
   */
  constructor(humanoid, cues) {
    this.h = humanoid;
    this.cues = cues;
    this._active = -1;
  }

  _cueAt(t) {
    let k = 0;
    for (let i = 0; i < this.cues.length; i++) if (this.cues[i].t <= t) k = i;
    return k;
  }

  sync(t, jump) {
    const k = this._cueAt(t);
    if (!jump && k === this._active) return;
    const cue = this.cues[k];
    const opts = { fade: jump ? 0 : cue.fade ?? 0.35, speed: cue.speed ?? 1, restart: true };
    if (cue.once) this.h.playOnce(cue.clip, { ...opts, hold: true });
    else this.h.play(cue.clip, opts);
    if (jump) this.h.update(Math.max(0, t - cue.t));
    this._active = k;
  }

  update(dt) {
    this.h.update(dt);
  }
}
