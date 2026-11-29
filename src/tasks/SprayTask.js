// SprayTask - hold a stream on a moving target until it gives way. The axes swing the stream, a hold key braces
// against the kick (less sway), and the target wanders between given points. Time on the target fills the meter;
// time off it lets some of that go. Used for the fire hose: the hottest part of the fire moves about the doorway.
//
//   new SprayTask({
//     steady = 'Shift', up = 'W', down = 'S', left = 'A', right = 'D',
//     speed = 0.8,                  units per second while an axis key is held
//     sway = 0.2, swayHeld = 0.05,  how far the stream wanders, free and braced
//     radius = 0.24,                the stream is on the target within this distance of it
//     fill = 0.2, drain = 0.06,     meter gained per second on the target, lost per second off it
//     path = [[-0.4, -0.2], [0.4, 0.1], [0, 0.5]],     where the target goes, round and round
//     dwell = 2.4, travel = 0.9,    seconds it stays at each point and takes to reach the next
//     start = { x: 0, y: -0.7 },    where the stream points at first
//     limit = 1,                    the aim stays within [-limit, limit] on both axes
//   })
//   x, y            where the nozzle points          sx, sy       where the stream is (with the sway)
//   target          { x, y }: where the fire is hottest now
//   onTarget        the stream is on it now          steadied     the hold key is down
//   The sway and the target's path are fixed functions of task time (no randomness): a test sees the same motion.
// See Task.js for the members every task has.

import { Task } from './Task.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (u) => u * u * (3 - 2 * u);

export class SprayTask extends Task {
  constructor(opts = {}) {
    super();
    this.steady = opts.steady || 'Shift';
    this.up = opts.up || 'W';
    this.down = opts.down || 'S';
    this.left = opts.left || 'A';
    this.right = opts.right || 'D';
    this.speed = opts.speed ?? 0.8;
    this.sway = opts.sway ?? 0.2;
    this.swayHeld = opts.swayHeld ?? 0.05;
    this.radius = opts.radius ?? 0.24;
    this.fill = opts.fill ?? 0.2;
    this.drain = opts.drain ?? 0.06;
    this.path = (opts.path || [[-0.4, -0.2], [0.4, 0.1], [0, 0.5]]).map((p) => [p[0], p[1]]);
    this.dwell = opts.dwell ?? 2.4;
    this.travel = opts.travel ?? 0.9;
    this._start = { x: 0, y: -0.7, ...(opts.start || {}) };
    this.limit = opts.limit ?? 1;
    this.target = { x: 0, y: 0 };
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
    this._amp = this.sway;
    this._place(0);
  }

  /** Where the target is at task time t. */
  _place(t) {
    const n = this.path.length;
    const leg = this.dwell + this.travel;
    const i = Math.floor(t / leg);
    const u = t - i * leg;
    const a = this.path[i % n];
    const b = this.path[(i + 1) % n];
    const k = u <= this.dwell ? 0 : smooth((u - this.dwell) / this.travel);
    this.target.x = a[0] + (b[0] - a[0]) * k;
    this.target.y = a[1] + (b[1] - a[1]) * k;
  }

  step(dt, snap) {
    const h = this._begin(dt);
    if (this.complete || this.failed) return this;
    const d = snap.down;
    this.steadied = !!d[this.steady];
    const move = this.speed * h;
    this.x = clamp(this.x + ((d[this.right] ? 1 : 0) - (d[this.left] ? 1 : 0)) * move, -this.limit, this.limit);
    this.y = clamp(this.y + ((d[this.up] ? 1 : 0) - (d[this.down] ? 1 : 0)) * move, -this.limit, this.limit);
    const want = this.steadied ? this.swayHeld : this.sway;
    this._amp += (want - this._amp) * (1 - Math.exp(-6 * h));
    const t = this.time;
    this.sx = this.x + this._amp * (0.62 * Math.sin(t * 2.3) + 0.38 * Math.sin(t * 4.1 + 1.3));
    this.sy = this.y + this._amp * (0.58 * Math.sin(t * 1.9 + 0.6) + 0.42 * Math.sin(t * 4.7 + 2.1));
    this._place(t);
    const was = this.onTarget;
    this.onTarget = Math.hypot(this.sx - this.target.x, this.sy - this.target.y) <= this.radius;
    if (this.onTarget && !was) this._hit();
    this.progress = clamp(this.progress + (this.onTarget ? this.fill : -this.drain) * h, 0, 1);
    if (this.progress >= 1) this._finish();
    return this;
  }

  keys() {
    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const dead = this.radius * 0.45;
    return [
      { key: this.steady, state: 'hold' },
      { key: this.up, state: dy > dead ? 'next' : 'idle' },
      { key: this.left, state: dx < -dead ? 'next' : 'idle' },
      { key: this.down, state: dy < -dead ? 'next' : 'idle' },
      { key: this.right, state: dx > dead ? 'next' : 'idle' },
    ];
  }
}
