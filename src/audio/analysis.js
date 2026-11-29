// Measurement tools for rendered audio (plain arrays in, numbers out). Nobody can listen to a procedural sound
// from a terminal, so the sandbox renders every sound offline and judges it with these instead. Pure JS: runs in Node.

/** In-place radix-2 FFT. `re` and `im` must have a power-of-two length. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len >> 1; k++) {
        const a = i + k;
        const b = a + (len >> 1);
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

const windows = new Map();
function hann(size) {
  let w = windows.get(size);
  if (!w) {
    w = new Float32Array(size);
    for (let i = 0; i < size; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    windows.set(size, w);
  }
  return w;
}

/** Average the channels of a buffer-like { numberOfChannels, getChannelData } or an array of Float32Arrays. */
export function toMono(channels) {
  if (channels.length === 1) return channels[0];
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i];
  for (let i = 0; i < n; i++) out[i] /= channels.length;
  return out;
}

/**
 * Short-time power spectra.
 * @returns {{ frames: Float32Array[], size: number, hop: number, binHz: number }} power per bin (size / 2 bins)
 */
export function stft(mono, sampleRate, { size = 2048, hop = 1024 } = {}) {
  const win = hann(size);
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  const frames = [];
  for (let start = 0; start + size <= mono.length || (start === 0 && mono.length > 0); start += hop) {
    for (let i = 0; i < size; i++) {
      re[i] = (mono[start + i] || 0) * win[i];
      im[i] = 0;
    }
    fft(re, im);
    const power = new Float32Array(size >> 1);
    for (let k = 0; k < size >> 1; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    frames.push(power);
    if (start + size > mono.length) break;
  }
  return { frames, size, hop, binHz: sampleRate / size };
}

/** Spectral centroid (Hz) and the share of energy below `lowHz` / above `highHz` for one or more power frames. */
export function spectralShape(frames, binHz, lowHz = 200, highHz = 4000) {
  let total = 0;
  let weighted = 0;
  let low = 0;
  let high = 0;
  for (const power of frames) {
    for (let k = 1; k < power.length; k++) {
      const f = k * binHz;
      const p = power[k];
      total += p;
      weighted += p * f;
      if (f < lowHz) low += p;
      else if (f > highHz) high += p;
    }
  }
  if (!(total > 0)) return { centroid: 0, low: 0, high: 0 };
  return { centroid: weighted / total, low: low / total, high: high / total };
}

/**
 * The measurements the sandbox reports for every sound.
 *   duration  seconds until the level has fallen 60 dB below its loudest 10 ms (how long the sound really lasts)
 *   peak      largest absolute sample over all channels
 *   rms       RMS of the mono mix over [0, duration]
 *   dc        mean of the mono mix over [0, duration]
 *   centroid  power-weighted mean frequency in Hz
 *   low/high  share of energy below 200 Hz / above 4 kHz
 *   nan       true if any sample is NaN or infinite
 */
export function measure(channels, sampleRate) {
  const mono = toMono(channels);
  const n = mono.length;
  let peak = 0;
  let nan = false;
  for (const ch of channels) {
    for (let i = 0; i < n; i++) {
      const v = ch[i];
      if (!Number.isFinite(v)) nan = true;
      else if (Math.abs(v) > peak) peak = Math.abs(v);
    }
  }
  const win = Math.max(1, Math.round(sampleRate * 0.01));
  const env = envelope(mono, win);
  let loudest = 0;
  for (const v of env) if (v > loudest) loudest = v;
  const floor = Math.max(loudest * 0.001, 1e-6);
  let lastActive = -1;
  for (let i = env.length - 1; i >= 0; i--) {
    if (env[i] > floor) {
      lastActive = i;
      break;
    }
  }
  const end = Math.min(n, (lastActive + 1) * win);
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < end; i++) {
    const v = mono[i] || 0;
    sum += v;
    sq += v * v;
  }
  const { frames, binHz } = stft(mono.subarray(0, Math.max(end, 2048)), sampleRate);
  const shape = spectralShape(frames, binHz);
  const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
  return {
    duration: round(end / sampleRate, 3),
    peak: round(peak),
    rms: round(end ? Math.sqrt(sq / end) : 0),
    dc: round(end ? sum / end : 0, 5),
    centroid: Math.round(shape.centroid),
    low: round(shape.low, 3),
    high: round(shape.high, 3),
    nan,
  };
}

/** RMS per consecutive window of `win` samples. */
export function envelope(mono, win) {
  const out = new Float32Array(Math.ceil(mono.length / win));
  for (let w = 0; w < out.length; w++) {
    let sq = 0;
    const a = w * win;
    const b = Math.min(mono.length, a + win);
    for (let i = a; i < b; i++) sq += mono[i] * mono[i];
    out[w] = Math.sqrt(sq / Math.max(1, b - a));
  }
  return out;
}

/** Split a sound into `count` equal slices and report level and brightness of each - shows how it evolves. */
export function segments(mono, sampleRate, count = 8, seconds = mono.length / sampleRate) {
  const total = Math.min(mono.length, Math.round(seconds * sampleRate));
  const out = [];
  for (let s = 0; s < count; s++) {
    const a = Math.floor((s / count) * total);
    const b = Math.floor(((s + 1) / count) * total);
    const slice = mono.subarray(a, b);
    let sq = 0;
    for (let i = 0; i < slice.length; i++) sq += slice[i] * slice[i];
    const size = slice.length >= 2048 ? 2048 : 512;
    const { frames, binHz } = stft(slice, sampleRate, { size, hop: size >> 1 });
    const shape = spectralShape(frames, binHz);
    out.push({
      rms: Math.round(Math.sqrt(sq / Math.max(1, slice.length)) * 1e4) / 1e4,
      centroid: Math.round(shape.centroid),
      low: Math.round(shape.low * 100) / 100,
    });
  }
  return out;
}

/**
 * Onset detection by spectral flux (the summed increase in log-magnitude between successive spectra).
 * @param {{ size?: number, hop?: number, minHz?: number, maxHz?: number, sensitivity?: number, minGap?: number }} [o]
 * @returns {{ times: number[], strengths: number[], flux: Float32Array, hopSeconds: number }}
 */
export function detectOnsets(mono, sampleRate, o = {}) {
  const size = o.size ?? 1024;
  const hop = o.hop ?? 256;
  const { frames, binHz } = stft(mono, sampleRate, { size, hop });
  const k0 = Math.max(1, Math.floor((o.minHz ?? 30) / binHz));
  const k1 = Math.min(size >> 1, Math.ceil((o.maxHz ?? 8000) / binHz));
  const flux = new Float32Array(frames.length);
  for (let f = 1; f < frames.length; f++) {
    let sum = 0;
    for (let k = k0; k < k1; k++) {
      const d = Math.log(1 + 1000 * Math.sqrt(frames[f][k])) - Math.log(1 + 1000 * Math.sqrt(frames[f - 1][k]));
      if (d > 0) sum += d;
    }
    flux[f] = sum;
  }
  const hopSeconds = hop / sampleRate;
  const span = Math.max(2, Math.round(0.1 / hopSeconds)); // local window for the adaptive threshold
  const minGap = Math.max(1, Math.round((o.minGap ?? 0.07) / hopSeconds));
  const sensitivity = o.sensitivity ?? 1.6;
  let mean = 0;
  for (const v of flux) mean += v;
  mean /= flux.length || 1;
  const times = [];
  const strengths = [];
  let last = -minGap;
  for (let f = 1; f < flux.length - 1; f++) {
    if (flux[f] < flux[f - 1] || flux[f] < flux[f + 1]) continue;
    let local = 0;
    let count = 0;
    for (let j = Math.max(0, f - span); j < Math.min(flux.length, f + span); j++) {
      local += flux[j];
      count++;
    }
    if (flux[f] < (local / count) * sensitivity || flux[f] < mean * 0.6) continue;
    if (f - last < minGap) {
      if (flux[f] > strengths[strengths.length - 1]) {
        times[times.length - 1] = f * hopSeconds + (size / 2 - hop) / sampleRate;
        strengths[strengths.length - 1] = flux[f];
        last = f;
      }
      continue;
    }
    // A frame's spectrum is centred half a window after its start; the rise happened one hop before that.
    times.push(f * hopSeconds + (size / 2 - hop) / sampleRate);
    strengths.push(flux[f]);
    last = f;
  }
  return { times, strengths, flux, hopSeconds };
}

/**
 * How well a list of onset times sits on a metric grid.
 * @param {number[]} times     onset times in seconds
 * @param {number} period      grid spacing in seconds (e.g. half a beat)
 * @param {number} [offset]    time of grid line zero; when omitted the best-fitting phase is used
 * @returns {{ offset: number, rmsMs: number, maxMs: number, onGrid: number }} onGrid = share within 25 ms of a line
 */
export function gridFit(times, period, offset) {
  if (!times.length) return { offset: 0, rmsMs: 0, maxMs: 0, onGrid: 0 };
  if (offset === undefined) {
    // circular mean of the onset phases
    let sx = 0;
    let sy = 0;
    for (const t of times) {
      const a = (2 * Math.PI * (t % period)) / period;
      sx += Math.cos(a);
      sy += Math.sin(a);
    }
    offset = (Math.atan2(sy, sx) / (2 * Math.PI)) * period;
    if (offset < 0) offset += period;
  }
  let sq = 0;
  let max = 0;
  let on = 0;
  for (const t of times) {
    const d = t - offset - Math.round((t - offset) / period) * period;
    sq += d * d;
    if (Math.abs(d) > max) max = Math.abs(d);
    if (Math.abs(d) < 0.025) on++;
  }
  return {
    offset: Math.round(offset * 1e4) / 1e4,
    rmsMs: Math.round(Math.sqrt(sq / times.length) * 1e4) / 10,
    maxMs: Math.round(max * 1e4) / 10,
    onGrid: Math.round((on / times.length) * 100) / 100,
  };
}

/**
 * Autocorrelation of an onset-strength curve at a set of lags (seconds). A waltz shows a stronger peak at three
 * beats than at two or four; a march the other way round.
 */
export function periodicity(flux, hopSeconds, lagsSeconds) {
  let mean = 0;
  for (const v of flux) mean += v;
  mean /= flux.length || 1;
  let zero = 0;
  for (const v of flux) zero += (v - mean) * (v - mean);
  return lagsSeconds.map((lag) => {
    const shift = Math.round(lag / hopSeconds);
    let sum = 0;
    for (let i = 0; i + shift < flux.length; i++) sum += (flux[i] - mean) * (flux[i + shift] - mean);
    return Math.round((sum / (zero || 1)) * 1000) / 1000;
  });
}

/** Find the lag (seconds) with the strongest autocorrelation between `min` and `max` - a tempo estimate. */
export function dominantPeriod(flux, hopSeconds, min = 0.2, max = 1.2) {
  let best = 0;
  let bestLag = 0;
  let mean = 0;
  for (const v of flux) mean += v;
  mean /= flux.length || 1;
  for (let shift = Math.round(min / hopSeconds); shift <= Math.round(max / hopSeconds); shift++) {
    let sum = 0;
    for (let i = 0; i + shift < flux.length; i++) sum += (flux[i] - mean) * (flux[i + shift] - mean);
    sum /= flux.length - shift;
    if (sum > best) {
      best = sum;
      bestLag = shift;
    }
  }
  return bestLag * hopSeconds;
}
