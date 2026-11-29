// The hand on the screen: what the player sees while the mouse is a hand (the hand tasks of Part 3 on).
//
//   cursor   a ring that follows the mouse. Its state says what a press would do:
//              'open'   an open hand, nothing under it        'on'     over something it can take or strike
//              'grip'   holding (the button is down)          'wind'   winding a blow up (with `power` 0..1 round it)
//              'bad'    over something it should not take
//   spots    up to MAX_SPOTS small marks on things in the picture the hand could go to:
//              'near'   within reach        'far'   out of reach        'lit'   the one under the cursor
//   ring     a ring that closes on a point as a moment arrives (k 1 = wide open .. 0 = now), with a key name in it
//
// Like every HUD view it compares against what it last wrote and only touches the DOM on a change.

import { el, setText, show } from './dom.js';

export const MAX_SPOTS = 14;
const CURSOR_STATES = ['open', 'on', 'grip', 'wind', 'bad'];
const SPOT_STATES = ['near', 'far', 'lit'];

export class AimView {
  constructor(layer) {
    this._cursorLabel = el('span', 'cw-aim__label');
    this._power = el('span', 'cw-aim__power');
    this.cursor = el('div', 'cw-aim', this._power, el('span', 'cw-aim__ring'), el('span', 'cw-aim__dot'), this._cursorLabel);
    this._cursor = { on: false, x: NaN, y: NaN, state: '', label: '', power: -1 };

    this.spots = [];
    this._spots = [];
    const spotLayer = el('div', 'cw-spots');
    for (let i = 0; i < MAX_SPOTS; i++) {
      const node = el('span', 'cw-spot');
      this.spots.push(node);
      this._spots.push({ on: false, x: NaN, y: NaN, state: '' });
      spotLayer.append(node);
    }

    this._ringKey = el('span', 'cw-timing__key');
    this._ringHoop = el('span', 'cw-timing__hoop');
    this.ring = el('div', 'cw-timing', el('span', 'cw-timing__core'), this._ringHoop, this._ringKey);
    this._ring = { on: false, x: NaN, y: NaN, k: -1, label: '', state: '' };

    layer.append(spotLayer, this.ring, this.cursor);
  }

  setCursor(pos, state = 'open', label = '', power = 0) {
    const c = this._cursor;
    if (!pos) {
      if (c.on) {
        c.on = false;
        show(this.cursor, false);
      }
      return;
    }
    const x = Math.round(pos.x);
    const y = Math.round(pos.y);
    if (x !== c.x || y !== c.y) {
      c.x = x;
      c.y = y;
      this.cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    const s = CURSOR_STATES.includes(state) ? state : 'open';
    if (s !== c.state) {
      if (c.state) this.cursor.classList.remove(`st-${c.state}`);
      this.cursor.classList.add(`st-${s}`);
      c.state = s;
    }
    const text = label ? String(label) : '';
    if (text !== c.label) {
      c.label = text;
      setText(this._cursorLabel, text);
      this.cursor.classList.toggle('has-label', !!text);
    }
    const p = Math.round(Math.max(0, Math.min(1, Number(power) || 0)) * 100);
    if (p !== c.power) {
      c.power = p;
      this._power.style.setProperty('--k', String(p / 100));
    }
    if (!c.on) {
      c.on = true;
      show(this.cursor, true);
    }
  }

  /** list: [{ x, y, state }] in CSS pixels; anything beyond MAX_SPOTS is dropped. */
  setSpots(list) {
    const n = Array.isArray(list) ? Math.min(list.length, MAX_SPOTS) : 0;
    for (let i = 0; i < MAX_SPOTS; i++) {
      const node = this.spots[i];
      const was = this._spots[i];
      if (i >= n) {
        if (was.on) {
          was.on = false;
          show(node, false);
        }
        continue;
      }
      const item = list[i];
      const x = Math.round(item.x);
      const y = Math.round(item.y);
      if (x !== was.x || y !== was.y) {
        was.x = x;
        was.y = y;
        node.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      const s = SPOT_STATES.includes(item.state) ? item.state : 'near';
      if (s !== was.state) {
        if (was.state) node.classList.remove(`st-${was.state}`);
        node.classList.add(`st-${s}`);
        was.state = s;
      }
      if (!was.on) {
        was.on = true;
        show(node, true);
      }
    }
  }

  /** k: 1 = the hoop is wide .. 0 = it has closed on the core (now). state: '' | 'go' (answered) | 'miss'. */
  setRing(pos, k = 1, label = '', state = '') {
    const r = this._ring;
    if (!pos) {
      if (r.on) {
        r.on = false;
        show(this.ring, false);
      }
      return;
    }
    const x = Math.round(pos.x);
    const y = Math.round(pos.y);
    if (x !== r.x || y !== r.y) {
      r.x = x;
      r.y = y;
      this.ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    const q = Math.round(Math.max(0, Math.min(1, Number(k) || 0)) * 100);
    if (q !== r.k) {
      r.k = q;
      this._ringHoop.style.transform = `scale(${(1 + (q / 100) * 2.2).toFixed(3)})`;
    }
    const text = label ? String(label) : '';
    if (text !== r.label) {
      r.label = text;
      setText(this._ringKey, text);
    }
    const s = state === 'go' || state === 'miss' ? state : '';
    if (s !== r.state) {
      if (r.state) this.ring.classList.remove(`st-${r.state}`);
      if (s) this.ring.classList.add(`st-${s}`);
      r.state = s;
    }
    if (!r.on) {
      r.on = true;
      show(this.ring, true);
    }
  }

  dispose() {
    this.cursor.remove();
    this.ring.remove();
    for (const node of this.spots) node.remove();
  }
}
