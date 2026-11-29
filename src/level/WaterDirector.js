// WaterDirector - where the flood surface should be. The water never stops rising: it climbs at a steady `rate`
// (set per beat), and now and then it jumps (the porthole, a stage of the door) - a jump is eased in over a couple
// of seconds on top of the steady climb. It stops at `ceiling` (the cabin full). Plain numbers, no three.js.
//
//   new WaterDirector({ level = WATER.start, ceiling = WATER.full, ease = WATER.ease })
//   level: number                    the surface height to show now (m above the cabin floor centre)
//   rate: number                     m/s of steady climb (0 = holds); set it whenever the beat changes
//   raiseTo(y, seconds = ease)       jump up to at least y (nothing happens if the water is already there)
//   raiseBy(dy, seconds = ease)      jump up by dy from where it will be once any jump in progress has finished
//   lowerTo(y, seconds = ease)       ease DOWN to y and hold there (the cabin empties when the door goes): the
//                                    steady climb is switched off
//   snap(y)                          put the level at y at once and drop any jump in progress (the rate is kept)
//   update(dt) -> level
//   rising: boolean                  the level went up during the last update
//   full: boolean                    it has reached the ceiling

import { WATER } from './script.js';

const smooth = (u) => u * u * (3 - 2 * u);

export class WaterDirector {
  constructor({ level = WATER.start, ceiling = WATER.full, ease = WATER.ease } = {}) {
    this.ease = ease;
    this.ceiling = ceiling;
    this.rate = 0;
    this.snap(level);
  }

  get full() {
    return this.level >= this.ceiling - 1e-9;
  }

  snap(y) {
    this.level = Math.min(this.ceiling, y);
    this.rising = false;
    this._jump = 0; // metres of the jump in progress
    this._t = 0;
    this._dur = 0;
  }

  /** Metres of the present jump still to come. */
  get _left() {
    return this._dur > 0 && this._t < this._dur ? this._jump * (1 - smooth(this._t / this._dur)) : 0;
  }

  raiseTo(y, seconds = this.ease) {
    const dy = y - (this.level + this._left);
    if (dy > 1e-9) this.raiseBy(dy, seconds);
  }

  raiseBy(dy, seconds = this.ease) {
    if (!(dy > 0)) return;
    // whatever is left of a jump already under way is carried into the new one
    this._jump = this._left + dy;
    this._t = 0;
    this._dur = Math.max(0, seconds);
    if (this._dur === 0) {
      this.level = Math.min(this.ceiling, this.level + this._jump);
      this._jump = 0;
    }
  }

  lowerTo(y, seconds = this.ease) {
    this.rate = 0;
    const dy = Math.min(0, y - this.level);
    this._jump = dy; // a negative jump: the same easing, downward
    this._t = 0;
    this._dur = Math.max(0, seconds);
    if (this._dur === 0) {
      this.level += dy;
      this._jump = 0;
    }
  }

  update(dt) {
    const h = dt > 0 ? dt : 0;
    const before = this.level;
    let level = this.level + Math.max(0, this.rate) * h;
    if (this._dur > 0 && this._t < this._dur) {
      const t1 = Math.min(this._dur, this._t + h);
      level += this._jump * (smooth(t1 / this._dur) - smooth(this._t / this._dur));
      this._t = t1;
    }
    this.level = Math.min(this.ceiling, level);
    this.rising = this.level > before + 1e-9;
    return this.level;
  }
}
