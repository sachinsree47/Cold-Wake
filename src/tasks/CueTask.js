// CueTask - a ride: things come at the rider one after another on a fixed timeline, and each has one answer
// (hold on, pull someone clear, duck, jump). The lift car shooting up its shaft; later, anything else that is a
// sequence of things to react to rather than a job to work at.
//
//   new CueTask({ duration, cues })
//     duration   seconds the ride lasts
//     cues       [{ id, at, key, hold = false, warn = 0.8, window = 0.6, early = 0.25, fatal = false }], sorted by `at`
//                  at       seconds into the ride at which the thing arrives
//                  key      a task key ('Shift', 'S', 'F', 'Space', 'A', 'D', 'W') or 'M' (the mouse button)
//                  hold     true: the key must be DOWN from `at` (plus `early` seconds of grace) to the end of the
//                           window. false: it must be PRESSED once between `at - early` and the end of the window
//                  warn     seconds of warning before `at`
//                  fatal    missing it ends the ride (failed)
//   step(dt, snap)
//   active       the cue being warned of or answered now ({ id, key, hold, ... }) or null
//   state        'idle' | 'warn' | 'open'
//   closing      1 at the start of the warning .. 0 at `at` (for a closing ring); 0 while open
//   answered     the open cue has been answered (press cues), or is being answered so far (hold cues)
//   results      { [id]: 'ok' | 'missed' } as they are decided
//   Events: cue 'warn' | 'open' (cueId says which); hit (a cue answered: hitId); slip <id> (a cue missed)
//   progress = time / duration; complete at the end (even with misses, unless one was fatal).

import { Task } from './Task.js';

export class CueTask extends Task {
  constructor({ duration = 1, cues = [] } = {}) {
    super();
    this.duration = duration;
    this.cues = cues.map((c) => ({ hold: false, warn: 0.8, window: 0.6, early: 0.25, fatal: false, ...c }));
    this.reset();
  }

  reset() {
    super.reset();
    this.active = null;
    this.state = 'idle';
    this.closing = 0;
    this.answered = false;
    this.results = {};
    this.cueId = null;
    this.hitId = null;
    this._i = 0; // the next cue to decide
    this._warned = false;
    this._opened = false;
    this._pressed = false;
    this._broken = false; // a hold cue let go of
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.cueId = null;
    this.hitId = null;
    if (this.complete || this.failed) return this;
    const t = this.time;
    const c = this.cues[this._i];
    this.active = null;
    this.state = 'idle';
    this.closing = 0;
    if (c) {
      const down = c.key === 'M' ? !!snap.down.M : !!snap.down[c.key];
      const pressed = c.key === 'M' ? snap.pressed.M > 0 : snap.pressed[c.key] > 0;
      const end = c.at + c.window;
      if (t >= c.at - c.warn) {
        this.active = c;
        if (!this._warned) {
          this._warned = true;
          this.cue = 'warn';
          this.cueId = c.id;
        }
        if (t < c.at) {
          this.state = 'warn';
          this.closing = c.warn > 0 ? Math.min(1, (c.at - t) / c.warn) : 0;
        } else {
          this.state = 'open';
          if (!this._opened) {
            this._opened = true;
            this.cue = 'open';
            this.cueId = c.id;
          }
        }
        if (c.hold) {
          if (t >= c.at + c.early && !down) this._broken = true;
          this.answered = t >= c.at && down && !this._broken;
        } else {
          if (pressed && t >= c.at - c.early) this._pressed = true;
          this.answered = this._pressed;
        }
        const decided = c.hold ? t >= end || this._broken : this._pressed || t >= end;
        if (decided) {
          const ok = c.hold ? !this._broken : this._pressed;
          this.results[c.id] = ok ? 'ok' : 'missed';
          if (ok) {
            this._hit();
            this.hitId = c.id;
          } else {
            this._slip(c.id);
            if (c.fatal) this.failed = true;
          }
          this._i++;
          this._warned = this._opened = this._pressed = this._broken = false;
          this.answered = false;
        }
      }
    }
    this.progress = Math.min(1, t / this.duration);
    if (!this.failed && t >= this.duration && this._i >= this.cues.length) this._finish();
    return this;
  }

  /** Skip the timeline on to `seconds` (a retry from part of the way through): earlier cues count as answered. */
  seek(seconds) {
    this.time = Math.max(0, seconds);
    while (this._i < this.cues.length && this.cues[this._i].at + this.cues[this._i].window <= this.time) {
      this.results[this.cues[this._i].id] = 'ok';
      this._i++;
    }
    this.progress = Math.min(1, this.time / this.duration);
  }

  keys() {
    const c = this.active;
    if (!c) return [];
    return [{ key: c.key === 'M' ? 'Mouse' : c.key, state: c.hold ? 'hold' : 'next' }];
  }
}
