// Patch: a little bundle of Web Audio nodes that makes one sound (a one-shot, a musical note, a loop layer).
// It only wraps node creation, envelope scheduling and clean-up, so the recipes in sfx.js / loops.js /
// instruments.js read as signal flow. Works on any BaseAudioContext (live or offline).
//
// Sources take { at, until } in seconds after t0: when they start and (optionally) when they stop by themselves;
// finish() / stopAt() stop whatever is still running.

/** Smallest value an exponential ramp may start from or aim at. */
const FLOOR = 1e-5;

export class Patch {
  /**
   * @param {import('./core.js').AudioCore} core   provides ctx, rnd(), noise buffers and the shared tables
   * @param {number} t0  context time at which the patch starts sounding; every envelope time is relative to it
   */
  constructor(core, t0) {
    this.core = core;
    this.ctx = core.ctx;
    this.t0 = t0;
    /** @type {AudioNode[]} everything to disconnect on release */
    this.nodes = [];
    /** @type {{ node: AudioScheduledSourceNode, at: number, until?: number, offset?: number }[]} */
    this.sources = [];
    /** Context time after which the patch is silent and may be released (Infinity for loops). */
    this.end = Infinity;
    this.out = this.gain(1);
  }

  // ------------------------------------------------------------------------------------------ randomness
  // Recipes draw from the core's generator, so an offline render with a fixed seed is repeatable.

  rnd() {
    return this.core.rnd();
  }

  /** Uniform in [a, b). */
  rand(a, b) {
    return a + (b - a) * this.core.rnd();
  }

  /** 1 +- amount: the per-call variation that keeps repeats from sounding identical. */
  vary(amount) {
    return 1 + (this.core.rnd() * 2 - 1) * amount;
  }

  chance(p) {
    return this.core.rnd() < p;
  }

  // ------------------------------------------------------------------------------------------------ nodes

  _keep(node) {
    this.nodes.push(node);
    return node;
  }

  gain(value = 1) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return this._keep(g);
  }

  /**
   * @param {OscillatorType|PeriodicWave} type
   * @param {{ at?: number, until?: number, detune?: number }} [o]  seconds after t0
   */
  osc(type, freq, o = {}) {
    const node = this.ctx.createOscillator();
    if (typeof type === 'string') node.type = type;
    else node.setPeriodicWave(type);
    node.frequency.value = freq;
    if (o.detune) node.detune.value = o.detune;
    this.sources.push({ node, at: o.at || 0, until: o.until });
    return this._keep(node);
  }

  /** Looping noise from the shared buffers, entered at a random point so no two voices are correlated. */
  noise(kind = 'white', o = {}) {
    const buffer = this.core.noise[kind];
    const node = this.ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    if (o.rate) node.playbackRate.value = o.rate;
    this.sources.push({ node, at: o.at || 0, until: o.until, offset: this.rnd() * (buffer.duration - 0.01) });
    return this._keep(node);
  }

  filter(type, freq, q = 0.707, gainDb = 0) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = Math.min(freq, this.ctx.sampleRate * 0.45);
    f.Q.value = q;
    if (gainDb) f.gain.value = gainDb;
    return this._keep(f);
  }

  lp(freq, q) {
    return this.filter('lowpass', freq, q);
  }

  hp(freq, q) {
    return this.filter('highpass', freq, q);
  }

  bp(freq, q) {
    return this.filter('bandpass', freq, q);
  }

  /** Saturation: `drive` 1 = warm, 6 = torn. Adds harmonics, so low rumbles survive small speakers. */
  shaper(drive = 2) {
    const s = this.ctx.createWaveShaper();
    s.curve = this.core.saturation(drive);
    return this._keep(s);
  }

  /** Stereo placement, -1 (left) .. 1 (right). Falls back to a plain gain where StereoPanner is missing. */
  pan(value = 0) {
    if (!this.ctx.createStereoPanner) return this.gain(1);
    const p = this.ctx.createStereoPanner();
    p.pan.value = value;
    return this._keep(p);
  }

  /**
   * A looping control signal read from small tables (see dsp.js) at `rate` table frames per second.
   * Channel i of the result drives whatever `to(i, audioParam)` names; set that param's own value to 0 (or to the
   * centre the table swings around) first, because the two are summed.
   * @param {string} key              cache key for the tables (they are shared between patches)
   * @param {() => Float32Array[]} build
   */
  control(key, build, rate) {
    const buffer = this.core.controlBuffer(key, build);
    const node = this.ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.playbackRate.value = rate / this.ctx.sampleRate;
    this.sources.push({ node, at: 0, offset: this.rnd() * buffer.duration * 0.98 });
    this._keep(node);
    let splitter = null;
    if (buffer.numberOfChannels > 1) {
      splitter = this._keep(this.ctx.createChannelSplitter(buffer.numberOfChannels));
      node.connect(splitter);
    }
    return {
      node,
      /** Drive `param` with table `index`, optionally scaled. */
      to: (index, param, scale = 1) => {
        if (scale === 1) {
          if (splitter) splitter.connect(param, index);
          else node.connect(param);
          return;
        }
        const g = this.gain(scale);
        if (splitter) splitter.connect(g, index);
        else node.connect(g);
        g.connect(param);
      },
    };
  }

  /** A sine (or other) LFO added to `param`: param = its own value +- depth. */
  lfo(freq, depth, param, type = 'sine', o2 = {}) {
    const o = this.osc(type, freq, o2);
    const g = this.gain(depth);
    o.connect(g);
    g.connect(param);
    return o;
  }

  /** Connect nodes in series; returns the last one. */
  chain(...nodes) {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    return nodes[nodes.length - 1];
  }

  // -------------------------------------------------------------------------------------------- envelopes

  /**
   * Schedule a breakpoint envelope. points: [seconds after t0, value, mode?] in time order; mode 'l' (default) is a
   * linear ramp to the point, 'e' an exponential ramp, 's' a step. The first point is always a step.
   */
  env(param, points) {
    let prev = null;
    for (const [t, v, mode] of points) {
      const at = this.t0 + Math.max(0, t);
      if (prev === null || mode === 's') param.setValueAtTime(v, at);
      else if (mode === 'e' && prev > 0 && v > 0) param.exponentialRampToValueAtTime(Math.max(FLOOR, v), at);
      else if (mode === 'e' && prev > 0) {
        // an exponential ramp cannot reach zero: decay to -60 dB, then close the last gap linearly
        param.exponentialRampToValueAtTime(Math.max(FLOOR, prev * 0.001), at);
        param.linearRampToValueAtTime(0, at + 0.004);
      } else param.linearRampToValueAtTime(v, at);
      prev = v;
    }
  }

  /** Percussive attack-decay on a gain: 0 -> peak in `attack` s, then an exponential fall to silence over `decay` s. */
  ad(param, t, peak, attack, decay) {
    if (!(peak > 0)) return;
    const a = this.t0 + Math.max(0, t);
    param.setValueAtTime(0, a);
    param.linearRampToValueAtTime(peak, a + attack);
    param.exponentialRampToValueAtTime(Math.max(FLOOR, peak * 0.001), a + attack + decay);
    param.linearRampToValueAtTime(0, a + attack + decay + 0.004);
  }

  /**
   * Several attack-decay hits on ONE gain. hits: [seconds, peak, decay][]. Each decay is shortened where needed so it
   * has finished before the next hit starts (envelopes on a single param must not overlap).
   */
  hits(param, hits, attack = 0.002) {
    const list = [...hits].sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < list.length; i++) {
      const [t, peak, decay] = list[i];
      const room = i + 1 < list.length ? list[i + 1][0] - t - attack - 0.006 : Infinity;
      if (room > 0.004) this.ad(param, t, peak, attack, Math.min(decay, room));
    }
  }

  // ------------------------------------------------------------------------------------------- life cycle

  /** Start every source (each at its own offset). Call once, after the graph is wired. */
  start() {
    for (const s of this.sources) {
      const when = this.t0 + s.at;
      if (s.offset !== undefined) s.node.start(when, s.offset);
      else s.node.start(when);
      if (s.until !== undefined) s.node.stop(this.t0 + Math.max(s.at + 0.001, s.until));
    }
  }

  /** Stop every source `seconds` after t0 and mark the patch as finished from then on. */
  finish(seconds) {
    this.stopAt(this.t0 + seconds);
  }

  stopAt(time) {
    this.end = time;
    for (const s of this.sources) {
      const own = s.until !== undefined ? this.t0 + Math.max(s.at + 0.001, s.until) : Infinity;
      s.node.stop(Math.max(Math.min(time, own), this.t0 + s.at + 0.001));
    }
  }

  /** Disconnect everything. Safe to call more than once. */
  release() {
    for (const s of this.sources) {
      try {
        s.node.stop();
      } catch {
        /* never started, or already stopped */
      }
    }
    for (const n of this.nodes) {
      try {
        n.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    this.nodes.length = 0;
    this.sources.length = 0;
  }
}
