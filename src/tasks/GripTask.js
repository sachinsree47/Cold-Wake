// GripTask - take hold of something with a hand and haul it in (the boy's hand through the roof hatch, the boy
// swept down the stairs, a door bolt).
//
// Two stages. REACH: the level tells the task how far the hand (the cursor) is from what it must take (snap.aim, in
// radii: <= 1 is on it); pressing the left button then takes hold. HELD: the button must stay down. Hauling is done by
// stroking the mouse the wanted way again and again, hand over hand (snap.pull: pixels moved that way this frame; the
// other way does not count against), or with the S key. Let the button up and the hold is lost: some of what was
// hauled in goes, and it must be taken hold of again. Optionally something hits the pair now and then (a surge): then
// nothing can be hauled, only held.
//
//   new GripTask({ perPx = 0.0016, perHit = 0.06, maxRate = 0.55, decay = 0.05, decayDelay = 0.8, drop = 0.35,
//                  surge = null })
//     perPx       progress per pixel of pull          perHit   progress per press of S (the keyboard's way)
//     maxRate     the most progress per second (a wild mouse does not finish it at once)
//     decay       progress lost per second once nothing has been hauled for decayDelay seconds (it slides back)
//     drop        progress lost when the hold is let go
//     surge       { first, every, warn, length } | null     seconds; while it runs nothing is gained
//   step(dt, snap)  reads snap.aim, snap.down.M, snap.pressed.M, snap.pull, snap.pressed.S
//   phase          'reach' | 'held'
//   pulling        this frame something was hauled in
//   cueState       'idle' | 'warn' | 'active'
//   Events: hit (hold taken, and each stroke that gains); slip 'miss' (a grab off the mark), 'released' (let go);
//           cue 'grip' (hold taken) | 'warn' | 'start' | 'end'
//   complete when progress reaches 1.

import { Task } from './Task.js';

export class GripTask extends Task {
  constructor({ perPx = 0.0016, perHit = 0.06, maxRate = 0.55, decay = 0.05, decayDelay = 0.8, drop = 0.35, surge = null } = {}) {
    super();
    this.perPx = perPx;
    this.perHit = perHit;
    this.maxRate = maxRate;
    this.decay = decay;
    this.decayDelay = decayDelay;
    this.drop = drop;
    this.surge = surge;
    this.reset();
  }

  reset() {
    super.reset();
    this.phase = 'reach';
    this.pulling = false;
    this.cueState = 'idle';
    this._idle = 0;
    this._stroke = 0; // progress gained since the last counted stroke
    this._bank = 0; // progress asked for and not yet paid out
    this._cueT = this.surge ? this.surge.first : Infinity;
    this._left = 0;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.pulling = false;
    if (this.complete || this.failed) return this;
    const down = !!snap.down.M;
    if (this.phase === 'reach') {
      if (snap.pressed.M > 0) {
        if (snap.aim <= 1) {
          this.phase = 'held';
          this._idle = 0;
          this._stroke = 0;
          this._hit();
          this.cue = 'grip';
        } else this._slip('miss');
      }
      return this;
    }
    // held
    this._stepSurge(h);
    if (!down) {
      this.phase = 'reach';
      this._bank = 0;
      this.progress = Math.max(0, this.progress - this.drop);
      this._slip('released');
      return this;
    }
    // The mouse gains what it pulls this frame, up to maxRate (a wild mouse does not finish the job at once). A tap
    // of S is one frame long, so what it is worth is banked and paid out, within the same rate, over the next frames.
    const cap = this.maxRate * Math.max(h, 1 / 120);
    const active = this.cueState === 'active';
    const mouse = Math.min(Math.max(0, Number(snap.pull) || 0) * this.perPx, cap);
    this._bank = active ? 0 : Math.min(Math.max(0.08, this.perHit), this._bank + (snap.pressed.S || 0) * this.perHit);
    const paid = Math.min(this._bank, cap - mouse);
    this._bank -= paid;
    const gain = active ? 0 : mouse + paid;
    if (gain > 0) {
      this.progress = Math.min(1, this.progress + gain);
      this.pulling = true;
      this._idle = 0;
      this._stroke += gain;
      if (this._stroke >= 0.07) {
        this._stroke = 0;
        this._hit();
      }
      if (this.progress >= 1) this._finish();
    } else {
      this._idle += h;
      const rate = this.cueState === 'active' ? this.decay * 2 : this._idle > this.decayDelay ? this.decay : 0;
      this.progress = Math.max(0, this.progress - rate * h);
    }
    return this;
  }

  /** The level says the hold has been torn away (a gust took the wire): as letting go, with a slip of this kind. */
  loose(kind = 'torn') {
    if (this.complete || this.failed || this.phase !== 'held') return;
    this.phase = 'reach';
    this._bank = 0;
    this.progress = Math.max(0, this.progress - this.drop);
    this._slip(kind);
  }

  _stepSurge(h) {
    const c = this.surge;
    if (!c) return;
    if (this.cueState === 'idle') {
      this._cueT -= h;
      if (this._cueT <= 0) {
        this.cueState = 'warn';
        this._left = c.warn;
        this.cue = 'warn';
      }
    } else if (this.cueState === 'warn') {
      this._left -= h;
      if (this._left <= 0) {
        this.cueState = 'active';
        this._left = c.length;
        this.cue = 'start';
      }
    } else {
      this._left -= h;
      if (this._left <= 0) {
        this.cueState = 'idle';
        this.cue = 'end';
        this._cueT = Math.max(0.5, c.every - c.warn - c.length);
      }
    }
  }

  keys() {
    if (this.phase === 'reach') return [{ key: 'Mouse', state: 'next' }];
    return [
      { key: 'Mouse', state: 'hold' },
      { key: 'S', state: this.cueState === 'active' ? 'idle' : 'next' },
    ];
  }
}
