// RhythmTask - press a key inside a window around each beat, so many beats in a row. Used for hauling the
// boat's rope: hold F to grip and press S on each shout of "Heave!", four times running.
//
//   new RhythmTask({ key = 'S', hold = 'F', beats = 4, interval = 1.6, window = 0.25, lead = 1.2 })
//     beats run for ever, `interval` seconds apart, the first `lead` seconds in; the task ends after `beats`
//     consecutive presses that each fall within `window` seconds of a beat
//   count: beats hit in a row so far      holding: the grip key is down (always true without `hold`)
//   beatIn: seconds until the next beat (for a pulsing prompt)
//   cue === 'beat' on the frame a beat falls (the shout)
//   slip kinds: 'offbeat' (pressed away from a beat), 'missed' (let a beat go by after starting),
//               'released' (let go of the grip). Each restarts the count.
// See Task.js for the members every task has.

import { Task } from './Task.js';

export class RhythmTask extends Task {
  constructor({ key = 'S', hold = 'F', beats = 4, interval = 1.6, window = 0.25, lead = 1.2 } = {}) {
    super();
    this.key = key;
    this.hold = hold || null;
    this.beats = Math.max(1, Math.round(beats));
    this.interval = interval;
    this.window = Math.min(window, interval * 0.45);
    this.lead = lead;
    this.reset();
  }

  reset() {
    super.reset();
    this.count = 0;
    this.holding = !this.hold;
    this._beat = 0; // index of the next beat to fall
    this._answered = -1; // index of the last beat that was pressed for
  }

  _beatTime(i) {
    return this.lead + i * this.interval;
  }

  get beatIn() {
    return Math.max(0, this._beatTime(this._beat) - this.time);
  }

  step(dt, snap) {
    const before = this.time;
    this._begin(dt);
    if (this.complete || this.failed) return this;
    const now = this.time;

    this.holding = !this.hold || !!snap.down[this.hold];
    if (!this.holding && this.count > 0) this._drop('released');

    // the beat falls (the shout); a long frame may cross more than one
    while (this._beatTime(this._beat) <= now) {
      if (this._beatTime(this._beat) > before || this._beat === 0) this.cue = 'beat';
      this._beat++;
    }
    // a beat whose window has closed without a press breaks a run already begun
    const last = this._beat - 1;
    if (last >= 0 && last > this._answered && now > this._beatTime(last) + this.window) {
      this._answered = last;
      if (this.count > 0) this._drop('missed');
    }

    if (snap.pressed[this.key] > 0 && this.holding) {
      // the nearest beat: the one just fallen or the one about to fall
      const prev = this._beat - 1;
      let hitBeat = -1;
      if (prev >= 0 && Math.abs(now - this._beatTime(prev)) <= this.window) hitBeat = prev;
      else if (Math.abs(this._beatTime(this._beat) - now) <= this.window) hitBeat = this._beat;
      if (hitBeat >= 0 && hitBeat > this._answered) {
        this._answered = hitBeat;
        this.count++;
        this._hit();
        this.progress = this.count / this.beats;
        if (this.count >= this.beats) this._finish();
      } else {
        this._drop('offbeat');
      }
    }
    return this;
  }

  _drop(kind) {
    this.count = 0;
    this.progress = 0;
    this._slip(kind);
  }

  keys() {
    const out = [];
    if (this.hold) out.push({ key: this.hold, state: 'hold' });
    const near = this.beatIn <= this.window || this.time - this._beatTime(this._beat - 1) <= this.window;
    out.push({ key: this.key, state: this.holding && near ? 'next' : 'idle' });
    return out;
  }
}
