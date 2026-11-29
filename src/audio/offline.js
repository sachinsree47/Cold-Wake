// Offline rendering: run the real engine (AudioCore) on an OfflineAudioContext, advancing it in small steps the
// way the game's update(dt) would, and return the finished mix. Used by the sandbox to measure every sound.
// Browser only (needs OfflineAudioContext); importing it under Node is harmless.

import { AudioCore } from './core.js';

/**
 * @param {{ seconds: number, sampleRate?: number, seed?: number, dt?: number,
 *           setup: (core: AudioCore) => void, step?: (core: AudioCore, t: number) => void }} o
 * @returns {Promise<AudioBuffer>}
 */
export async function renderOffline({ seconds, sampleRate = 44100, seed = 7, dt = 0.05, setup, step }) {
  const Ctor = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctor) throw new Error('OfflineAudioContext is not available');
  const ctx = new Ctor(2, Math.ceil(seconds * sampleRate), sampleRate);
  const core = new AudioCore(ctx, { seed });
  setup(core);
  // suspend() rounds to the 128-frame render quantum; step on whole quanta so no two land on the same one
  const quantum = 128 / sampleRate;
  const stride = Math.max(1, Math.round(dt / quantum)) * quantum;
  for (let t = stride; t < seconds - stride; t += stride) {
    ctx.suspend(t).then(() => {
      core.update(stride);
      step?.(core, ctx.currentTime);
      ctx.resume();
    });
  }
  const buffer = await ctx.startRendering();
  core.dispose();
  return buffer;
}

/** The channels of an AudioBuffer as Float32Arrays. */
export const channelsOf = (buffer) => Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
