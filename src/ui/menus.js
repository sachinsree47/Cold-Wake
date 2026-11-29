// Modal screens: title, chapter list, profile, pause, level complete, game over. MenuView only builds and animates the DOM; which button
// has the focus, what a button does and all keyboard handling live in UI.js (so they also work without a DOM).
// Button order here must match the action order UI.js passes to _openModal().

import { GAME, STORY } from '../config.js';
import { el, art, keycap, keyLegend, controlsList, controlsStrip, lacksFinePointer, setText } from './dom.js';
import { compassRose, sunburst, portrait, ICON_SOUND } from './art.js';

const CLOSE_MS = 320; // matches the cw-screen-out animation in ui.css

/** Thin double rule with a compass rose in the middle (title screen). */
function roseRule(className) {
  return el(
    'div',
    className ? `cw-orn ${className}` : 'cw-orn',
    el('span', 'cw-orn__rule'),
    art(compassRose(), 'cw-orn__rose'),
    el('span', 'cw-orn__rule cw-orn__rule--r'),
  );
}

/** Short rule broken by a diamond. */
function gemRule(className) {
  return el(
    'div',
    className ? `cw-rule ${className}` : 'cw-rule',
    el('span', 'cw-rule__line'),
    el('span', 'cw-gem'),
    el('span', 'cw-rule__line cw-rule__line--r'),
  );
}

export class MenuView {
  /**
   * @param {HTMLElement} layer  the modal layer
   * @param {{ activate(index: number): void, focus(index: number): void, toggleSound(): void }} hooks
   *        pointer and DOM-focus events, reported back to UI.js
   */
  constructor(layer, hooks) {
    this.layer = layer;
    this.hooks = hooks;
    this.screen = null;
    this.buttons = [];
    this.soundToggles = [];
    this._closing = new Map(); // timer -> screen element still fading out
    this._pointer = null; // last pointer position seen over the open screen
  }

  /** Build and show a screen. An already open screen cross-fades away. */
  open(kind, data, muted) {
    this.close();
    this.buttons = [];
    this.soundToggles = [];
    this.field = null; // the text field of the open screen, if it has one (the name step of the profile)
    this._preview = null;
    this._pointer = null;
    const screen = (this.screen = this[`_${kind}`](data || {}));
    // Hover selects a button only once the pointer has really moved: a menu that opens under a resting cursor
    // must not steal the keyboard focus from its primary button.
    screen.addEventListener('pointermove', (e) => {
      const last = this._pointer;
      this._pointer = { x: e.clientX, y: e.clientY };
      if (!last || (last.x === e.clientX && last.y === e.clientY)) return;
      const index = this.buttons.indexOf(e.target.closest?.('.cw-btn'));
      if (index >= 0) this.hooks.focus(index);
    });
    this.setMuted(muted);
    this.layer.append(screen);
    if (this.field) {
      // typing replaces the suggested name at once
      this.field.focus({ preventScroll: true });
      this.field.select();
    }
  }

  close() {
    const screen = this.screen;
    if (!screen) return;
    this.screen = null;
    this.buttons = [];
    this.soundToggles = [];
    this.field = null;
    this._preview = null;
    if (screen.contains(document.activeElement)) document.activeElement.blur();
    screen.classList.add('is-closing');
    const timer = setTimeout(() => {
      this._closing.delete(timer);
      screen.remove();
    }, CLOSE_MS);
    this._closing.set(timer, screen);
  }

  /** Highlight the focused button and move the DOM focus to it. */
  setFocus(index) {
    this.buttons.forEach((button, i) => button.classList.toggle('is-focus', i === index));
    // while the player is typing, the keyboard stays in the text field
    if (this.field && document.activeElement === this.field) return;
    const button = this.buttons[index];
    if (button && document.activeElement !== button) button.focus({ preventScroll: true });
  }

  /** The full name as it will be used, shown under the name field while the player types. */
  setProfilePreview(text) {
    if (this._preview) setText(this._preview, text);
  }

  /** Reflect game.audio.muted in every sound toggle of the open screen. */
  setMuted(muted) {
    for (const toggle of this.soundToggles) {
      toggle.root.classList.toggle('is-muted', !!muted);
      toggle.root.setAttribute('aria-pressed', muted ? 'false' : 'true');
      if (toggle.state) toggle.state.textContent = muted ? 'Off' : 'On';
    }
  }

  /** A one-shot action was chosen: press its button and let the screen drift away while the game reacts. */
  setLeaving(on, index) {
    if (!this.screen) return;
    this.screen.classList.toggle('is-leaving', !!on);
    this.buttons.forEach((button, i) => button.classList.toggle('is-pressed', !!on && i === index));
  }

  dispose() {
    this.close();
    for (const [timer, screen] of this._closing) {
      clearTimeout(timer);
      screen.remove();
    }
    this._closing.clear();
  }

  // ------------------------------------------------------------------------------------------- pieces

  _button(index, label, primary) {
    const button = el('button', primary ? 'cw-btn cw-btn--primary' : 'cw-btn', el('span', 'cw-btn__label', label));
    button.type = 'button';
    button.addEventListener('click', () => this.hooks.activate(index));
    button.addEventListener('focus', () => this.hooks.focus(index));
    this.buttons[index] = button;
    return button;
  }

  // ------------------------------------------------------------------------------------------- screens

  _title({ chapters } = {}) {
    const name = el('h1', 'cw-title__name cw-rise cw-rise--2', el('span', 'cw-title__shadow', GAME.title), el('span', 'cw-title__face', GAME.title));
    name.setAttribute('aria-label', GAME.title);
    for (const copy of name.children) copy.setAttribute('aria-hidden', 'true');

    const begin = this._button(0, 'Begin', true);
    begin.classList.add('cw-btn--hero');

    const sound = el(
      'button',
      'cw-sound',
      keycap('M', 'small'),
      art(ICON_SOUND, 'cw-sound__icon'),
      el('span', 'cw-sound__label', 'Sound'),
      el('span', 'cw-sound__on', 'on'),
      el('span', 'cw-sound__sep', '/'),
      el('span', 'cw-sound__off', 'off'),
    );
    sound.type = 'button';
    sound.setAttribute('aria-label', 'Sound on or off (M)');
    sound.addEventListener('click', () => this.hooks.toggleSound());
    this.soundToggles.push({ root: sound, state: null });

    return el(
      'div',
      'cw-screen cw-title',
      el('div', 'cw-title__vignette'),
      el(
        'header',
        'cw-title__head',
        el('div', 'cw-kicker cw-title__kicker cw-rise cw-rise--1', `${STORY.era}  ·  ${STORY.sea}`),
        name,
        roseRule('cw-rise cw-rise--3'),
        el('div', 'cw-title__tagline cw-rise cw-rise--4', GAME.tagline),
      ),
      el(
        'div',
        'cw-title__action cw-rise cw-rise--5',
        el('div', 'cw-title__buttons', begin, chapters ? this._button(1, 'Chapters') : null),
        el('div', 'cw-title__press', 'Press', keycap('Enter', 'small')),
      ),
      lacksFinePointer() ? el('div', 'cw-title__notice cw-rise cw-rise--5', `${GAME.title} needs a keyboard and mouse`) : null,
      el('footer', 'cw-title__foot cw-rise cw-rise--6', sound, controlsStrip(), el('div', 'cw-title__version', `v${GAME.version}`)),
    );
  }

  /** The film and the chapters: any that exists can be started from here. */
  _chapters({ chapters }) {
    const rows = (chapters || []).map((c, i) => {
      const button = el(
        'button',
        c.available ? 'cw-btn cw-chapter' : 'cw-btn cw-chapter is-unavailable',
        el('span', 'cw-chapter__kicker', c.kicker || ''),
        el('span', 'cw-btn__label cw-chapter__title', c.title),
        c.available ? null : el('span', 'cw-tag cw-chapter__tag', 'In the making'),
      );
      button.type = 'button';
      if (!c.available) button.setAttribute('aria-disabled', 'true');
      button.addEventListener('click', () => this.hooks.activate(i));
      button.addEventListener('focus', () => this.hooks.focus(i));
      this.buttons[i] = button;
      return button;
    });
    return el(
      'div',
      'cw-screen cw-chapters',
      el('div', 'cw-dim cw-dim--deep'),
      el(
        'div',
        'cw-chapters__body',
        el('div', 'cw-kicker cw-kicker--ruled', STORY.shipName),
        el('h2', 'cw-profile__title', 'Chapters'),
        gemRule(),
        el('div', 'cw-chapters__list', ...rows),
        el('div', 'cw-btnrow', this._button(rows.length, 'Back')),
        keyLegend([
          [['↑', '↓'], 'Select'],
          [['Enter'], 'Start'],
          [['Esc'], 'Back'],
        ]),
      ),
    );
  }

  // ---- the player's profile: who they are (step 1), then their first name (step 2)

  _profile({ step, gender, name, portraits }) {
    return step === 2 ? this._profileName(gender, name) : this._profileWho(portraits);
  }

  /** One of the two character cards: a portrait (a render of the 3D avatar when supplied), a label, the default name. */
  _card(index, gender, image) {
    let picture;
    if (image) {
      picture = document.createElement('img');
      picture.className = 'cw-pcard__img';
      picture.alt = '';
      picture.src = image;
    } else {
      picture = art(portrait(gender), 'cw-pcard__art');
    }
    // a cabinet photograph: the figure in an arched frame against a lit backdrop, a brass plate underneath
    const button = el(
      'button',
      `cw-btn cw-pcard cw-pcard--${gender}`,
      el('span', 'cw-pcard__frame', el('span', 'cw-pcard__glow'), picture, el('span', 'cw-pcard__shade')),
      el(
        'span',
        'cw-pcard__plate',
        el('span', 'cw-btn__label cw-pcard__label', gender === 'f' ? 'A woman' : 'A man'),
        el('span', 'cw-pcard__name', `${STORY.heroDefaultNames[gender]} ${STORY.heroSurname}`),
        el('span', 'cw-pcard__note', `Travelling alone  ·  Cabin ${STORY.cabinNumber}`),
      ),
    );
    button.type = 'button';
    button.addEventListener('click', () => this.hooks.activate(index));
    button.addEventListener('focus', () => this.hooks.focus(index));
    this.buttons[index] = button;
    return button;
  }

  _profileWho(portraits) {
    return el(
      'div',
      'cw-screen cw-profile',
      el('div', 'cw-dim cw-dim--deep'),
      el(
        'div',
        'cw-profile__body',
        el('div', 'cw-kicker cw-kicker--ruled', `Passenger list  ·  ${STORY.shipName}`),
        el('h2', 'cw-profile__title', 'Who are you?'),
        gemRule(),
        el('div', 'cw-profile__cards', this._card(0, 'm', portraits?.m), this._card(1, 'f', portraits?.f)),
        keyLegend([
          [['A', 'D'], 'Choose'],
          [['Enter'], 'Confirm'],
          [['Esc'], 'Back'],
        ]),
      ),
    );
  }

  _profileName(gender, name) {
    const field = (this.field = document.createElement('input'));
    field.type = 'text';
    field.className = 'cw-field';
    field.value = name || '';
    field.maxLength = 32; // generous: the name is cleaned and cut to length when it is used
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.setAttribute('autocapitalize', 'words');
    field.setAttribute('aria-label', 'Your first name');
    field.addEventListener('input', () => this.hooks.nameInput?.(field.value));
    // The game's Input ignores keys typed into a field, so the field handles its own Enter and Esc.
    field.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.hooks.activate(0);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.hooks.activate(1);
      }
    });
    this._preview = el('div', 'cw-profile__preview');
    return el(
      'div',
      'cw-screen cw-profile',
      el('div', 'cw-dim cw-dim--deep'),
      el(
        'div',
        'cw-profile__body',
        el('div', 'cw-kicker cw-kicker--ruled', gender === 'f' ? 'A woman, travelling alone' : 'A man, travelling alone'),
        el('h2', 'cw-profile__title', 'Your first name'),
        gemRule(),
        el('div', 'cw-profile__name', field, el('span', 'cw-profile__surname', STORY.heroSurname)),
        el('div', 'cw-profile__hint', 'Cabin C-47 is booked in the name of'),
        this._preview,
        el('div', 'cw-btnrow', this._button(0, 'Begin', true), this._button(1, 'Back')),
        keyLegend([
          [['Enter'], 'Begin'],
          [['Esc'], 'Back'],
        ]),
      ),
    );
  }

  _pause() {
    const resume = this._button(0, 'Resume', true);
    const restart = this._button(1, 'Restart chapter');
    const quit = this._button(2, 'Quit to title');
    const sound = this._button(3, 'Sound');
    const state = el('span', 'cw-btn__state');
    sound.classList.add('cw-btn--toggle');
    sound.append(art(ICON_SOUND, 'cw-btn__icon'), state);
    this.soundToggles.push({ root: sound, state });

    return el(
      'div',
      'cw-screen cw-pause',
      el('div', 'cw-dim'),
      el(
        'div',
        'cw-panel cw-menu',
        el(
          'div',
          'cw-menu__main',
          art(compassRose(), 'cw-menu__crest'),
          el('h2', 'cw-menu__title', 'Paused'),
          gemRule(),
          el('div', 'cw-menu__buttons', resume, restart, quit, sound),
        ),
        el(
          'div',
          'cw-menu__side',
          el('div', 'cw-panel__title', 'Controls'),
          controlsList().list,
          keyLegend([
            [['Esc'], 'Resume'],
            [['↑', '↓'], 'Select'],
            [['Enter'], 'Confirm'],
          ]),
        ),
      ),
    );
  }

  _complete({ chapter, title, hero, stats, nextTitle, canContinue }) {
    const rows = el('dl', 'cw-stats');
    (stats || []).forEach((stat, i) => {
      const row = el(
        'div',
        'cw-stat',
        el('dt', 'cw-stat__label', String(stat.label ?? '')),
        el('span', 'cw-stat__lead'),
        el('dd', 'cw-stat__value', String(stat.value ?? '')),
      );
      row.style.setProperty('--i', String(i));
      rows.append(row);
    });

    return el(
      'div',
      'cw-screen cw-complete',
      el('div', 'cw-dim cw-dim--deep'),
      el(
        'div',
        'cw-complete__body',
        art(sunburst(), 'cw-complete__fan'),
        chapter ? el('div', 'cw-kicker cw-kicker--ruled cw-rise cw-rise--1', chapter) : null,
        el('h2', 'cw-complete__title cw-rise cw-rise--2', title || GAME.levelName),
        el('div', 'cw-ribbon cw-rise cw-rise--3', el('span', 'cw-gem'), el('span', 'cw-ribbon__text', 'Complete'), el('span', 'cw-gem')),
        hero ? el('div', 'cw-complete__hero cw-rise cw-rise--3', String(hero)) : null,
        rows.childElementCount ? rows : null,
        nextTitle
          ? el(
              'div',
              'cw-next cw-rise cw-rise--5',
              el('span', 'cw-next__label', 'Next'),
              el('span', 'cw-next__title', nextTitle),
              canContinue ? null : el('span', 'cw-tag', 'In the making'),
            )
          : null,
        canContinue
          ? el('div', 'cw-btnrow cw-rise cw-rise--6', this._button(0, 'Continue', true), this._button(1, 'Play again'), this._button(2, 'Title screen'))
          : el('div', 'cw-btnrow cw-rise cw-rise--6', this._button(0, 'Play again', true), this._button(1, 'Title screen')),
      ),
    );
  }

  _gameover({ title, reason }) {
    return el(
      'div',
      'cw-screen cw-over',
      el('div', 'cw-dim cw-dim--over'),
      el(
        'div',
        'cw-over__body',
        art(compassRose(), 'cw-over__crest'),
        el('h2', 'cw-over__title', title || 'Lost at sea'),
        gemRule('cw-rule--cold'),
        reason ? el('p', 'cw-over__reason', reason) : null,
        el('div', 'cw-btnrow', this._button(0, 'Try again', true), this._button(1, 'Title screen')),
      ),
    );
  }
}
