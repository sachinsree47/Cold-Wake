// HoldReplyTask - hold one key for the whole scene and answer each cue with another key in time. Optional extra
// presses become available after a good answer, and an optional key must NOT be pressed at all.
// Used for holding the stairwell door shut: hold Shift throughout, press W each time the door bucks, slide the
// bolts with A and D after a good shove - and do not press F ("Open the door") however hard he bangs.
//
//   new HoldReplyTask({
//     hold = 'Shift', reply = 'W', window = 0.5,       seconds allowed to answer a cue
//     first = 1.5, every = 1.8,                         when the cues come (task time)
//     duration = 10,                                    seconds to hold out; the task is complete when they are up
//     extras = [],                                      keys that may each be pressed ONCE, within `extraWindow`
//     extraWindow = 1.2,                                seconds after a good answer (the bolts)
//     forbidden = null,                                 a key that loses the task at once when pressed
//     lateCost = 0.25, releaseRate = 0.7, recover = 0.08    integrity lost by a late answer, lost per second while
//   })                                                  the held key is up, and won back per second while it is held
//   integrity: 1..0     how shut the door still is; at 0 the task has failed
//   holding             the held key is down          pending: a cue is waiting for its answer
//   extrasDone: Set     the extra keys used so far    extra: this frame, the extra key just used (else null)
//   forbidden           may be changed while the task runs (the F prompt lights up only in the last ten seconds)
//   cue === 'buck' on the frame a cue comes
//   slip kinds: 'late' (no answer in time), 'released' (let go of the held key), 'forbidden' (pressed it: failed)
// See Task.js for the members every task has.

import { Task } from './Task.js';

export class HoldReplyTask extends Task {
  constructor(opts = {}) {
    super();
    this.hold = opts.hold || 'Shift';
    this.reply = opts.reply || 'W';
    this.window = opts.window ?? 0.5;
    this.first = opts.first ?? 1.5;
    this.every = opts.every ?? 1.8;
    this.duration = opts.duration ?? 10;
    this.extras = (opts.extras || []).slice();
    this.extraWindow = opts.extraWindow ?? 1.2;
    this.forbidden = opts.forbidden || null;
    this.lateCost = opts.lateCost ?? 0.25;
    this.releaseRate = opts.releaseRate ?? 0.7;
    this.recover = opts.recover ?? 0.08;
    this.reset();
  }

  reset() {
    super.reset();
    this.integrity = 1;
    this.holding = false;
    this.pending = false;
    this.extra = null;
    this.extrasDone = new Set();
    this._nextCue = this.first;
    this._cueAt = 0;
    this._goodAt = -Infinity;
    this._wasHolding = true; // so that not holding at the very start is reported once
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.extra = null;
    if (this.complete || this.failed) return this;

    if (this.forbidden && snap.pressed[this.forbidden] > 0) {
      this._slip('forbidden');
      this.failed = true;
      return this;
    }

    this.holding = !!snap.down[this.hold];
    if (this.holding) this.integrity = Math.min(1, this.integrity + this.recover * h);
    else {
      this.integrity -= this.releaseRate * h;
      if (this._wasHolding && this.time > 0.4) this._slip('released');
    }
    this._wasHolding = this.holding;

    if (!this.pending && this.time >= this._nextCue) {
      this.pending = true;
      this._cueAt = this._nextCue;
      this._nextCue += this.every;
      this.cue = 'buck';
    }
    if (this.pending) {
      if (snap.pressed[this.reply] > 0 && this.holding) {
        this.pending = false;
        this._goodAt = this.time;
        this._hit();
      } else if (this.time - this._cueAt > this.window) {
        this.pending = false;
        this.integrity -= this.lateCost;
        this._slip('late');
      }
    }

    if (this.time - this._goodAt <= this.extraWindow) {
      for (const k of this.extras) {
        if (snap.pressed[k] > 0 && !this.extrasDone.has(k)) {
          this.extrasDone.add(k);
          this.extra = k;
          break;
        }
      }
    }

    if (this.integrity <= 0) {
      this.integrity = 0;
      this.failed = true;
      return this;
    }
    this.progress = Math.min(1, this.time / this.duration);
    if (this.time >= this.duration) this._finish();
    return this;
  }

  keys() {
    const out = [{ key: this.hold, state: 'hold' }, { key: this.reply, state: this.pending ? 'next' : 'idle' }];
    const open = this.time - this._goodAt <= this.extraWindow;
    for (const k of this.extras) if (!this.extrasDone.has(k)) out.push({ key: k, state: open ? 'next' : 'idle' });
    if (this.forbidden) out.push({ key: this.forbidden, state: 'forbidden' });
    return out;
  }
}
