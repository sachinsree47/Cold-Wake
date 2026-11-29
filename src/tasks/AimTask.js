// AimTask - steady a wavering sight and fire. A hold key reduces the sway, two axes move the sight, and the
// trigger counts only while the sight is on the target. Used for both flares: the first only has to clear the
// horizon; the second has to be on the helicopter.
//
//   new AimTask({
//     steady = 'Shift', up = 'W', down = 'S', left = 'A', right = 'D', trigger = 'F',
//     speed = 0.55,                 sight units per second while an axis key is held
//     sway = 0.24, swayHeld = 0.04, how far the sight wanders, free and steadied (units)
//     target = { x: 0, y: 0.5, r: 0.12 }     a disc, or { minY: 0.3 } for "anywhere above this line"
//     start = { x: 0, y: -0.5 },    where the sight starts
//     shots = Infinity,             misses allowed before the task is lost (1 = the last cartridge)
//     limit = 1,                    the sight stays within [-limit, limit] on both axes
//   })
//   x, y            where the barrel points          sx, sy      where the sight is (with the sway)
//   onTarget        the sight is on the target now   steadied    the steady key is held
//   shotsLeft
//   setTarget(x, y) move a disc target (a helicopter flying past)
//   slip kinds: 'miss' (fired off target; with no shots left the task has failed)
//   The sway is a fixed pattern of task time (no randomness), so a test or a replay sees the same motion.
// See Task.js for the members every task has.

import { Task } from './Task.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class AimTask extends Task {
  constructor(opts = {}) {
    super();
    this.steady = opts.steady || 'Shift';
    this.up = opts.up || 'W';
    this.down = opts.down || 'S';
    this.left = opts.left || 'A';
    this.right = opts.right || 'D';
    this.trigger = opts.trigger || 'F';
    this.speed = opts.speed ?? 0.55;
    this.sway = opts.sway ?? 0.24;
    this.swayHeld = opts.swayHeld ?? 0.04;
    this.target = { ...(opts.target || { x: 0, y: 0.5, r: 0.12 }) };
    this._start = { x: 0, y: -0.5, ...(opts.start || {}) };
    this.shots = opts.shots ?? Infinity;
    this.limit = opts.limit ?? 1;
    this.reset();
  }

  reset() {
    super.reset();
    this.x = this._start.x;
    this.y = this._start.y;
    this.sx = this.x;
    this.sy = this.y;
    this.onTarget = false;
    this.steadied = false;
    this.shotsLeft = this.shots;
    this._amp = this.sway;
    this._far = this._distance(this.x, this.y) || 1;
  }

  setTarget(x, y) {
    this.target.x = x;
    this.target.y = y;
  }

  /** How far a point is from being on target (0 = on it). */
  _distance(x, y) {
    const t = this.target;
    if (t.minY !== undefined) return Math.max(0, t.minY - y);
    return Math.max(0, Math.hypot(x - t.x, y - t.y) - (t.r ?? 0.1));
  }

  step(dt, snap) {
    const h = this._begin(dt);
    if (this.complete || this.failed) return this;
    const d = snap.down;
    this.steadied = !!d[this.steady];
    const move = this.speed * h * (this.steadied ? 0.7 : 1); // a braced arm moves more deliberately
    this.x = clamp(this.x + ((d[this.right] ? 1 : 0) - (d[this.left] ? 1 : 0)) * move, -this.limit, this.limit);
    this.y = clamp(this.y + ((d[this.up] ? 1 : 0) - (d[this.down] ? 1 : 0)) * move, -this.limit, this.limit);
    // the sway eases between its free and steadied size, so letting go of Shift makes the sight swing out
    const want = this.steadied ? this.swayHeld : this.sway;
    this._amp += (want - this._amp) * (1 - Math.exp(-6 * h));
    const t = this.time;
    this.sx = this.x + this._amp * (0.62 * Math.sin(t * 2.1) + 0.38 * Math.sin(t * 3.7 + 1.3));
    this.sy = this.y + this._amp * (0.58 * Math.sin(t * 1.7 + 0.6) + 0.42 * Math.sin(t * 4.3 + 2.1));
    const off = this._distance(this.sx, this.sy);
    this.onTarget = off <= 0;
    this.progress = this.onTarget ? 1 : clamp(1 - off / this._far, 0, 0.95);

    if (snap.pressed[this.trigger] > 0) {
      if (this.onTarget) {
        this._hit();
        this._finish();
      } else {
        this._slip('miss');
        this.shotsLeft--;
        if (this.shotsLeft <= 0) this.failed = true;
      }
    }
    return this;
  }

  keys() {
    const t = this.target;
    const out = [{ key: this.steady, state: 'hold' }];
    const dy = t.minY !== undefined ? t.minY - this.y : t.y - this.y;
    const dx = t.minY !== undefined ? 0 : t.x - this.x;
    const dead = (t.r ?? 0.1) * 0.5;
    out.push({ key: this.up, state: dy > dead ? 'next' : 'idle' });
    if (t.minY === undefined) {
      out.push({ key: this.down, state: dy < -dead ? 'next' : 'idle' });
      out.push({ key: this.left, state: dx < -dead ? 'next' : 'idle' });
      out.push({ key: this.right, state: dx > dead ? 'next' : 'idle' });
    }
    out.push({ key: this.trigger, state: this.onTarget ? 'next' : 'idle' });
    return out;
  }
}
