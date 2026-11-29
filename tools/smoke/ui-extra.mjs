// Extra behaviour tests for ui/UI.js under Node (root = null): menu focus navigation, one-shot activation, the
// sound toggle, promise timing of fade() / showCard(), timed subtitles and toasts, value normalisation, dispose().

import { UI } from '../../src/ui/UI.js';
import { getProfile, setProfile, resetProfile } from '../../src/core/profile.js';
import { STORY } from '../../src/config.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Tap a key for one frame and let the UI handle it. */
function tap(game, ui, code) {
  game.input.simulate(code, true);
  ui.update(1 / 60);
  game.input.simulate(code, false);
  game.input.endFrame();
}

export default async function (t) {
  const game = t.game();
  const ui = new UI(null, game);

  // ---- pause menu: focus moves with arrows and W / S, wraps, Enter runs the focused button
  const calls = [];
  const pause = {
    onResume: () => calls.push('resume'),
    onRestart: () => calls.push('restart'),
    onQuit: () => calls.push('quit'),
  };
  ui.showPause(pause);
  tap(game, ui, 'ArrowDown');
  tap(game, ui, 'KeyS');
  game.input.simulate('Enter', true);
  ui.update(1 / 60);
  t.ok(!game.input.wasPressed('confirm') && !game.input.wasPressed('back'), 'the menu consumes Enter and navigation keys');
  game.input.simulate('Enter', false);
  game.input.endFrame();
  t.eq(calls.join(), 'quit', 'Down, S, Enter on pause -> onQuit');
  tap(game, ui, 'Enter');
  t.eq(calls.length, 1, 'a second Enter after a one-shot action is ignored until the menu is reopened');
  ui.hidePause();

  ui.showPause(pause);
  tap(game, ui, 'ArrowUp'); // wraps to the sound toggle
  const mutedBefore = game.audio.muted;
  tap(game, ui, 'Enter');
  t.eq(game.audio.muted, !mutedBefore, 'Enter on the sound button toggles game.audio.muted');
  t.eq(ui.modal, 'pause', 'the sound toggle keeps the pause menu open');
  tap(game, ui, 'Enter');
  t.eq(game.audio.muted, mutedBefore, 'the sound toggle can be used repeatedly');
  tap(game, ui, 'KeyW');
  tap(game, ui, 'KeyW');
  tap(game, ui, 'KeyW');
  tap(game, ui, 'Enter');
  t.eq(calls.join(), 'quit,resume', 'W three times from Sound reaches Resume');
  ui.hidePause();
  ui.showPause(pause);
  tap(game, ui, 'KeyP');
  t.eq(calls.at(-1), 'resume', 'P resumes');
  ui.hidePause();

  // ---- horizontal button rows
  const done = [];
  ui.showLevelComplete({ chapter: 'Chapter One', title: 'T', stats: [], nextTitle: 'N', onReplay: () => done.push('replay'), onMenu: () => done.push('menu') });
  tap(game, ui, 'ArrowRight');
  tap(game, ui, 'Enter');
  t.eq(done.join(), 'menu', 'Right + Enter on level complete -> onMenu');
  ui.hideLevelComplete();
  ui.showGameOver({ title: 'Lost', reason: 'r', onRetry: () => done.push('retry'), onMenu: () => done.push('menu2') });
  tap(game, ui, 'Escape');
  t.eq(ui.modal, 'gameover', 'Esc does not close the game-over screen');
  tap(game, ui, 'Enter');
  t.eq(done.at(-1), 'retry', 'Enter on game over -> onRetry (primary is focused on open)');
  ui.hideGameOver();
  ui.hideGameOver();
  t.eq(ui.modal, null, 'hiding twice is harmless');

  // A modal whose callback is missing stays usable.
  ui.showTitle({});
  t.noThrow(() => tap(game, ui, 'Enter'), 'Enter with no onStart does not throw');
  t.eq(ui.modal, 'title', 'title stays up without a callback');
  ui.hideTitle();

  // ---- the player's profile: who (two cards), then the first name
  resetProfile();
  const chosen = [];
  let backs = 0;
  ui.showProfile({ onDone: (p) => chosen.push(p), onBack: () => backs++ });
  t.eq(ui.modal, 'profile', 'modal === "profile"');
  t.ok(ui.state.profile && ui.state.profile.step === 1 && ui.state.profile.gender === 'm', 'step 1 opens on the man by default');
  tap(game, ui, 'Escape');
  t.eq(backs, 1, 'Esc on step 1 calls onBack');
  tap(game, ui, 'KeyD');
  tap(game, ui, 'Enter');
  t.ok(ui.state.profile.step === 2 && ui.state.profile.gender === 'f', 'D then Enter chooses the woman and opens the name step');
  t.eq(ui.state.profile.name, STORY.heroDefaultNames.f, 'the name is pre-filled with the default for the chosen character');
  t.eq(chosen.length, 0, 'nothing is confirmed yet');
  tap(game, ui, 'Escape');
  t.ok(ui.state.profile.step === 1 && ui.state.profile.gender === 'f', 'Esc on the name step goes back to the cards, the woman still selected');
  tap(game, ui, 'ArrowLeft');
  tap(game, ui, 'Enter');
  t.ok(ui.state.profile.step === 2 && ui.state.profile.gender === 'm', 'Left then Enter chooses the man');
  t.eq(ui.state.profile.name, STORY.heroDefaultNames.m, 'and pre-fills his default name');
  ui._profileTyped('  <b>Wasd</b> Fmp  '); // what the name field reports as the player types
  t.eq(ui.state.profile.name, '  <b>Wasd</b> Fmp  ', 'state.profile.name mirrors the field as typed');
  tap(game, ui, 'Enter');
  t.eq(chosen.length, 1, 'Enter on the name step calls onDone once');
  t.ok(chosen[0].gender === 'm' && chosen[0].firstName === 'bWasdb Fmp', `the name is cleaned before it is used (${chosen[0].firstName})`);
  t.eq(getProfile().fullName, 'bWasdb Fmp Ward', 'the profile is set at once');
  tap(game, ui, 'Enter');
  t.eq(chosen.length, 1, 'a second Enter after confirming is ignored');
  ui.hideProfile();
  t.ok(ui.modal === null && ui.state.profile === null, 'hideProfile closes the screen and clears state.profile');
  // an empty name falls back to the default; a remembered profile pre-selects its card and name
  setProfile({ gender: 'f', firstName: 'Iris' });
  ui.showProfile({ onDone: (p) => chosen.push(p) });
  t.ok(ui.state.profile.gender === 'f' && ui.state.profile.name === 'Iris', 'a known profile pre-selects its card and name');
  tap(game, ui, 'Enter');
  t.eq(ui.state.profile.name, 'Iris', 'the name step keeps the remembered name for the same character');
  ui._profileTyped('');
  tap(game, ui, 'Enter');
  t.eq(chosen.at(-1).firstName, STORY.heroDefaultNames.f, 'an empty name becomes the default for the character');
  ui.hideProfile();
  t.noThrow(() => ui.hideProfile(), 'hiding twice is harmless');
  resetProfile();

  // ---- every subtitle is spoken, in the right voice
  const spoken = game.audio.voice.log;
  spoken.length = 0;
  ui.showSubtitle('Narration.');
  ui.showSubtitle('Iceberg!', { speaker: 'Lookout' });
  setProfile({ gender: 'f', firstName: 'Ada' });
  ui.showSubtitle("It's jammed.", { speaker: 'Ada', role: 'hero' });
  ui.showSubtitle('Not spoken.', { voice: false });
  t.eq(spoken.map((l) => `${l.role}:${l.gender}`).join(), 'narrator:m,lookout:m,hero:f', 'subtitles are spoken by the narrator, the speaker, and the hero as the chosen character');
  ui.clearSubtitle();
  resetProfile();

  // ---- fade timing
  let t0 = Date.now();
  await ui.fade(1, 0.06);
  t.ok(Date.now() - t0 >= 50, 'fade() resolves when the fade has run its course');
  t.eq(ui.state.fade, 1, 'state.fade is the target');
  let firstDone = false;
  const first = ui.fade(0, 5).then(() => (firstDone = true));
  ui.fade(0.5, 0.02);
  await first;
  t.ok(firstDone, 'a newer fade resolves the superseded promise');
  t.eq(ui.state.fade, 0.5, 'state.fade follows the newest fade');
  t.eq(ui.fade(2, 0).constructor, Promise, 'instant fades return a promise');
  t.eq(ui.state.fade, 1, 'fade opacity is clamped to 0..1');

  // ---- cards
  t0 = Date.now();
  await ui.showCard({ title: 'Escape', duration: 0.08 });
  t.ok(Date.now() - t0 >= 70, 'showCard resolves after its duration');
  t.eq(ui.state.card, null, 'state.card clears when the card has gone');
  let replaced = false;
  const longCard = ui.showCard({ kicker: 'K', title: 'One', duration: 60 }).then(() => (replaced = true));
  ui.showCard({ title: 'Two', duration: 0.02, position: 'lower' });
  await longCard;
  t.ok(replaced, 'a new card resolves the one it replaces');
  t.eq(ui.state.card && ui.state.card.title, 'Two', 'state.card shows the replacement');
  await sleep(60);
  t.eq(ui.state.card, null, 'replacement card clears too');

  // ---- subtitles and toasts
  ui.showSubtitle('Ice!', { speaker: 'Lookout', duration: 0.03 });
  t.eq(ui.state.subtitle.speaker, 'Lookout', 'speaker recorded');
  ui.showSubtitle('Narration line');
  t.eq(ui.state.subtitle.speaker, null, 'a line without a speaker is narration');
  await sleep(60);
  t.ok(ui.state.subtitle && ui.state.subtitle.text === 'Narration line', 'a new subtitle cancels the previous duration');
  ui.showSubtitle('Gone soon', { duration: 0.02 });
  await sleep(50);
  t.eq(ui.state.subtitle, null, 'a timed subtitle clears itself');
  ui.toast('One', { duration: 0.02 });
  ui.toast('Two', { duration: 0.06, tone: 'good' });
  t.eq(ui.state.toast, 'Two', 'state.toast is the newest toast');
  await sleep(40);
  t.eq(ui.state.toast, 'Two', 'an older toast expiring does not clear the newest');
  await sleep(60);
  t.eq(ui.state.toast, null, 'state.toast clears when the newest toast expires');

  // ---- HUD value normalisation
  ui.showMash({ label: 'Force', progress: 1.7, stage: 9, stages: 3 });
  t.eq(ui.state.mash.progress, 1, 'mash progress clamped');
  t.eq(ui.state.mash.stage, 3, 'mash stage clamped to stages');
  t.eq(ui.state.mash.key, 'F', 'mash key defaults to F');
  const mashRef = ui.state.mash;
  ui.showMash({ label: 'Force', progress: 0.2, stage: 0, stages: 3 });
  t.ok(ui.state.mash === mashRef, 'per-frame showMash reuses the state object');
  ui.hideMash();
  t.noThrow(() => ui.pulseMash(1), 'pulseMash with no meter is harmless');
  ui.setBreath(undefined);
  t.eq(ui.state.breath, null, 'setBreath(undefined) hides');
  ui.setBreath(-1);
  t.eq(ui.state.breath, 0, 'breath clamped');
  ui.setDanger(3);
  t.eq(ui.state.danger, 1, 'danger clamped');
  ui.setKeyState({ forward: 1, left: true });
  t.ok(ui.state.keys.forward === true && ui.state.keys.left === true && ui.state.keys.back === false, 'key state normalised to booleans');
  ui.showPrompt('');
  t.eq(ui.state.prompt, null, 'an empty prompt hides');
  ui.setObjectives([{ id: 'a', text: 'A', done: false, active: true }], { title: 'T' });
  const list = [{ id: 'a', text: 'A', done: true, active: false }];
  ui.setObjectives(list);
  list[0].done = false;
  t.eq(ui.state.objectives[0].done, true, 'state.objectives is a copy, not the caller array');
  t.noThrow(() => ui.flashObjective('missing'), 'flashObjective with an unknown id is harmless');
  t.noThrow(() => ui.update(NaN), 'update tolerates a bad dt');

  // ---- subtitles, cards and toasts stop counting while the game is paused (B6)
  ui.showSubtitle('Held', { duration: 0.05 });
  ui.toast('Held toast', { duration: 0.05 });
  let cardDone = false;
  ui.showCard({ title: 'Held card', duration: 0.05 }).then(() => (cardDone = true));
  let fadeDone = false;
  game.events.emit('pause', true);
  ui.fade(0.3, 0.03).then(() => (fadeDone = true));
  await sleep(120);
  t.ok(ui.state.subtitle && ui.state.subtitle.text === 'Held', 'a subtitle does not expire while the game is paused');
  t.eq(ui.state.toast, 'Held toast', 'a toast does not expire while the game is paused');
  t.ok(!cardDone && ui.state.card, 'a card does not expire while the game is paused');
  t.ok(fadeDone, 'fades still run while paused (they are real-time transitions)');
  ui.showSubtitle('Shown while paused', { duration: 0.03 });
  await sleep(80);
  t.ok(ui.state.subtitle && ui.state.subtitle.text === 'Shown while paused', 'a subtitle started during a pause waits for the resume');
  game.events.emit('pause', false);
  await sleep(120);
  t.eq(ui.state.subtitle, null, 'the subtitle expires after the resume');
  t.eq(ui.state.toast, null, 'the toast expires after the resume');
  t.ok(cardDone && ui.state.card === null, 'the card finishes after the resume');

  // ---- chapter flow: the title's Chapters button, the chapter list, Continue on the results screen
  {
    const picks = [];
    ui.showTitle({ onStart: () => picks.push('start') });
    tap(game, ui, 'ArrowRight');
    tap(game, ui, 'Enter');
    t.eq(picks.join(), 'start', 'a title with no chapter list has one button: Begin');
    ui.hideTitle();
    ui.showTitle({ onStart: () => picks.push('start'), onChapters: () => picks.push('chapters') });
    tap(game, ui, 'ArrowRight');
    tap(game, ui, 'Enter');
    t.eq(picks.at(-1), 'chapters', 'Right + Enter on the title opens the chapter list');
    ui.hideTitle();
    const list = [
      { id: 'cinematic', kicker: 'Prologue', title: 'The Crossing' },
      { id: 'level1', kicker: 'Chapter One', title: 'The Cabin' },
      { id: 'level2', kicker: 'Chapter Two', title: 'The Flooded Corridor', available: false },
    ];
    const open = () => ui.showChapters({ chapters: list, onPick: (id) => picks.push(id), onBack: () => picks.push('back') });
    open();
    t.eq(ui.modal, 'chapters', 'the chapter list is a modal');
    t.ok(ui.state.chapters.length === 3 && ui.state.chapters[1].title === 'The Cabin' && ui.state.chapters[2].available === false, 'state.chapters mirrors the list');
    tap(game, ui, 'ArrowDown');
    tap(game, ui, 'ArrowDown');
    tap(game, ui, 'Enter');
    t.eq(picks.at(-1), 'chapters', 'a chapter that does not exist yet cannot be started');
    t.eq(ui.modal, 'chapters', 'and the list stays open');
    tap(game, ui, 'ArrowUp');
    tap(game, ui, 'Enter');
    t.eq(picks.at(-1), 'level1', 'Enter on a chapter starts it');
    ui.hideChapters();
    t.ok(ui.modal === null && ui.state.chapters === null, 'hideChapters closes it');
    open();
    tap(game, ui, 'Escape');
    t.eq(picks.at(-1), 'back', 'Esc goes back to the title');
    ui.hideChapters();
    open();
    tap(game, ui, 'ArrowUp'); // wraps to Back, the last button
    tap(game, ui, 'Enter');
    t.eq(picks.at(-1), 'back', 'the Back button is last, after the chapters');
    ui.hideChapters();
    // results: Continue first when there is somewhere to continue to
    ui.showLevelComplete({ chapter: 'Chapter One', title: 'The Cabin', stats: [], nextTitle: 'The Flooded Corridor', onContinue: () => picks.push('continue'), onReplay: () => picks.push('replay'), onMenu: () => picks.push('menu') });
    t.eq(ui.state.complete.canContinue, true, 'state.complete.canContinue');
    tap(game, ui, 'Enter');
    t.eq(picks.at(-1), 'continue', 'Continue is the first, focused button of the results screen');
    ui.hideLevelComplete();
    ui.showLevelComplete({ chapter: 'Chapter One', title: 'The Cabin', stats: [], onContinue: () => picks.push('continue'), onReplay: () => picks.push('replay'), onMenu: () => picks.push('menu') });
    tap(game, ui, 'ArrowRight');
    tap(game, ui, 'ArrowRight');
    tap(game, ui, 'Enter');
    t.eq(picks.at(-1), 'menu', 'then Play again, then Title screen');
    ui.hideLevelComplete();
    ui.showLevelComplete({ chapter: 'Chapter One', title: 'The Cabin', stats: [], onReplay: () => picks.push('replay'), onMenu: () => picks.push('menu') });
    t.eq(ui.state.complete.canContinue, false, 'no Continue without a next chapter');
    tap(game, ui, 'Enter');
    t.eq(picks.at(-1), 'replay', 'the first button is then Play again');
    ui.hideLevelComplete();
  }

  // ---- a spoken line: the text follows the voice (up when it starts, down when it ends), not a timer
  {
    const said = [];
    let stops = 0;
    const realSay = game.audio.say;
    const realStop = game.audio.stopSpeech;
    game.audio.say = (text, opts) => {
      said.push({ text, ...opts });
      return true; // "accepted for speaking"
    };
    game.audio.stopSpeech = () => {
      stops++;
      for (const s of said.splice(0)) s.onEnd?.('cut');
    };
    ui.clearSubtitle();
    ui.showSubtitle('First line.', { speaker: 'Ada', duration: 0.02, role: 'hero' });
    t.eq(ui.state.subtitle, null, 'the text is not up before the voice begins');
    t.eq(ui.speaking, true, 'a line is on its way');
    t.eq(said[0].role, 'hero', 'the line went to the voice with its role');
    await sleep(60);
    t.eq(ui.state.subtitle, null, 'however long the voice takes to begin (the duration is not a timer here)');
    said[0].onStart();
    t.ok(ui.state.subtitle && ui.state.subtitle.text === 'First line.' && ui.state.subtitle.speaker === 'Ada', 'it goes up as the voice starts');
    await sleep(80);
    t.ok(ui.state.subtitle && ui.state.subtitle.text === 'First line.', 'and stays up while the voice is still speaking, past its nominal duration');
    // a second line waits behind the first: its text does not replace the one being spoken
    ui.showSubtitle('Second line.', { speaker: 'Ada', duration: 2 });
    t.eq(ui.state.subtitle.text, 'First line.', 'a line waiting its turn does not replace the one being spoken');
    said[0].onEnd('done');
    said[1].onStart();
    t.eq(ui.state.subtitle.text, 'Second line.', 'it goes up when its own voice starts');
    t.eq(ui.speaking, true, 'still speaking');
    said[1].onEnd('done');
    t.eq(ui.speaking, false, 'no line is on its way any more');
    t.ok(ui.state.subtitle !== null, 'the text lingers a moment after the voice');
    await sleep(450);
    t.eq(ui.state.subtitle, null, 'and comes down once the voice has finished');
    // a line cut off (an urgent one took over) comes down at once
    said.length = 0;
    ui.showSubtitle('Cut me.', { speaker: 'Ada' });
    said[0].onStart();
    said[0].onEnd('cut');
    t.eq(ui.state.subtitle, null, 'a line that is cut off comes down at once');
    // the browser refuses to speak it: fall back to the clock
    said.length = 0;
    ui.showSubtitle('Not spoken.', { speaker: 'Ada', duration: 0.05 });
    said[0].onEnd('failed');
    t.ok(ui.state.subtitle && ui.state.subtitle.text === 'Not spoken.', 'a line the browser will not speak is shown anyway');
    await sleep(140);
    t.eq(ui.state.subtitle, null, '...for its duration');
    // clearSubtitle takes the text down and silences the voice with it
    said.length = 0;
    stops = 0;
    ui.showSubtitle('Interrupted.', { speaker: 'Ada' });
    said[0].onStart();
    ui.clearSubtitle();
    t.ok(ui.state.subtitle === null && stops === 1 && ui.speaking === false, 'clearSubtitle takes the text down and stops the voice');
    // voice: false, or a voice that does not accept the line: at once, by the clock
    game.audio.say = () => false;
    ui.showSubtitle('Silent.', { duration: 0.03 });
    t.ok(ui.state.subtitle && ui.state.subtitle.text === 'Silent.' && ui.speaking === false, 'with no voice the text goes up at once');
    await sleep(120);
    t.eq(ui.state.subtitle, null, 'and comes down after its duration');
    game.audio.say = realSay;
    game.audio.stopSpeech = realStop;
  }

  // ---- dispose
  let pending = 0;
  ui.fade(1, 30).then(() => pending++);
  ui.showCard({ title: 'X', duration: 30 }).then(() => pending++);
  ui.showSubtitle('x', { duration: 30 });
  ui.toast('x', { duration: 30 });
  ui.dispose();
  await t.settle();
  t.eq(pending, 2, 'dispose resolves pending fade and card promises');
  t.eq(ui.state.subtitle, null, 'dispose resets the state');
}
