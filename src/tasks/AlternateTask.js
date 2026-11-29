// AlternateTask - work a job with alternating limbs: press the keys of a pattern in turn. The same key twice
// is a slip (no progress). Options add stages with their own patterns, a key that must be held throughout, a
// final move with two keys together, and CUES: moments at which the player must stop and hold another key.
// Used for forcing the cabin door, pushing through the crowd, hauling out onto wreckage or ice, and the ladder.
//
//   new AlternateTask({
//     pattern = ['A', 'D'],        keys pressed in turn, cycling (['A', 'D', 'W'] = left arm, right arm, kick)
//     stages,                      optional [{ until, pattern?, finish? }] ascending `until` (0..1], the last 1:
//                                  each stage may change the pattern; progress never falls below a stage passed.
//                                  finish: keys that must be pressed TOGETHER to end the task once the meter is
//                                  full (['A', 'D'] = both arms at once)
//     perHit = 0.05,               progress per correct press
//     hold = null,                 a key that must be held for presses to count ('W' = keep kicking / pushing)
//     decay = 0, decayDelay = 0.6, progress lost per second once the player stops (never below the stage floor)
//     cue = null,                  { key = 'Shift', first = 4, every = 6, warn = 0.7, length = 1.3, grace = 0.25,
//                                    penalty = 0.12, mustHold = false }
//                                  A cue is announced `warn` seconds ahead (cue === 'warn'), then runs for `length`
//                                  seconds (cue === 'start' ... 'end'). Pressing a pattern key while it runs (after
//                                  `grace`) is a slip of kind 'surge' costing `penalty`. With mustHold, not holding
//                                  the cue key by `grace` is a slip of kind 'unbraced' costing `penalty`.
//     minInterval = 0.045,         presses closer together than this are ignored (key bounce)
//   })
//   stage, stages                  current stage index (0-based) and their number
//   stageUp                        this frame: the number of the stage just passed (1-based), else 0
//   expected                       the key wanted next (null while a cue runs or the finish is waiting)
//   cueState                       null | 'warn' | 'active'      braced: the cue key is held during a cue
//   finishing                      the meter is full and the finish keys are wanted together
//   slip kinds: 'wrong' (same or wrong key: no progress), 'surge', 'unbraced'
// See Task.js for the members every task has.

import { Task } from './Task.js';

const TOGETHER = 0.18; // seconds within which the finish keys count as pressed together

export class AlternateTask extends Task {
  constructor(opts = {}) {
    super();
    const pattern = opts.pattern || ['A', 'D'];
    this._stages = (opts.stages && opts.stages.length ? opts.stages : [{ until: 1, finish: opts.finish }]).map((s) => ({
      until: s.until,
      pattern: s.pattern || pattern,
      finish: s.finish || null,
    }));
    this._stages[this._stages.length - 1].until = 1;
    this.stages = this._stages.length;
    this.perHit = opts.perHit ?? 0.05;
    this.hold = opts.hold || null;
    this.decay = opts.decay ?? 0;
    this.decayDelay = opts.decayDelay ?? 0.6;
    this.minInterval = opts.minInterval ?? 0.045;
    const c = opts.cue;
    this._cue = c ? { key: c.key || 'Shift', first: c.first ?? 4, every: c.every ?? 6, warn: c.warn ?? 0.7, length: c.length ?? 1.3, grace: c.grace ?? 0.25, penalty: c.penalty ?? 0.12, mustHold: !!c.mustHold } : null;
    this.reset();
  }

  reset() {
    super.reset();
    this.stage = 0;
    this.stageUp = 0;
    this.floor = 0;
    this.cueState = null;
    this.braced = false;
    this.finishing = false;
    this.holding = !this.hold;
    this._index = 0; // position in the current pattern
    this._idle = 0;
    this._since = Infinity;
    this._nextCue = this._cue ? this._cue.first : Infinity; // task time at which the next cue becomes active
    this._cueT = 0; // seconds into the active cue
    this._cuePunished = false;
    this._lastPress = {};
  }

  get pattern() {
    return this._stages[this.stage].pattern;
  }

  get expected() {
    if (this.complete || this.failed || this.cueState === 'active' || this.finishing) return null;
    return this.pattern[this._index % this.pattern.length];
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.stageUp = 0;
    if (this.complete || this.failed) return this;
    this.holding = !this.hold || !!snap.down[this.hold];
    this._since += h;
    this._idle += h;
    this._stepCue(h, snap);

    const pressedAny = this._pressedPattern(snap);
    if (this.cueState === 'active') {
      // stop and hold on: working the job during a surge throws the hero back
      if (pressedAny && this._cueT >= this._cue.grace && !this._cuePunished) this._punish('surge');
    } else if (this.finishing) {
      this._stepFinish(snap);
    } else if (pressedAny && this.holding && this._since >= this.minInterval) {
      const want = this.expected;
      this._since = 0;
      this._idle = 0;
      if (snap.pressed[want] > 0) this._advance();
      else this._slip('wrong');
    }

    if (this.decay > 0 && this._idle > this.decayDelay && !this.finishing && this.cueState !== 'active') {
      this.progress = Math.max(this.floor, this.progress - this.decay * h);
    }
    return this;
  }

  _pressedPattern(snap) {
    for (const k of this.pattern) if (snap.pressed[k] > 0) return true;
    const fin = this._stages[this.stage].finish;
    if (fin) for (const k of fin) if (snap.pressed[k] > 0) return true;
    return false;
  }

  _advance() {
    this._index++;
    this._hit();
    this.progress = Math.min(1, this.progress + this.perHit);
    const st = this._stages[this.stage];
    if (this.progress >= st.until - 1e-9) {
      if (this.stage < this.stages - 1) {
        this.progress = st.until;
        this.floor = st.until;
        this.stage++;
        this.stageUp = this.stage; // 1-based number of the stage just passed
        this._index = 0;
      } else if (st.finish) {
        this.progress = 1;
        this.finishing = true;
      } else {
        this.stageUp = this.stages;
        this._finish();
      }
    }
  }

  /** The last move: every finish key pressed within a moment of the others. */
  _stepFinish(snap) {
    const fin = this._stages[this.stage].finish;
    let pressed = false;
    for (const k of fin) {
      if (snap.pressed[k] > 0) {
        this._lastPress[k] = this.time;
        pressed = true;
      }
    }
    if (!pressed) return;
    // every finish key is down now or was pressed a moment ago; otherwise wait for the other arm (not a slip)
    for (const k of fin) {
      const recent = this.time - (this._lastPress[k] ?? -Infinity) <= TOGETHER;
      if (!snap.down[k] && !recent) return;
    }
    this._hit();
    this.stageUp = this.stages;
    this._finish();
  }

  _stepCue(h, snap) {
    const c = this._cue;
    if (!c) return;
    this.braced = !!snap.down[c.key];
    if (this.finishing) return; // nothing interrupts the final move
    if (this.cueState === 'active') {
      this._cueT += h;
      if (c.mustHold && !this.braced && this._cueT >= c.grace && !this._cuePunished) this._punish('unbraced');
      if (this._cueT >= c.length) {
        this.cueState = null;
        this.cue = 'end';
        this._nextCue = this.time + c.every;
      }
      return;
    }
    const until = this._nextCue - this.time;
    if (until <= 0) {
      this.cueState = 'active';
      this.cue = 'start';
      this._cueT = 0;
      this._cuePunished = false;
    } else if (until <= c.warn && this.cueState !== 'warn') {
      this.cueState = 'warn';
      this.cue = 'warn';
    }
  }

  _punish(kind) {
    this._cuePunished = true;
    this._slip(kind);
    this.progress = Math.max(this.floor, this.progress - this._cue.penalty);
  }

  keys() {
    const out = [];
    const cueOn = this.cueState === 'active' || this.cueState === 'warn';
    const want = this.expected;
    const fin = this.finishing ? this._stages[this.stage].finish : null;
    if (this.hold) out.push({ key: this.hold, state: 'hold' });
    const seen = new Set(this.hold ? [this.hold] : []);
    for (const k of fin || this.pattern) {
      if (seen.has(k)) continue;
      seen.add(k);
      let state = 'idle';
      if (this.cueState === 'active') state = 'forbidden';
      else if (fin) state = 'next';
      else if (k === want && this.holding) state = 'next';
      out.push({ key: k, state });
    }
    if (this._cue) out.push({ key: this._cue.key, state: cueOn ? 'hold' : 'idle' });
    return out;
  }
}
