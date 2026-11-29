// Audio sandbox: an audition panel for every sound, plus offline measurement of all of them.
//
//   /sandbox.html?scene=audio
//
// The panel (inside #ui-root) has a button for every one-shot, loop, music track and ambience, sliders for
// one-shot intensity, flood and music intensity, and toggles for underwater and mute. Click anywhere first:
// browsers only start audio after a gesture.
//
// window.__sandbox.analyze(group?) renders sounds through an OfflineAudioContext with the real engine and
// returns measurements (see audio/analysis.js), drawing a waveform and a spectrogram of each onto a canvas.
// group: 'sfx' | 'loops' | 'ambience' | 'music' | 'variants' | 'rhythm' | 'mix' (omit for all; the canvas then shows
// the last group). Example tools/shot.mjs step: { "eval": "window.__sandbox.analyze('sfx')" }

import * as THREE from 'three';
import { SFX, LOOPS, MUSIC, AMBIENCES } from '../../audio/AudioEngine.js';
import { renderOffline, channelsOf } from '../../audio/offline.js';
import { TRACKS } from '../../audio/music.js';
import { measure, segments, toMono, stft, detectOnsets, gridFit, periodicity, dominantPeriod } from '../../audio/analysis.js';

const SR = 44100;

/** Seconds to render per one-shot (long enough for each tail to die away). */
const SFX_SECONDS = { impact: 7, scrape: 6, sting: 4.5, gameOver: 6, levelComplete: 4.5, horn: 3.5, bell: 4.5, groan: 4, rumble: 5, steam: 5 }; // prettier-ignore

function jobs(group) {
  const sfx = (name, o = {}, label = name) => ({
    label,
    seconds: SFX_SECONDS[name] ?? 2.5,
    setup: (core) => core.play(name, o),
  });
  const loop = (name) => ({ label: name, seconds: 8, setup: (core) => core.startLoop(name, { fade: 0.01 }) });
  const amb = (name, flood = 0.5, extra) => ({
    label: extra ? `${name} ${extra}` : flood !== 0.5 ? `${name} f=${flood}` : name,
    seconds: 8,
    setup: (core) => {
      core.setFlood(flood);
      core.setAmbience(name, { fade: 0.01 });
      if (extra === 'underwater') core.setUnderwater(true, 0);
    },
  });
  const music = (name, intensity = 0, seconds = 12, label = name) => ({
    label,
    seconds,
    setup: (core) => {
      core.setMusicIntensity(intensity);
      core.playMusic(name, { fade: 0.01 });
    },
  });
  const all = {
    sfx: SFX.map((n) => sfx(n)),
    loops: LOOPS.map(loop),
    ambience: [...AMBIENCES.filter((a) => a !== 'silence').map((a) => amb(a)), amb('cabinFlood', 0.05), amb('cabinFlood', 1), amb('cabinFlood', 0.6, 'underwater')], // prettier-ignore
    music: [...MUSIC.filter((m) => m !== 'flood').map((m) => music(m)), music('flood', 0, 12, 'flood I=0'), music('flood', 0.5, 12, 'flood I=0.5'), music('flood', 1, 12, 'flood I=1')], // prettier-ignore
    variants: [
      sfx('doorThump', { intensity: 0 }, 'doorThump i=0'),
      sfx('doorThump', { intensity: 0.5 }, 'doorThump i=.5'),
      sfx('doorThump', { intensity: 1 }, 'doorThump i=1'),
      sfx('impact', { intensity: 0 }, 'impact i=0'),
      sfx('impact', { intensity: 1 }, 'impact i=1'),
      sfx('steam', { intensity: 0 }, 'steam i=0'),
      sfx('steam', { intensity: 1 }, 'steam i=1'),
      sfx('creak', { intensity: 0.2 }, 'creak a'),
      sfx('creak', { intensity: 0.8 }, 'creak b'),
      {
        label: 'flood ramp 0>1',
        seconds: 24,
        setup: (core) => core.playMusic('flood', { fade: 0.01 }),
        step: (core, t) => core.setMusicIntensity(t / 22),
      },
      {
        label: 'max polyphony',
        seconds: 4,
        setup: (core) => {
          for (let i = 0; i < 40; i++) core.play(SFX[i % SFX.length], { intensity: 1, delay: i * 0.02 });
        },
      },
    ],
    rhythm: [music('waltz', 0, 24, 'waltz rhythm')],
    mix: [
      {
        label: 'mix: deck',
        seconds: 10,
        setup: (core) => {
          core.setAmbience('deck', { fade: 0.01 });
          core.playMusic('waltz', { fade: 0.01 });
          core.play('bell', { delay: 2 });
          core.play('horn', { delay: 5 });
        },
      },
      {
        label: 'mix: collision',
        seconds: 10,
        setup: (core) => {
          core.setAmbience('sea', { fade: 0.01 });
          core.playMusic('tension', { fade: 0.01 });
          core.play('sting', { delay: 0.5, intensity: 1 });
          core.play('impact', { delay: 2, intensity: 1 });
          core.play('scrape', { delay: 2.3, intensity: 1 });
          core.play('iceChunk', { delay: 3 });
        },
      },
      {
        label: 'mix: cabin climax',
        seconds: 10,
        setup: (core) => {
          core.setFlood(0.85);
          core.setMusicIntensity(1);
          core.setAmbience('cabinFlood', { fade: 0.01 });
          core.playMusic('flood', { fade: 0.01 });
          for (let i = 0; i < 12; i++) core.play('doorThump', { delay: 1 + i * 0.4, intensity: 1 });
          core.play('doorBurst', { delay: 6, intensity: 1 });
          core.play('waterSurge', { delay: 6, intensity: 1 });
        },
      },
    ],
  };
  return group ? all[group] : Object.values(all).flat();
}

// --------------------------------------------------------------------------------------------- drawing

const TILE_W = 395;
const TILE_H = 118;
const COLS = 4;

function drawTile(g, x, y, label, mono, stats) {
  g.fillStyle = '#0d1116';
  g.fillRect(x, y, TILE_W - 5, TILE_H - 5);
  g.fillStyle = '#d8e2ea';
  g.font = '12px monospace';
  g.fillText(label, x + 6, y + 14);
  g.fillStyle = stats.peak > 0.99 || stats.nan || Math.abs(stats.dc) > 0.01 ? '#ff6050' : '#7fa8c0';
  g.fillText(`pk ${stats.peak.toFixed(2)} rms ${stats.rms.toFixed(3)} ${stats.duration}s c${stats.centroid}`, x + 150, y + 14);
  // waveform: min / max per column
  const w = TILE_W - 17;
  const wy = y + 36;
  g.fillStyle = '#58c6a0';
  const per = Math.max(1, Math.floor(mono.length / w));
  for (let c = 0; c < w; c++) {
    let lo = 0;
    let hi = 0;
    for (let i = c * per; i < Math.min(mono.length, (c + 1) * per); i++) {
      if (mono[i] < lo) lo = mono[i];
      if (mono[i] > hi) hi = mono[i];
    }
    g.fillRect(x + 6 + c, wy - hi * 16, 1, Math.max(1, (hi - lo) * 16));
  }
  // spectrogram: log frequency 40 Hz .. 16 kHz, -100 .. -10 dB
  const { frames, binHz } = stft(mono, SR, { size: 1024, hop: Math.max(256, Math.floor(mono.length / w / 256) * 256) });
  const sh = 62;
  const sy = y + 54;
  const image = g.createImageData(w, sh);
  for (let c = 0; c < w; c++) {
    const frame = frames[Math.min(frames.length - 1, Math.floor((c / w) * frames.length))];
    for (let r = 0; r < sh; r++) {
      const f = 40 * 400 ** (1 - r / (sh - 1));
      const p = frame[Math.min(frame.length - 1, Math.round(f / binHz))];
      const db = 10 * Math.log10(p / 65536 + 1e-14); // a full-scale sine is 0 dB with a 1024 Hann window
      const v = Math.max(0, Math.min(1, (db + 100) / 90));
      const i = (r * w + c) * 4;
      image.data[i] = 255 * v ** 0.8;
      image.data[i + 1] = 200 * v ** 1.6;
      image.data[i + 2] = 90 + 120 * v ** 3;
      image.data[i + 3] = 255;
    }
  }
  g.putImageData(image, x + 6, sy);
}

// --------------------------------------------------------------------------------------------- analysis

function rhythmReport(mono) {
  const beat = 60 / TRACKS.waltz.bpm;
  const { times, flux, hopSeconds } = detectOnsets(mono, SR, { minHz: 40, maxHz: 600, minGap: beat * 0.6, sensitivity: 1.3 });
  const steady = times.filter((t) => t > 0.5);
  const [two, three, four, six] = periodicity(flux, hopSeconds, [2, 3, 4, 6].map((b) => b * beat));
  return {
    beatSeconds: Math.round(beat * 1e4) / 1e4,
    onsets: steady.length,
    beatGrid: gridFit(steady, beat),
    halfBeatGrid: gridFit(steady, beat / 2),
    autocorr: { twoBeats: two, threeBeats: three, fourBeats: four, sixBeats: six },
    dominantPeriod: Math.round(dominantPeriod(flux, hopSeconds, beat * 1.5, beat * 7) * 1e3) / 1e3,
  };
}

async function analyze(group) {
  const list = jobs(group);
  const canvas = ensureCanvas(Math.ceil(list.length / COLS) * TILE_H + 10);
  const g = canvas.getContext('2d');
  g.fillStyle = '#05070a';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const rows = [];
  for (let k = 0; k < list.length; k++) {
    const job = list[k];
    const buffer = await renderOffline({ seconds: job.seconds, sampleRate: SR, setup: job.setup, step: job.step });
    const channels = channelsOf(buffer);
    const mono = toMono(channels);
    const stats = measure(channels, SR);
    const seg = segments(mono, SR, 8, job.seconds);
    const row = { name: job.label, ...stats, segRms: seg.map((s) => s.rms), segCentroid: seg.map((s) => s.centroid) };
    if (group === 'rhythm') row.rhythm = rhythmReport(mono);
    rows.push(row);
    drawTile(g, 5 + (k % COLS) * TILE_W, 5 + Math.floor(k / COLS) * TILE_H, job.label, mono, stats);
  }
  return rows;
}

function ensureCanvas(height) {
  let canvas = document.getElementById('audio-analysis');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'audio-analysis';
    canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:50;pointer-events:none';
    document.body.appendChild(canvas);
  }
  canvas.width = COLS * TILE_W + 10;
  canvas.height = height;
  return canvas;
}

// --------------------------------------------------------------------------------------------- the panel

const PANEL_CSS = `
#audio-panel{position:absolute;left:16px;top:16px;bottom:16px;width:min(560px,calc(100% - 32px));overflow:auto;
  pointer-events:auto;background:rgba(14,18,24,.92);color:#dfe6ec;font:13px/1.4 system-ui,sans-serif;
  border:1px solid #2c3a48;border-radius:6px;padding:12px 14px;box-sizing:border-box}
#audio-panel h3{margin:12px 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#9fb7c8}
#audio-panel h3:first-child{margin-top:0}
#audio-panel button{margin:0 4px 4px 0;padding:4px 8px;background:#1d2833;color:#e6edf2;border:1px solid #34495c;
  border-radius:3px;font:12px system-ui,sans-serif;cursor:pointer}
#audio-panel button:hover{background:#2a3a4a}
#audio-panel button.on{background:#3d6a4f;border-color:#5f9c74}
#audio-panel label{display:flex;align-items:center;gap:8px;margin:4px 0}
#audio-panel input[type=range]{flex:1}
#audio-panel .val{width:36px;text-align:right;color:#9fb7c8}
#audio-panel .state{color:#8aa0b0;font-size:12px;margin-bottom:6px}
`;

function buildPanel(audio) {
  const root = document.getElementById('ui-root') || document.body;
  const style = document.createElement('style');
  style.textContent = PANEL_CSS;
  const panel = document.createElement('div');
  panel.id = 'audio-panel';
  const state = document.createElement('div');
  state.className = 'state';
  panel.appendChild(state);
  let intensity = 0.5;

  const section = (title) => {
    const h = document.createElement('h3');
    h.textContent = title;
    panel.appendChild(h);
    const box = document.createElement('div');
    panel.appendChild(box);
    return box;
  };
  const button = (box, text, fn) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.addEventListener('click', async () => {
      await audio.unlock();
      fn(b);
    });
    box.appendChild(b);
    return b;
  };
  const slider = (box, text, fn, value = 0) => {
    const l = document.createElement('label');
    l.innerHTML = `<span style="width:120px">${text}</span><input type="range" min="0" max="1" step="0.01" value="${value}"><span class="val">${value}</span>`; // prettier-ignore
    const input = l.querySelector('input');
    input.addEventListener('input', () => {
      l.querySelector('.val').textContent = input.value;
      fn(Number(input.value));
    });
    box.appendChild(l);
  };

  const controls = section('Controls');
  slider(controls, 'One-shot intensity', (v) => (intensity = v), 0.5);
  slider(controls, 'Flood', (v) => audio.setFlood(v));
  slider(controls, 'Music intensity', (v) => audio.setMusicIntensity(v));
  button(controls, 'Underwater', (b) => {
    audio.setUnderwater(!audio.underwater);
    b.classList.toggle('on', audio.underwater);
  });
  button(controls, 'Mute', (b) => {
    audio.setMuted(!audio.muted);
    b.classList.toggle('on', audio.muted);
  });
  button(controls, 'Stop all', () => {
    audio.stopAll({ fade: 0.5 });
    for (const b of panel.querySelectorAll('button.on')) b.classList.remove('on');
  });

  const sfx = section('One-shots');
  for (const n of SFX) button(sfx, n, () => audio.play(n, { intensity }));
  const loops = section('Loops');
  for (const n of LOOPS) {
    button(loops, n, (b) => {
      if (audio.loops.has(n)) audio.stopLoop(n);
      else audio.startLoop(n);
      b.classList.toggle('on', audio.loops.has(n));
    });
  }
  const music = section('Music');
  const musicButtons = MUSIC.map((n) =>
    button(music, n, () => {
      if (audio.music === n) audio.stopMusic();
      else audio.playMusic(n);
      for (const [j, b] of musicButtons.entries()) b.classList.toggle('on', audio.music === MUSIC[j]);
    }),
  );
  const amb = section('Ambience');
  const ambButtons = AMBIENCES.map((n) =>
    button(amb, n, () => {
      audio.setAmbience(n);
      for (const [j, b] of ambButtons.entries()) b.classList.toggle('on', AMBIENCES[j] === n);
    }),
  );

  root.append(style, panel);
  const refresh = () => {
    const voices = audio.core ? audio.core.voices.length : 0;
    state.textContent = `${audio.unlocked ? 'audio running' : 'click anywhere to start audio'} - voices ${voices} - ambience ${audio.ambience} - music ${audio.music || 'none'}`; // prettier-ignore
  };
  refresh();
  return { refresh, dispose: () => (style.remove(), panel.remove()) };
}

export default async function ({ game }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080b10);
  const panel = buildPanel(game.audio);
  let clock = 0;
  return {
    scene,
    update(dt) {
      clock += dt;
      if (clock > 0.25) {
        clock = 0;
        panel.refresh();
      }
    },
    dispose() {
      panel.dispose();
      document.getElementById('audio-analysis')?.remove();
    },
    api: { analyze, audio: game.audio },
  };
}
