// SequenceTask - press given keys in order, each within a time window of the one before. A wrong or late key
// starts the sequence again. Used for the fire door (S, F, W) and for loading the flare gun (S, F, W).
//
//   new SequenceTask({ keys = ['S', 'F', 'W'], window = 1, ignore = ['Shift', 'Space'] })
//   index: how many keys of the sequence are in      expected: the key wanted next
//   remaining: seconds left to press it (Infinity before the first key)      restarts: times it started again
//   slip kinds: 'wrong' (another key), 'late' (the window ran out). Both restart the sequence.
//   Keys in `ignore` neither advance nor break the sequence.
// See Task.js for the members every task has.

import { Task, TASK_KEYS } from './Task.js';

export class SequenceTask extends Task {
  constructor({ keys = ['S', 'F', 'W'], window = 1, ignore = ['Shift', 'Space'] } = {}) {
    super();
    this.sequence = keys.slice();
    this.window = window;
    this._others = TASK_KEYS.filter((k) => !ignore.includes(k));
    this.reset();
  }

  reset() {
    super.reset();
    this.index = 0;
    this.restarts = 0;
    this._t = 0; // seconds since the last correct key
  }

  get expected() {
    return this.complete || this.failed ? null : this.sequence[this.index];
  }

  get remaining() {
    return this.index === 0 ? Infinity : Math.max(0, this.window - this._t);
  }

  step(dt, snap) {
    const h = this._begin(dt);
    if (this.complete || this.failed) return this;
    if (this.index > 0) {
      this._t += h;
      if (this._t > this.window) {
        this._restart('late');
        return this;
      }
    }
    const want = this.sequence[this.index];
    if (snap.pressed[want] > 0) {
      this.index++;
      this._t = 0;
      this._hit();
      this.progress = this.index / this.sequence.length;
      if (this.index >= this.sequence.length) this._finish();
      return this;
    }
    for (const k of this._others) {
      if (k !== want && snap.pressed[k] > 0) {
        // a stray key before the sequence has begun costs nothing; once begun it breaks it
        if (this.index > 0) this._restart('wrong');
        else this._slip('wrong');
        break;
      }
    }
    return this;
  }

  _restart(kind) {
    this.index = 0;
    this._t = 0;
    this.progress = 0;
    this.restarts++;
    this._slip(kind);
  }

  keys() {
    const want = this.expected;
    return this.sequence.map((key, i) => ({ key, state: key === want && i === this.index ? 'next' : 'idle' }));
  }
}
