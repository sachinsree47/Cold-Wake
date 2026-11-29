// Contract tests for ui/UI.js under Node (root = null): the whole API must exist, never throw without a DOM,
// and keep `ui.state` in sync (automated playthroughs read it). Visual checks happen in the browser sandbox.

import { UI } from '../../src/ui/UI.js';

export default async function (t) {
  const game = t.game();
  const ui = t.noThrow(() => new UI(null, game), 'construct UI without a DOM root');
  if (!ui) return;
  const methods = [
    'update', 'showTitle', 'hideTitle', 'showPause', 'hidePause', 'showLevelComplete', 'hideLevelComplete', 'showGameOver',
    'hideGameOver', 'showLoading', 'hideLoading', 'fade', 'setLetterbox', 'showCard', 'showSubtitle', 'clearSubtitle',
    'showSkipHint', 'showHUD', 'showControls', 'setKeyState', 'setObjectives', 'flashObjective', 'showPrompt', 'setMarker',
    'showMash', 'hideMash', 'pulseMash', 'setBreath', 'setDanger', 'setUnderwater', 'toast', 'showProfile', 'hideProfile',
    'setHealth', 'setCold',
  ];
  for (const m of methods) t.ok(typeof ui[m] === 'function', `${m}() exists`);
  t.ok(ui.state && typeof ui.state === 'object', 'ui.state exists');

  // ---- modals + keyboard handling
  let started = 0;
  ui.showTitle({ onStart: () => started++ });
  t.eq(ui.modal, 'title', 'modal === "title" while the title is up');
  t.eq(ui.state.modal, 'title', 'state.modal mirrors the modal');
  game.input.simulate('Enter', true);
  ui.update(1 / 60);
  t.eq(started, 1, 'Enter on the title calls onStart');
  t.ok(!game.input.wasPressed('confirm'), 'the UI consumes the Enter press it handled');
  game.input.simulate('Enter', false);
  game.input.endFrame();
  ui.hideTitle();
  t.eq(ui.modal, null, 'hideTitle clears the modal');

  let resumed = 0;
  ui.showPause({ onResume: () => resumed++, onRestart() {}, onQuit() {} });
  t.eq(ui.modal, 'pause', 'modal === "pause"');
  game.input.simulate('Escape', true);
  ui.update(1 / 60);
  t.eq(resumed, 1, 'Esc on the pause menu calls onResume');
  game.input.simulate('Escape', false);
  game.input.endFrame();
  ui.hidePause();

  let replayed = 0;
  ui.showLevelComplete({
    chapter: 'Chapter One', title: 'Escape from the Cabin', stats: [{ label: 'Time', value: '1:02' }], nextTitle: 'Next',
    onReplay: () => replayed++, onMenu() {},
  });
  t.eq(ui.modal, 'complete', 'modal === "complete"');
  ui.hideLevelComplete();
  let retried = 0;
  ui.showGameOver({ title: 'Lost', reason: 'Because', onRetry: () => retried++, onMenu() {} });
  t.eq(ui.modal, 'gameover', 'modal === "gameover"');
  game.input.simulate('Enter', true);
  ui.update(1 / 60);
  t.eq(retried, 1, 'Enter on game over calls onRetry');
  game.input.simulate('Enter', false);
  game.input.endFrame();
  ui.hideGameOver();
  t.eq(ui.modal, null, 'no modal left open');

  // ---- cinematic layer
  const f = ui.fade(1, 0.01);
  t.ok(f && typeof f.then === 'function', 'fade returns a promise');
  await Promise.race([f, new Promise((resolve) => setTimeout(resolve, 500))]);
  t.eq(ui.state.fade, 1, 'state.fade');
  ui.fade(0, 0);
  ui.setLetterbox(true);
  t.eq(ui.state.letterbox, true, 'state.letterbox');
  ui.setLetterbox(false, 0);
  const card = ui.showCard({ kicker: 'Chapter One', title: 'Escape', subtitle: 'x', duration: 0.02 });
  t.ok(card && typeof card.then === 'function', 'showCard returns a promise');
  t.ok(ui.state.card && ui.state.card.title === 'Escape', 'state.card while shown');
  await Promise.race([card, new Promise((resolve) => setTimeout(resolve, 1500))]);
  ui.showSubtitle('Hello', { speaker: 'Elias' });
  t.ok(ui.state.subtitle && ui.state.subtitle.text === 'Hello' && ui.state.subtitle.speaker === 'Elias', 'state.subtitle');
  ui.clearSubtitle();
  t.eq(ui.state.subtitle, null, 'clearSubtitle');
  ui.showSkipHint('ENTER  Skip');
  t.eq(ui.state.skipHint, 'ENTER  Skip', 'state.skipHint');
  ui.showSkipHint(null);

  // ---- HUD
  ui.showHUD(true);
  t.eq(ui.state.hud, true, 'state.hud');
  ui.showControls(true);
  t.eq(ui.state.controls, true, 'state.controls');
  ui.setKeyState({ forward: true, back: false, left: false, right: false, run: true, interact: false });
  t.ok(ui.state.keys.forward === true && ui.state.keys.run === true, 'state.keys');
  ui.setObjectives([{ id: 'move', text: 'Move', done: true, active: false }, { id: 'run', text: 'Run', done: false, active: true }], { title: 'T' });
  t.ok(ui.state.objectives.length === 2 && ui.state.objectives[0].done === true, 'state.objectives');
  ui.flashObjective('move');
  ui.setObjectives(null);
  t.eq(ui.state.objectives.length, 0, 'setObjectives(null) clears');
  ui.showPrompt('Open door');
  t.eq(ui.state.prompt, 'Open door', 'state.prompt');
  ui.showPrompt(null);
  t.eq(ui.state.prompt, null, 'showPrompt(null) hides');
  ui.setMarker({ x: 100, y: 80 }, { label: 'Door' });
  ui.setMarker(null);
  ui.showMash({ label: 'Force the door!', progress: 0.4, stage: 1, stages: 3 });
  t.ok(ui.state.mash && Math.abs(ui.state.mash.progress - 0.4) < 1e-9 && ui.state.mash.stage === 1, 'state.mash');
  ui.pulseMash(1);
  ui.hideMash();
  t.eq(ui.state.mash, null, 'hideMash');
  ui.setBreath(0.5);
  t.eq(ui.state.breath, 0.5, 'state.breath');
  ui.setBreath(null);
  t.eq(ui.state.breath, null, 'setBreath(null) hides');
  t.eq(ui.state.health, null, 'no health bar until it is set');
  ui.setHealth(0.6);
  t.eq(ui.state.health, 0.6, 'state.health');
  ui.setHealth(7);
  t.eq(ui.state.health, 1, 'health clamped to 0..1');
  ui.setHealth(null);
  t.eq(ui.state.health, null, 'setHealth(null) hides');
  ui.setCold(0.25);
  t.eq(ui.state.cold, 0.25, 'state.cold');
  ui.setCold(null);
  t.eq(ui.state.cold, null, 'setCold(null) hides');
  // the prompt strip: a list of keys with states; the old single key keeps working
  ui.showMash({ label: 'Force the door!', progress: 0.5, stage: 1, stages: 3, marks: [0.34, 0.67, 1], hint: 'Left, right', keys: [{ key: 'A', state: 'next' }, { key: 'D', state: 'idle' }, { key: 'Shift', state: 'hold' }, { key: 'F', state: 'forbidden' }] });
  t.eq(ui.state.mash.keys.map((k) => `${k.key}:${k.state}`).join(), 'A:next,D:idle,Shift:hold,F:forbidden', 'state.mash.keys mirrors the prompt strip');
  t.eq(ui.state.mash.hint, 'Left, right', 'state.mash.hint');
  ui.showMash({ label: 'Force the door!', progress: 0.5, stage: 1, stages: 3 });
  t.ok(ui.state.mash.keys === null && ui.state.mash.key === 'F', 'without keys the single key is shown, as before');
  ui.hideMash();
  ui.setDanger(0.7);
  t.eq(ui.state.danger, 0.7, 'state.danger');
  ui.setUnderwater(true);
  t.eq(ui.state.underwater, true, 'state.underwater');
  ui.setUnderwater(false);
  ui.toast('Careful', { duration: 0.01, tone: 'warn' });
  ui.showLoading('Loading');
  ui.hideLoading();
  t.noThrow(() => {
    for (let i = 0; i < 120; i++) ui.update(1 / 60);
  }, 'update runs without a DOM');
  ui.showHUD(false);
  t.eq(ui.state.hud, false, 'showHUD(false)');
}
