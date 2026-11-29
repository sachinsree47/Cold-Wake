// StrikeTask - blows with a tool swung in both hands (the fire axe on the gate's interlock, on the lift's brake).
//
// The mouse aims: the level tells the task how far the cursor is from the mark (snap.aim, in mark radii: <= 1 is on
// it). Holding the left button winds the blow up; letting go lets it fall. A blow counts when it falls on the mark
// with enough behind it. Optionally the mark is covered now and then (water coming down, the car shuddering): a blow
// that falls then is wasted.
//
//   new StrikeTask({ blows = 3, windup = 0.7, minPower = 0.55, hold = 1.6, cover = null })
//     blows      good blows needed
//     windup     seconds of holding to reach full power
//     minPower   the least power (0..1) that does anything
//     hold       seconds a full wind-up can be held before the arms give and it has to be begun again
//     cover      { first, every, warn, length } | null     seconds
//   step(dt, snap)  reads snap.down.M and snap.aim
//   power          0..1, how far the blow is wound up now
//   winding        the button is held
//   blowsLeft      good blows still needed
//   strength       this frame, when a blow has fallen: the power it fell with (0 otherwise)
//   cueState       'idle' | 'warn' | 'active'
//   Events: hit (a good blow); slip 'miss' (off the mark), 'weak' (not enough behind it), 'blocked' (covered),
//           'tired' (held too long); cue 'warn' | 'start' | 'end'
//   progress = good blows / blows; complete when none are left.

import { Task } from './Task.js';

export class StrikeTask extends Task {
  constructor({ blows = 3, windup = 0.7, minPower = 0.55, hold = 1.6, cover = null } = {}) {
    super();
    this.blows = Math.max(1, blows | 0);
    this.windup = windup;
    this.minPower = minPower;
    this.hold = hold;
    this.cover = cover;
    this.reset();
  }

  reset() {
    super.reset();
    this.power = 0;
    this.winding = false;
    this.strength = 0;
    this.blowsLeft = this.blows;
    this.cueState = 'idle';
    this._held = 0;
    this._was = false;
    this._spent = false; // the arms gave: the button must come up before another wind-up
    this._cueT = this.cover ? this.cover.first : Infinity;
    this._left = 0;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.strength = 0;
    if (this.complete || this.failed) return this;
    this._stepCover(h);
    const down = !!snap.down.M;
    if (down && !this._spent) {
      this.winding = true;
      this._held += h;
      this.power = Math.min(1, this._held / this.windup);
      if (this._held > this.windup + this.hold) {
        // held too long: the arms give, the axe comes down by itself and does nothing
        this._spent = true;
        this.winding = false;
        this.power = 0;
        this._held = 0;
        this._slip('tired');
      }
    } else if (!down) {
      if (this._was && !this._spent && this.winding) this._fall(snap.aim);
      this._spent = false;
      this.winding = false;
      this.power = 0;
      this._held = 0;
    }
    this._was = down;
    return this;
  }

  _fall(aim) {
    const p = this.power;
    if (p < 0.15) return; // a tap: nothing was swung
    this.strength = p;
    if (this.cueState === 'active') this._slip('blocked');
    else if (p < this.minPower) this._slip('weak');
    else if (!(aim <= 1)) this._slip('miss');
    else {
      this._hit();
      this.blowsLeft--;
      this.progress = (this.blows - this.blowsLeft) / this.blows;
      if (this.blowsLeft <= 0) this._finish();
    }
  }

  _stepCover(h) {
    const c = this.cover;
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
    return [{ key: 'Mouse', state: this.winding ? 'hold' : 'next' }];
  }
}
