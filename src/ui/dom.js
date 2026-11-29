// DOM helpers shared by the interface views (menus.js, cinema.js, hud.js, MashMeter.js).
// Nothing runs at import time, so the module is safe to import under Node; the functions themselves need a
// document and are only called once the UI has a root element.

import { CONTROLS_HELP } from '../config.js';
import { DEBUG } from '../core/debug.js';

/** True on a device with no mouse or trackpad (a phone, a tablet): the game starts there but cannot be played. */
export function lacksFinePointer() {
  if (DEBUG.touch) return true;
  return typeof matchMedia === 'function' && !matchMedia('(any-pointer: fine)').matches;
}

/** Create an element. Children may be nodes or strings; strings become text nodes and are never parsed as HTML. */
export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

/** Wrap trusted SVG markup from art.js in a span. */
export function art(markup, className) {
  const node = el('span', className ? `cw-art ${className}` : 'cw-art');
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = markup;
  return node;
}

/** Set text only when it differs (several HUD setters are called every frame). */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** Fade an element in or out: every show / hide in the interface is the `is-on` class plus a CSS transition. */
export function show(node, on) {
  node.classList.toggle('is-on', !!on);
}

// ------------------------------------------------------------------------------------------- key caps

const KEY_NAMES = {
  ' ': 'Space',
  SPACE: 'Space',
  SPACEBAR: 'Space',
  SHIFT: 'Shift',
  ENTER: 'Enter',
  RETURN: 'Enter',
  ESC: 'Esc',
  ESCAPE: 'Esc',
};

/** Text printed on a key cap: single letters upper-cased, well-known names normalised, anything else as given. */
export function keyLabel(key) {
  const raw = String(key ?? '');
  const name = raw.trim();
  return KEY_NAMES[raw.toUpperCase()] || KEY_NAMES[name.toUpperCase()] || (name.length === 1 ? name.toUpperCase() : name);
}

/** A key-cap glyph. `modifier` adds a size variant class (cw-key--<modifier>). */
export function keycap(key, modifier) {
  const label = keyLabel(key);
  let className = 'cw-key';
  if (label.length > 1) className += ' cw-key--wide';
  if (modifier) className += ` cw-key--${modifier}`;
  return el('span', className, el('span', 'cw-key__top', label));
}

/** Re-label an existing key cap. */
export function setKeycap(cap, key) {
  const label = keyLabel(key);
  cap.classList.toggle('cw-key--wide', label.length > 1);
  setText(cap.firstChild, label);
}

/** A row of "key + what it does" pairs, e.g. the footer of the pause menu. pairs: [[keys[], text], ...] */
export function keyLegend(pairs, className = 'cw-legend') {
  const row = el('div', className);
  for (const [keys, text] of pairs) {
    const item = el('span', 'cw-legend__item');
    for (const key of keys) item.append(keycap(key, 'small'));
    item.append(el('span', 'cw-legend__text', text));
    row.append(item);
  }
  return row;
}

// ------------------------------------------------------------------------------------------- controls help

// Which input action lights which key cap (see UI.setKeyState).
const KEY_ACTION = { W: 'forward', A: 'left', S: 'back', D: 'right', SHIFT: 'run', SPACE: 'jump', F: 'interact' };
const ENTRY_ACTION = { run: 'run', jump: 'jump', interact: 'interact' };

/**
 * The controls list: one row per CONTROLS_HELP entry with its exact text. Four-key entries (W A S D) are laid out
 * as a keyboard cross. Returns the element plus, per input action, the caps that light while that action is held.
 */
export function controlsList() {
  const caps = {};
  const list = el('div', 'cw-ctl-list');
  for (const entry of CONTROLS_HELP) {
    const cluster = el('span', entry.keys.length === 4 ? 'cw-keys cw-keys--cross' : 'cw-keys');
    for (const key of entry.keys) {
      const cap = keycap(key);
      const action = KEY_ACTION[String(key).toUpperCase()] || ENTRY_ACTION[entry.id];
      if (action) (caps[action] ||= []).push(cap);
      cluster.append(cap);
    }
    const text = el('div', 'cw-ctl__text', el('span', 'cw-ctl__what', entry.text));
    if (entry.altKeys) text.append(el('span', 'cw-ctl__alt', 'or', el('span', 'cw-keyname', entry.altKeys)));
    list.append(el('div', 'cw-ctl', el('div', 'cw-ctl__keys', cluster), text));
  }
  return { list, caps };
}

const SHORT_TEXT = { move: 'Move', run: 'Sprint / Brace', jump: 'Jump', interact: 'Hands', hand: 'Look / Hand' };

/** One-line reminder of the controls for the title screen (short verbs instead of the full sentences). */
export function controlsStrip() {
  const strip = el('div', 'cw-strip');
  for (const entry of CONTROLS_HELP) {
    const keys = el('span', 'cw-keys');
    for (const key of entry.keys) keys.append(keycap(key, 'small'));
    const item = el('span', 'cw-strip__item', keys);
    if (entry.altKeys) item.append(el('span', 'cw-strip__or', '/'), el('span', 'cw-keyname', entry.altKeys));
    item.append(el('span', 'cw-strip__text', SHORT_TEXT[entry.id] || entry.text));
    strip.append(item);
  }
  return strip;
}
