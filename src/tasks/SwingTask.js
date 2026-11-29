// SwingTask - catch something that swings, swing on it, and let go at the far side (the chandelier over the broken
// staircase).
//
// WAIT: the thing swings by itself between -sway and +sway degrees (+ is the far side). At its near peak (-sway) it is
// within reach: a press of the left button then (within `catchWindow` seconds of the peak) catches it.
// ON: the button must be HELD: letting go is letting go. The swing is pumped like a child's swing: press D as it goes
// forward through the bottom of its arc, A as it comes back; each good pump adds `gain` degrees to the arc, one pump
// per half swing; a pump against the motion takes `loss` away. Let go near the forward peak once the arc reaches
// `needDeg` and the swing has carried past `landDeg * 0.85`: that lands. Let go anywhere else: a fall (the level
// decides what it costs, then calls reset()).
//
//   new SwingTask({ sway = 21.5, landDeg = 45, needDeg = 42, maxDeg = 50, period = 3.8, gain = 6.5, loss = 3,
//                   catchWindow = 0.4, pumpZone = 0.8 })
//     period      seconds of a full swing there and back
//     pumpZone    share of the arc, about its bottom, in which a pump counts
//   step(dt, snap)  reads snap.down.M, snap.pressed.M, snap.pressed.A, snap.pressed.D
//   stage          'wait' | 'on' | 'fall' | 'land'
//   angle          degrees now (+ toward the far side)
//   forward        it is moving toward the far side now
//   arc            degrees of arc the pumping has earned; amp: the arc on screen now (it eases toward `arc`, so a
//                  pump never makes the swing jump)
//   ready          arc has reached needDeg: the next forward peak will carry far enough
//   canLand        letting go right now would land
//   catchIn        (wait) seconds until the next near peak
//   Events: hit (the catch, each good pump); slip 'early' | 'late' (a grab that misses), 'against' (a bad pump),
//           'short' (let go where it does not land); cue 'catch' | 'ready' | 'land' | 'fall'
//   progress: how far the arc has grown toward needDeg; complete on landing.

import { Task } from './Task.js';

const TAU = Math.PI * 2;

export class SwingTask extends Task {
  constructor({ sway = 21.5, landDeg = 45, needDeg = 42, maxDeg = 50, period = 3.8, gain = 6.5, loss = 3, catchWindow = 0.4, pumpZone = 0.8 } = {}) {
    super();
    this.sway = sway;
    this.landDeg = landDeg;
    this.needDeg = needDeg;
    this.maxDeg = maxDeg;
    this.period = period;
    this.gain = gain;
    this.loss = loss;
    this.catchWindow = catchWindow;
    this.pumpZone = pumpZone;
    this.reset();
  }

  reset() {
    super.reset();
    this.stage = 'wait';
    this.amp = this.sway;
    this.arc = this.sway;
    this.angle = 0;
    this.forward = true;
    this.ready = false;
    this.canLand = false;
    this.catchIn = 0;
    this._phase = 0; // angle = -amp * cos(phase): phase 0 is the near peak, PI the far peak
    this._pumped = -1; // the half swing (count) that has had its pump
    this._half = 0;
    this._place();
  }

  _place() {
    this.angle = -this.amp * Math.cos(this._phase);
    this.forward = Math.sin(this._phase) > 0;
    const toPeak = (TAU - this._phase) % TAU; // phase left until the next near peak
    this.catchIn = (toPeak / TAU) * this.period;
    this.canLand = this.stage === 'on' && this.amp >= this.needDeg && this.angle >= this.landDeg * 0.85;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    if (this.complete || this.failed || this.stage === 'fall') return this;
    const before = this._phase;
    this._phase = (this._phase + (h / this.period) * TAU) % TAU;
    // a new half swing begins each time the phase passes 0 or PI
    if (Math.floor(before / Math.PI) !== Math.floor(this._phase / Math.PI) || this._phase < before) this._half++;
    if (this.amp !== this.arc) {
      const step = 14 * h; // degrees per second
      this.amp = Math.abs(this.arc - this.amp) <= step ? this.arc : this.amp + Math.sign(this.arc - this.amp) * step;
    }
    this._place();

    if (this.stage === 'wait') {
      if (snap.pressed.M > 0) {
        const off = Math.min(this.catchIn, this.period - this.catchIn); // seconds from the nearest near peak
        if (off <= this.catchWindow) {
          this.stage = 'on';
          this._pumped = -1;
          this._hit();
          this.cue = 'catch';
        } else this._slip(this.catchIn < this.period / 2 ? 'early' : 'late');
      }
      return this;
    }

    // on the swing
    if (!snap.down.M) {
      if (this.canLand) {
        this.stage = 'land';
        this.cue = 'land';
        this._finish();
      } else {
        this.stage = 'fall';
        this.cue = 'fall';
        this._slip('short');
      }
      return this;
    }
    const a = snap.pressed.A > 0;
    const d = snap.pressed.D > 0;
    if ((a || d) && this._pumped !== this._half) {
      const inZone = Math.abs(this.angle) <= this.amp * this.pumpZone;
      const good = inZone && ((d && this.forward) || (a && !this.forward));
      this._pumped = this._half;
      if (good) {
        const was = this.ready;
        this.arc = Math.min(this.maxDeg, this.arc + this.gain);
        this._hit();
        this.ready = this.arc >= this.needDeg;
        if (this.ready && !was) this.cue = 'ready';
      } else {
        this.arc = Math.max(this.sway, this.arc - this.loss);
        this.ready = this.arc >= this.needDeg;
        this._slip('against');
      }
      this.progress = Math.min(0.99, (this.arc - this.sway) / (this.needDeg - this.sway));
    }
    return this;
  }

  keys() {
    if (this.stage === 'wait') return [{ key: 'Mouse', state: 'next' }];
    const spent = this._pumped === this._half;
    return [
      { key: 'Mouse', state: this.canLand ? 'forbidden' : 'hold' },
      { key: 'A', state: !this.forward && !spent ? 'next' : 'idle' },
      { key: 'D', state: this.forward && !spent ? 'next' : 'idle' },
    ];
  }
}
