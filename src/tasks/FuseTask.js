// FuseTask - a board of switches, some of which have to be thrown (the fuse board of the drowned deck).
//
// The mouse is the hand: the level tells the task which switch the cursor is on (snap.pick, its id, or null) and a
// click throws it. A switch that is one of the `need` stays thrown. Any other springs back after `back` seconds: it
// did something somewhere, and the level says what. The job is done when every needed switch is thrown.
//
//   new FuseTask({ need = [3, 7, 11], count = 12, back = 1.2, minInterval = 0.25, stay = [] })
//     stay      wrong ones that do NOT spring back (what they started goes on: the gramophone)
//   step(dt, snap)   reads snap.pick and snap.pressed.M
//   pulled           Set of ids thrown now (needed ones for good, wrong ones until they spring back)
//   done             how many of the needed ones are thrown
//   thrown           this frame: the id just thrown (right or wrong), else null
//   sprung           this frame: the id of a wrong one that has just sprung back, else null
//   wrong            Set of wrong ids ever thrown (the level tells each one's story once)
//   Events: hit (a needed one), slip 'wrong' (another one; its id is `thrown`), cue 'back' (one sprang back)
//   progress = done / need.length; complete when all are thrown.

import { Task } from './Task.js';

export class FuseTask extends Task {
  constructor({ need = [3, 7, 11], count = 12, back = 1.2, minInterval = 0.25, stay = [] } = {}) {
    super();
    this.need = need.slice();
    this.stay = stay.slice();
    this.count = count;
    this.back = back;
    this.minInterval = minInterval;
    this.pulled = new Set();
    this.wrong = new Set();
    this._timers = new Map(); // wrong id -> seconds until it springs back
    this.reset();
  }

  reset() {
    super.reset();
    this.pulled?.clear();
    this.wrong?.clear();
    this._timers?.clear();
    this.done = 0;
    this.thrown = null;
    this.sprung = null;
    this._since = Infinity;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.thrown = null;
    this.sprung = null;
    if (this.complete || this.failed) return this;
    this._since += h;
    for (const [id, left] of this._timers) {
      const t = left - h;
      if (t <= 0) {
        this._timers.delete(id);
        this.pulled.delete(id);
        this.sprung = id;
        this.cue = 'back';
        break; // one a frame: the level hears each
      }
      this._timers.set(id, t);
    }
    const id = snap.pick;
    if (snap.pressed.M > 0 && Number.isInteger(id) && id >= 1 && id <= this.count && !this.pulled.has(id) && this._since >= this.minInterval) {
      this._since = 0;
      this.pulled.add(id);
      this.thrown = id;
      if (this.need.includes(id)) {
        this.done++;
        this._hit();
        this.progress = this.done / this.need.length;
        if (this.done >= this.need.length) this._finish();
      } else {
        this.wrong.add(id);
        if (!this.stay.includes(id)) this._timers.set(id, this.back);
        this._slip('wrong');
      }
    }
    return this;
  }

  win() {
    for (const id of this.need) this.pulled.add(id);
    this.done = this.need.length;
    super.win();
  }

  keys() {
    return [{ key: 'Mouse', state: 'next' }];
  }
}
