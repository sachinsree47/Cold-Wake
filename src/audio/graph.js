// The fixed part of the audio graph: buses, the two reverbs, the underwater stage and the output protection.
//
//   voices -> bus (sfx | ambience | music) -> world -> underwater stage -> master -> high-pass -> compressor -> limiter -> out
//   voices -> bus (ui) ---------------------------------------------------^
//   every bus also feeds three convolution reverbs (room, wide, hall) whose returns join `world`
//   the music bus passes a duck gain on its way to `world`; the sfx bus also feeds the reverbs at the levels of the
//   place's `space` (see AudioCore.setAmbience)
//
// The interface bus skips `world` (and so the underwater muffling) so menu sounds stay clean. Pausing suspends the
// whole context (AudioEngine.setPaused). Works on any BaseAudioContext.

import { LIMITER, limiterCurve, makeImpulseResponse } from './dsp.js';

/** Static balance between the buses. */
export const BUS_LEVELS = { sfx: 1, ambience: 0.55, music: 0.75, ui: 0.7 };

/** Return level of each reverb. */
const REVERB_RETURN = { room: 0.9, wide: 0.8, hall: 0.7 };

/** The three reverbs: the small wooden room, the open air, the big hard interior. */
export const REVERB_KINDS = ['room', 'wide', 'hall'];

/** Low-pass corner of the mix while the camera is under water. */
export const UNDERWATER_HZ = 420;

/**
 * Tracks one AudioParam's ramp in JS, so a new ramp can start exactly where the old one had got to. (Reading
 * AudioParam.value mid-ramp is not dependable across browsers, and cancelAndHoldAtTime is not universal.)
 */
export class Fader {
  /** @param {{ exp?: boolean }} [o]  exp: ramp exponentially (use for frequencies; values must stay above 0) */
  constructor(param, value, o = {}) {
    this.param = param;
    this.exp = !!o.exp;
    this.v0 = this.v1 = value;
    this.t0 = this.t1 = 0;
    param.value = value;
  }

  /** Where the fader is heading. */
  get target() {
    return this.v1;
  }

  valueAt(t) {
    if (t >= this.t1) return this.v1;
    if (t <= this.t0) return this.v0;
    const u = (t - this.t0) / (this.t1 - this.t0);
    return this.exp ? this.v0 * (this.v1 / this.v0) ** u : this.v0 + (this.v1 - this.v0) * u;
  }

  /** Ramp to `value` over `seconds`, starting at context time `now`. */
  to(value, now, seconds = 0) {
    const from = this.valueAt(now);
    const p = this.param;
    p.cancelScheduledValues(now);
    p.setValueAtTime(from, now);
    if (seconds > 0.002) {
      if (this.exp) p.exponentialRampToValueAtTime(value, now + seconds);
      else p.linearRampToValueAtTime(value, now + seconds);
    } else {
      p.setValueAtTime(value, now);
      seconds = 0;
    }
    this.v0 = from;
    this.v1 = value;
    this.t0 = now;
    this.t1 = now + seconds;
  }
}

export class MixGraph {
  /** @param {BaseAudioContext} ctx */
  constructor(ctx) {
    this.ctx = ctx;
    this._nodes = [];
    const gain = (v = 1) => {
      const g = ctx.createGain();
      g.gain.value = v;
      this._nodes.push(g);
      return g;
    };
    const keep = (n) => {
      this._nodes.push(n);
      return n;
    };

    // ---- output protection: a bus compressor for glue, then a soft limiter that cannot be exceeded
    this.master = gain(1);
    this.masterFader = new Fader(this.master.gain, 1);
    const comp = (this.compressor = keep(ctx.createDynamicsCompressor()));
    comp.threshold.value = -12;
    comp.knee.value = 6;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    const pre = gain(1 / LIMITER.range);
    const limiter = keep(ctx.createWaveShaper());
    limiter.curve = limiterCurve();
    // below the audible range there is only wasted headroom (and the DC that brown noise bursts leave behind)
    const subsonic = keep(ctx.createBiquadFilter());
    subsonic.type = 'highpass';
    subsonic.frequency.value = 24;
    subsonic.Q.value = 0.6;
    this.master.connect(subsonic);
    subsonic.connect(comp);
    comp.connect(pre);
    pre.connect(limiter);
    limiter.connect(ctx.destination);
    /** Last node before the destination - tap this to meter or record the finished mix. */
    this.output = limiter;

    // ---- world: everything except the interface; muffled under water
    this.world = gain(1);
    const dry = gain(1);
    const wet = gain(0);
    const lp1 = keep(ctx.createBiquadFilter());
    const lp2 = keep(ctx.createBiquadFilter());
    for (const f of [lp1, lp2]) {
      f.type = 'lowpass';
      f.Q.value = 0.6;
      f.frequency.value = UNDERWATER_HZ;
    }
    this.world.connect(dry);
    dry.connect(this.master);
    this.world.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(wet);
    wet.connect(this.master);
    this.underwater = {
      dry: new Fader(dry.gain, 1),
      wet: new Fader(wet.gain, 0),
      cutoff: [new Fader(lp1.frequency, UNDERWATER_HZ, { exp: true }), new Fader(lp2.frequency, UNDERWATER_HZ, { exp: true })],
      /** The pressure hum joins here, after the filters. */
      input: wet,
    };

    // ---- reverbs
    this.reverbs = {};
    for (const kind of REVERB_KINDS) {
      const [left, right] = makeImpulseResponse(kind, ctx.sampleRate);
      const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
      buffer.getChannelData(0).set(left);
      buffer.getChannelData(1).set(right);
      const conv = keep(ctx.createConvolver());
      conv.buffer = buffer;
      const ret = gain(REVERB_RETURN[kind]);
      conv.connect(ret);
      ret.connect(this.world);
      this.reverbs[kind] = conv;
    }

    // ---- buses: `input` is the dry path, `sends` feed the reverbs at the same level
    /** @type {Record<string, { input: GainNode, sends: { room: GainNode, wide: GainNode, hall: GainNode } }>} */
    this.buses = {};
    for (const [name, level] of Object.entries(BUS_LEVELS)) {
      const input = gain(level);
      if (name === 'music' || name === 'ambience') {
        // the music and the bed duck under the sound effects that tell the player something (AudioCore.duck)
        const duck = gain(1);
        this.ducks = this.ducks || {};
        this.ducks[name] = { node: duck, param: duck.gain };
        input.connect(duck);
        duck.connect(this.world);
      } else input.connect(name === 'ui' ? this.master : this.world);
      const sends = {};
      for (const kind of REVERB_KINDS) {
        sends[kind] = gain(level);
        sends[kind].connect(this.reverbs[kind]);
      }
      this.buses[name] = { input, sends };
    }

    /** The music's duck (the bed's is ducks.ambience). */
    this.duck = this.ducks.music;

    // ---- the space of the place: every sound effect also feeds the reverbs at the levels of the set it is heard in
    // (AudioCore.setAmbience sets them from the preset's `space`), so a splash rings in the grand staircase and is
    // dead in the drowned passage. Zero unless a place asks for it.
    this.space = {};
    for (const kind of REVERB_KINDS) {
      const s = gain(0);
      this.buses.sfx.input.connect(s);
      s.connect(this.reverbs[kind]);
      this.space[kind] = new Fader(s.gain, 0);
    }
  }

  dispose() {
    for (const n of this._nodes) {
      try {
        n.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    this._nodes.length = 0;
  }
}
