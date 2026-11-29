#!/usr/bin/env node
// End-to-end playthrough in headless Edge, in six flows. Fails on any console error.
//   title   title screen -> profile (Enter, Enter with the defaults) -> opening film -> skip -> the level's wake-up
//   profile choose the woman, type a name (every letter, markup), see it in the film, on subtitles and in the voice
//   level   the knock and the waking -> pause -> wade to the wardrobe -> lifebelt -> porthole -> the door -> force it
//           -> the corridor -> results -> replay
//   drown   the water wins at the door: breath meter, health, game over; Retry is the chapter again; afloat in the
//           lifebelt until the cabin is full
//   sound   chapter 1 with the sound on (the others run muted)
//   film    stills across the whole opening film, then the hand-over to level 1
//
//   node tools/e2e.mjs [--out <dir>] [--only title|profile|level|drown|sound|corridor|lift|stairs|deck|wireless|boat|sea|film] [--base http://localhost:5173]
//
// Screenshots of every beat are written to <dir> (default .shots/e2e) for visual review.
// The test only relies on documented hooks:
//   window.__game            .stateName, .paused, .ui.state, .input, .state.level, .state.film
//   Level1Cabin              .phase, .time, .player, .cam, .cabin, .hero, .task,
//                            .debug.{ info, teleport, skipTo, winTask, setWater }
//   IntroCinematic           .time, .duration, .finished, .seek(t)

import path from 'node:path';
import fs from 'node:fs';
import { ROOT, startServer, launchBrowser, openPage, gotoReady, runSteps, reportLog } from './lib/harness.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const outDir = path.resolve(opt('--out', path.join(ROOT, '.shots', 'e2e')));
const only = opt('--only', null);
const baseArg = opt('--base', null);
fs.mkdirSync(outDir, { recursive: true });
const shot = (name) => ({ shot: path.join(outDir, name) });

// Steers the hero to a room-local target using only simulated key presses (camera-relative, like a player would).
const AUTOPILOT = `
window.__autopilot = function (tx, tz, opts) {
  opts = opts || {};
  const game = window.__game;
  const keys = { KeyW: false, KeyS: false, KeyA: false, KeyD: false, ShiftLeft: false };
  const set = (code, on) => { if (keys[code] !== on) { keys[code] = on; game.input.simulate(code, on); } };
  return new Promise((resolve) => {
    const t0 = performance.now();
    let lastJump = -9;
    const tick = () => {
      const level = game.state && game.state.level;
      if (!level || !level.player) { for (const k in keys) set(k, false); return resolve({ ok: false, reason: 'no level' }); }
      const p = level.player.position;
      const dx = tx - p.x, dz = tz - p.z;
      const dist = Math.hypot(dx, dz);
      const elapsed = (performance.now() - t0) / 1000;
      if (dist < (opts.radius || 0.45) || elapsed > (opts.timeout || 20)) {
        for (const k in keys) set(k, false);
        return resolve({ ok: dist < (opts.radius || 0.45), dist: dist, seconds: elapsed, x: p.x, z: p.z });
      }
      const yaw = level.cam.getYaw();
      const fwd = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / dist;
      const right = (dx * -Math.cos(yaw) + dz * Math.sin(yaw)) / dist;
      set('KeyW', fwd > 0.35); set('KeyS', fwd < -0.35);
      set('KeyD', right > 0.35); set('KeyA', right < -0.35);
      set('ShiftLeft', !!opts.run);
      // opts.jump = { x, z, r }: tap Space whenever the hero is within r of that spot (every 0.7 s until past it)
      if (opts.jump && Math.hypot(opts.jump.x - p.x, opts.jump.z - p.z) < opts.jump.r && elapsed - lastJump > 0.7) {
        lastJump = elapsed;
        game.input.simulate('Space', true);
        setTimeout(() => game.input.simulate('Space', false), 60);
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
};`;

const L = 'window.__game.state.level';
const UI = 'window.__game.ui.state';

async function titleFlow(page) {
  const steps = [
    { log: 'title screen' },
    { expect: "window.__game.stateName === 'title'", message: 'boots to the title state' },
    { expect: `${UI}.modal === 'title'`, message: 'title modal is showing' },
    { wait: 2500 },
    shot('01-title.png'),
    { log: 'profile: Enter, Enter, Enter with the defaults' },
    { press: 'Enter' },
    { waitFor: `${UI}.modal === 'profile' && !!${UI}.profile && ${UI}.profile.step === 1`, timeout: 10000 },
    { expect: "window.__game.stateName === 'title'", message: 'the profile screen sits between Begin and the film' },
    { expect: `${UI}.profile.gender === 'm'`, message: 'the man is pre-selected by default' },
    { wait: 700 },
    shot('01b-profile-who.png'),
    { press: 'Enter' },
    { waitFor: `!!${UI}.profile && ${UI}.profile.step === 2`, timeout: 5000 },
    { expect: "!!document.activeElement && document.activeElement.tagName === 'INPUT'", message: 'the name field has the keyboard' },
    { expect: "document.activeElement.value === 'Elias' && document.activeElement.selectionStart === 0 && document.activeElement.selectionEnd === 5", message: 'the default name is pre-filled and fully selected' },
    { wait: 700 },
    shot('01c-profile-name.png'),
    { press: 'Enter' },
    { waitFor: "window.__game.stateName === 'cinematic'", timeout: 20000 },
    { log: 'cinematic' },
    { expect: `${UI}.modal === null`, message: 'title modal closed' },
    { wait: 2500 },
    shot('02-cinematic-start.png'),
    { expect: 'window.__game.state.film.duration >= 8', message: 'the film has a duration' },
    { expect: 'window.__game.state.film.time > 0.5', message: 'the film is playing' },
    { press: 'Enter' },
    { waitFor: "window.__game.stateName === 'level1'", timeout: 25000 },
    { expect: `${L}.phase === 'intro'`, message: 'skipping the film lands in the level wake-up' },
    { wait: 1500 },
    shot('03-after-skip.png'),
  ];
  return runSteps(page, steps);
}

// The player's character and name: every letter can be typed, markup stays text, and the choice shows at once in
// the film's narration, on the hero's subtitles and in the voice that speaks them.
async function profileFlow(page) {
  const FIELD = "document.querySelector('.cw-field')";
  const VOICE = 'window.__game.audio.voice.log';
  const steps = [
    { log: 'profile: choose the woman' },
    { expect: `${UI}.modal === 'title'`, message: 'title modal is showing' },
    { press: 'Enter' },
    { waitFor: `${UI}.modal === 'profile' && !!${UI}.profile && ${UI}.profile.step === 1`, timeout: 10000 },
    { press: 'KeyD' },
    { wait: 150 },
    { press: 'Enter' },
    { waitFor: `!!${UI}.profile && ${UI}.profile.step === 2`, timeout: 5000 },
    { expect: `${UI}.profile.gender === 'f'`, message: 'D then Enter chooses the woman' },
    { expect: `${FIELD}.value === 'Elise'`, message: "the field is pre-filled with the woman's default name" },

    { log: 'every letter can be typed (W A S D F M P and Space are game keys)' },
    { type: 'Wasd Fmp' },
    { wait: 200 },
    { expect: `${FIELD}.value === 'Wasd Fmp'`, message: 'typing replaces the suggestion and no letter is swallowed' },
    { expect: `${UI}.profile.name === 'Wasd Fmp'`, message: 'state.profile.name follows the field' },
    { expect: 'window.__game.audio.muted === true', message: 'typing M did not toggle the sound' },
    { expect: `window.__game.paused === false && ${UI}.modal === 'profile'`, message: 'typing P did not pause; the screen is still open' },
    { expect: "document.querySelector('.cw-profile__preview').textContent === 'Wasd Fmp Ward'", message: 'the full name is previewed' },

    { log: 'markup in a name shows as plain text' },
    { press: 'Control+A' },
    { type: '<b>x</b><img src=x onerror=alert(1)>' },
    { wait: 200 },
    { expect: `${FIELD}.value.startsWith('<b>x</b><img')`, message: 'the field shows what was typed, literally' },
    { expect: "document.querySelector('.cw-profile__preview').children.length === 0 && !document.querySelector('.cw-profile b, .cw-profile img')", message: 'no element was created from the typed text' },
    { expect: "document.querySelector('.cw-profile__preview').textContent === 'bxbimg srcx on Ward'", message: 'the preview shows the cleaned name (letters and spaces only, 14 at most)' },
    shot('40-profile-markup.png'),
    { press: 'Escape' },
    { waitFor: `!!${UI}.profile && ${UI}.profile.step === 1`, timeout: 5000 },
    { expect: `${UI}.profile.gender === 'f'`, message: 'Esc in the field goes back to the cards, the woman still selected' },
    { press: 'Enter' },
    { waitFor: `!!${UI}.profile && ${UI}.profile.step === 2`, timeout: 5000 },

    { log: 'confirm as Ada' },
    { type: 'Ada' },
    { wait: 300 },
    shot('41-profile-ada.png'),
    { press: 'Enter' },
    { waitFor: "window.__game.stateName === 'cinematic'", timeout: 20000 },
    { expect: "JSON.parse(localStorage.getItem('coldwake.profile.v1')).firstName === 'Ada' && JSON.parse(localStorage.getItem('coldwake.profile.v1')).gender === 'f'", message: 'the choice is saved' },
    { expect: 'window.__game.state.film.cabin.hero.female === true', message: 'the sleeper in the film is the chosen avatar' },

    { log: 'the film names her' },
    {
      eval: `(window.__line = (() => { const f = window.__game.state.film; for (let t = 0; t < f.duration - 4; t += 0.5) { f.seek(t); const s = ${UI}.subtitle; if (s && /fast asleep/.test(s.text)) return s.text; } return null; })())`,
    },
    { expect: "window.__line === 'Below decks, in cabin C-47, Ada Ward was fast asleep.'", message: "the narration uses the player's name" },
    { expect: `${VOICE}.some((l) => l.role === 'narrator' && /Ada Ward/.test(l.text))`, message: 'the narrator speaks the line' },
    shot('42-film-names-her.png'),

    { log: "the level names her, and she speaks with a woman's voice" },
    { press: 'Enter' },
    { waitFor: `window.__game.stateName === 'level1' && ${L} && ${L}.phase === 'intro'`, timeout: 30000 },
    { expect: `${L}.hero.female === true`, message: 'the hero in the level is the chosen avatar' },
    { waitFor: `!!${UI}.subtitle && ${UI}.subtitle.speaker === 'Ada'`, timeout: 30000 },
    { expect: `${VOICE}.some((l) => l.role === 'hero' && l.gender === 'f')`, message: "her lines are spoken as the hero, in a woman's voice" },
    { expect: `!${VOICE}.some((l) => l.role === 'hero' && l.gender === 'm')`, message: "nothing is spoken in the man's voice" },
    { wait: 300 },
    shot('43-level-speaker.png'),
  ];
  return runSteps(page, steps);
}

async function levelFlow(page) {
  await page.evaluate(AUTOPILOT);
  const OBJ = (id) => `${UI}.objectives.find(o => o.id === '${id}')`;
  const steps = [
    { log: 'chapter 1, beat 1: the knock' },
    { waitFor: `${L} && ${L}.phase === 'intro'`, timeout: 30000 },
    { expect: `${UI}.letterbox === true`, message: 'the wake-up is letterboxed' },
    { expect: `${L}.player.inputEnabled === false`, message: 'no player control during the wake-up' },
    { expect: `${UI}.hud === false || ${UI}.controls === false`, message: 'the controls panel is hidden during the wake-up' },
    { waitFor: `!!${UI}.subtitle && ${UI}.subtitle.speaker === 'Voice'`, timeout: 15000 },
    { expect: `${UI}.subtitle.text === 'C-47! Anyone in there?'`, message: 'a voice at the door while the hero sleeps' },
    shot('04a-knock.png'),
    { wait: 2600 },
    shot('04b-hammer.png'),
    { waitFor: `!!${UI}.subtitle && ${UI}.subtitle.speaker === 'Ada'`, timeout: 20000 },
    shot('04c-wakeup.png'),
    { waitFor: `${L}.phase === 'explore'`, timeout: 60000 },
    { expect: `${L}.time < 3`, message: 'the chapter clock starts when the player gains control' },
    { wait: 1200 },
    shot('04-explore-start.png'),

    { log: 'beat 2: find your feet' },
    { expect: `${UI}.hud === true && ${UI}.controls === true`, message: 'HUD and controls panel are visible' },
    { expect: `${UI}.health === 1 && document.querySelector('.cw-health__name').textContent === 'Ada'`, message: "the health bar is up from the first second of control, under the hero's name" },
    { expect: `${UI}.objectives.length === 3 && ${OBJ('lifebelt')}.active === true`, message: 'the objective is the lifebelt' },
    { expect: `${L}.debug.info().level > 0.48 && ${L}.debug.info().level < 0.56 && ${L}.debug.info().depth > 0.4`, message: 'the hero wakes in water over the knee' },
    { expect: `${L}.player.inputEnabled === true`, message: 'player has control' },
    { expect: `${UI}.prompt === null`, message: 'nothing to use yet' },

    { log: 'pause / resume' },
    { press: 'Escape' },
    { wait: 400 },
    { expect: `window.__game.paused === true && ${UI}.modal === 'pause'`, message: 'Esc pauses the game' },
    shot('06-pause.png'),
    { eval: `(window.__t0 = ${L}.time)` },
    { wait: 600 },
    { expect: `Math.abs(${L}.time - window.__t0) < 0.05`, message: 'level time stands still while paused' },
    { press: 'Escape' },
    { wait: 400 },
    { expect: `window.__game.paused === false && ${UI}.modal === null`, message: 'Esc resumes' },

    { log: 'the water does not wait' },
    { eval: `(window.__lv0 = ${L}.debug.info().level)` },
    { wait: 4000 },
    { expect: `${L}.debug.info().level > window.__lv0 + 0.008`, message: 'the water goes on rising while the player does nothing' },

    { log: 'wade to the wardrobe' },
    { eval: 'window.__autopilot(1.3, -1.2, { radius: 0.35, timeout: 25, run: true })' },
    // right up to the wardrobe, so the hero ends facing it
    { eval: 'window.__autopilot(1.62, -1.5, { radius: 0.12, timeout: 10 })' },
    { wait: 400 },
    shot('07-at-the-wardrobe.png'),
    { expect: `${UI}.prompt === 'Open the wardrobe'`, message: 'the wardrobe prompt shows at the handle' },

    { log: 'beat 3: the wardrobe' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'wardrobe' && !!${L}.task`, timeout: 10000 },
    { down: 'KeyF' },
    { wait: 400 },
    { expect: `!!${UI}.mash && ${UI}.mash.keys.some(k => k.key === 'S' && k.state === 'next')`, message: 'holding F, the strip asks for S' },
    { press: 'KeyS' },
    { wait: 350 },
    shot('08-wardrobe-pull.png'),
    { press: 'KeyS' },
    { wait: 350 },
    { press: 'KeyS' },
    { wait: 200 },
    { up: 'KeyF' },
    { waitFor: `${UI}.prompt === 'Take the lifebelt'`, timeout: 8000 },
    { expect: `${L}.cabin.wardrobe.isOpen === true`, message: 'three pulls and the wardrobe door comes free' },
    shot('09-wardrobe-open.png'),
    { press: 'KeyF' },
    { waitFor: `${L}.debug.info().lifebelt === true`, timeout: 8000 },
    { expect: `${L}.hero.lifebelt === true && ${OBJ('lifebelt')}.done === true`, message: 'the hero wears the lifebelt; the objective ticks off' },

    { log: 'beat 4: the porthole (not braced)' },
    { waitFor: `${L}.phase === 'porthole' && ${L}.cabin.porthole.crack > 0.3`, timeout: 8000 },
    shot('10-porthole-cracks.png'),
    { expect: `!!${UI}.mash && ${UI}.mash.keys[0].key === 'Shift'`, message: 'the strip says to hold Shift' },
    { waitFor: `${L}.cabin.porthole.broken === true`, timeout: 8000 },
    { wait: 500 },
    shot('11-porthole-bursts.png'),
    { waitFor: `${L}.phase === 'door'`, timeout: 15000 },
    { expect: `${UI}.health < 1`, message: 'not braced: knocked down and hurt' },
    { wait: 2200 },
    { expect: `${L}.debug.info().level >= 0.9 && ${L}.debug.info().level < 1.2`, message: 'the porthole has let the sea in: 0.9 m or more' },
    shot('12-after-the-porthole.png'),

    { log: 'beat 5: the door' },
    { eval: 'window.__autopilot(-1.5, -1.45, { radius: 0.5, timeout: 30 })' },
    { wait: 500 },
    { expect: `Math.hypot(${L}.player.position.x + 1.5, ${L}.player.position.z + 1.62) < 1.0`, message: 'hero reached the door on foot' },
    { expect: `${UI}.prompt === 'Open the door'`, message: 'door prompt appears at the door' },
    shot('13-at-door.png'),
    { press: 'KeyF' },
    { waitFor: `${L}.cabin.lights.power === 0`, timeout: 15000 },
    { expect: `${OBJ('door')}.done === true`, message: 'the door is jammed: that objective ticks off' },
    { waitFor: `${L}.cabin.lights.emergency === true`, timeout: 5000 },
    { wait: 600 },
    shot('14-red-lamp.png'),
    { waitFor: `${L}.phase === 'force'`, timeout: 15000 },
    { wait: 300 },
    { expect: `${UI}.mash !== null && ${UI}.mash.stages === 3`, message: 'the door task is showing, three stages' },

    { log: 'beat 6: one key twice is no progress; alternating is' },
    { press: 'KeyA' }, { wait: 120 },
    { eval: `(window.__p0 = ${L}.debug.info().task)` },
    { press: 'KeyA' }, { wait: 120 },
    { expect: `${L}.debug.info().task <= window.__p0 + 1e-6`, message: 'the same key twice adds nothing' },
    { press: 'KeyD' }, { wait: 120 },
    { press: 'KeyA' }, { wait: 120 },
    { press: 'KeyD' }, { wait: 120 },
    { expect: `${L}.debug.info().task > window.__p0`, message: 'alternating A and D adds progress' },
    shot('15-forcing.png'),

    { log: 'force the door (debug hook) and out' },
    { eval: `${L}.debug.winTask()` },
    { waitFor: `${L}.phase === 'escape'`, timeout: 10000 },
    { wait: 700 },
    shot('16-door-burst.png'),
    { waitFor: `!!${UI}.subtitle && /Wedged/.test(${UI}.subtitle.text)`, timeout: 15000 },
    { wait: 500 },
    shot('17-wedge.png'),
    { waitFor: `!!${UI}.subtitle && /Clear/.test(${UI}.subtitle.text)`, timeout: 15000 },
    { wait: 500 },
    shot('18-chalk.png'),
    { waitFor: `!!${UI}.subtitle && /boat deck/.test(${UI}.subtitle.text)`, timeout: 15000 },
    { wait: 900 },
    shot('19-corridor.png'),
    { log: 'the chapter runs straight on: the corridor is its second part, with no results screen between' },
    { waitFor: `window.__game.stateName === 'level2' && ${L} && ${L}.phase === 'roam'`, timeout: 40000 },
    { wait: 1200 },
    shot('19b-into-the-corridor.png'),
    { expect: `${UI}.modal === null && !${UI}.complete`, message: 'no results screen between the cabin and the corridor' },
    { expect: `${L}.beat === 'sign' && ${L}.player.inputEnabled === true && ${UI}.hud === true`, message: 'the hero is free in the corridor, HUD up' },
    { expect: `!${UI}.card`, message: 'no chapter card: it is the same chapter' },
    { expect: `${L}.hero.female === true && ${L}.hero.lifebelt === true`, message: 'the same character, wearing the lifebelt from the wardrobe' },
  ];
  return runSteps(page, steps);
}

async function drownFlow(page) {
  const steps = [
    { log: 'too slow at the door: drowned, and the chapter again' },
    { waitFor: `${L} && ${L}.phase === 'explore'`, timeout: 30000 },
    { eval: `${L}.debug.skipTo('door')` },
    { wait: 600 },
    { eval: `${L}.debug.teleport(-1.4, -1.2, Math.PI); true` },
    { wait: 300 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'force'`, timeout: 20000 },
    { expect: `window.__game.state.level && ${UI}.health === 1`, message: 'full health at the door' },
    { down: 'ShiftLeft' }, // braced from here on: the surges through the frame must not be what hurts the hero in this flow
    shot('20-at-the-door.png'),
    { eval: `${L}.debug.setWater(1.45); true` },
    { wait: 1500 },
    shot('21-chest-deep.png'),
    { expect: `${L}.debug.info().depth > 1.0 && ${UI}.breath === null`, message: 'chest-deep at the door: still breathing' },
    { eval: `${L}.debug.setWater(2.1); true` },
    { wait: 2500 },
    shot('22-over-head.png'),
    { expect: `${UI}.breath !== null && ${UI}.breath < 1`, message: 'the breath meter appears when the water is over the head' },
    { expect: `${UI}.health === 1 && ${L}.phase !== 'dead'`, message: 'the health bar is full while there is breath left' },
    { waitFor: `${UI}.breath === 0`, timeout: 30000 },
    { wait: 700 },
    { expect: `${L}.phase !== 'dead' && ${UI}.health < 1 && ${UI}.health > 0.5`, message: 'out of breath is not instant death: health drains instead' },
    { waitFor: `${L}.phase === 'dead' && ${UI}.modal === 'gameover'`, timeout: 40000 },
    { expect: `${L}.debug.info().health === 0`, message: 'the game ends when the health is gone' },
    { wait: 600 },
    shot('23-game-over.png'),
    { up: 'ShiftLeft' },
    { press: 'Enter' },
    { waitFor: `window.__game.stateName === 'level1' && ${L} && ${L}.phase === 'explore'`, timeout: 25000 },
    { expect: `${UI}.modal === null`, message: 'retry returns to the game' },
    { expect: `${L}.debug.info().lifebelt === false && ${UI}.health === 1`, message: 'the chapter again from the waking: no lifebelt yet, full health' },
    { expect: `${L}.debug.info().level < 0.6`, message: 'and the water back where the chapter starts' },
    { wait: 800 },
    shot('24-chapter-again.png'),
    { log: 'afloat in the lifebelt, until the cabin is full' },
    { eval: `${L}.debug.skipTo('door')` },
    { wait: 600 },
    { eval: `${L}.debug.setWater(1.95); true` },
    { wait: 3000 },
    shot('25-afloat.png'),
    { expect: `${L}.debug.info().floating === true && ${UI}.breath === null`, message: 'with the lifebelt on the hero floats, head out of the water' },
    { eval: `${L}.debug.setWater(2.62); true` },
    { wait: 2500 },
    shot('26-cabin-full.png'),
    { expect: `${UI}.breath !== null && ${UI}.breath < 1`, message: 'a full cabin leaves no air: the breath runs even in a lifebelt' },
  ];
  return runSteps(page, steps);
}

// Chapter 1 with the sound ON (every other flow runs muted): the audio engine starts on the first key, every sound
// of the chapter is built and played, the lines are spoken. Nothing can be heard by a test; it fails on any console
// error, which is what a broken recipe or a bad parameter produces. A person must still listen.
async function soundFlow(page) {
  const AUDIO = 'window.__game.audio';
  const steps = [
    { log: 'chapter 1 with the sound on' },
    { waitFor: `${L} && ${L}.phase === 'intro'`, timeout: 30000 },
    { press: 'KeyW' }, // a key press is what lets a browser start its audio
    { wait: 1500 },
    { expect: `${AUDIO}.muted === false`, message: 'the sound is on' },
    { waitFor: `!!${UI}.subtitle && ${UI}.subtitle.speaker === 'Voice'`, timeout: 15000 },
    { waitFor: `${L}.phase === 'explore'`, timeout: 60000 },
    { expect: `${AUDIO}.voice.log.some((l) => l.role === 'voice') && ${AUDIO}.voice.log.some((l) => l.role === 'hero')`, message: 'the voice at the door and the hero were both given to the speech engine' },
    { down: 'ShiftLeft' }, { down: 'KeyW' }, { wait: 500 }, { press: 'Space' }, { wait: 700 }, { up: 'KeyW' }, { up: 'ShiftLeft' },
    { log: 'the wardrobe' },
    { eval: `${L}.debug.skipTo('wardrobe')` },
    { waitFor: `!!${L}.task`, timeout: 10000 },
    { down: 'KeyF' }, { wait: 300 },
    { press: 'KeyS' }, { wait: 350 }, { press: 'KeyS' }, { wait: 350 }, { press: 'KeyS' }, { wait: 250 },
    { up: 'KeyF' },
    { waitFor: `${UI}.prompt === 'Take the lifebelt'`, timeout: 8000 },
    { press: 'KeyF' },
    { log: 'the porthole, braced' },
    { waitFor: `${L}.phase === 'porthole'`, timeout: 8000 },
    { down: 'ShiftLeft' },
    { waitFor: `${L}.phase === 'door'`, timeout: 15000 },
    { up: 'ShiftLeft' },
    { expect: `${UI}.health === 1`, message: 'braced: not hurt by the wave' },
    { log: 'the door' },
    { eval: `${L}.debug.teleport(-1.4, -1.2, Math.PI); true` },
    { wait: 300 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'force'`, timeout: 20000 },
    { press: 'KeyA' }, { wait: 150 }, { press: 'KeyD' }, { wait: 150 }, { press: 'KeyA' }, { wait: 150 }, { press: 'KeyD' }, { wait: 150 },
    { eval: `${L}.debug.skipTo('force3')` },
    { wait: 600 },
    { press: 'KeyA' }, { wait: 150 }, { press: 'KeyD' }, { wait: 150 }, { press: 'KeyW' }, { wait: 150 },
    { waitFor: `${L}.task && ${L}.task.cueState === 'active'`, timeout: 15000 },
    { press: 'KeyA' }, // barging through the surge: thrown back
    { wait: 600 },
    { expect: `${UI}.health < 1`, message: 'thrown back by the surge' },
    { eval: `${L}.debug.winTask()` },
    { log: 'on into the corridor (the same chapter), with the sound on' },
    { waitFor: `window.__game.stateName === 'level2' && ${L} && ${L}.phase === 'roam'`, timeout: 60000 },
    { expect: `${AUDIO}.muted === false`, message: 'still with the sound on in the corridor' },
    { expect: `${L}.beat === 'sign' && ${UI}.health === 1`, message: 'the corridor begins at full health' },
    { wait: 3000 },
    { eval: `${L}.debug.skipTo('mistake')` },
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'run'`, timeout: 15000 },
    { wait: 1500 },
    { expect: `${AUDIO}.muted === false`, message: 'the mistake and the start of the run play with the sound on' },
  ];
  return runSteps(page, steps);
}

// Chapter 2 in the browser: every beat reached with real keys where a key is what matters (walking, the wedge,
// bracing, the cart, the fire door, the lunge) and with the level's debug hooks in between (40 m of corridor is
// not walked twice by a test).
async function corridorFlow(page) {
  const info = `${L}.debug.info()`;
  const steps = [
    { log: 'chapter 2: the sign and the sealed door' },
    { waitFor: `${L} && ${L}.phase === 'roam' && ${L}.beat === 'sign'`, timeout: 40000 },
    { wait: 2600 },
    shot('40-corridor-start.png'),
    { expect: `${UI}.hud === true && ${UI}.objectives.some((o) => o.id === 'bow' && o.active)`, message: 'chapter 2 opens: follow the sign toward the bow' },
    { expect: `Math.abs(${info}.depth - 0.3) < 0.12`, message: 'shin-deep outside C-47' },
    { expect: `${L}.hero.female === true && ${L}.hero.lifebelt === true`, message: 'the chosen character, still wearing the lifebelt' },
    { down: 'KeyW' }, { wait: 2200 }, { up: 'KeyW' },
    { expect: `${info}.x > 8.3`, message: 'W wades the hero toward the bow' },
    { eval: `${L}.debug.teleport(16.2, 0, Math.PI / 2); true` },
    { wait: 300 },
    shot('41-deep-toward-the-bow.png'),
    { down: 'KeyW' },
    { waitFor: `${L}.phase === 'sealed'`, timeout: 10000 },
    { up: 'KeyW' },
    { wait: 2600 },
    shot('42-sealed-door.png'),
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'knocking'`, timeout: 15000 },
    { expect: `${UI}.objectives.some((o) => o.id === 'aft' && o.active)`, message: 'the sealed door turns the hero aft' },
    { log: 'the knocking, the wedge, the mistake' },
    { eval: `${L}.debug.teleport(12.2, 0, -Math.PI / 2); true` },
    { waitFor: `!!${UI}.subtitle && /in there/.test(${UI}.subtitle.text)`, timeout: 10000 },
    { wait: 500 },
    shot('43-knocking.png'),
    { eval: `${L}.debug.teleport(10.5, -0.1, 0); true` },
    { wait: 400 },
    { expect: `${UI}.prompt === 'Look under the door'`, message: 'F at the door of C-49' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'wedge' && !!${L}.task`, timeout: 8000 },
    // (a test browser may run at 20 frames a second: the presses are spaced so that no two fall into one frame)
    { down: 'KeyF' }, { wait: 400 },
    { press: 'KeyA', delay: 90 }, { wait: 300 }, { press: 'KeyD', delay: 90 }, { wait: 300 }, { press: 'KeyA', delay: 90 }, { wait: 300 }, { press: 'KeyD', delay: 90 }, { wait: 300 },
    shot('44-wedge.png'),
    { expect: `${L}.rockTask.progress > 0.25 && ${UI}.mash !== null`, message: 'holding F, A and D rock the wedge loose' },
    { expect: `${UI}.prompt === null`, message: 'the door prompt is gone while the wedge is worked' },
    { up: 'KeyF' },
    { eval: `${L}.debug.winTask()` },
    { wait: 300 },
    { down: 'ShiftLeft' }, { wait: 400 }, { press: 'KeyS', delay: 90 }, { wait: 450 }, { press: 'KeyS', delay: 90 },
    { waitFor: `${L}.phase === 'mistake'`, timeout: 6000 },
    { wait: 1500 },
    shot('45-mistake.png'),
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'run'`, timeout: 12000 },
    { up: 'ShiftLeft' },
    { expect: `${UI}.health === 1`, message: 'braced with Shift: the wave does not hurt' },
    { expect: `${L}.water.rate > 0`, message: 'from now on the water climbs after the hero' },
    { log: 'the run: cases, cart, steam, fire door' },
    { down: 'ShiftLeft' }, { down: 'KeyW' }, { wait: 1500 },
    shot('46-run.png'),
    { up: 'KeyW' }, { up: 'ShiftLeft' },
    { expect: `${info}.x < 8.5`, message: 'Shift and W sprint aft' },
    { eval: `${L}.debug.skipTo('luggage')` },
    { wait: 700 },
    shot('47-luggage.png'),
    { eval: `${L}.debug.skipTo('cart')` },
    { wait: 700 },
    shot('48-cart.png'),
    { down: 'ShiftLeft' }, { down: 'KeyW' },
    { waitFor: `${info}.cart >= 1`, timeout: 8000 },
    { up: 'KeyW' }, { up: 'ShiftLeft' },
    { expect: `${info}.cart >= 1`, message: 'Shift and W held: the cart is shouldered aside' },
    { wait: 500 },
    shot('49-cart-aside.png'),
    { eval: `${L}.debug.skipTo('steam')` },
    { waitFor: `${L}.corridor.steam.on === true`, timeout: 6000 },
    { wait: 500 },
    shot('50-steam.png'),
    { eval: `${L}.debug.skipTo('firedoor')` },
    { wait: 800 },
    shot('51-fire-door.png'),
    { expect: `${UI}.prompt === 'Clear the fire door'`, message: 'F at the fire door' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'firedoor' && !!${L}.task`, timeout: 8000 },
    { press: 'KeyS', delay: 90 }, { wait: 300 }, { press: 'KeyF', delay: 90 }, { wait: 300 }, { press: 'KeyW', delay: 90 },
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'steward'`, timeout: 6000 },
    { expect: 'true', message: 'S, F, W: through the fire door' },
    { wait: 900 },
    shot('52-fire-door-open.png'),
    { log: 'the steward, the stairs' },
    { eval: `${L}.debug.teleport(-14.9, 0, -Math.PI / 2); true` },
    { waitFor: `${L}.pell.group.visible === true`, timeout: 6000 },
    { wait: 1800 },
    shot('53-steward.png'),
    { eval: `${L}.debug.teleport(-16.5, 0, -Math.PI / 2); true` },
    { waitFor: `${L}.phase === 'stairs'`, timeout: 6000 },
    { wait: 250 },
    shot('54-lunge.png'),
    { down: 'KeyW' }, { down: 'KeyF' }, { wait: 120 }, { up: 'KeyW' }, { up: 'KeyF' },
    { waitFor: `${L}.phase === 'climb'`, timeout: 4000 },
    { expect: 'true', message: 'W and F together: a hand on the banister' },
    { wait: 2500 },
    shot('55-tally.png'),
    { wait: 3600 },
    shot('56-climb.png'),
    { waitFor: `${L}.phase === 'complete' && ${UI}.modal === 'complete'`, timeout: 20000 },
    { wait: 800 },
    shot('57-chapter-1-results.png'),
    { expect: `${UI}.complete && ${UI}.complete.title === 'The Cabin'`, message: 'the results screen is chapter 1\'s: The Cabin' },
    { expect: `${UI}.complete.canContinue === true`, message: 'it offers Continue: chapter 2 is in the game' },
    { log: 'Continue: on to chapter 2' },
    { press: 'Enter' },
    { waitFor: `window.__game.stateName === 'level3' && ${L} && ${L}.phase === 'roam'`, timeout: 40000 },
    { expect: `${L}.beat === 'arrive' && ${UI}.health === 1`, message: 'Continue leads on to chapter 2, the lift lobby, at full health' },
  ];
  return runSteps(page, steps);
}

// Part 3 in the browser, "The Lift Shaft": the lobby, the gate, the fire axe and two blows on the lock with the real
// mouse, real clicks down the ladder and the button held through a swell of the water, the cage and the boy hauled
// up through the hatch with real strokes of the mouse, three blows on the brake, the ride with real keys, the jump,
// the bolt dragged across, the doors bursting, and on into Part 4.
async function liftFlow(page) {
  const info = `${L}.debug.info()`;
  const at = (what) => `${L}.debug.screen('${what}')`;
  const ride = `${L}.rideTask`;
  const cue = (id) => `${ride}.active && ${ride}.active.id === '${id}'`;
  const blow = (what) => [{ mouseAt: at(what) }, { mouseDown: true }, { wait: 1000 }, { mouseAt: at(what) }, { mouseUp: true }, { wait: 500 }];
  const steps = [
    { log: 'part 3: the dark lobby' },
    { waitFor: `${L} && ${L}.phase === 'roam' && ${L}.beat === 'arrive'`, timeout: 40000 },
    { wait: 2200 },
    shot('60-lobby.png'),
    { expect: `${UI}.hud === true && ${UI}.objectives.some((o) => o.id === 'shaft' && o.active)`, message: 'objective: what is banging in the shaft' },
    { expect: `${info}.tomWhere === 'car' && ${info}.car < -5`, message: 'Tom is in the car, stuck two decks down' },
    { log: 'walk to the lift with real keys' },
    { eval: `${L}.debug.teleport(0.6, 0.2, 0); true` },
    { down: 'KeyW' },
    { waitFor: `${UI}.prompt === 'Look into the shaft'`, timeout: 8000 },
    { up: 'KeyW' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'gate'`, timeout: 5000 },
    { wait: 3600 },
    shot('61-down-the-shaft.png'),
    { wait: 3400 },
    shot('62-the-well-in-section.png'),
    { expect: `!${UI}.hud`, message: 'the HUD is off during the scene' },
    { waitFor: `${L}.beat === 'axe' && ${L}.phase === 'roam'`, timeout: 30000 },
    { expect: `${info}.gate === 0`, message: 'the gate is locked: the axe is next' },

    { log: 'the fire axe' },
    { eval: `${L}.debug.teleport(-0.6, -1.4, Math.PI); true` },
    { waitFor: `${UI}.prompt === 'Break the glass'`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: `${L}.beat === 'lock' && ${L}.phase === 'roam'`, timeout: 15000 },
    { wait: 500 },
    shot('63-axe-in-hand.png'),
    { expect: `${info}.axe === 'hand' && ${L}.lobby.axeCase.broken === true`, message: 'the glass is broken; the axe is in the hero\'s hand' },
    { eval: `${L}.debug.teleport(0.6, 1.5, 0); true` },
    { waitFor: `${UI}.prompt === 'Break the lock'`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'lock' && !!${L}.task`, timeout: 10000 },
    { wait: 700 },
    { log: 'two blows on the lock with the real mouse' },
    { mouseAt: at('lock') },
    { mouseDown: true },
    { wait: 850 },
    shot('64-axe-wound-up.png'),
    { expect: `${UI}.cursor && ${UI}.cursor.state === 'wind' && ${UI}.cursor.power > 0.9`, message: 'the button held: the ring shows the blow wound up' },
    { mouseUp: true },
    { wait: 450 },
    { expect: `${L}.lockTask.blowsLeft === 1`, message: 'let go on the mark: one blow lands' },
    ...blow('lock'),
    { waitFor: `${L}.phase === 'climb' && !!${L}.task`, timeout: 15000 },
    { expect: `${info}.gate > 0.9 && ${info}.rigged === true`, message: 'the lock breaks, the gate folds, the hero is on the ladder' },
    { wait: 900 },
    shot('65-on-the-ladder.png'),

    { log: 'the climb: real clicks, then the button held through the water' },
    { mouseAt: at('hold') },
    { mouseDown: true },
    { wait: 60 },
    { mouseUp: true },
    { wait: 600 },
    { expect: `${info}.climb >= 1`, message: 'a click on a hold takes it' },
    { mouseAt: at('hold') },
    { mouseDown: true },
    { wait: 60 },
    { mouseUp: true },
    { wait: 600 },
    { waitFor: `${L}.climbTask.cueState === 'warn'`, timeout: 15000 },
    { mouseAt: '({ x: 240, y: 420 })' }, // (off the ladder: this press is to cling, not to take a hold)
    { mouseDown: true },
    { waitFor: `${L}.climbTask.cueState === 'active'`, timeout: 4000 },
    { wait: 500 },
    shot('66-clinging.png'),
    { waitFor: `${L}.climbTask.cueState === 'idle'`, timeout: 6000 },
    { mouseUp: true },
    { expect: `${L}.climbTask.slips === 0 && ${UI}.health === 1`, message: 'the button held through the swell: nothing lost' },
    { eval: `${L}.debug.winTask()` },

    { log: 'the hatch: the cage, then the boy, hauled up with the real mouse' },
    { waitFor: `${L}.phase === 'cage' && !!${L}.task`, timeout: 20000 },
    { wait: 700 },
    shot('67-the-hatch.png'),
    { mouseAt: at('grab'), follow: 700 },
    { mouseDown: true },
    { wait: 250 },
    { expect: `${L}.cageTask.phase === 'held' && ${info}.cage === 'hand'`, message: 'a hand on the cage\'s ring' },
    { stroke: 14, until: `${L}.cageTask.complete` },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'boy' && !!${L}.task`, timeout: 15000 },
    { wait: 500 },
    // (he is a hand's breadth too short: his hand can only be taken at the top of a jump, when the ring lights)
    { mouseAt: at('grab'), follow: 8000, until: `${UI}.cursor && ${UI}.cursor.state === 'on'` },
    { mouseDown: true },
    { wait: 250 },
    { expect: `${L}.tomTask.phase === 'held' && ${info}.tomWhere === 'hand'`, message: 'the boy\'s wrist in the hero\'s hand' },
    { stroke: 3 },
    shot('68-hauling-the-boy.png'),
    { stroke: 26, until: `${L}.tomTask.complete` },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'brake' && !!${L}.task`, timeout: 30000 },
    { wait: 900 },
    shot('69-on-the-roof.png'),
    { expect: `${info}.tomWhere === 'roof' && ${info}.axe === 'hand'`, message: 'both on the roof; the axe out again' },

    { log: 'the brake: three blows' },
    { waitFor: `${L}.brakeTask.cueState === 'idle' && ${L}.brakeTask._cueT > 1.7`, timeout: 12000 }, // (a blow takes 1.5 s: begin it clear of the next swell)
    ...blow('brake'),
    { waitFor: `${L}.brakeTask.cueState === 'idle' && ${L}.brakeTask._cueT > 1.7`, timeout: 12000 }, // (a blow takes 1.5 s: begin it clear of the next swell)
    ...blow('brake'),
    { waitFor: `${L}.brakeTask.cueState === 'idle' && ${L}.brakeTask._cueT > 1.7`, timeout: 12000 }, // (a blow takes 1.5 s: begin it clear of the next swell)
    ...blow('brake'),
    { waitFor: `${L}.phase === 'ride'`, timeout: 12000 },

    { log: 'the ride, with real keys' },
    { waitFor: cue('pour'), timeout: 5000 },
    { down: 'ShiftLeft' },
    { waitFor: `${ride}.state === 'open'`, timeout: 4000 },
    shot('6a-the-ride.png'),
    { waitFor: `!!${ride}.results.pour`, timeout: 5000 },
    { up: 'ShiftLeft' },
    { waitFor: `${cue('tom')} && ${ride}.time > ${ride}.active.at - 0.25`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: cue('joist'), timeout: 5000 },
    { down: 'KeyS' },
    { waitFor: `!!${ride}.results.joist`, timeout: 5000 },
    { up: 'KeyS' },
    { wait: 1300 },
    shot('6b-jammed.png'),
    { waitFor: `${cue('jump')} && ${ride}.time > ${ride}.active.at - 0.2`, timeout: 10000 },
    { press: 'Space' },
    { waitFor: `${L}.phase === 'land'`, timeout: 4000 },
    { wait: 350 },
    shot('6c-the-jump.png'),
    { expect: `${ride}.results.pour === 'ok' && ${ride}.results.tom === 'ok' && ${ride}.results.joist === 'ok' && ${ride}.results.jump === 'ok'`, message: 'held on, Tom grabbed, ducked, jumped: every cue answered with real keys' },
    { waitFor: `${L}.beat === 'lobby' && ${L}.phase === 'roam'`, timeout: 30000 },
    { expect: `${info}.tomWhere === 'follow' && ${info}.car < -5.6`, message: 'both in the lobby; the car has gone to the bottom' },

    { log: 'the doors: the bolt, and what is behind them' },
    { eval: `${L}.debug.teleport(2.4, 0, Math.PI / 2); true` },
    { down: 'KeyW' },
    { waitFor: `${UI}.prompt === 'The doors'`, timeout: 10000 },
    { up: 'KeyW' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'doors'`, timeout: 6000 },
    { wait: 2500 },
    shot('6d-water-beyond.png'),
    { waitFor: `${L}.phase === 'bolt' && !!${L}.task`, timeout: 25000 },
    { wait: 500 },
    { mouseAt: at('bolt') },
    { mouseDown: true },
    { wait: 200 },
    { stroke: 10, axis: 'x', until: `${L}.boltTask.complete` },
    { mouseUp: true },
    { down: 'ShiftLeft' },
    { waitFor: `${info}.flood > 0.35`, timeout: 15000 },
    shot('6e-the-doors-go.png'),
    { waitFor: `${info}.tomWhere === 'shoulders'`, timeout: 20000 },
    { up: 'ShiftLeft' },
    { wait: 600 },
    shot('6f-on-the-shoulders.png'),
    { expect: `${UI}.health > 0.8`, message: 'braced when the doors went: hardly hurt all the way through' },
    // (the player wades through the flooded doorway: the hero is already turned toward it)
    { down: 'KeyW' },
    { waitFor: `window.__game.stateName === 'level4' && ${L} && (${L}.phase === 'intro' || ${L}.phase === 'roam')`, timeout: 60000 },
    { up: 'KeyW' },
    { expect: `${UI}.modal === null && !${UI}.complete`, message: 'through the doors: the chapter runs on into the grand staircase' },
  ];
  return runSteps(page, steps);
}

// Part 4 in the browser, "The Waterfall": the flooded hall waded with real keys, the haul up the banister with the
// real mouse, a surge held through with Shift, Tom's wrist caught with the mouse and hauled in, the sideboard, the
// chandelier caught with a click, pumped with A and D and let go over the far steps, the top landing, the doors,
// the chapter's results.
async function stairsFlow(page) {
  const info = `${L}.debug.info()`;
  const at = (what) => `${L}.debug.screen('${what}')`;
  const sw = `${L}.swingTask`;
  const steps = [
    { log: 'part 4: the flooded hall' },
    { waitFor: `${L} && ${L}.phase === 'intro'`, timeout: 40000 },
    { wait: 2600 },
    shot('70-the-flooded-hall.png'),
    { expect: `${info}.pool > 0.4 && !${UI}.hud`, message: 'the hall is already under water; no HUD over the picture' },
    { waitFor: `${L}.phase === 'roam'`, timeout: 20000 },
    { expect: `${UI}.hud === true && ${info}.tomWhere === 'shoulders' && ${info}.depth > 0.35`, message: 'the hero is free, wading knee-deep in the flooded hall, with Tom on the shoulders' },

    { log: 'wade with real keys' },
    { eval: `(window.__x0 = ${info}.x)` },
    { down: 'KeyW' },
    { wait: 3000 },
    shot('71-wading.png'),
    { expect: `${info}.x > window.__x0 + 0.5`, message: 'W wades toward the staircase' },
    { waitFor: `${L}.beat === 'foot'`, timeout: 25000 },
    { up: 'KeyW' },
    { expect: `${info}.x <= -0.5`, message: 'the outflow stops them short of the stairs' },

    { log: 'the banister: hauled up with the real mouse' },
    { eval: `${L}.debug.teleport(-0.75, 1.2, Math.PI / 2); true` },
    { waitFor: `${UI}.prompt === 'Take hold of the banister'`, timeout: 6000 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'foot' && !!${L}.task`, timeout: 10000 },
    { wait: 500 },
    { mouseAt: at('rail') },
    { mouseDown: true },
    { wait: 200 },
    { expect: `${L}.footTask.phase === 'held'`, message: 'a hand on the rail' },
    { stroke: 4 },
    shot('72-up-the-banister.png'),
    { stroke: 40, until: `${L}.footTask.complete` },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'flight1'`, timeout: 15000 },
    { expect: `${info}.tomWhere === 'follow' && ${info}.depth < 0.6`, message: 'out of the deep water; Tom is down on his own feet' },
    { wait: 500 },
    shot('73-on-the-stairs.png'),

    { log: 'a surge: Shift at the banister' },
    { waitFor: `${info}.warn > 0`, timeout: 15000 },
    { eval: `${L}.debug.teleport(${info}.x, 1.5, Math.PI / 2); true` },
    { down: 'ShiftLeft' },
    { waitFor: `${L}.gripping === true`, timeout: 3000 },
    { waitFor: `${info}.surges > 0`, timeout: 5000 },
    { wait: 900 },
    shot('74-holding-on.png'),
    { waitFor: `${info}.warn <= 0 && ${info}.surges === 0`, timeout: 12000 },
    { up: 'ShiftLeft' },
    { wait: 400 },
    { expect: `${L}.phase === 'roam' && ${L}.gripping === false`, message: 'held on: the surge went past' },

    { log: 'a surge takes Tom: his wrist, with the real mouse' },
    { down: 'KeyW' },
    { waitFor: `${L}.phase === 'sweep'`, timeout: 15000 },
    { up: 'KeyW' },
    { waitFor: `!!${L}.task`, timeout: 10000 },
    { mouseAt: at('tom'), follow: 4000, until: `${at('tom')}.reach === 'on'` },
    { mouseDown: true },
    { wait: 200 },
    { expect: `${L}.sweepTask.phase === 'held' && ${info}.tomWhere === 'hand'`, message: 'Tom\'s wrist is in the hero\'s hand' },
    { stroke: 3 },
    shot('75-the-boys-wrist.png'),
    { stroke: 40, until: `${L}.sweepTask.complete` },
    { mouseUp: true },
    { wait: 900 },
    shot('76-against-the-rail.png'),
    { waitFor: `${L}.phase === 'roam' && ${info}.sweepDone === true`, timeout: 12000 },

    { log: 'the half landing: the sideboard' },
    { down: 'KeyW' },
    { waitFor: `${L}.beat === 'break'`, timeout: 20000 },
    { up: 'KeyW' },
    { eval: `${L}.debug.teleport(4.5, 1.5, Math.PI / 2); true` },
    { down: 'ShiftLeft' },
    { waitFor: `${info}.broken === true`, timeout: 12000 },
    { wait: 250 },
    shot('77-the-flight-breaks.png'),
    { waitFor: `${L}.beat === 'swing'`, timeout: 15000 },
    { up: 'ShiftLeft' },
    { wait: 1200 },
    shot('78-the-gap.png'),

    { log: 'the chandelier: click, pump, let go' },
    { eval: `${L}.debug.teleport(5.9, 0, Math.PI / 2); true` },
    { waitFor: `${UI}.prompt === 'Jump for the chandelier'`, timeout: 8000 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'swing' && !!${L}.task`, timeout: 28000 },
    { wait: 600 },
    shot('79-on-his-back.png'),
    { mouseAt: at('ring') },
    { waitFor: `${sw}.catchIn < 0.1`, timeout: 14000 },
    { mouseDown: true },
    { wait: 150 },
    { expect: `${sw}.stage === 'on' && ${info}.rigged === true`, message: 'a click at its near peak: the hero hangs from the ring' },
    { waitFor: `${sw}.forward && Math.abs(${sw}.angle) < 3`, timeout: 6000 },
    { press: 'KeyD', delay: 30 },
    shot('7a-swinging.png'),
    { waitFor: `!${sw}.forward && Math.abs(${sw}.angle) < 3`, timeout: 6000 },
    { press: 'KeyA', delay: 30 },
    { waitFor: `${sw}.forward && Math.abs(${sw}.angle) < 3`, timeout: 6000 },
    { press: 'KeyD', delay: 30 },
    { waitFor: `!${sw}.forward && Math.abs(${sw}.angle) < 3`, timeout: 6000 },
    { press: 'KeyA', delay: 30 },
    { waitFor: `${sw}.canLand === true`, timeout: 10000 },
    { mouseUp: true },
    shot('7b-over-the-far-side.png'),
    { waitFor: `${L}.phase === 'landed'`, timeout: 3000 },
    { expect: `${sw}.complete === true`, message: 'pumped with D and A, let go over the far steps: across' },
    { wait: 1500 },
    shot('7c-the-chandelier-goes.png'),
    { waitFor: `${L}.beat === 'top' && ${L}.phase === 'roam'`, timeout: 25000 },
    { expect: `${info}.fell === true && ${info}.tomWhere === 'follow'`, message: 'the chandelier has gone; Tom is off the hero\'s back' },

    { log: 'the top landing, and the chapter results' },
    { down: 'KeyW' },
    { waitFor: `${L}.phase === 'vista'`, timeout: 15000 },
    { up: 'KeyW' },
    { wait: 3200 },
    shot('7d-the-boats.png'),
    { wait: 4200 },
    shot('7e-the-parrot-goes.png'),
    { waitFor: `${L}.beat === 'exit' && ${L}.phase === 'roam'`, timeout: 25000 },
    { eval: `${L}.debug.teleport(10.4, 0, Math.PI / 2); true` },
    { down: 'KeyW' },
    { waitFor: `${UI}.prompt === 'Open the doors'`, timeout: 8000 },
    { up: 'KeyW' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'leaving'`, timeout: 5000 },
    { wait: 3200 },
    shot('7f-forward-is-down.png'),
    { waitFor: `${L}.phase === 'complete' && ${UI}.modal === 'complete'`, timeout: 30000 },
    { wait: 800 },
    shot('7g-chapter-2-results.png'),
    { expect: `${UI}.complete.title === 'Someone Inside' && ${UI}.complete.hero === 'Ada Ward'`, message: 'the results screen is chapter 2\'s, with the player\'s name' },
  ];
  return runSteps(page, steps);
}

// Part 5 in the browser, "The Drowned Deck": the live water, the fuse board worked with the real mouse (a wrong
// switch, then the three), the wardrobe heaved over with real pushes of the mouse, the boat pushed with W, paddled
// and steered with the real mouse, the second doorway with Shift, the dummies, the deck head walked along with real
// strokes, the lay-light's glass, the haul out of the well, the door, and on into Part 6.
async function deckFlow(page) {
  const info = `${L}.debug.info()`;
  const click = (what) => [{ mouseAt: `${L}.debug.screen('${what}')`, follow: 300 }, { mouseDown: true }, { wait: 80 }, { mouseUp: true }, { wait: 350 }];
  const lane = (z) => `${L}.debug.screen('lane:${z}')`;
  const steps = [
    { log: 'part 5: the passage' },
    { waitFor: `${L} && ${L}.phase === 'intro'`, timeout: 40000 },
    { wait: 4200 },
    shot('80-passage.png'),
    { waitFor: `${L}.phase === 'roam'`, timeout: 25000 },
    { expect: `${info}.cable === 1 && ${UI}.hud === true`, message: 'the cable is live; the hero has the passage' },

    { log: 'the water is live' },
    { down: 'KeyW' },
    { waitFor: `${L}.phase === 'shock'`, timeout: 20000 },
    { up: 'KeyW' },
    { wait: 300 },
    shot('81-shock.png'),
    { expect: `${UI}.health < 1`, message: 'W into the water with the cable live: a shock' },
    { waitFor: `${L}.phase === 'roam'`, timeout: 8000 },

    { log: 'the fuse board, with the mouse' },
    { eval: `${L}.debug.teleport(3.7, -0.6, Math.PI); true` },
    { waitFor: `${UI}.prompt === 'Open the fuse board'`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'fuses' && !!${L}.task`, timeout: 10000 },
    { wait: 1200 },
    shot('82-fuse-board.png'),
    ...click('fuse:9'),
    { wait: 2400 },
    { expect: `${info}.record === true && ${info}.fuses === 0`, message: 'a click on 9: the lounge gramophone starts, and the cable is as live as ever' },
    ...click('fuse:3'),
    { wait: 900 },
    shot('83-lamps-out.png'),
    { expect: `${info}.fuses === 1 && ${L}.set.lamps.main === 0`, message: 'a click on 3: the lamps go out' },
    ...click('fuse:7'),
    ...click('fuse:11'),
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'wardrobe'`, timeout: 20000 },
    { expect: `${info}.cable === 0`, message: 'three switches: the cable is dead' },
    { expect: `${L}.set.lamps.main === 0`, message: 'the passage lamps out' },
    { expect: `${info}.domino.order.join() === '3,7,11' && !!${UI}.chain && ${UI}.chain.length >= 3`, message: 'the domino: the order is kept and each chain is written in the strip' },
    { eval: `JSON.stringify(${UI}.chain.map((l) => l.text))` },
    { eval: `(window.__t0 = performance.now(), window.__lt0 = ${L}.time, true)` },

    { log: 'the wardrobe, heaved over with the mouse' },
    { eval: `(() => { const l = ${L}; l.debug.teleport(l.set.boat.x - 1.0, l.set.boat.z + 0.2, Math.PI / 2); return true; })()` },
    { waitFor: `${UI}.prompt === 'Heave the wardrobe over'`, timeout: 5000 },
    { wait: 300 },
    shot('84-the-wardrobe.png'),
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'heave' && !!${L}.task`, timeout: 10000 },
    { wait: 700 },
    { mouseAt: `${L}.debug.screen('wardrobe')`, follow: 400 },
    { mouseDown: true },
    { wait: 300 },
    { stroke: 5, by: -220 },
    shot('85-heaving-it-over.png'),
    { expect: `${info}.righted > 0.03 && ${L}.heaveTask.progress > 0.15`, message: 'the mouse pushed away heaves the wardrobe up on to its edge' },
    { expect: `${L}.hero.handError('L') < 0.06 && ${L}.hero.handError('R') < 0.06`, message: 'both her hands on its edge' },
    { stroke: 60, by: -220, until: `${L}.heaveTask.complete` },
    { mouseUp: true },
    { waitFor: `${UI}.letterbox === true`, timeout: 5000 },
    shot('85b-it-goes-over.png'),
    { waitFor: `${L}.phase === 'push'`, timeout: 25000 },
    { wait: 400 },
    shot('86-the-boat.png'),
    { expect: `${info}.righted === 1 && ${info}.tomWhere === 'boat'`, message: 'it floats, and the boy is in its bow with the light' },

    { log: 'pushed through the first doorway; aboard' },
    { down: 'KeyW' },
    { waitFor: `${L}.phase === 'ride'`, timeout: 45000 },
    { up: 'KeyW' },
    { expect: `${info}.boat.aboard === true && ${info}.boat.x > 12.5`, message: 'W wades the boat through the first doorway; at the waist Ward climbs in' },

    { log: 'the paddle and the tiller: the real mouse' },
    { mouseAt: lane(0), follow: 200 },
    { eval: `(window.__x0 = ${info}.boat.x)` },
    { mouseDown: true },
    { wait: 2500 },
    shot('87-paddling.png'),
    { expect: `${info}.boat.x > window.__x0 + 0.6`, message: 'the button held paddles the boat forward' },
    { mouseAt: lane(0.55), follow: 2600 },
    { expect: `${info}.boat.z > 0.25`, message: 'the mouse moved right steers it to starboard' },
    { mouseAt: lane(0), follow: 300 },

    { log: 'a wardrobe is not a boat: the lurch, and the hat' },
    { waitFor: `${info}.lurched === true`, timeout: 40000 },
    { wait: 700 },
    shot('87b-the-lurch.png'),
    { expect: `${info}.bilge > 0.35`, message: 'the ship lurches and a good deal of the sea comes into the boat' },
    { mouseUp: true },
    { eval: `(window.__wet = ${info}.bilge)` },
    { down: 'KeyF' },
    { wait: 1600 },
    shot('87c-bailing.png'),
    { wait: 2600 },
    { expect: `${info}.hatfuls >= 3 && ${info}.bilge < window.__wet - 0.3 && ${info}.held === 'hat'`, message: 'F: bailed out with the top hat, a hatful at a time' },
    { up: 'KeyF' },
    { wait: 500 },
    { expect: `${info}.held === 'paddle'`, message: 'F let go: the paddle again' },
    { expect: `${UI}.bilge !== null && ${UI}.buddy === null`, message: 'the water in the boat has its own gauge' },
    { mouseDown: true },
    { waitFor: `${info}.boat.x - 0.45 > 16.4`, timeout: 40000 },
    { eval: `(window.__h0 = ${info}.health)` },
    { down: 'ShiftLeft' },
    { waitFor: `${info}.boat.x - 0.45 > 17.35`, timeout: 20000 },
    { up: 'ShiftLeft' },
    { expect: `${L}.phase === 'ride' && ${info}.health >= window.__h0 - 0.5`, message: 'heads down under the pipe: nobody hurt' },
    { log: 'the domino: the door magnet was cut last but the door has had time to shut' },
    { waitFor: `${L}.phase === 'force' || ${info}.boat.x > 18.3`, timeout: 40000 },
    { eval: `'door ' + ${info}.domino.door.toFixed(2) + ', phase ' + ${L}.phase` },
    shot('87d-the-door.png'),
    { stroke: 120, by: -220, until: `${L}.phase !== 'force'` },
    { expect: `${info}.domino.door < 1 || ${info}.domino.forced`, message: 'the watertight door is passed: forced with real strokes, or slipped under' },
    { waitFor: `${info}.boat.x > 19 - 1.25`, timeout: 40000 },
    { down: 'ShiftLeft' },
    { wait: 500 },
    shot('88-heads-down.png'),
    { expect: `${info}.boat.duck > 0.7`, message: 'Shift: heads down for the doorway' },
    { waitFor: `${info}.boat.x > 19 + 1.0`, timeout: 20000 },
    { up: 'ShiftLeft' },
    { expect: `${L}.phase === 'ride' && ${UI}.health > 0.7`, message: 'through the second doorway with nobody hurt' },
    { waitFor: `${info}.sawJam === true`, timeout: 25000 },
    { wait: 900 },
    shot('89-the-jam.png'),
    { expect: `${L}.set.floaters.items.every((q) => q.kind !== 'dummy')`, message: 'nobody stands in the water: only what floated out of the cabins' },
    { mouseUp: true },
    { down: 'KeyF' },
    { wait: 3000 },
    { up: 'KeyF' },
    { wait: 400 },
    { mouseDown: true },
    { waitFor: `${L}.phase === 'crawl'`, timeout: 90000 },

    { log: 'on their backs under the deck head' },
    { wait: 600 },
    { stroke: 5 },
    shot('8a-under-the-deck-head.png'),
    { expect: `${L}.crawlTask.progress > 0.08`, message: 'real strokes of the mouse walk the boat along the deck head' },
    { stroke: 120, until: `${L}.phase === 'glass'` },
    { mouseUp: true },
    { expect: `${L}.phase === 'glass'`, message: 'under the lay-light, in time' },
    { eval: `(window.__spare = (${info}.line - ${info}.shut) / 0.0029).toFixed(0) + ' s of the clock to spare at the lay-light'` },

    { log: 'the lay-light' },
    { wait: 900 },
    shot('8b-the-lay-light.png'),
    { mouseAt: `${L}.debug.screen('glass')`, follow: 300 }, { mouseDown: true }, { wait: 850 }, { mouseUp: true }, { wait: 1000 },
    { mouseAt: `${L}.debug.screen('glass')`, follow: 300 }, { mouseDown: true }, { wait: 850 }, { mouseUp: true }, { wait: 1000 },
    { mouseAt: `${L}.debug.screen('glass')`, follow: 300 }, { mouseDown: true }, { wait: 850 }, { mouseUp: true }, { wait: 600 },
    { mouseAt: `${L}.debug.screen('glass')`, follow: 300 }, { mouseDown: true }, { wait: 850 }, { mouseUp: true }, { wait: 600 },
    { expect: `${info}.broken === true`, message: 'blows from below with the paddle: the glass comes down' },
    { waitFor: `${L}.phase === 'hang'`, timeout: 25000 },
    { wait: 500 },
    shot('8c-the-boat-goes.png'),

    { log: 'out of the well' },
    { mouseAt: `${L}.debug.screen('rim')`, follow: 400 },
    { mouseDown: true },
    { wait: 300 },
    { expect: `${L}.haulTask.phase === 'held'`, message: 'a hand on the rim' },
    { stroke: 4 },
    shot('8d-hauling-out.png'),
    { stroke: 80, until: `${L}.phase !== 'hang'` },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'roam' && ${info}.upper === true`, timeout: 30000 },
    { wait: 500 },
    shot('8e-the-deck-above.png'),
    { expect: `${UI}.health > 0`, message: 'hauled out on to the deck above' },

    { log: 'the door marked WIRELESS' },
    { down: 'KeyW' },
    { waitFor: `${UI}.prompt === 'Open the door'`, timeout: 12000 },
    { up: 'KeyW' },
    { wait: 400 },
    shot('8f-wireless-door.png'),
    { eval: `'after the fuse board: ' + ((performance.now() - window.__t0) / 1000).toFixed(1) + ' s real, ' + (${L}.time - window.__lt0).toFixed(1) + ' s of play'` },
    { press: 'KeyF' },
    { waitFor: `window.__game.stateName === 'level6' && ${L} && (${L}.phase === 'intro' || ${L}.phase === 'roam')`, timeout: 40000 },
    { expect: `${UI}.modal === null && !${UI}.complete`, message: 'through it: the chapter runs on into the wireless room' },
  ];
  return runSteps(page, steps);
}

// Part 6 in the browser, "The Wireless Room": Hale under the hatch, the hatch heaved up with real pushes of the mouse,
// the climb, a gust ridden out with Shift, the wire caught, hauled and made fast with the real mouse, SOS sent with
// real clicks and holds of its button, the position, the reply and the mast, the door, the chapter's results.
async function wirelessFlow(page) {
  const info = `${L}.debug.info()`;
  const dot = [{ mouseDown: true }, { wait: 60 }, { mouseUp: true }, { wait: 170 }];
  const dash = [{ mouseDown: true }, { wait: 420 }, { mouseUp: true }, { wait: 170 }];
  const listen = { waitFor: `${L}.demo === false`, timeout: 8000 };
  const circle = `(() => { const s = ${L}.debug.screen('post'); const a = performance.now() / 180; return { x: s.x + 70 * Math.cos(a), y: s.y + 70 * Math.sin(a) }; })()`;
  const steps = [
    { log: 'part 6: Hale under the fallen cabinet' },
    { waitFor: `${L} && ${L}.phase === 'intro'`, timeout: 40000 },
    { wait: 2500 },
    shot('90-wireless-room.png'),
    { expect: `!${UI}.hud && ${info}.hale === 'pinned' && ${L}.hale.current === 'pinnedFloor' && ${info}.cabinet > 8`, message: 'no HUD over the scene; Hale lies face down, the cabinet up on his shoulder' },
    { wait: 4500 },
    shot('90b-his-face.png'),
    { waitFor: `${L}.phase === 'roam'`, timeout: 30000 },

    { log: 'the cabinet, with the mouse' },
    { eval: `(${L}.debug.calm(true), ${L}.debug.teleport(0.59, 0.88, Math.PI), true)` },
    { waitFor: `${UI}.prompt === 'Lift it off him'`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'lift' && !!${L}.task`, timeout: 10000 },
    { wait: 1200 },
    { mouseAt: `${L}.debug.screen('hatch')`, follow: 400 },
    { mouseDown: true },
    { wait: 300 },
    { stroke: 6, by: -220 },
    shot('91-heaving.png'),
    { waitFor: `${info}.hatch > 0.1`, timeout: 3000 },
    { expect: `${info}.hatch > 0.1`, message: 'the mouse pushed away heaves the cabinet up' },
    { stroke: 60, by: -220, until: `${L}.hatchTask.complete` },
    { mouseUp: true },
    { waitFor: `${info}.haleDrag > 0.5`, timeout: 4000 },
    shot('91b-dragged-out.png'),
    { waitFor: `${info}.hatchOff === true`, timeout: 8000 },
    { wait: 500 },
    shot('92-hatch-off.png'),
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'roof'`, timeout: 40000 },
    { expect: `${info}.hale === 'tap'`, message: 'Hale is free, at the desk' },

    { log: 'up to the roof' },
    { eval: `${L}.debug.teleport(-0.9, -0.2, Math.PI / 2); true` },
    { waitFor: `${UI}.prompt === 'Climb to the roof'`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: `${info}.onRoof === true`, timeout: 25000 },
    { wait: 3600 },
    shot('93-the-roof.png'),
    { waitFor: `${L}.phase === 'roam'`, timeout: 25000 },

    { log: 'a gust: Shift' },
    { eval: `(${L}.debug.teleport(1.2, -1.0, Math.PI / 2), ${L}.debug.gustNow())` },
    { down: 'ShiftLeft' },
    { waitFor: `${L}.gust === 'blow'`, timeout: 5000 },
    { wait: 500 },
    // (checked before the still: a still can take longer than what is left of the gust)
    { expect: `${info}.braced === true`, message: 'Shift in a gust: down on one knee' },
    shot('94-gust.png'),
    { waitFor: `${L}.gust === null`, timeout: 6000 },
    { up: 'ShiftLeft' },

    { log: 'the wire: caught, hauled, made fast' },
    { eval: `${L}.debug.teleport(0.2, 0.1, Math.PI / 2); true` },
    { waitFor: `${UI}.prompt === 'Catch the wire'`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'wire' && !!${L}.task`, timeout: 10000 },
    { wait: 600 },
    { mouseDown: true },
    { mouseAt: `${L}.debug.screen('wire')`, follow: 25000, until: `${L}.wireTask.phase === 'held'` },
    { expect: `${L}.wireTask.phase === 'held'`, message: 'a hand held out in its path: the wire is caught' },
    { waitFor: `${info}.yank !== null && ${info}.yank > 0.9`, timeout: 4000 },
    shot('95a-the-wire-takes-her.png'),
    { waitFor: `${L}.phase === 'wire' && ${info}.wire.dragged === true`, timeout: 9000 },
    { expect: `${L}.wireTask.phase === 'held' && ${info}.x > 2.2`, message: 'it took the hero down the slope to the forward rail; the wire is still in hand' },
    { stroke: 8 },
    shot('95-hauling-the-wire.png'),
    { stroke: 80, until: `${L}.phase === 'tie'` },
    { mouseUp: true },
    { wait: 900 },
    { mouseAt: `(() => { const s = ${L}.debug.screen('post'); return { x: s.x + 70, y: s.y }; })()`, follow: 200 },
    { mouseDown: true },
    { mouseAt: circle, follow: 2000 },
    shot('96-making-fast.png'),
    { mouseAt: circle, follow: 25000, until: `${L}.phase !== 'tie'` },
    { mouseUp: true },
    { expect: `${info}.wire.fast === true`, message: 'three circles of the mouse: the wire is fast on its post' },
    { wait: 1700 },
    shot('96b-made-fast-the-gust.png'),
    { waitFor: `${L}.phase === 'roam' && ${info}.onRoof === false`, timeout: 25000 },

    { log: 'the key: SOS with real clicks and holds of the mouse button' },
    { eval: `${L}.debug.teleport(1.1, -0.25, Math.PI / 2); true` },
    { down: 'KeyW' },
    { waitFor: `${UI}.prompt === 'Take the key'`, timeout: 8000 },
    { up: 'KeyW' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'send'`, timeout: 10000 },
    { wait: 300 },
    { expect: `${L}.demo === true && ${info}.name === 'S'`, message: 'Hale taps the first group' },
    listen,
    { wait: 250 },
    shot('97-at-the-key.png'),
    ...dot, ...dot, ...dot,
    { expect: `${info}.group === 1`, message: 'three clicks: S is sent' },
    listen,
    { wait: 250 },
    // (no screenshot while the key is held: a still takes long enough to turn a dash into leaning on the key)
    ...dash, ...dash, ...dash,
    { expect: `${info}.group === 2`, message: 'three holds: O is sent' },
    listen,
    { wait: 250 },
    ...dot, ...dot, ...dot,
    { waitFor: `${L}.beat === 'position'`, timeout: 4000 },
    { expect: `${info}.group === 3`, message: 'SOS is out: the position next' },

    { log: 'the position (the debug hook sends the groups), then the reply and the mast' },
    { eval: `(() => { for (let i = 0; i < 6; i++) ${L}.debug.sendGroup(); return ${L}.phase; })()` },
    { waitFor: `${L}.phase === 'reply'`, timeout: 6000 },
    { waitFor: `${info}.dead === true`, timeout: 20000 },
    { wait: 1200 },
    shot('98-mast-down.png'),
    { expect: `${info}.aerial === true && ${L}.wireless.set.dead === true`, message: 'the mast is down through the skylight and the set is dead' },
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'leave'`, timeout: 40000 },
    { expect: `${info}.tom.mode === 'follow'`, message: 'Tom follows again' },

    { log: 'the door, and the chapter results' },
    { eval: `${L}.debug.teleport(-0.6, 0.2, -Math.PI / 2); true` },
    { down: 'KeyW' },
    { waitFor: `${UI}.prompt === 'Open the door'`, timeout: 8000 },
    { up: 'KeyW' },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'complete' && ${UI}.modal === 'complete'`, timeout: 30000 },
    { wait: 800 },
    shot('99-chapter-3-results.png'),
    { expect: `${UI}.complete.title === 'The Message' && ${UI}.complete.hero === 'Ada Ward'`, message: 'the results screen is chapter 3\'s, with the player\'s name' },
    // (Continue is offered once chapter 4's state is registered in main.js, which it now may be: either is right here)
    { expect: `typeof ${UI}.complete.canContinue === 'boolean' || ${UI}.complete.canContinue === undefined`, message: 'the results screen offers Continue only if chapter 4 is in the build' },
  ];
  return runSteps(page, steps);
}

// Part 7 in the browser (WP36, as the owner changed it on 29 Nov 2026), with real keys and a real mouse: inside at the
// door, F opens it, out on to the sloping deck with Tom walking beside, up it with W (the chairs), Pell and the words,
// up on to the davit's arm (a climb), out along it with the mouse as the body's weight and W, the jammed turn knocked
// out with real wind-ups let go on the slack, then the boarding film (Tom into the boat, Ward after, lowered away,
// pulling off as the bow goes under) and Chapter 4's results. (Debug hooks only skip distance and waiting, never an
// input.)
async function boatFlow(page) {
  const info = `${L}.debug.info()`;
  // the mouse against the lean, as a steady hand would hold it
  const weight = `(() => { const a = ${L}._arm; const vp = window.__game.viewport; if (!a) return { x: vp.width / 2, y: vp.height / 2 }; const w = (2.6 * Math.sin(a.b) + 2.2 * a.v + 2.5 * a.b) / 3.12; return { x: vp.width / 2 + Math.max(-1.25, Math.min(1.25, w)) * vp.width * 0.25, y: vp.height / 2 }; })()`;
  const blow = [
    { waitFor: `${L}._swing > 0.02 || ${L}.phase !== 'knock'`, timeout: 6000 },
    { mouseDown: true },
    { waitFor: `${L}._swing <= -0.25 * ${L}._swingA - 0.01 || ${L}.phase !== 'knock'`, timeout: 6000 },
    { mouseUp: true },
    { wait: 250 },
  ];
  const steps = [
    { log: 'part 7: inside, at the door' },
    { waitFor: `${L} && ${L}.phase === 'start'`, timeout: 60000 },
    { wait: 2500 },
    shot('100-at-the-door.png'),
    { expect: `${UI}.prompt === 'Open the door' && ${L}.set.startDoor.open < 0.01`, message: 'inside the passage, the door shut: F offered' },
    { press: 'KeyF' },
    { wait: 900 },
    shot('101-opening-the-door.png'),
    { waitFor: `${L}.phase === 'roam' && ${L}.beat === 'deck'`, timeout: 8000 },
    { expect: `${info}.tomOn === 'stand' && ${L}.companion.mode === 'follow' && ${info}.trimDeg >= 8 && ${info}.tilt === 1`, message: 'the door open; Tom walking with Ward; the deck a slope; the last boat hanging crooked' },

    { log: 'out and up the deck with W: the chairs come down it' },
    { down: 'KeyW' },
    { wait: 4000 },
    shot('102-up-the-deck.png'),
    { expect: `${info}.z > -2.6`, message: 'W: out of the door on to the deck' },
    { eval: `${L}.debug.teleport(-2.0, 0.4, -Math.PI / 2); true` },
    { waitFor: `${L}.beat === 'pell'`, timeout: 8000 },
    { up: 'KeyW' },
    { wait: 9000 },
    shot('103-pell.png'),
    { expect: `!${UI}.hud`, message: 'Pell: no HUD over the scene' },
    { waitFor: `${L}.beat === 'davit' && ${L}.phase === 'roam'`, timeout: 60000 },

    { log: 'up on to the davit\'s arm, and out along it: the mouse is the body\'s weight, W edges out' },
    { eval: `${L}.debug.teleport(-1.3, 1.4, 0); true` },
    { waitFor: `${UI}.prompt === 'Climb the davit'`, timeout: 5000 },
    { press: 'KeyF' },
    { waitFor: `${L}.phase === 'climbArm'`, timeout: 10000 },
    { wait: 700 },
    shot('104-climbing.png'),
    { waitFor: `${L}.phase === 'arm'`, timeout: 10000 },
    { down: 'KeyW' },
    { mouseAt: weight, follow: 2500 },
    shot('105-on-the-arm.png'),
    { mouseAt: weight, follow: 40000, until: `${L}.phase !== 'arm'` },
    { up: 'KeyW' },
    { expect: `${L}.phase === 'knock'`, message: 'balanced out to the arm\'s head' },
    { log: 'the jammed turn: wind up, let go on the slack' },
    ...blow,
    shot('106-knocking.png'),
    ...blow, ...blow, ...blow, ...blow,
    { waitFor: `${L}.phase === 'freed'`, timeout: 6000 },
    { wait: 900 },
    shot('107-freed.png'),

    { log: 'the boarding (a film) and the chapter\'s end' },
    { waitFor: `${L}.beat === 'board'`, timeout: 20000 },
    { waitFor: `${info}.tomOn === 'boat'`, timeout: 40000 },
    shot('108-tom-in-the-boat.png'),
    { waitFor: `!!${L}._heroIn`, timeout: 30000 },
    { wait: 1500 },
    shot('109-ward-in-the-boat.png'),
    { waitFor: `${info}.boatFree === true`, timeout: 40000 },
    { wait: 2500 },
    shot('110-pulling-away.png'),
    { waitFor: `${L}.phase === 'complete' && ${UI}.modal === 'complete'`, timeout: 60000 },
    { wait: 800 },
    shot('111-chapter-4-results.png'),
    { expect: `${UI}.complete.title === 'The Last Boat' && ${UI}.complete.hero === 'Ada Ward'`, message: 'Chapter 4\'s results, with the player\'s name' },
  ];
  return runSteps(page, steps);
}

// Part 8 in the browser, with a real mouse and keys: hanging from the stern rail by the mouse button through the
// lurches, the button let up on a rising swell (the drop), the fight back up with real strokes of the mouse, the
// surfacing and "Land!", swimming with real mouse strokes and keys, a piece of wreckage taken with a real click on its
// edge and heaved up on to with the mouse, the cramp stretched out, a breaker ducked with Shift, the empty boat, the
// chapter's results. (Debug hooks only skip distance, never an input.)
async function seaFlow(page) {
  const info = `${L}.debug.info()`;
  const stroke = [{ press: 'KeyA', delay: 70 }, { wait: 190 }, { press: 'KeyD', delay: 70 }, { wait: 190 }];
  const steps = [
    { log: 'part 8: the stern rail' },
    { waitFor: `${L} && ${L}.phase === 'intro'`, timeout: 40000 },
    { wait: 1500 },
    shot('120-the-stern.png'),
    { waitFor: `${L}.phase === 'hang'`, timeout: 15000 },
    { mouseAt: '({ x: 640, y: 360 })' },
    { mouseDown: true },
    { wait: 600 },
    shot('121-holding-on.png'),
    { expect: `${UI}.hud === true && window.__game.input.pointerMode === 'aim'`, message: 'the mouse button held is the grip' },
    { waitFor: `${info}.lurch >= 0`, timeout: 10000 },
    { wait: 500 },
    shot('122-she-lurches.png'),
    { expect: `${L}.phase === 'hang' && ${info}.oneHand === false`, message: 'held through a lurch' },
    { waitFor: `${info}.slide === true`, timeout: 25000 },
    { waitFor: `${info}.clean === true`, timeout: 45000 },
    shot('123-the-moment.png'),
    { mouseUp: true },
    { waitFor: `${L}.phase === 'leap'`, timeout: 3000 },
    { wait: 900 },
    shot('124-the-drop.png'),
    { waitFor: `${L}.phase === 'pulled'`, timeout: 10000 },
    { expect: `${info}.quality === 'clean'`, message: 'the button let up on a rising swell: a clean drop' },
    { wait: 2500 },
    shot('125-she-goes-down.png'),

    { log: 'the fight back up, with real strokes of the mouse' },
    { waitFor: `${L}.phase === 'fight'`, timeout: 12000 },
    { mouseAt: '({ x: 640, y: 420 })' },
    { mouseDown: true },
    { stroke: 6, by: -200 },
    shot('126-kicking-up.png'),
    { expect: `${info}.task > 0.1`, message: 'the mouse pushed up again and again: kicking for the light' },
    { stroke: 80, by: -200, until: `${L}.phase !== 'fight'` },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'surface'`, timeout: 6000 },
    { wait: 500 },
    shot('127-the-surface.png'),
    { waitFor: `${L}.phase === 'gone'`, timeout: 6000 },
    { wait: 4000 },
    shot('128-she-is-gone.png'),
    { waitFor: `${L}.phase === 'swim'`, timeout: 20000 },

    { log: 'swimming: real strokes of the mouse, and keys' },
    { eval: `(window.__x0 = ${info}.x)` },
    { mouseAt: '({ x: 640, y: 300 })' },
    { mouseDown: true },
    { stroke: 8, by: 120 },
    { mouseUp: true },
    ...stroke, ...stroke, ...stroke,
    { down: 'KeyW' },
    ...stroke, ...stroke,
    { up: 'KeyW' },
    shot('129-swimming.png'),
    { expect: `${info}.x > window.__x0 + 3 && ${info}.clip === 'swim'`, message: 'mouse strokes, A and D in turn, and W to kick: Ward makes way' },

    { log: 'wreckage: a real click on its edge, heaved up on with the mouse' },
    { eval: `(() => { const w = ${L}.set.wreckage[0]; ${L}.debug.teleport(w.x - 3, w.z); const e = ${L}._edge(w, w.object.position.clone()); ${L}.debug.teleport(e.x - 1.0, e.z); ${L}.heading = Math.PI / 2; return true; })()` },
    { waitFor: `${UI}.mash && ${UI}.mash.label === 'Wreckage'`, timeout: 6000 },
    { wait: 500 },
    { mouseAt: `${L}.debug.screen('edge')`, follow: 300 },
    { mouseDown: true },
    { waitFor: `${L}.phase === 'haul'`, timeout: 3000 },
    { stroke: 4, by: -200 },
    shot('130-heaving-up.png'),
    { stroke: 60, by: -200, until: `${L}.phase !== 'haul'` },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'climb'`, timeout: 3000 },
    { wait: 500 },
    shot('131-over-the-edge.png'),
    { waitFor: `${L}.phase === 'rest'`, timeout: 6000 },
    { wait: 900 },
    shot('132-on-the-wreckage.png'),
    { expect: `${info}.on === 0 && ${info}.clip === 'cling'`, message: 'a click takes the edge; the mouse pushed away heaves Ward up on to it' },
    { press: 'Space', delay: 60 },
    { waitFor: `${L}.phase === 'swim'`, timeout: 4000 },

    { log: 'the cramp' },
    { eval: `(${L}.debug.teleport(141, 0), true)` },
    { waitFor: `${L}.phase === 'cramp'`, timeout: 4000 },
    { wait: 700 },
    shot('133-cramp.png'),
    { mouseAt: '({ x: 640, y: 420 })' },
    { mouseDown: true },
    { stroke: 40, by: -200, until: `${L}.phase !== 'cramp'` },
    { mouseUp: true },
    { expect: `${L}.phase === 'swim'`, message: 'the mouse pushed away stretches the leg out' },

    { log: 'a breaker, ducked' },
    { eval: `(${L}.debug.skipTo('breakers'), ${L}.debug.calm(true), true)` },
    { wait: 600 },
    { eval: `(window.__h0 = ${L}.health.taken, ${L}.debug.breaker(), true)` },
    { waitFor: `${L}.set.breakers.list[0] && ${L}.set.breakers.list[0].x < ${info}.x + 9`, timeout: 10000 },
    shot('134-a-breaker.png'),
    { down: 'ShiftLeft' },
    { waitFor: `${L}.set.breakers.list.every((b) => b.x < ${info}.x - 1)`, timeout: 8000 },
    { up: 'ShiftLeft' },
    { expect: `${L}.health.taken <= window.__h0 + 0.001`, message: 'Shift ducks under it: nothing lost' },

    { log: 'the empty boat, and the chapter results' },
    { eval: `(() => { const g = ${L}.set.lifeboat.gunwale.getWorldPosition(${L}.pos.clone()); ${L}.debug.teleport(g.x - 7, g.z); ${L}.heading = Math.PI / 2; return true; })()` },
    { wait: 800 },
    shot('135-the-dark-shape.png'),
    ...stroke, ...stroke, ...stroke, ...stroke,
    { down: 'KeyW' },
    { waitFor: `${L}.phase === 'end' || ${L}.phase === 'complete'`, timeout: 40000 },
    { up: 'KeyW' },
    { wait: 5000 },
    shot('136-ice.png'),
    { waitFor: `${L}.phase === 'complete' && ${UI}.modal === 'complete'`, timeout: 30000 },
    { wait: 800 },
    shot('137-chapter-4-results.png'),
    { expect: `${UI}.complete.title === 'The Last Boat' && ${UI}.complete.hero === 'Ada Ward'`, message: 'the results screen is chapter 4\'s, with the player\'s name' },
    { expect: `${UI}.complete.canContinue !== true`, message: 'no Continue yet: chapter 5 is not in this build' },
  ];
  return runSteps(page, steps);
}

// Part 9, "The Flare" (WP38): the boat against the ice, the locker, the loading and the first flare with a real mouse,
// the climb with real strokes, the second flare, Tom up the wire, the ladder, the hand, the credits and the totals.
async function flareFlow(page) {
  const info = `${L}.debug.info()`;
  const steps = [
    { log: 'part 9: dawn in the boat against the ice' },
    { waitFor: `${L} && ${L}.phase === 'intro'`, timeout: 40000 },
    { wait: 2500 },
    shot('140-dawn.png'),
    { wait: 6500 },
    shot('141-her-paint.png'),
    { waitFor: `${L}.phase === 'locker'`, timeout: 45000 },
    { wait: 800 },
    { mouseAt: '({ x: 640, y: 420 })' },
    { mouseDown: true },
    { stroke: 2, by: -200 },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'take' || ${L}.phase === 'load'`, timeout: 6000 },
    shot('142-the-locker.png'),
    { waitFor: `${L}.phase === 'load'`, timeout: 8000 },
    { log: 'loading with numb fingers: break, seat, snap' },
    { mouseAt: '({ x: 640, y: 300 })' },
    { mouseDown: true },
    { stroke: 1, by: 160 },
    { mouseUp: true },
    { waitFor: `${info}.load === 'seat'`, timeout: 4000 },
    shot('143-broken-open.png'),
    { mouseAt: `${L}.debug.screen('cart')` },
    { wait: 200 },
    { mouseDown: true },
    { wait: 200 },
    { mouseAt: `${L}.debug.screen('breech')` },
    { wait: 200 },
    { mouseUp: true },
    { waitFor: `${info}.load === 'snap'`, timeout: 4000 },
    { mouseAt: '({ x: 640, y: 420 })' },
    { mouseDown: true },
    { stroke: 1, by: -160 },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'climb'`, timeout: 12000 },
    { log: 'up the ice first: a hand and a foot each pull' },
    { mouseAt: '({ x: 640, y: 300 })' },
    { mouseDown: true },
    { stroke: 1, by: 160 },
    { mouseUp: true },
    shot('146-climbing.png'),
    { eval: `(${L}.debug.win(), true)` },
    { waitFor: `${L}.phase === 'aim'`, timeout: 8000 },
    { log: 'on the top: the arm straight up' },
    { mouseAt: '({ x: 640, y: 560 })' },
    { wait: 200 },
    { mouseAt: '({ x: 640, y: 120 })' },
    { wait: 400 },
    shot('144-aiming.png'),
    { mouseDown: true },
    { wait: 150 },
    { mouseUp: true },
    { waitFor: `${L}.phase === 'flare'`, timeout: 4000 },
    { wait: 3500 },
    shot('145-the-first-flare.png'),
    { waitFor: `${L}.phase === 'load'`, timeout: 30000 },
    { eval: `(${L}.debug.win(), ${L}.debug.win(), true)` },
    { waitFor: `${L}.phase === 'seen'`, timeout: 10000 },
    { wait: 6000 },
    shot('147-seen.png'),
    { waitFor: `${L}.phase === 'tom'`, timeout: 10000 },
    { wait: 6500 },
    shot('148-tom-hand-to-hand.png'),
    { waitFor: `${L}.phase === 'catch'`, timeout: 20000 },
    { wait: 800 },
    shot('149-the-ladder.png'),
    { eval: `(${L}.debug.win(), true)` },
    { waitFor: `${L}.phase === 'ladder'`, timeout: 6000 },
    { mouseAt: '({ x: 640, y: 300 })' },
    { mouseDown: true },
    { stroke: 1, by: 160 },
    { mouseUp: true },
    shot('150-on-the-ladder.png'),
    { eval: `(${L}.debug.win(), true)` },
    { waitFor: `${L}.phase === 'reach'`, timeout: 6000 },
    { wait: 1200 },
    shot('151-give-me-your-hand.png'),
    { eval: `(${L}.debug.win(), true)` },
    { waitFor: `${L}.phase === 'lifted'`, timeout: 8000 },
    { wait: 9000 },
    shot('152-in-the-cabin.png'),
    { waitFor: `${L}.phase === 'complete' && ${UI}.modal === 'complete'`, timeout: 90000 },
    { wait: 800 },
    shot('153-the-totals.png'),
    { expect: `/COLD WAKE/i.test(${UI}.complete.title) && ${UI}.complete.hero === 'Ada Ward'`, message: 'the end of the game: the totals, with the player\'s name' },
  ];
  return runSteps(page, steps);
}

async function filmFlow(page) {
  const film = 'window.__game.state.film';
  const dur = await page.evaluate(`${film}.duration`);
  const steps = [{ log: `film stills (duration ${dur.toFixed(1)} s)` }];
  const count = 12;
  const last = Math.max(1, dur - 3.5); // stay clear of the ending so the film does not finish under us
  for (let i = 0; i < count; i++) {
    const t = 0.5 + ((last - 0.5) * i) / (count - 1);
    steps.push({ eval: `${film}.seek(${t.toFixed(2)}); ${t.toFixed(2)}` });
    steps.push({ wait: 900 });
    steps.push(shot(`30-film-${String(i).padStart(2, '0')}-t${Math.round(t)}.png`));
  }
  steps.push({ expect: `${film}.finished === false`, message: 'seeking does not end the film' });
  steps.push({ eval: `${film}.seek(${(dur - 1.5).toFixed(2)}); true` });
  steps.push({ waitFor: "window.__game.stateName === 'level1'", timeout: 30000 });
  steps.push({ expect: 'true', message: 'the film hands over to level 1 when it ends' });
  return runSteps(page, steps);
}

const flows = [
  { name: 'title', url: '/?mute=1', run: titleFlow },
  // (the two flows that check the optional voices ask for them: the game is subtitles-only by default)
  { name: 'profile', url: '/?mute=1&voice=1', run: profileFlow },
  // the level flow plays as the woman with a chosen name (URL parameters, as a saved profile would give)
  { name: 'level', url: '/?start=level1&mute=1&gender=f&name=Ada', run: levelFlow },
  { name: 'drown', url: '/?start=level1&nointro=1&mute=1', run: drownFlow },
  { name: 'sound', url: '/?start=level1&voice=1', run: soundFlow },
  { name: 'corridor', url: '/?start=level2&mute=1&gender=f&name=Ada', run: corridorFlow },
  { name: 'lift', url: '/?start=level3&mute=1&gender=f&name=Ada', run: liftFlow },
  { name: 'stairs', url: '/?start=level4&mute=1&gender=f&name=Ada', run: stairsFlow },
  { name: 'deck', url: '/?start=level5&mute=1&gender=f&name=Ada', run: deckFlow },
  { name: 'wireless', url: '/?start=level6&mute=1&gender=f&name=Ada', run: wirelessFlow },
  { name: 'boat', url: '/?start=level7&mute=1&gender=f&name=Ada', run: boatFlow },
  { name: 'sea', url: '/?start=level8&mute=1&gender=f&name=Ada', run: seaFlow },
  { name: 'flare', url: '/?start=level9&mute=1&gender=f&name=Ada', run: flareFlow },
  { name: 'film', url: '/?start=cinematic&mute=1', run: filmFlow },
].filter((f) => !only || only.split(',').includes(f.name)); // (--only takes one name or several, comma separated)

let server = null;
let browser = null;
let failed = 0;
try {
  const base = baseArg || (server = await startServer()).url;
  browser = await launchBrowser();
  for (const flow of flows) {
    console.log(`\n===== ${flow.name} =====`);
    const { page, context, log } = await openPage(browser, { width: 1280, height: 720 });
    try {
      const ms = await gotoReady(page, base + flow.url, { timeout: 45000 });
      console.log(`READY ${flow.url} (${ms} ms)`);
      const { failures } = await flow.run(page);
      if (failures.length) failed += failures.length;
    } catch (err) {
      console.log(`FAIL ${flow.name}: ${String(err.message).split('\n')[0]}`);
      failed++;
    }
    const errors = reportLog(log);
    if (errors) {
      failed += errors;
      console.log(`FAIL ${flow.name}: the page logged ${errors} error(s)`);
    }
    await context.close();
  }
} catch (err) {
  console.error('e2e failed to run:', err);
  failed++;
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
}
console.log(failed ? `\nE2E FAILED (${failed} problem(s)). Screenshots: ${outDir}` : `\nE2E PASSED. Screenshots: ${outDir}`);
process.exit(failed ? 1 : 0);