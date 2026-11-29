// The score that follows the scene (run: node tools/smoke.mjs audio-scenes). Node has no Web Audio, so this checks
// the scene table, its fallbacks, the director's decisions, the engine's contract (setContext optional, every old
// call unchanged), and drives the score on the mock context to check what it composes. The sound itself is measured
// in the browser by tools/smoke/audio-render.mjs.

import { AudioEngine, AMBIENCES } from '../../src/audio/AudioEngine.js';
import { AudioCore } from '../../src/audio/core.js';
import { SCENES, COMMON_PHASES, resolveScene, partNumber } from '../../src/audio/scenes.js';
import { SceneDirector } from '../../src/audio/director.js';
import { MOODS, STATES, CUES, LAYERS, SCALES } from '../../src/audio/score.js';
import { INSTRUMENTS } from '../../src/audio/instruments.js';
import { MockContext } from './audio-extra.mjs';

const SCRIPTS = [
  ['../../src/level/script.js', 'BEATS', 1],
  ['../../src/level/script2.js', 'BEATS2', 2],
  ['../../src/level/script3.js', 'BEATS3', 3],
  ['../../src/level/script4.js', 'BEATS4', 4],
  ['../../src/level/script5.js', 'BEATS5', 5],
  ['../../src/level/script6.js', 'BEATS6', 6],
];

export default async function (t) {
  // ------------------------------------------------------------------------------------------ the table
  t.ok(STATES.join() === 'dread,creep,clock,effort,peak,release,wonder', `seven score states (${STATES.join(', ')})`);
  let bad = [];
  const entries = [];
  for (const [n, P] of Object.entries(SCENES)) {
    entries.push([`${n} base`, P.base], ...Object.entries(P.beats).map(([k, e]) => [`${n} beat ${k}`, e]), ...Object.entries(P.phases).map(([k, e]) => [`${n} phase ${k}`, e])); // prettier-ignore
  }
  entries.push(...Object.entries(COMMON_PHASES).map(([k, e]) => [`common ${k}`, e]));
  for (const [where, e] of entries) {
    if (e.state && !MOODS[e.state]) bad.push(`${where}: state ${e.state}`);
    if (e.place && !AMBIENCES.includes(e.place)) bad.push(`${where}: place ${e.place}`);
    if (e.cue && !CUES.includes(e.cue)) bad.push(`${where}: cue ${e.cue}`);
    if (e.energy !== undefined && !(e.energy >= 0 && e.energy <= 1)) bad.push(`${where}: energy ${e.energy}`);
  }
  t.ok(bad.length === 0, `every scene entry names a real state, place and cue (${entries.length} entries${bad.length ? ': ' + bad.join('; ') : ''})`);
  for (let n = 1; n <= 9; n++) t.ok(MOODS[SCENES[n]?.base.state] && AMBIENCES.includes(SCENES[n]?.base.place), `part ${n} has a base state and a place`);

  // the beats the scripts declare today (names change: unknown ones are reported, not failed)
  for (const [file, name, part] of SCRIPTS) {
    try {
      const mod = await import(file);
      const beats = mod[name] || [];
      const unknown = beats.filter((b) => !resolveScene({ part, beat: b }, 0.5).known.beat);
      t.ok(beats.every((b) => MOODS[resolveScene({ part, beat: b }, 0.5).state]), `part ${part}: every beat resolves to a state (${beats.length})`);
      if (unknown.length) t.info(`part ${part}: beats not in the table yet (fall back by part): ${unknown.join(', ')}`);
    } catch (err) {
      t.info(`part ${part}: script not importable here (${err.message})`);
    }
  }

  // fallbacks: never throws, never silent
  const odd = [undefined, null, {}, { part: 'level5', beat: 'renamedToday', phase: 'brandNew' }, { part: 'title' }, { part: 42, beat: 7 }, { part: NaN }, { part: 'level3', beat: 'hatch', phase: 'unknown' }]; // prettier-ignore
  let ok = true;
  for (const ctx of odd) {
    for (const I of [0, 0.5, 1, NaN]) {
      try {
        const r = resolveScene(ctx, I);
        if (!MOODS[r.state] || !(r.energy >= 0 && r.energy <= 1)) ok = false;
      } catch {
        ok = false;
      }
    }
  }
  t.ok(ok, 'resolveScene never throws and always gives a state with an energy, whatever it is given');
  t.eq([partNumber(5), partNumber('level6'), partNumber('Level3Lift'), partNumber('title'), partNumber(undefined)].join(), '5,6,3,0,0', 'part numbers read from numbers and state names'); // prettier-ignore
  const unknownBeat = resolveScene({ part: 4, beat: 'somethingNew' }, 0.5);
  t.ok(unknownBeat.state === SCENES[4].base.state && unknownBeat.place === 'stairHall', `an unknown beat falls back to the part (${unknownBeat.state} in ${unknownBeat.place})`);
  t.eq(resolveScene({ part: 4, beat: 'somethingNew' }, 0.95).state, 'peak', 'an unknown beat at a very high level intensity is the peak');
  t.eq(resolveScene({ part: 4, beat: 'somethingNew' }, 0.1).state, 'dread', 'an unknown beat at a very low level intensity is dread');
  t.ok(resolveScene({ part: 'level3', beat: 'climb' }).place === 'shaft' && resolveScene({ part: 'level3', beat: 'arrive' }).place === 'lobby', 'the lift part moves between the lobby and the shaft'); // prettier-ignore
  t.ok(resolveScene({ part: 6, beat: 'roof' }).state === 'wonder' && resolveScene({ part: 6, beat: 'roof' }).place === 'roof', 'the roof at night is wonder, on the roof bed'); // prettier-ignore
  // Part 7 and Part 9: the final names
  for (const b of ['start', 'deck', 'pell', 'davit', 'board']) t.ok(resolveScene({ part: 7, beat: b }).known.beat, `part 7 knows beat "${b}"`);
  for (const b of ['dawn', 'locker', 'load1', 'fire1', 'thud', 'climb', 'load2', 'fire2', 'seen', 'tom', 'ladder', 'hand', 'lifted']) t.ok(resolveScene({ part: 9, beat: b }).known.beat, `part 9 knows beat "${b}"`); // prettier-ignore
  const track = resolveScene({ part: 'level9', beat: 'fire2', phase: 'track' }, 0.5);
  t.ok(track.quiet && track.place === 'dawnHush' && track.state === 'dread', 'finding the helicopter by ear: the score quiet, the bed hushed');
  t.ok(resolveScene({ part: 9, beat: 'lifted', phase: 'lifted' }).state === 'release' && resolveScene({ part: 9, beat: 'lifted', phase: 'credits' }).state === 'wonder', 'the ending is release, then wonder'); // prettier-ignore
  t.ok(resolveScene({ part: 9, beat: 'lifted', phase: 'credits' }).hold, 'the credits hold the score although the level stops its music');
  t.ok(resolveScene({ part: 7, beat: 'davit', phase: 'arm' }).place === 'roof' && resolveScene({ part: 7, beat: 'board', phase: 'leaving' }).place === 'openSea', 'part 7 goes out over the sea on the davit and away on the open sea'); // prettier-ignore
  t.ok(MOODS[resolveScene({ part: 5, beat: 'fuses', phase: 'pumpStops' }).state], 'a new Part 5 phase falls back');
  const held = new AudioEngine(t.game());
  held.playMusic('flood');
  held.setContext({ part: 9, beat: 'lifted', phase: 'credits' });
  held.update(1 / 60);
  held.stopMusic({ fade: 4 });
  held.setContext({ part: 9, beat: 'lifted', phase: 'credits' });
  held.update(1 / 60);
  t.ok(held.music === null && held.scene?.hold && held.scene.state === 'wonder', 'stopMusic over the credits still reads as stopped; the scene holds');

  const lo = resolveScene({ part: 4, beat: 'flight1' }, 0).energy;
  const hi = resolveScene({ part: 4, beat: 'flight1' }, 1).energy;
  t.ok(hi > lo + 0.3, `the level's intensity nudges the energy within the scene (${lo.toFixed(2)} .. ${hi.toFixed(2)})`);
  const places = new Set(Object.values(SCENES).flatMap((P) => [P.base.place, ...Object.values(P.beats).map((b) => b.place), ...Object.values(P.phases).map((b) => b.place)]).filter(Boolean)); // prettier-ignore
  t.ok(places.size >= 10, `the table uses ${places.size} places: ${[...places].join(', ')}`);

  // ------------------------------------------------------------------------------------------ the director
  const d = new SceneDirector();
  t.eq(d.update(1 / 60, 0.5), null, 'no context, no plan (the old behaviour)');
  d.setContext({ part: 4, beat: 'hall', phase: 'roam' });
  const p0 = d.update(1 / 60, 0.5);
  t.ok(p0 && p0.state === 'clock' && p0.place === 'stairHall', 'a context gives a plan');
  t.eq(d.takeCues().length, 0, 'no stinger on the first context (a checkpoint start is not an achievement)');
  d.setContext({ part: 4, beat: 'foot', phase: 'roam' });
  d.update(1 / 60, 0.6);
  t.eq(d.takeCues().map((c) => c.name).join(), 'done', 'a beat moving on plays the "done" stinger');
  for (let i = 0; i < 200; i++) {
    d.setContext({ part: 4, beat: 'foot', phase: 'roam' });
    d.update(1 / 60, 0.6);
  }
  d.setContext({ part: 4, beat: 'sweep', phase: 'sweep' });
  d.update(1 / 60, 0.9);
  t.eq(d.takeCues().map((c) => c.name).join(), 'scare', 'the surge that takes Tom is a scare');
  for (let i = 0; i < 200; i++) {
    d.setContext({ part: 4, beat: 'sweep', phase: 'sweep' });
    d.update(1 / 60, 0.9);
  }
  d.setContext({ part: 4, beat: 'sweep', phase: 'washed' });
  d.update(1 / 60, 0.9);
  t.eq(d.takeCues().map((c) => c.name).join(), 'near', 'washed back is a near miss');
  for (let i = 0; i < 200; i++) {
    d.setContext({ part: 4, beat: 'sweep', phase: 'washed' });
    d.update(1 / 60, 0.9);
  }
  d.setContext({ part: 4, beat: 'sweep', phase: 'dead' });
  d.update(1 / 60, 0.9);
  t.eq(d.takeCues().length, 0, 'dying is left to the game-over stinger');
  // energy never sits at one level for a whole beat
  const es = [];
  for (let i = 0; i < 60 * 120; i++) {
    d.setContext({ part: 6, beat: 'sos', phase: 'send' });
    const p = d.update(1 / 60, 0.6);
    if (i % 60 === 0) es.push(p.energy);
  }
  const span = Math.max(...es) - Math.min(...es);
  t.ok(span > 0.1, `over two minutes on one beat the energy moves (${Math.min(...es).toFixed(2)} .. ${Math.max(...es).toFixed(2)})`);
  t.ok(es[es.length - 1] > es[0], 'and the longer a beat lasts the harder it presses');
  t.noThrow(() => {
    d.setContext(null);
    d.setContext(5);
    d.setContext({ part: { weird: true }, beat: 3, phase: undefined });
    d.update(NaN, NaN);
    d.update(-1, 'x');
  }, 'the director takes rubbish without throwing');
  d.clear();
  t.eq(d.update(1 / 60, 0.5), null, 'clear() drops the plan');

  // ------------------------------------------------------------------------------------------ the engine
  const audio = new AudioEngine(t.game());
  t.ok(typeof audio.setContext === 'function' && typeof audio.cue === 'function', 'setContext() and cue() exist');
  audio.setAmbience('cabinFlood');
  audio.playMusic('tension');
  audio.setMusicIntensity(0.4);
  t.noThrow(() => {
    for (let i = 0; i < 120; i++) {
      audio.setContext({ part: 'level5', beat: i < 60 ? 'passage' : 'fuses', phase: 'roam' });
      audio.update(1 / 60);
    }
  }, 'setContext + update without Web Audio');
  t.ok(audio.music === 'tension' && audio.ambience === 'cabinFlood', 'the requested music and ambience read exactly as requested');
  t.ok(audio.scene && audio.scene.place === 'drowned' && audio.scene.state === 'effort', `audio.scene reports the scene (${audio.scene?.state} in ${audio.scene?.place})`);
  t.ok(audio.history.includes('cue:done'), 'the beat moving on is noted as a cue');
  audio.stopAll();
  audio.update(1 / 60);
  t.eq(audio.scene, null, 'stopAll forgets the scene');
  t.noThrow(() => {
    audio.setContext();
    audio.setContext('nonsense');
    audio.cue('done');
    audio.cue('not-a-cue');
    audio.update(1 / 60);
  }, 'setContext and cue never throw');

  // ------------------------------------------------------------------------------------------ the score on a mock
  const ctx = new MockContext();
  const core = new AudioCore(ctx, { seed: 5 });
  const run = (seconds) => {
    for (let i = 0; i < seconds * 60; i++) {
      ctx.currentTime += 1 / 60;
      core.update(1 / 60);
    }
  };
  const summary = {};
  for (const state of STATES) {
    core.setScore({ state, energy: 0.6, key: 0 });
    run(24);
    const bars = core.score.barLog.filter((b) => b.state === state);
    summary[state] = bars;
    const notes = bars.reduce((s, b) => s + b.notes, 0);
    t.ok(bars.length >= 4 && notes > bars.length, `${state}: ${bars.length} bars, ${notes} notes, ${bars[bars.length - 1]?.bpm} bpm`);
  }
  const roots = summary.creep.concat(summary.clock).map((b) => b.root);
  t.ok(new Set(roots).size >= 3, `the harmony moves (${new Set(roots).size} different roots in creep and clock)`);
  t.ok(summary.peak[summary.peak.length - 1].bpm > summary.dread[summary.dread.length - 1].bpm * 2, 'the peak is more than twice as fast as dread');
  // composition: valid notes, and no short repeating cycle
  let invalid = 0;
  const s = core.score;
  const sigs = [];
  const keep = { barTime: s.barTime, queue: s.queue.slice() };
  for (let k = 0; k < 24; k++) {
    s._bar();
  }
  for (const [time, note, layer] of s.queue) {
    if (!INSTRUMENTS[note.i] || !Number.isFinite(note.n) || !(note.v > 0 && note.v <= 1) || !(note.d > 0) || !(layer === 'cue' || LAYERS.includes(layer)) || !Number.isFinite(time)) invalid++; // prettier-ignore
  }
  t.eq(invalid, 0, `every composed note is playable (${s.queue.length} queued)`);
  for (const b of s.barLog.slice(-24)) sigs.push(`${b.root}:${b.notes}`);
  let cycle = 0;
  for (let period = 1; period <= 8; period++) if (sigs.slice(period).every((v, i) => v === sigs[i])) cycle = period;
  t.eq(cycle, 0, 'no cycle of eight bars or less repeats exactly');
  s.barTime = keep.barTime;
  s.queue = keep.queue;
  t.ok(Object.values(MOODS).every((m) => SCALES[m.scale]), 'every state has a scale');
  // cues
  core.setScore({ state: 'effort', energy: 0.6, key: 2 });
  run(2);
  for (const c of CUES) t.ok(core.cue(c), `cue "${c}" composes`);
  run(6);
  t.eq(core.score.tonicPc(), 4, 'the key of the part moves the tonic at the next chord (D + 2 = E)');
  t.ok(core.score.cueLog.length >= CUES.length, 'cues were scheduled');
  t.noThrow(() => {
    core.play('sting');
    core.play('impact', { intensity: 1 });
    core.play('groan');
  }, 'keyed and tuned sounds play over the score');
  core.setScore(null);
  run(4);
  core.stopAll({ fade: 0.2 });
  run(6);
  t.ok(core.score.voices.length === 0, 'the score releases its notes once stopped');
  core.dispose();
}
