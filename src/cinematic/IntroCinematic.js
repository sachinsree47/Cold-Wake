// =====================================================================================================
// IntroCinematic - the opening film: the voyage, the iceberg, the collision, the ship starting to sink.
// It ends on the hero asleep in his flooding cabin; Level 1 takes over from there with the wake-up.
//
// CONTRACT
//   new IntroCinematic(game)
//   async build()                     construct every set the film needs
//   scene, camera                     what to render right now (getters; may change from shot to shot)
//   duration: number                  total running time in seconds
//   time: number                      current playhead
//   finished: boolean                 true once the film has played out (or was skipped and has faded out)
//   start()                           begin playback from 0 (or from DEBUG.t when ?t= is given)
//   seek(t)                           jump the playhead (deterministic: the picture at time t must not depend on history)
//   skip()                            player asked to skip: fade out quickly, then set finished
//   update(dt)
//   dispose()
//
// HOW IT IS MADE
//   Two sets, built once: SeaStage (ocean, the Meridian, the berg, passengers, lookout, falling ice) and CabinStage
//   (C-47, Elias asleep, the flood). shots.js holds the ordered shot list - each shot poses the camera as a pure
//   function of film time - and the cue sheet of one-off events (sound, subtitles, fades, the impact) that fire as
//   the playhead crosses them. timeline.js has the clock, script.js the words.
//   Only particles, the floating props and sounds depend on history; everything else is recomputed from `time`.
// =====================================================================================================

import { DEBUG } from '../core/debug.js';
import { clamp, piecewise } from '../core/mathx.js';
import { fill } from '../core/profile.js';
import { SeaStage } from './SeaStage.js';
import { CabinStage } from './CabinStage.js';
import { SHOTS, CUES } from './shots.js';
import { T } from './timeline.js';

const BLOOM = {
  sea: { strength: 0.8, radius: 0.7, threshold: 0.7 },
  cabin: { strength: 0.35, radius: 0.5, threshold: 0.85 },
};

// The rumble under the long scrape (shake floor, 0..1).
const RUMBLE = [[T.impact - 0.01, 0], [T.impact, 0.72], [T.impact + 3, 0.58], [T.impact + 5.5, 0.2], [T.after, 0]]; // prettier-ignore
// Jolts on top of it [film time, trauma]: the blow, the ice cracking off, a second bite of the spur, the lurch.
// The shake is a pure function of film time (trauma decays like core/shake.js), so a seek lands on the same picture.
const JOLTS = [[T.impact, 1], [T.impact + 0.7, 0.85], [T.impact + 2.2, 0.8], [T.deckIce + 0.9, 0.7], [T.jolt + 0.45, 0.75]]; // prettier-ignore
const DECAY = 1.3;
const SHAKE_HZ = 19;

export class IntroCinematic {
  constructor(game) {
    this.game = game;
    this.duration = T.end;
    this.time = 0;
    this.finished = false;
    this._skipping = false;
    this._disposed = false;
    this._shot = -1;
    this._stage = null;
    this._jump = true;
    this.sea = new SeaStage(game);
    this.cabin = new CabinStage(game);
    this._rig = { camera: null, sea: this.sea, cabin: this.cabin };
  }

  async build() {
    this.sea.build();
    this.cabin.build();
    this._pose(0);
  }

  get scene() {
    return (this._stage === 'cabin' ? this.cabin : this.sea).scene;
  }

  get camera() {
    return (this._stage === 'cabin' ? this.cabin : this.sea).camera;
  }

  start() {
    this.time = 0;
    this.finished = false;
    this.game.ui.setLetterbox(true);
    this.seek(DEBUG.t > 0 ? DEBUG.t : 0);
  }

  seek(t) {
    this.time = clamp(t, 0, this.duration);
    this._jump = true;
    if (this._disposed) return;
    const { ui } = this.game;
    this._clearText();
    // restore the stateful cues (ambience, music, fade) to what they would be at this time
    const latest = new Map();
    for (const cue of CUES) if (cue.state && cue.t <= this.time) latest.set(cue.state, cue);
    for (const cue of latest.values()) {
      if (cue.state === 'fade') this._seekFade(cue);
      else cue.run(this);
    }
    for (const cue of CUES) {
      const left = cue.dur ? cue.t + cue.dur - this.time : 0;
      if (cue.t <= this.time && left > 1) cue.run(this, left);
    }
    if (this.time > 3) ui.showSkipHint('ENTER  Skip');
    this._pose(0);
  }

  /** A seek into the middle of a timed fade lands at the opacity playback would have reached, and finishes it. */
  _seekFade(cue) {
    const fades = CUES.filter((c) => c.state === 'fade');
    const prev = fades[fades.indexOf(cue) - 1];
    const k = cue.secs > 0 ? clamp((this.time - cue.t) / cue.secs) : 1;
    this.fade(prev ? prev.level + (cue.level - prev.level) * k : cue.level, 0);
    if (k < 1) this.fade(cue.level, cue.secs * (1 - k));
  }

  skip() {
    if (this._skipping || this.finished || this._disposed) return;
    this._skipping = true;
    this._clearText();
    // the film's sounds go with its picture: nothing (a bell, the impact's rumble) may ring on into the level
    this.game.audio.stopAll({ fade: 0.45 });
    this.game.ui.fade(1, 0.45).then(() => {
      if (!this._disposed) this.finished = true;
    });
  }

  // ------------------------------------------------------------------------------------------ cue helpers

  /** Take any subtitle and title card off the screen (an empty zero-length card replaces the current one). */
  _clearText() {
    const { ui } = this.game;
    ui.clearSubtitle();
    if (ui.state.card) ui.showCard({ title: '', duration: 0 });
  }

  fade(opacity, seconds) {
    this.game.ui.fade(opacity, seconds);
  }

  // Tokens such as {full} are resolved here, when a line or card goes on screen: the profile is the player's
  // choice at that moment, not what it was when the cue sheet was built.
  card(opts) {
    const o = { ...opts };
    for (const key of ['kicker', 'title', 'subtitle']) if (typeof o[key] === 'string') o[key] = fill(o[key]);
    this.game.ui.showCard(o);
  }

  /** A line of the film: narration when there is no speaker (spoken by the narrator's voice), else that speaker. */
  say(text, duration, speaker) {
    this.game.ui.showSubtitle(fill(text), speaker ? { speaker, duration } : { duration });
  }

  /** Ice meets steel. (The shake itself is JOLTS, a function of film time.) */
  strike() {
    this.game.audio.play('impact', { intensity: 1 });
  }

  /** The second lurch, felt on the promenade. */
  lurch() {
    const { game } = this;
    game.audio.play('groan', { intensity: 0.9 });
    game.audio.play('creak', { intensity: 0.8, delay: 0.4 });
  }

  // ------------------------------------------------------------------------------------------ playback

  _shotIndex(t) {
    let k = 0;
    for (let i = 0; i < SHOTS.length; i++) if (SHOTS[i].t0 <= t) k = i;
    return k;
  }

  _pose(dt) {
    const t = this.time;
    const index = this._shotIndex(t);
    const shot = SHOTS[index];
    const jump = this._jump || index !== this._shot;
    this._jump = false;
    this._shot = index;
    const bloom = shot.bloom || BLOOM[shot.stage];
    if (shot.stage !== this._stage || bloom !== this._bloom) {
      this._stage = shot.stage;
      this._bloom = bloom;
      this.game.setBloom(bloom);
    }
    const u = clamp((t - shot.t0) / (shot.t1 - shot.t0));
    const stage = shot.stage === 'cabin' ? this.cabin : this.sea;
    const camera = stage.camera;
    this._rig.camera = camera;
    if (camera.aspect !== this.game.viewport.aspect) {
      camera.aspect = this.game.viewport.aspect;
      camera.updateProjectionMatrix();
    }

    if (shot.stage === 'sea') {
      this.sea.pose(t, jump);
      this.sea.poseCast(shot.cast || null, t, jump);
      shot.frame(this._rig, t, u);
      this._shake(camera, shot.shake);
      this.sea.update(jump ? 0 : dt, t, camera);
    } else {
      if (jump || this.cabin.mood !== shot.mood) this.cabin.setMood(shot.mood);
      this.cabin.pose(t);
      shot.frame(this._rig, t, u);
      this._shake(camera, shot.shake);
      this.cabin.update(jump ? 0 : dt, t);
    }
  }

  /** Shake trauma 0..1 at film time t: the scrape's rumble floor and the decaying jolts. */
  traumaAt(t) {
    let k = piecewise(RUMBLE, t);
    for (const [tj, amount] of JOLTS) if (t >= tj) k = Math.max(k, amount - DECAY * (t - tj));
    return clamp(k);
  }

  /** The core shake's noise, scaled for the distance of this shot, driven by film time (not by history). */
  _shake(camera, scale) {
    const shake = this.game.shake;
    if (!scale) return;
    const trauma = this.traumaAt(this.time);
    const k = trauma * trauma;
    if (k <= 0.0001) return;
    const t = this.time * SHAKE_HZ;
    const nx = Math.sin(t) * 0.6 + Math.sin(t * 2.37 + 1.3) * 0.4;
    const ny = Math.sin(t * 1.31 + 4.1) * 0.6 + Math.sin(t * 2.93 + 0.4) * 0.4;
    const nr = Math.sin(t * 0.83 + 2.2) * 0.6 + Math.sin(t * 1.91 + 5.0) * 0.4;
    camera.translateX(nx * shake.maxOffset * k * scale[0]);
    camera.translateY(ny * shake.maxOffset * k * scale[0]);
    camera.rotateZ(nr * shake.maxAngle * k * scale[1]);
    camera.rotateX(ny * shake.maxAngle * 0.5 * k * scale[1]);
  }

  update(dt) {
    if (this.finished || this._disposed) return;
    const prev = this.time;
    this.time = Math.min(this.duration, this.time + dt);
    // once skipped, no cue may fire under the fade-out (a line, a sound, a fade that would undo the skip's)
    if (dt > 0 && !this._skipping) for (const cue of CUES) if (cue.t > prev && cue.t <= this.time) cue.run(this);
    this._pose(dt);
    if (this.time >= this.duration && !this._skipping) {
      this._skipping = true;
      this.finished = true;
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const { ui, shake } = this.game;
    this._clearText();
    ui.showSkipHint(null);
    shake.reset();
    this.sea.dispose();
    this.cabin.dispose();
  }
}
