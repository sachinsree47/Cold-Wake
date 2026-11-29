// HoldTapTask - hold one key and tap another N times; letting go of the held key resets the count.
// Used for the swollen wardrobe door: hold F to grip the handle, tap S three times to pull.
//
//   new HoldTapTask({ hold = 'F', tap = 'S', taps = 3, minInterval = 0.08 })
//   count: taps landed so far      holding: the held key is down
//   slip kinds: 'released' (the held key came up after at least one tap: the count restarts)
// See Task.js for the members every task has.

import { Task } from './Task.js';

export class HoldTapTask extends Task {
  constructor({ hold = 'F', tap = 'S', taps = 3, minInterval = 0.08 } = {}) {
    super();
    this.hold = hold;
    this.tap = tap;
    this.taps = Math.max(1, Math.round(taps));
    this.minInterval = minInterval; // taps closer together than this are one tap (key bounce)
    this.count = 0;
    this.holding = false;
    this._since = Infinity;
  }

  reset() {
    super.reset();
    this.count = 0;
    this.holding = false;
    this._since = Infinity;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    if (this.complete || this.failed) return this;
    this.holding = !!snap.down[this.hold];
    if (!this.holding) {
      if (this.count > 0) {
        this.count = 0;
        this.progress = 0;
        this._slip('released');
      }
      return this;
    }
    this._since += h;
    if (snap.pressed[this.tap] > 0 && this._since >= this.minInterval) {
      this._since = 0;
      this.count++;
      this._hit();
      this.progress = this.count / this.taps;
      if (this.count >= this.taps) this._finish();
    }
    return this;
  }

  keys() {
    return [
      { key: this.hold, state: 'hold' },
      { key: this.tap, state: this.holding ? 'next' : 'idle' },
    ];
  }
}
