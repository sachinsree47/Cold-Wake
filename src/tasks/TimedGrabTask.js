// TimedGrabTask - press a key (or two keys together) while a moving target is within reach. Used for grabbing
// drifting wreckage, the stern rail, the banister, the helicopter's ladder and the crewman's hand.
//
//   new TimedGrabTask({ keys = ['F'], reach = 1, together = 0.18, cooldown = 0.35 })
//     keys: all of them must be pressed within `together` seconds of each other (['W', 'F'] = lunge and grab)
//   step(dt, snap, distance)       distance: how far the hand is from the target right now (the level measures it)
//   inReach: the target is within reach now      distance: the last distance given
//   slip kinds: 'miss' (grabbed while the target was out of reach). A miss is not a failure: the level decides
//               what it costs and offers the grab again; after one, grabs are ignored for `cooldown` seconds.
// See Task.js for the members every task has.

import { Task } from './Task.js';

export class TimedGrabTask extends Task {
  constructor({ keys = ['F'], reach = 1, together = 0.18, cooldown = 0.35 } = {}) {
    super();
    this.grabKeys = keys.slice();
    this.reach = reach;
    this.together = together;
    this.cooldown = cooldown;
    this.reset();
  }

  reset() {
    super.reset();
    this.distance = Infinity;
    this.inReach = false;
    this._last = {};
    this._wait = 0;
  }

  step(dt, snap, distance = this.distance) {
    const h = this._begin(dt);
    if (this.complete || this.failed) return this;
    this.distance = Number.isFinite(distance) ? Math.abs(distance) : Infinity;
    this.inReach = this.distance <= this.reach;
    this.progress = this.inReach ? 0.99 : Math.max(0, Math.min(0.9, 1 - (this.distance - this.reach) / (this.reach * 3 || 1)));
    if (this._wait > 0) this._wait -= h;

    let pressed = false;
    for (const k of this.grabKeys) {
      if (snap.pressed[k] > 0) {
        this._last[k] = this.time;
        pressed = true;
      }
    }
    if (!pressed || this._wait > 0) return this;
    // every key of the grab is down now or was pressed a moment ago; otherwise wait for the other one
    for (const k of this.grabKeys) {
      const recent = this.time - (this._last[k] ?? -Infinity) <= this.together;
      if (!snap.down[k] && !recent) return this;
    }
    if (this.inReach) {
      this._hit();
      this._finish();
    } else {
      this._slip('miss');
      this._wait = this.cooldown;
    }
    return this;
  }

  keys() {
    return this.grabKeys.map((key) => ({ key, state: this.inReach ? 'next' : 'idle' }));
  }
}
