// ReachTask - a climb taken one hold at a time, each hold picked with the mouse (the lift shaft's ladder).
//
// The climber's hands are on one hold (`at`, an index into `holds`). A click on a hold up to `reach` holds further on
// takes it; a hold that is not sound (ok: false) breaks in the hand. Now and then something comes down on the climber
// (the sea through C deck's gate): then the mouse button must be HELD, clinging on, until it has passed.
//
//   new ReachTask({ holds, reach = 2, minInterval = 0.35, recover = 1.1, cling = null })
//     holds         [{ id, ok }] in the order of the climb; the climber starts on holds[0]
//     reach         how many holds ahead the hands can go in one move
//     minInterval   seconds a move takes: no second move before it is over
//     recover       seconds lost when a hold breaks or the water tears a hand loose (no moves meanwhile)
//     cling         { first, every, warn, length, grace = 0.25 } | null. `every` is seconds or [min, max] (the wait is
//                   drawn from a fixed sequence, the same every run); `warn` seconds of warning, then `length` seconds
//                   during which the button must be down (`grace` seconds are allowed at its start)
//   step(dt, snap)  reads snap.pick (the id of the hold under the cursor), snap.pressed.M (a click), snap.down.M
//   at              index of the hold in the hands
//   broken          Set of ids that have given way
//   canReach(id)    is that hold within reach now (and not broken)?
//   cueState        'idle' | 'warn' | 'active'      cueIn: seconds until the next 'active' begins (Infinity without)
//   clinging        the button is held during a warn or an active cue
//   shaken          seconds of `recover` still to run
//   moved           this frame: the index just taken (or -1)
//   Events: hit (a hold taken); slip 'broke' (a bad hold: its id is in `brokeId`), 'washed' (not clinging);
//           cue 'warn' | 'start' | 'end'
//   progress = at / (holds.length - 1); complete on the last hold.

import { Task } from './Task.js';

const WAITS = [0.15, 0.8, 0.45, 1.0, 0.3, 0.65, 0.0, 0.9];

export class ReachTask extends Task {
  constructor({ holds = [], reach = 2, minInterval = 0.35, recover = 1.1, cling = null } = {}) {
    super();
    this.holds = holds.map((h) => ({ id: h.id, ok: h.ok !== false }));
    this.reach = Math.max(1, reach | 0);
    this.minInterval = minInterval;
    this.recover = recover;
    this.cling = cling ? { grace: 0.25, ...cling } : null;
    this.broken = new Set();
    this._index = new Map(this.holds.map((h, i) => [h.id, i]));
    this.reset();
  }

  reset() {
    super.reset();
    this.at = 0;
    this.moved = -1;
    this.brokeId = null;
    this.shaken = 0;
    this.clinging = false;
    this.cueState = 'idle';
    this.broken?.clear();
    this._since = Infinity; // seconds since the last move
    this._n = 0; // cues so far
    this._cueT = this.cling ? this.cling.first : Infinity; // seconds to the next warning
    this._left = 0; // seconds of the running warn / active
    this._washed = false;
    this.cueIn = this.cling ? this.cling.first + this.cling.warn : Infinity;
  }

  /** Start the climb from a hold further on (a retry from a checkpoint). */
  startAt(index) {
    this.at = Math.max(0, Math.min(this.holds.length - 1, index | 0));
    this.progress = this.holds.length > 1 ? this.at / (this.holds.length - 1) : 1;
  }

  canReach(id) {
    const i = this._index.get(id);
    return i !== undefined && !this.broken.has(id) && i > this.at && i <= this._far();
  }

  /** The furthest index the hands can go to now: `reach` SOUND-LOOKING holds on (broken ones do not count). */
  _far() {
    let n = 0;
    let i = this.at;
    while (i < this.holds.length - 1 && n < this.reach) {
      i++;
      if (!this.broken.has(this.holds[i].id)) n++;
    }
    return i;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.moved = -1;
    this.brokeId = null;
    if (this.complete || this.failed) return this;
    this._since += h;
    this.shaken = Math.max(0, this.shaken - h);
    const down = !!snap.down.M;
    this._stepCue(h, down);
    this.clinging = down && this.cueState !== 'idle';

    if (snap.pressed.M > 0 && this.cueState !== 'active' && this.shaken <= 0 && this._since >= this.minInterval && this.canReach(snap.pick)) {
      const i = this._index.get(snap.pick);
      const hold = this.holds[i];
      if (!hold.ok) {
        this.broken.add(hold.id);
        this.brokeId = hold.id;
        this.shaken = this.recover;
        this._slip('broke');
      } else {
        this.at = i;
        this.moved = i;
        this._since = 0;
        this._hit();
        this.progress = this.at / (this.holds.length - 1);
        if (this.at >= this.holds.length - 1) this._finish();
      }
    }
    return this;
  }

  _stepCue(h, down) {
    const c = this.cling;
    if (!c) return;
    if (this.cueState === 'idle') {
      this._cueT -= h;
      this.cueIn = Math.max(0, this._cueT) + c.warn;
      if (this._cueT <= 0) {
        this.cueState = 'warn';
        this._left = c.warn;
        this.cue = 'warn';
      }
    } else if (this.cueState === 'warn') {
      this._left -= h;
      this.cueIn = Math.max(0, this._left);
      if (this._left <= 0) {
        this.cueState = 'active';
        this._left = c.length;
        this._washed = false;
        this.cue = 'start';
      }
    } else {
      this._left -= h;
      this.cueIn = 0;
      if (!down && !this._washed && c.length - this._left > c.grace) {
        this._washed = true;
        this.shaken = this.recover;
        this._slip('washed');
      }
      if (this._left <= 0) {
        this.cueState = 'idle';
        this.cue = 'end';
        const e = c.every;
        const wait = Array.isArray(e) ? e[0] + (e[1] - e[0]) * WAITS[this._n % WAITS.length] : e;
        this._n++;
        this._cueT = Math.max(0.5, wait - c.warn - c.length);
        this.cueIn = this._cueT + c.warn;
      }
    }
  }

  keys() {
    const cling = this.cueState !== 'idle';
    return [{ key: 'Mouse', state: cling ? 'hold' : 'next' }];
  }
}
