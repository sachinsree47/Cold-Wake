// Cinematic layer views: full-screen fade, letterbox bars, title cards, subtitles and the skip hint - plus the
// loading indicator and the small "sound on / off" notice. All timing lives in UI.js; this file only owns the DOM.

import { el, art, keycap, setKeycap, setText, show } from './dom.js';
import { compassRose, ICON_SOUND } from './art.js';

/**
 * Split a hint such as 'ENTER  Skip' into its key and its label. The key is whatever precedes a double space,
 * " - " or ": "; a hint without such a separator has no key cap.
 */
export function splitHint(text) {
  const match = /^\s*(\S{1,12})(?:\s{2,}|\s[-–—]\s|:\s)\s*(.+)$/.exec(String(text));
  return match ? { key: match[1], label: match[2].trim() } : { key: null, label: String(text).trim() };
}

export class CinemaView {
  /**
   * @param {HTMLElement} wrap   the .cw element (carries the cw--sub / cw--loading layout switches)
   * @param {{ fade: HTMLElement, letterbox: HTMLElement, cine: HTMLElement, loading: HTMLElement }} layers
   */
  constructor(wrap, layers) {
    this.wrap = wrap;

    this.fade = layers.fade;
    this._fadeColor = null;

    this.letterbox = layers.letterbox;
    this.letterbox.append(el('div', 'cw-bar cw-bar--top'), el('div', 'cw-bar cw-bar--bottom'));

    // first-person eyelids: a layer that blurs the 3D view behind it, and the two lids over that
    this.eyes = layers.eyes || null;
    this._eyeBlur = el('div', 'cw-eyes__blur');
    this._eyeLids = el('div', 'cw-eyes__lids');
    this._eyesOn = false;
    this.eyes?.append(this._eyeBlur, this._eyeLids);

    this.card = el('div', 'cw-card');
    this._cardInner = null;

    // Two stacked lines so that one subtitle can cross-fade into the next.
    this._subLines = [0, 1].map(() => {
      const speaker = el('div', 'cw-sub__speaker');
      const text = el('div', 'cw-sub__text');
      return { root: el('div', 'cw-sub__line', speaker, text), speaker, text };
    });
    this._subIndex = 0;
    const sub = el('div', 'cw-sub', this._subLines[0].root, this._subLines[1].root);

    this._skipKey = keycap('Enter', 'small');
    this._skipLabel = el('span', 'cw-skip__label');
    this.skip = el('div', 'cw-skip cw-fx', this._skipKey, this._skipLabel);

    this._noticeLabel = el('span', 'cw-notice__label');
    this.noticeEl = el('div', 'cw-notice cw-fx', art(ICON_SOUND, 'cw-notice__icon'), this._noticeLabel);

    layers.cine.append(this.card, sub, this.skip, this.noticeEl);

    this._loadingText = el('span', 'cw-loading__text');
    this.loading = el(
      'div',
      'cw-loading cw-fx',
      art(compassRose(), 'cw-loading__rose'),
      this._loadingText,
      el('span', 'cw-loading__dots', el('i'), el('i'), el('i')),
    );
    layers.loading.append(this.loading);
  }

  // ---- fade: a CSS opacity transition from wherever the overlay is now (UI.js resolves the promise).
  fadeTo(opacity, seconds, color) {
    const style = this.fade.style;
    if (color !== this._fadeColor) {
      this._fadeColor = color;
      style.backgroundColor = color;
    }
    style.transition = seconds > 0 ? `opacity ${seconds}s linear` : 'none';
    style.opacity = String(opacity);
    // An instant change must be committed now, or a fade started in the same frame would start from the old value.
    if (seconds <= 0) void getComputedStyle(this.fade).opacity;
  }

  // ---- first-person eyelids: open 0 (shut) .. 1 (wide open: the layer is switched off), blur in px
  setEyes(open, blur) {
    if (!this.eyes) return;
    const on = open < 0.999 || blur > 0.01;
    if (on !== this._eyesOn) {
      this._eyesOn = on;
      this.eyes.classList.toggle('is-on', on);
    }
    if (!on) return;
    // The lids are the dark outside of an ellipse as wide as the view whose height follows the eye: an almond of
    // picture with soft edges that closes to a line. Fully open, the ellipse is larger than the view.
    const lids = this._eyeLids.style;
    if (open <= 0.004) lids.background = '#000';
    else {
      const h = (open * 165).toFixed(2);
      lids.background = `radial-gradient(ellipse 112% ${h}% at 50% 50%, rgba(0,0,0,0) 0, rgba(0,0,0,0) 54%, rgba(0,0,0,0.86) 76%, #000 92%)`;
    }
    const f = blur > 0.01 ? `blur(${blur}px)` : 'none';
    this._eyeBlur.style.webkitBackdropFilter = f;
    this._eyeBlur.style.backdropFilter = f;
  }

  // ---- letterbox
  setLetterbox(on, seconds) {
    this.letterbox.style.setProperty('--cw-bar-time', `${Math.max(0, seconds)}s`);
    show(this.letterbox, on);
  }

  // ---- title card
  showCard({ kicker, title, subtitle }, position, fadeIn) {
    const lower = position === 'lower';
    // A fresh element every time, so the entrance animation always restarts.
    const inner = el(
      'div',
      'cw-card__inner',
      kicker ? el('div', lower ? 'cw-kicker' : 'cw-kicker cw-kicker--ruled', String(kicker)) : null,
      el('div', 'cw-card__title', String(title ?? '')),
      subtitle ? el('div', 'cw-card__sub', String(subtitle)) : null,
    );
    inner.style.setProperty('--cw-card-in', `${fadeIn}s`);
    this.card.className = `cw-card cw-card--${lower ? 'lower' : 'center'} is-on`;
    this.card.replaceChildren(inner);
    this._cardInner = inner;
  }

  cardOut(fadeOut) {
    if (!this._cardInner) return;
    this._cardInner.style.setProperty('--cw-card-out', `${fadeOut}s`);
    this._cardInner.classList.add('is-out');
  }

  hideCard() {
    this._cardInner = null;
    this.card.classList.remove('is-on');
    this.card.replaceChildren();
  }

  // ---- subtitles
  showSubtitle(text, speaker) {
    const previous = this._subLines[this._subIndex];
    this._subIndex ^= 1;
    const line = this._subLines[this._subIndex];
    line.speaker.textContent = speaker || '';
    line.speaker.hidden = !speaker;
    line.text.textContent = text;
    line.root.classList.toggle('is-narration', !speaker);
    show(previous.root, false);
    show(line.root, true);
    this.wrap.classList.add('cw--sub');
  }

  clearSubtitle() {
    for (const line of this._subLines) show(line.root, false);
    this.wrap.classList.remove('cw--sub');
  }

  // ---- skip hint
  setSkip(text) {
    if (!text) {
      show(this.skip, false);
      return;
    }
    const { key, label } = splitHint(text);
    this._skipKey.hidden = !key;
    if (key) setKeycap(this._skipKey, key);
    setText(this._skipLabel, label);
    show(this.skip, true);
  }

  // ---- loading indicator
  setLoading(text) {
    if (text) setText(this._loadingText, text);
    this.wrap.classList.toggle('cw--loading', !!text);
    show(this.loading, !!text);
  }

  // ---- "sound on / off" notice
  showNotice(muted) {
    this.noticeEl.classList.toggle('is-muted', muted);
    setText(this._noticeLabel, muted ? 'Sound off' : 'Sound on');
    show(this.noticeEl, true);
  }

  hideNotice() {
    show(this.noticeEl, false);
  }
}
