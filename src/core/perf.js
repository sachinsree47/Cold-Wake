// Adaptive internal resolution: measures the real frame rate and steps the render scale down when the machine
// cannot keep up, and back up once it clearly can. Plain numbers only, so the rule is tested under Node.
//
//   const perf = new AdaptiveResolution();
//   const change = perf.step(rawFrameSeconds, active);   // 'down' | 'up' | null
//   perf.scale      multiply the pixel ratio by this (1 = full resolution)
//   perf.fps        the last measured frame rate
//   perf.measured   true on the frame a new measurement came in
//   perf.atFloor    true once the scale cannot drop any further
//   perf.settle(s)  ignore the next `s` seconds (a new scene warming up, a tab coming back)
//
// Feed it the RAW frame time, before any clamping: a machine running at one frame a second must read as 1 fps.

export class AdaptiveResolution {
  constructor(opts = {}) {
    this.min = opts.min ?? 0.55; // the scale stops dropping once it is at or below this
    this.factor = opts.factor ?? 0.85; // one step down multiplies by this; one step up divides by it
    this.lowFps = opts.lowFps ?? 38;
    this.highFps = opts.highFps ?? 55;
    this.window = opts.window ?? 1.5; // seconds per measurement
    this.lowWindows = opts.lowWindows ?? 2; // consecutive slow measurements before a step down (one hitch is not a slow machine)
    this.upAfter = opts.upAfter ?? 5; // seconds above highFps before a step up
    this.retryAfter = opts.retryAfter ?? 45; // seconds before a scale that proved too slow is tried again
    this.scale = 1;
    this.fps = 60;
    this.measured = false;
    this._frames = 0;
    this._time = 0;
    this._settle = 0;
    this._low = 0;
    this._good = 0;
    this._clock = 0;
    this._failedScale = Infinity;
    this._failedAt = -Infinity;
  }

  get atFloor() {
    return this.scale <= this.min;
  }

  settle(seconds) {
    this._settle = Math.max(this._settle, seconds);
    this._frames = 0;
    this._time = 0;
  }

  /**
   * @param {number} rawDt   real seconds since the previous frame, unclamped
   * @param {boolean} active false while the measurement should not change the scale (paused, hidden, forced ratio)
   * @returns {'down' | 'up' | null}
   */
  step(rawDt, active = true) {
    this.measured = false;
    if (!(rawDt >= 0)) rawDt = 0;
    if (this._settle > 0) {
      this._settle -= rawDt;
      this._frames = 0;
      this._time = 0;
      return null;
    }
    this._frames++;
    this._time += rawDt;
    this._clock += rawDt;
    if (this._time < this.window) return null;

    const span = this._time;
    this.fps = this._frames / span;
    this.measured = true;
    this._frames = 0;
    this._time = 0;
    if (!active) {
      this._low = 0;
      this._good = 0;
      return null;
    }

    if (this.fps < this.lowFps) {
      this._good = 0;
      if (++this._low < this.lowWindows || this.scale <= this.min) return null;
      this._low = 0;
      this._failedScale = this.scale;
      this._failedAt = this._clock;
      this.scale *= this.factor;
      this._settle = 2;
      return 'down';
    }
    this._low = 0;

    if (this.fps >= this.highFps && this.scale < 1) {
      this._good += span;
      if (this._good < this.upAfter) return null;
      const next = Math.min(1, this.scale / this.factor);
      // do not climb straight back to a scale that has just proved too slow
      if (next >= this._failedScale - 1e-6 && this._clock - this._failedAt < this.retryAfter) return null;
      this.scale = next;
      this._good = 0;
      this._settle = 2;
      return 'up';
    }
    this._good = 0;
    return null;
  }
}
