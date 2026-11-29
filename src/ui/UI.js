// =====================================================================================================
// UI - everything drawn in the DOM on top of the 3D canvas: title screen, menus, cinematic layer, gameplay HUD.
//
// Styled 1913-liner interface (navy panels, brass line work, cream type; see ui.css). The public API below is the
// CONTRACT other modules code against: keep every documented member (names, argument order, meaning).
//
// CONTRACT
//   new UI(rootEl, game)              rootEl = #ui-root (pointer-events: none; opt in per element). rootEl may be null in Node.
//   update(dt)                        called every frame with REAL seconds (keeps animating while the game is paused)
//   state                             plain-object mirror of what is on screen (used by automated tests) - see _freshState()
//
//   Modal screens. The UI handles their keyboard + mouse itself (Enter / click = primary action, Esc closes pause) and
//   must game.input.consume() the actions it handles; game states only supply callbacks.
//     showTitle({ onStart, onChapters? })                     hideTitle()        Begin, and Chapters when onChapters is given
//     showChapters({ chapters: [{ id, kicker?, title, available? }], onPick(id), onBack })      hideChapters()
//         the film and the chapters, any of which can be started; one with available: false is listed but cannot be
//         picked. Esc goes back. state.chapters mirrors the list.
//     showProfile({ onDone, onBack?, portraits? })            hideProfile()
//         The player's character and first name, in two steps (state.profile = { step, gender, name }):
//           1  "Who are you?"  two cards, a man and a woman. A / D, the arrow keys or the mouse choose, Enter confirms,
//              Esc calls onBack. A saved profile pre-selects its card.
//           2  "Your first name"  one text field, focused, pre-filled with the saved or default name and fully selected
//              so that typing replaces it; the surname is printed after it. Enter (or Begin) confirms, Esc (or Back)
//              returns to step 1. The field handles its own Enter and Esc: Input ignores keys typed into a field.
//         On confirm the choice is stored with core/profile.js (setProfile + saveProfile) and onDone(profile) is called.
//         portraits: { m, f } image URLs for the cards (renders of the 3D avatars); a drawn portrait is the fallback.
//         Player text reaches the page only as text nodes or the field's value, never as markup.
//     showPause({ onResume, onRestart, onQuit })              hidePause()
//     showLevelComplete({ chapter, title, hero?, stats: [{ label, value }], nextTitle, onContinue?, onReplay, onMenu })   hideLevelComplete()
//         with onContinue the first, focused button is Continue (on to the next chapter); state.complete.canContinue
//         hero: the player's full name, printed under the title (state.complete mirrors chapter, title, hero, stats)
//     showGameOver({ title, reason, onRetry, onMenu })        hideGameOver()
//     showLoading(text?)                                      hideLoading()
//     modal (getter)                                          'title' | 'chapters' | 'profile' | 'pause' | 'complete' | 'gameover' | null
//
//   Cinematic layer
//     fade(opacity 0..1, seconds = 0.5, color = '#000') -> Promise     full-screen fade (above the 3D view and HUD, below modals)
//     setLetterbox(on, seconds = 0.6)                                   cinema bars
//     setEyes(open 0..1 = 1, blur px = 0)                               first-person eyelids over the 3D view: 1 = wide
//                                                                       open (nothing drawn), 0 = shut (black); blur =
//                                                                       how out of focus the view is. state.eyes mirrors it.
//     showCard({ kicker?, title, subtitle?, duration = 4, position = 'center' | 'lower' }) -> Promise   title card; resolves when gone
//     showSubtitle(text, { speaker?, duration?, role?, urgent?, voice? })   The line is SPOKEN (game.audio.say) and the
//                                                                       text follows the voice: it goes up when the line
//                                                                       begins to be spoken (after any line still being
//                                                                       spoken, unless urgent, which cuts that one off)
//                                                                       and comes down when the voice has finished.
//                                                                       role picks the voice ('hero' = the player's
//                                                                       character, a woman's or a man's voice to match the
//                                                                       chosen avatar; none = from the speaker label, and
//                                                                       narration when there is no speaker).
//                                                                       Without a voice (muted, no speech in this browser,
//                                                                       voice: false) the text goes up at once and stays
//                                                                       for `duration` (none = until clearSubtitle / the
//                                                                       next line). state.subtitle is what is on screen.
//     speaking (getter)                                                 a spoken line is waiting or being spoken
//     clearSubtitle()                                                   text down, and whatever was being said stops
//     showSkipHint(text | null)                                         e.g. 'ENTER  Skip'
//
//   Gameplay HUD
//     showHUD(on)                                                       master switch for everything below
//     showControls(on)                                                  the controls panel (CONTROLS_HELP in config.js)
//     setKeyState({ forward, back, left, right, run, brace, jump, interact })   booleans (held now): the matching key caps light up
//     setObjectives(list | null, { title? })                            list: [{ id, text, done, active, hint? }]
//     flashObjective(id)                                                tick-off animation
//     showPrompt(text | null, { key = 'F' })                            contextual interaction prompt
//     setMarker(pos | null, { label? })                                 pos = { x, y } in CSS px (level projects a world point); null hides
//     showMash({ label, progress 0..1, stage, stages, key = 'F', keys?, hint?, marks? })   the task meter      hideMash()
//         keys: the PROMPT STRIP, [{ key, state }] with state 'next' (press now) | 'hold' (keep held) | 'idle' |
//         'forbidden' (do not press); a task's keys() returns exactly this. Without it the single `key` is shown
//         as before. hint: a short line under the bar. marks: stage thresholds (0..1] when not equal segments.
//         The meter sits in the lower third, below the hero's feet; a subtitle moves up to make room for it.
//     pulseMash(strength = 1)                                           kick the meter on every hit
//     setHealth(value 0..1 | null)                                      health bar, bottom-left, labelled with the hero's
//                                                                       first name; a drop flashes it; null hides
//     setBreath(value 0..1 | null)                                      breath meter; null hides
//     setCold(value 0..1 | null)                                        cold meter (chapters 4 and 5); null hides
//     setCharge(value 0..1 | null)                                      battery meter (the wireless room); null hides
//     setBuddy(value 0..1 | null, name)                                 a second, named breath meter under the first
//     setBilge(value 0..1 | null, heavy = 0.4)                          the water in the boat (part 5): a hull that fills
//                                                                       (the boy's lungs, under water); null hides
//     setMarker(pos, ...) also points from the edge of the screen: give it the position even when the target is
//     off screen (level/marker.js works it out, behind the camera included) and it shows an arrow toward it.
//     setDanger(0..1)                                                   red edge vignette as the water becomes lethal
//     setUnderwater(on)                                                 murky tint when the camera is under the surface
//     toast(text, { duration = 3, tone = 'info' | 'warn' | 'good' })
//   The hand (the mouse as a hand, from Part 3 on; see aim.js). Positions are CSS px, like setMarker.
//     setCursor(pos | null, { state = 'open' | 'on' | 'grip' | 'wind' | 'bad', label?, power 0..1 })
//                                                                       the ring that follows the mouse; null hides
//     setSpots(list | null)                                             [{ x, y, state: 'near' | 'far' | 'lit' }]: marks
//                                                                       on things the hand could go to (at most 14)
//     setRing(pos | null, k 1..0, { label?, state?: 'go' | 'miss' })    a ring closing on a point as a moment arrives
//     state.cursor / state.spots (a count) / state.ring mirror them
//
// ADDITIONS
//   dispose()                         clears every timer, resolves pending fade / card promises and empties the root
//
// BEHAVIOUR NOTES
//   * Menus: arrow keys or W / S (also A / D) move the focus, Enter activates the focused button (the primary one
//     is focused when a menu opens), Esc or P resumes from pause, the mouse hovers / clicks. Once a one-shot button
//     has been chosen the screen drifts away and ignores further input until the caller hides it or opens another
//     modal. The pause menu's sound button toggles game.audio.muted; every screen reflects M presses live and a
//     small "Sound on / off" notice confirms them.
//   * fade(): a CSS opacity transition from the current value; the promise resolves when it completes (a newer
//     fade() resolves the superseded promise at once). state.fade holds the TARGET opacity.
//   * showCard(): fades in and out over min(0.9 s, 30 % of duration) each; resolves (and clears state.card) after
//     `duration`. A new card replaces the current one and resolves its promise.
//   * Toasts stack (at most three); state.toast is the newest text until the newest toast expires.
//   * Subtitles, cards and toasts count game time: on the game's 'pause' event their timers stop and keep the time
//     they had left, and they are re-armed on resume. Fades and the sound notice run in real time.
//   * Per-frame setters only touch the DOM when a value changes; all motion is transforms and opacity.
//     prefers-reduced-motion disables the shaking and the decorative loops.
//   * Layering, bottom to top: tints (underwater, danger), HUD, fade, letterbox, cards / subtitles / skip hint,
//     modals, loading.
// =====================================================================================================

import { clamp } from '../core/mathx.js';
import { getProfile, setProfile, saveProfile, sanitizeName } from '../core/profile.js';
import { STORY } from '../config.js';
import { el } from './dom.js';
import { MenuView } from './menus.js';
import { CinemaView } from './cinema.js';
import { HudView } from './hud.js';
import { MashMeter } from './MashMeter.js';
import { AimView } from './aim.js';

// What each button of a modal does, in on-screen order (must match the button order built in menus.js).
const SOUND = '$sound';
const PROFILE = '$profile';
const CHAPTER = '$chapter';
const MODAL_ACTIONS = {
  title: ['onStart'], // (+ 'onChapters' when the caller gives one)
  // two buttons in either step: the man's and the woman's card, then Begin and Back (see _profileActivate)
  profile: [PROFILE, PROFILE],
  pause: ['onResume', 'onRestart', 'onQuit', SOUND],
  complete: ['onReplay', 'onMenu'], // (preceded by 'onContinue' when the caller gives one)
  gameover: ['onRetry', 'onMenu'],
};
// Inputs a modal swallows every frame it is open (it handles all of them; nothing underneath should react).
const MODAL_CONSUMES = ['confirm', 'skip', 'pause', 'forward', 'back', 'left', 'right', 'interact', 'run', 'brace', 'jump'];
const KEY_ACTIONS = ['forward', 'back', 'left', 'right', 'run', 'brace', 'jump', 'interact'];
const NOTICE_SECONDS = 1.6;
const SUBTITLE_TAIL = 0.3; // seconds a spoken line stays up after its voice has finished

export class UI {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.state = this._freshState();
    this._cb = {};
    this._focus = 0;
    this._leaving = false;
    this._timers = new Set();
    this._fadeTimer = 0;
    this._fadeResolve = null;
    this._card = null; // { resolve, timers: [] }
    this._subTimer = 0;
    this._subLine = null; // the line on screen (identity: a late timer or voice event cannot take down a newer one)
    this._subWaiting = 0; // lines handed to the voice and not yet over
    this._actions = []; // what each button of the open modal does
    this._toastTimer = 0;
    this._noticeTimer = 0;
    this._muted = this._isMuted();
    // Subtitles, cards and toasts count game time: they stop while the game is paused (see _setPaused).
    this._paused = !!game?.paused;
    this._offPause = game?.events?.on?.('pause', (paused) => this._setPaused(paused)) || null;
    if (!root) return;

    const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const layer = (name) => el('div', `cw-layer cw-layer--${name}`);
    const layers = {
      fx: layer('fx'),
      hud: layer('hud'),
      eyes: layer('eyes'),
      fade: layer('fade'),
      letterbox: layer('letterbox'),
      cine: layer('cine'),
      modal: layer('modal'),
      loading: layer('loading'),
    };
    this.wrap = el('div', 'cw', ...Object.values(layers));
    this._layers = layers;
    root.replaceChildren(this.wrap);

    this._menu = new MenuView(layers.modal, {
      activate: (index) => this._activate(index),
      focus: (index) => this._setFocus(index),
      toggleSound: () => this._toggleSound(),
      nameInput: (value) => this._profileTyped(value),
    });
    this._cine = new CinemaView(this.wrap, layers);
    this._hud = new HudView(layers.hud, layers.fx, () => this._viewport());
    this._mash = new MashMeter(layers.hud, { reducedMotion });
    this._aim = new AimView(layers.hud);
  }

  _freshState() {
    return {
      modal: null,
      profile: null, // { step: 1 | 2, gender: 'm' | 'f', name } while the profile screen is up
      complete: null, // { chapter, title, stats: [{ label, value }] } while the results screen is up
      hud: false,
      controls: false,
      keys: {},
      objectives: [],
      prompt: null,
      mash: null,
      health: null,
      breath: null,
      cold: null,
      charge: null,
      buddy: null, // the second pair of lungs (the boy's, under water)
      bilge: null, // the water in the wardrobe boat (part 5)
      chain: null, // the chain strip's lines (part 5, the Domino Protocol)
      cursor: null, // { x, y, state, label, power } while the mouse is a hand
      spots: 0,
      ring: null, // { x, y, k, label, state }
      danger: 0,
      underwater: false,
      subtitle: null,
      chapters: null, // the chapter list while it is open: [{ id, kicker, title, available }]
      card: null,
      letterbox: false,
      skipHint: null,
      fade: 0,
      eyes: { open: 1, blur: 0 }, // the first-person eyelids (setEyes)
      toast: null,
      loading: null,
    };
  }

  get modal() {
    return this.state.modal;
  }

  update(dt) {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this._syncMuted();
    this._modalInput();
    this._hud?.update(step);
    this._mash?.update(step);
  }

  dispose() {
    for (const timer of this._timers) clearTimeout(timer.id);
    this._timers.clear();
    this._offPause?.();
    this._offPause = null;
    this._resolveFade();
    this._endCard();
    this._menu?.dispose();
    this._hud?.dispose();
    this._aim?.dispose();
    this.root?.replaceChildren();
    this._menu = this._cine = this._hud = this._mash = this._aim = null;
    this.state = this._freshState();
    this._cb = {};
  }

  // ------------------------------------------------------------------------------------------- timers

  /**
   * Run fn after `seconds`. A pausable timer (subtitles, cards, toasts) stops counting while the game is paused
   * and carries on with the time it had left; the others (fades, the sound notice) run in real time.
   */
  _after(seconds, fn, pausable = false) {
    const timer = { id: 0, fn, left: Math.max(0, seconds) * 1000, due: 0, pausable };
    this._timers.add(timer);
    if (!(pausable && this._paused)) this._arm(timer);
    return timer;
  }

  _arm(timer) {
    timer.due = Date.now() + timer.left;
    timer.id = setTimeout(() => {
      timer.id = 0;
      this._timers.delete(timer);
      timer.fn();
    }, timer.left);
  }

  _cancel(timer) {
    if (!timer) return;
    clearTimeout(timer.id);
    timer.id = 0;
    this._timers.delete(timer);
  }

  /** The game paused or resumed: hold or re-arm every pausable timer. */
  _setPaused(paused) {
    paused = !!paused;
    if (paused === this._paused) return;
    this._paused = paused;
    for (const timer of this._timers) {
      if (!timer.pausable) continue;
      if (paused) {
        if (!timer.id) continue;
        clearTimeout(timer.id);
        timer.id = 0;
        timer.left = Math.max(0, timer.due - Date.now());
      } else if (!timer.id) this._arm(timer);
    }
    this._hud?.setPaused(paused);
  }

  _viewport() {
    const v = this.game?.viewport;
    if (v && v.width > 1) return v;
    return { width: window.innerWidth, height: window.innerHeight };
  }

  // ------------------------------------------------------------------------------------------- modal screens

  showTitle({ onStart, onChapters } = {}) {
    const chapters = typeof onChapters === 'function';
    this._openModal('title', { onStart, onChapters }, { chapters }, chapters ? ['onStart', 'onChapters'] : ['onStart']);
  }

  hideTitle() {
    this._closeModal('title');
  }

  showChapters({ chapters = [], onPick, onBack } = {}) {
    const list = chapters.map((c) => ({ id: String(c.id), kicker: c.kicker || null, title: String(c.title ?? ''), available: c.available !== false }));
    this.state.chapters = list;
    this._openModal('chapters', { onPick, onBack }, { chapters: list }, [...list.map(() => CHAPTER), 'onBack']);
  }

  hideChapters() {
    this._closeModal('chapters');
    if (this.state.modal !== 'chapters') this.state.chapters = null;
  }

  showProfile({ onDone, onBack, portraits } = {}) {
    const p = getProfile(); // the saved choice (or the defaults) pre-selects the card and pre-fills the name
    this.state.profile = { step: 1, gender: p.gender, name: p.firstName };
    this._portraits = portraits || null;
    this._openModal('profile', { onDone, onBack }, { step: 1, gender: p.gender, portraits: this._portraits });
    this._setFocus(p.gender === 'f' ? 1 : 0);
  }

  hideProfile() {
    this._closeModal('profile');
    if (this.state.modal !== 'profile') this.state.profile = null;
  }

  /** A button of the profile screen: a character card (step 1), or Begin / Back (step 2). */
  _profileActivate(index) {
    const st = this.state.profile;
    if (!st || this._leaving) return;
    if (st.step === 1) {
      const gender = index === 1 ? 'f' : 'm';
      const known = getProfile();
      st.gender = gender;
      st.name = known.gender === gender ? known.firstName : STORY.heroDefaultNames[gender];
      st.step = 2;
      this._profileScreen(0);
    } else if (index === 0) {
      const profile = setProfile({ gender: st.gender, firstName: st.name });
      saveProfile();
      st.name = profile.firstName;
      this._focus = 0;
      this._leaving = true;
      this._menu?.setFocus(0);
      this._menu?.setLeaving(true, 0);
      try {
        this._cb.onDone?.(profile);
      } catch (err) {
        if (this.state.modal === 'profile') {
          this._leaving = false;
          this._menu?.setLeaving(false, 0);
        }
        throw err;
      }
    } else {
      st.step = 1;
      this._profileScreen(st.gender === 'f' ? 1 : 0);
    }
  }

  /** Esc on the profile screen: from the name back to the cards, from the cards back to the caller. */
  _profileBack() {
    const st = this.state.profile;
    if (!st || this._leaving) return;
    if (st.step === 2) this._profileActivate(1);
    else this._cb.onBack?.();
  }

  _profileScreen(focus) {
    const st = this.state.profile;
    this._menu?.open('profile', { step: st.step, gender: st.gender, name: st.name, portraits: this._portraits }, this._muted);
    this._focus = focus;
    this._menu?.setFocus(focus);
    this._profilePreview();
  }

  /** The name field changed (its `input` event). The raw text is kept; it is cleaned when it is used. */
  _profileTyped(value) {
    const st = this.state.profile;
    if (!st || st.step !== 2) return;
    st.name = String(value ?? '');
    this._profilePreview();
  }

  _profilePreview() {
    const st = this.state.profile;
    if (!st || st.step !== 2) return;
    const first = sanitizeName(st.name) || STORY.heroDefaultNames[st.gender];
    this._menu?.setProfilePreview(`${first} ${STORY.heroSurname}`);
  }

  showPause({ onResume, onRestart, onQuit } = {}) {
    this._openModal('pause', { onResume, onRestart, onQuit });
  }

  hidePause() {
    this._closeModal('pause');
  }

  showLevelComplete({ chapter, title, hero, stats = [], nextTitle, onContinue, onReplay, onMenu } = {}) {
    const canContinue = typeof onContinue === 'function';
    // mirrored for the automated playthroughs (what the results screen says)
    this.state.complete = {
      chapter: chapter ?? null,
      title: title ?? null,
      hero: hero ?? null,
      stats: stats.map((s) => ({ label: String(s.label ?? ''), value: String(s.value ?? '') })),
      canContinue,
    };
    const actions = canContinue ? ['onContinue', 'onReplay', 'onMenu'] : MODAL_ACTIONS.complete;
    this._openModal('complete', { onContinue, onReplay, onMenu }, { chapter, title, hero, stats, nextTitle, canContinue }, actions);
  }

  hideLevelComplete() {
    this._closeModal('complete');
    if (this.state.modal !== 'complete') this.state.complete = null;
  }

  showGameOver({ title, reason, onRetry, onMenu } = {}) {
    this._openModal('gameover', { onRetry, onMenu }, { title, reason });
  }

  hideGameOver() {
    this._closeModal('gameover');
  }

  showLoading(text = 'Loading') {
    this.state.loading = text || 'Loading';
    this._cine?.setLoading(this.state.loading);
  }

  hideLoading() {
    this.state.loading = null;
    this._cine?.setLoading(null);
  }

  /** actions: what each button does, in on-screen order (default: MODAL_ACTIONS[kind]). */
  _openModal(kind, callbacks, data, actions = MODAL_ACTIONS[kind]) {
    this.state.modal = kind;
    this._actions = actions || [];
    this._cb = callbacks;
    this._focus = 0;
    this._leaving = false;
    this._menu?.open(kind, data, this._muted);
    this._menu?.setFocus(0);
  }

  _closeModal(kind) {
    if (this.state.modal !== kind) return;
    this.state.modal = null;
    this._actions = [];
    this._cb = {};
    this._leaving = false;
    this._menu?.close();
  }

  _setFocus(index) {
    const count = this._actions?.length || 0;
    if (!count || this._leaving) return;
    this._focus = ((index % count) + count) % count;
    this._menu?.setFocus(this._focus);
  }

  /** Run the action behind a modal button (keyboard or mouse). */
  _activate(index) {
    const kind = this.state.modal;
    const action = this._actions?.[index];
    if (!action || this._leaving) return;
    if (action === SOUND) {
      this._toggleSound();
      return;
    }
    if (action === PROFILE) {
      this._profileActivate(index);
      return;
    }
    let fn = this._cb[action];
    if (action === CHAPTER) {
      // a chapter of the list: only one that exists can be started
      const chapter = this.state.chapters?.[index];
      if (!chapter || !chapter.available) return;
      const pick = this._cb.onPick;
      fn = typeof pick === 'function' ? () => pick(chapter.id) : null;
    }
    if (typeof fn !== 'function') return;
    this._focus = index;
    this._leaving = true;
    this._menu?.setFocus(index);
    this._menu?.setLeaving(true, index);
    try {
      fn();
    } catch (err) {
      // Leave the menu usable if the game's callback failed.
      if (this.state.modal === kind) {
        this._leaving = false;
        this._menu?.setLeaving(false, index);
      }
      throw err;
    }
  }

  _modalInput() {
    const input = this.game?.input;
    const kind = this.state.modal;
    if (!input || !kind) return;
    const confirm = input.wasPressed('confirm');
    const pause = input.wasPressed('pause');
    const prev = input.wasPressed('forward') || input.wasPressed('left');
    const next = input.wasPressed('back') || input.wasPressed('right');
    for (const action of MODAL_CONSUMES) input.consume(action);
    if (this._leaving) return;
    if (confirm) this._activate(this._focus);
    else if (pause && kind === 'pause') this._activate(0);
    else if (pause && kind === 'profile') this._profileBack();
    else if (pause && kind === 'chapters') this._activate(this._actions.length - 1); // Esc: back
    else if (prev !== next) this._setFocus(this._focus + (next ? 1 : -1));
  }

  _isMuted() {
    return !!this.game?.audio?.muted;
  }

  _toggleSound() {
    const audio = this.game?.audio;
    if (!audio?.setMuted) return;
    audio.setMuted(!audio.muted);
    this._syncMuted();
  }

  /** Mirror game.audio.muted (it also changes when Game handles the M key) and confirm changes with a notice. */
  _syncMuted() {
    const muted = this._isMuted();
    if (muted === this._muted) return;
    this._muted = muted;
    this._menu?.setMuted(muted);
    if (!this._cine) return;
    this._cine.showNotice(muted);
    this._cancel(this._noticeTimer);
    this._noticeTimer = this._after(NOTICE_SECONDS, () => this._cine?.hideNotice());
  }

  // ------------------------------------------------------------------------------------------- cinematic layer

  fade(opacity, seconds = 0.5, color = '#000') {
    const target = clamp(Number(opacity) || 0, 0, 1);
    const time = Math.max(0, Number(seconds) || 0);
    this.state.fade = target;
    this._resolveFade();
    this._cine?.fadeTo(target, time, color || '#000');
    if (time <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      this._fadeResolve = resolve;
      this._fadeTimer = this._after(time, () => this._resolveFade());
    });
  }

  _resolveFade() {
    this._cancel(this._fadeTimer);
    this._fadeTimer = 0;
    const resolve = this._fadeResolve;
    this._fadeResolve = null;
    resolve?.();
  }

  /**
   * The eyelids of a first-person shot, over the 3D view: open 1 = wide open (nothing is drawn), 0 = shut (black);
   * between them two soft-edged lids leave an almond of picture. blur = how out of focus the picture is, in px.
   * Called every frame by whoever animates the eyes; setEyes() (or 1, 0) takes the lids away.
   */
  setEyes(open = 1, blur = 0) {
    const o = Math.round(clamp(Number.isFinite(Number(open)) ? Number(open) : 1, 0, 1) * 500) / 500;
    const b = Math.round(Math.max(0, Math.min(24, Number(blur) || 0)) * 4) / 4;
    const s = this.state.eyes;
    if (s.open === o && s.blur === b) return;
    s.open = o;
    s.blur = b;
    this._cine?.setEyes(o, b);
  }

  setLetterbox(on, seconds = 0.6) {
    this.state.letterbox = !!on;
    this._cine?.setLetterbox(!!on, Math.max(0, Number(seconds) || 0));
  }

  showCard({ kicker, title, subtitle, duration = 4, position = 'center' } = {}) {
    this._endCard();
    const total = Math.max(0, Number(duration) || 0);
    const edge = Math.min(0.9, total * 0.3);
    this.state.card = { kicker: kicker ?? null, title: title ?? '', subtitle: subtitle ?? null };
    this._cine?.showCard({ kicker, title, subtitle }, position, edge);
    return new Promise((resolve) => {
      const card = { resolve, timers: [] };
      this._card = card;
      card.timers.push(this._after(total - edge, () => this._cine?.cardOut(edge), true));
      card.timers.push(this._after(total, () => this._endCard(), true));
    });
  }

  /** Remove the current card (if any) and resolve its promise. */
  _endCard() {
    const card = this._card;
    if (!card) return;
    this._card = null;
    for (const id of card.timers) this._cancel(id);
    this.state.card = null;
    this._cine?.hideCard();
    card.resolve();
  }

  showSubtitle(text, { speaker, duration, role, urgent, voice } = {}) {
    if (text === null || text === undefined || text === '') {
      this.clearSubtitle();
      return;
    }
    const line = { text: String(text), speaker: speaker || null };
    const seconds = duration > 0 ? duration : 0;
    // Every line is also spoken: the narrator, the hero in the chosen character's voice, the others. When it is,
    // the text follows the VOICE: up as the line begins to be spoken (it may have to wait its turn behind the line
    // before it), down as it ends, however long that takes.
    let spoken = false;
    if (voice !== false) {
      this._subWaiting++;
      spoken = !!this.game?.audio?.say?.(line.text, {
        speaker: line.speaker,
        role,
        urgent: !!urgent,
        onStart: () => this._subtitleUp(line, 0),
        onEnd: (how) => {
          this._subWaiting = Math.max(0, this._subWaiting - 1);
          // the browser would not speak it after all: show it by the clock, as when there is no voice
          if (how === 'failed') this._subtitleUp(line, seconds || Math.max(1.6, line.text.length * 0.065));
          else if (this._subLine === line) this._subtitleDown(line, how === 'done' ? SUBTITLE_TAIL : 0);
        },
      });
      if (!spoken) this._subWaiting = Math.max(0, this._subWaiting - 1);
    }
    // silent (muted, no speech in this browser, voice: false): on screen at once, for its duration
    if (!spoken) this._subtitleUp(line, seconds);
  }

  /** Put a line on screen; seconds > 0 takes it down again after that long (the silent path). */
  _subtitleUp(line, seconds) {
    this._cancel(this._subTimer);
    this._subTimer = 0;
    this._subLine = line;
    this.state.subtitle = { text: line.text, speaker: line.speaker };
    this._cine?.showSubtitle(line.text, line.speaker);
    if (seconds > 0) this._subTimer = this._after(seconds, () => this._subtitleDown(line, 0), true);
  }

  /** Take a line down after `tail` seconds, unless another has replaced it by then. */
  _subtitleDown(line, tail) {
    if (this._subLine !== line) return;
    this._cancel(this._subTimer);
    this._subTimer = 0;
    const down = () => {
      if (this._subLine !== line) return;
      this._subLine = null;
      this._subTimer = 0;
      this.state.subtitle = null;
      this._cine?.clearSubtitle();
    };
    if (tail > 0) this._subTimer = this._after(tail, down, true);
    else down();
  }

  /** A spoken line is on its way or being spoken (levels wait for this before saying the next thought). */
  get speaking() {
    return this._subWaiting > 0;
  }

  clearSubtitle() {
    this._cancel(this._subTimer);
    this._subTimer = 0;
    this._subLine = null;
    this.state.subtitle = null;
    this._cine?.clearSubtitle();
    // no text without its voice and no voice without its text: whatever was being said stops with it
    if (this._subWaiting > 0) this.game?.audio?.stopSpeech?.();
  }

  showSkipHint(text) {
    this.state.skipHint = text || null;
    this._cine?.setSkip(this.state.skipHint);
  }

  // ------------------------------------------------------------------------------------------- gameplay HUD

  showHUD(on) {
    this.state.hud = !!on;
    this.wrap?.classList.toggle('cw--hud', !!on);
  }

  showControls(on) {
    this.state.controls = !!on;
    this._hud?.showControls(!!on);
  }

  setKeyState(keys = {}) {
    const mirror = this.state.keys;
    for (const action of KEY_ACTIONS) mirror[action] = !!keys[action];
    this._hud?.setKeys(mirror);
  }

  setObjectives(list, { title } = {}) {
    this.state.objectives = Array.isArray(list) ? list.map((o) => ({ ...o })) : [];
    this._hud?.setObjectives(this.state.objectives, title);
  }

  flashObjective(id) {
    this._hud?.flashObjective(id);
  }

  showPrompt(text, { key = 'F' } = {}) {
    this.state.prompt = text || null;
    this._hud?.setPrompt(this.state.prompt, key || 'F');
  }

  setMarker(pos, { label } = {}) {
    this._hud?.setMarker(pos || null, label);
  }

  showMash({ label = '', progress = 0, stage = 0, stages = 3, key = 'F', keys, hint, marks } = {}) {
    const p = clamp(Number(progress) || 0, 0, 1);
    const n = Math.max(1, Math.round(Number(stages) || 1));
    const s = Math.max(0, Math.min(n, Math.round(Number(stage) || 0)));
    const mash = this.state.mash || (this.state.mash = {});
    mash.label = String(label ?? '');
    mash.progress = p;
    mash.stage = s;
    mash.stages = n;
    mash.key = key || 'F';
    // the prompt strip: [{ key, state }] with state 'next' | 'hold' | 'idle' | 'forbidden' (null = the single key)
    mash.keys = Array.isArray(keys) && keys.length ? keys.map((k) => ({ key: String(k.key), state: String(k.state) })) : null;
    mash.hint = hint ? String(hint) : null;
    mash.marks = Array.isArray(marks) ? marks : null;
    this._mash?.show(mash);
    this.wrap?.classList.add('cw--mash');
  }

  hideMash() {
    this.state.mash = null;
    this._mash?.hide();
    this.wrap?.classList.remove('cw--mash');
  }

  pulseMash(strength = 1) {
    if (!this.state.mash) return;
    this._mash?.pulse(Number(strength) || 0);
  }

  setBreath(value) {
    this.state.breath = value === null || value === undefined ? null : clamp(Number(value) || 0, 0, 1);
    this._hud?.setBreath(this.state.breath);
  }

  setHealth(value) {
    this.state.health = value === null || value === undefined ? null : clamp(Number(value) || 0, 0, 1);
    // labelled with the hero's first name, as the player chose it
    this._hud?.setHealth?.(this.state.health, this.state.health === null ? '' : getProfile().firstName);
  }

  setCold(value) {
    this.state.cold = value === null || value === undefined ? null : clamp(Number(value) || 0, 0, 1);
    this._hud?.setCold?.(this.state.cold);
  }

  setCharge(value) {
    this.state.charge = value === null || value === undefined ? null : clamp(Number(value) || 0, 0, 1);
    this._hud?.setCharge?.(this.state.charge);
  }

  /** A second pair of lungs under the breath meter (the boy's, in part 5): value 0..1 | null, and whose they are. */
  setBuddy(value, name = '') {
    this.state.buddy = value === null || value === undefined ? null : clamp(Number(value) || 0, 0, 1);
    this._hud?.setBuddy?.(this.state.buddy, name);
  }

  /** The bilge gauge (part 5): water IN the boat, 0 dry .. 1 awash | null hides; `heavy` marks where it gets sluggish. */
  setBilge(value, heavy = 0.4) {
    this.state.bilge = value === null || value === undefined ? null : clamp(Number(value) || 0, 0, 1);
    this._hud?.setBilge?.(this.state.bilge, clamp(Number(heavy) || 0, 0, 1));
  }

  /** The chain strip (part 5): lines [{ text, fresh }] of consequences as they fire; null hides it. */
  setChain(lines) {
    this.state.chain = lines && lines.length ? lines.map((l) => ({ text: String(l.text), fresh: !!l.fresh })) : null;
    this._hud?.setChain?.(this.state.chain);
  }

  // ---- the hand (aim.js)

  setCursor(pos, { state = 'open', label = '', power = 0 } = {}) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      this.state.cursor = null;
      this._aim?.setCursor(null);
      return;
    }
    const c = this.state.cursor || (this.state.cursor = {});
    c.x = pos.x;
    c.y = pos.y;
    c.state = state;
    c.label = label ? String(label) : '';
    c.power = clamp(Number(power) || 0, 0, 1);
    this._aim?.setCursor(pos, state, c.label, c.power);
  }

  setSpots(list) {
    this.state.spots = Array.isArray(list) ? list.length : 0;
    this._aim?.setSpots(list);
  }

  setRing(pos, k = 1, { label = '', state = '' } = {}) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      this.state.ring = null;
      this._aim?.setRing(null);
      return;
    }
    const r = this.state.ring || (this.state.ring = {});
    r.x = pos.x;
    r.y = pos.y;
    r.k = clamp(Number(k) || 0, 0, 1);
    r.label = label ? String(label) : '';
    r.state = state;
    this._aim?.setRing(pos, r.k, r.label, state);
  }

  setDanger(v) {
    this.state.danger = clamp(Number(v) || 0, 0, 1);
    this._hud?.setDanger(this.state.danger);
  }

  setUnderwater(on) {
    if (this.state.underwater === !!on) return;
    this.state.underwater = !!on;
    this._hud?.setUnderwater(!!on);
  }

  toast(text, { duration = 3, tone = 'info' } = {}) {
    const seconds = Math.max(0, Number(duration) || 0);
    this.state.toast = String(text);
    this._hud?.toast(String(text), seconds, tone);
    this._cancel(this._toastTimer);
    this._toastTimer = this._after(
      seconds,
      () => {
        this.state.toast = null;
      },
      true,
    );
  }
}
