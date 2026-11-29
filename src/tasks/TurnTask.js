// TurnTask - wind something round and round with the hand (a wire made fast round a post, a hand-wheel).
//
// The level gives the angle of the cursor about the thing (snap.turn, radians, or null when the cursor is too near
// its middle or off the picture). With the left button held, going round counts, in either direction but only one
// direction at a time: reversing unwinds. Let the button go and it slackens slowly.
//
//   new TurnTask({ turns = 3, slack = 0.12, maxRate = 2.2 })
//     turns     full turns needed          slack   turns lost per second with the button up
//     maxRate   the most turns per second that count (a wild circle does not finish it at once)
//   step(dt, snap)   reads snap.turn and snap.down.M
//   wound           turns wound so far (signed: the first direction taken is the one that counts)
//   turning         this frame it is being wound
//   Events: hit (each full turn), slip 'slack' (the button let go with something wound)
//   progress = |wound| / turns; complete at `turns`.

import { Task } from './Task.js';

const TAU = Math.PI * 2;

export class TurnTask extends Task {
  constructor({ turns = 3, slack = 0.12, maxRate = 2.2 } = {}) {
    super();
    this.turns = turns;
    this.slack = slack;
    this.maxRate = maxRate;
    this.reset();
  }

  reset() {
    super.reset();
    this.wound = 0;
    this.turning = false;
    this._last = null;
    this._was = false;
    this._whole = 0;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.turning = false;
    if (this.complete || this.failed) return this;
    const down = !!snap.down.M;
    const a = typeof snap.turn === 'number' && Number.isFinite(snap.turn) ? snap.turn : null;
    if (down && a !== null) {
      if (this._last !== null) {
        let d = a - this._last;
        if (d > Math.PI) d -= TAU;
        else if (d < -Math.PI) d += TAU;
        const cap = this.maxRate * Math.max(h, 1 / 120);
        const turns = Math.max(-cap, Math.min(cap, d / TAU));
        if (turns !== 0) {
          this.wound += turns;
          this.turning = true;
        }
      }
      this._last = a;
    } else {
      this._last = null;
      if (!down) {
        if (this._was && Math.abs(this.wound) > 0.05) this._slip('slack');
        const s = this.slack * h;
        this.wound = Math.abs(this.wound) <= s ? 0 : this.wound - Math.sign(this.wound) * s;
      }
    }
    this._was = down;
    const whole = Math.floor(Math.abs(this.wound));
    if (whole > this._whole) this._hit();
    this._whole = whole;
    this.progress = Math.min(1, Math.abs(this.wound) / this.turns);
    if (Math.abs(this.wound) >= this.turns) this._finish();
    return this;
  }

  keys() {
    return [{ key: 'Mouse', state: 'hold' }];
  }
}
