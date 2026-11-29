// Gameplay HUD views: controls panel, objectives, interaction prompt, world marker (with its edge-of-screen arrow),
// health bar, breath and cold meters, toasts, plus the full-screen danger vignette and underwater wash. Every setter compares against the last value it wrote and only
// touches the DOM on a change, because the level calls most of them every frame.

import { el, art, keycap, setKeycap, setText, show, controlsList } from './dom.js';
import { ICON_TICK, ICON_LUNGS, ICON_HEART, ICON_COLD, ICON_BATTERY, ICON_HULL, ICON_INFO, ICON_WARN, ICON_GOOD } from './art.js';

const TOAST_ICONS = { info: ICON_INFO, warn: ICON_WARN, good: ICON_GOOD };
const TOAST_OUT_MS = 450; // matches the cw-toast-out animation in ui.css
const MAX_TOASTS = 3;
const MARKER_MARGIN = 28; // px kept between a clamped marker and the screen edge
const BREATH_LOW = 0.3;
const HEALTH_LOW = 0.3;
const COLD_LOW = 0.3;
const CHARGE_LOW = 0.25;
const HURT_STEP = 0.004; // a drop in health larger than this (of the whole bar) flashes it

export class HudView {
  /**
   * @param {HTMLElement} hudLayer  receives the widgets
   * @param {HTMLElement} fxLayer   receives the full-screen tint layers (drawn below the widgets)
   * @param {() => { width: number, height: number }} viewport  CSS-pixel size of the screen
   */
  constructor(hudLayer, fxLayer, viewport) {
    this.layer = hudLayer;
    this.fxLayer = fxLayer;
    this.viewport = viewport;

    // ---- controls panel
    const { list, caps } = controlsList();
    this.controls = el('section', 'cw-panel cw-controls', el('div', 'cw-panel__title', 'Controls'), list);
    this._caps = caps;
    this._keys = {};

    // ---- objectives
    this._objTitle = el('div', 'cw-panel__title');
    this._objList = el('ol', 'cw-obj__list');
    this.objectives = el('section', 'cw-panel cw-obj', this._objTitle, this._objList);
    this._objItems = new Map(); // id -> { root, text, hint }
    this._objSig = '';

    // ---- prompt
    this._promptKey = keycap('F');
    this._promptText = el('span', 'cw-prompt__text');
    this.prompt = el('div', 'cw-prompt', this._promptKey, this._promptText);
    this._promptSig = null;

    // ---- marker: a gem over the target, or an arrow at the edge of the screen pointing toward it
    this._markerLabel = el('span', 'cw-marker__label');
    this._markerArrow = el('span', 'cw-marker__arrow');
    this.marker = el('div', 'cw-marker', el('span', 'cw-marker__label-wrap', this._markerLabel), el('span', 'cw-marker__gem'), this._markerArrow);
    this._markerOn = false;
    this._markerX = NaN;
    this._markerY = NaN;
    this._markerEdge = false;
    this._markerAngle = NaN;

    // ---- health: bottom-left, labelled with the hero's first name
    this._healthName = el('span', 'cw-health__name');
    this._healthFill = el('span', 'cw-health__fill');
    this.health = el(
      'div',
      'cw-health',
      art(ICON_HEART, 'cw-health__icon'),
      el('div', 'cw-health__main', this._healthName, el('span', 'cw-health__bar', this._healthFill, el('span', 'cw-health__ticks'))),
    );
    this._health = null;

    // ---- cold: the same shape as the breath meter, under it
    this._coldFill = el('span', 'cw-breath__fill');
    this.cold = el(
      'div',
      'cw-breath cw-cold',
      art(ICON_COLD, 'cw-breath__icon'),
      el('span', 'cw-breath__bar', this._coldFill, el('span', 'cw-breath__ticks')),
    );
    this._cold = null;

    // ---- charge: the wireless set's batteries (part 6), in the breath meter's place and shape
    this._chargeFill = el('span', 'cw-breath__fill');
    this.charge = el(
      'div',
      'cw-breath cw-charge',
      art(ICON_BATTERY, 'cw-breath__icon'),
      el('span', 'cw-breath__bar', this._chargeFill, el('span', 'cw-breath__ticks')),
    );
    this._charge = null;

    // ---- a second pair of lungs (the boy's, under water in part 5): the breath meter's shape, one row below it, named
    this._buddyFill = el('span', 'cw-breath__fill');
    this._buddyName = el('span', 'cw-breath__name');
    this.buddy = el(
      'div',
      'cw-breath cw-buddy',
      art(ICON_LUNGS, 'cw-breath__icon'),
      this._buddyName,
      el('span', 'cw-breath__bar', this._buddyFill, el('span', 'cw-breath__ticks')),
    );
    this._buddy = null;

    // ---- the bilge gauge (part 5, the wardrobe boat): how much water is IN the boat. The hull in the icon fills from
    // its floor; the bar fills with water from the left, with a mark where the boat gets too heavy to paddle.
    this._bilgeFill = el('span', 'cw-breath__fill');
    this._bilgeMark = el('span', 'cw-bilge__mark');
    this._bilgeIcon = art(ICON_HULL, 'cw-breath__icon cw-bilge__icon');
    this.bilge = el(
      'div',
      'cw-breath cw-bilge',
      this._bilgeIcon,
      el('span', 'cw-breath__name', 'Water in the boat'),
      el('span', 'cw-breath__bar', this._bilgeFill, el('span', 'cw-breath__ticks'), this._bilgeMark),
    );
    this._bilge = null;

    // ---- the chain strip (part 5, the Domino Protocol): each consequence written as it fires, one line a chain
    this.chain = el('div', 'cw-chain');
    this._chainSig = '';

    // ---- breath
    this._breathFill = el('span', 'cw-breath__fill');
    this.breath = el(
      'div',
      'cw-breath',
      art(ICON_LUNGS, 'cw-breath__icon'),
      el('span', 'cw-breath__bar', this._breathFill, el('span', 'cw-breath__ticks')),
    );
    this._breath = null;

    // ---- toasts
    this.toasts = el('div', 'cw-toasts');
    this._toastList = []; // { node, timer, left, due, holding } oldest first
    this._paused = false;

    hudLayer.append(this.controls, this.objectives, this.health, this.breath, this.buddy, this.bilge, this.chain, this.cold, this.charge, this.toasts, this.marker, this.prompt);

    // ---- full-screen tints
    this.water = el('div', 'cw-water', el('div', 'cw-water__light'), el('div', 'cw-water__light cw-water__light--b'), el('div', 'cw-water__deep'));
    this.danger = el('div', 'cw-danger');
    fxLayer.append(this.water, this.danger);
    this._danger = 0;
    this._dangerPhase = 0;
    this._dangerOpacity = -1;
  }

  /** Per-frame animation: the danger vignette beats faster as the value rises. */
  update(dt) {
    if (this._danger <= 0) {
      if (this._dangerOpacity !== 0) {
        this._dangerOpacity = 0;
        this.danger.style.opacity = '0';
      }
      return;
    }
    const v = this._danger;
    this._dangerPhase = (this._dangerPhase + dt * Math.PI * 2 * (0.55 + v * 1.6)) % (Math.PI * 2);
    // A heartbeat rather than a sine: a sharp swell, then a slow ebb.
    const beat = Math.pow(0.5 + 0.5 * Math.sin(this._dangerPhase), 3);
    const opacity = Math.round(Math.min(1, v * (0.62 + 0.38 * beat) + v * v * 0.1) * 100) / 100;
    if (opacity !== this._dangerOpacity) {
      this._dangerOpacity = opacity;
      this.danger.style.opacity = String(opacity);
    }
  }

  // ------------------------------------------------------------------------------------------- controls

  showControls(on) {
    show(this.controls, on);
  }

  setKeys(keys) {
    for (const action in this._caps) {
      const down = !!(keys && keys[action]);
      if (this._keys[action] === down) continue;
      this._keys[action] = down;
      for (const cap of this._caps[action]) cap.classList.toggle('is-down', down);
    }
  }

  // ------------------------------------------------------------------------------------------- objectives

  setObjectives(list, title) {
    const items = list || [];
    const sig = `${title || ''}\u0001${items.map((o) => `${o.id}|${o.text}|${!!o.done}|${!!o.active}|${o.hint || ''}`).join('\u0002')}`;
    if (sig === this._objSig) return;
    this._objSig = sig;
    setText(this._objTitle, title || 'Objectives');
    this._objTitle.hidden = false;

    const keep = new Set();
    items.forEach((o, i) => {
      const id = String(o.id ?? i);
      keep.add(id);
      let item = this._objItems.get(id);
      if (!item) {
        const text = el('span', 'cw-obj__text');
        const hint = el('span', 'cw-obj__hint');
        const root = el('li', 'cw-obj__item', el('span', 'cw-obj__box', art(ICON_TICK, 'cw-obj__tick')), el('span', 'cw-obj__body', text, hint));
        item = { root, text, hint };
        this._objItems.set(id, item);
      }
      setText(item.text, String(o.text ?? ''));
      setText(item.hint, o.hint ? String(o.hint) : '');
      item.hint.hidden = !o.hint || !!o.done;
      item.root.classList.toggle('is-done', !!o.done);
      item.root.classList.toggle('is-active', !o.done && !!o.active);
      if (this._objList.children[i] !== item.root) this._objList.insertBefore(item.root, this._objList.children[i] || null);
    });
    for (const [id, item] of this._objItems) {
      if (keep.has(id)) continue;
      item.root.remove();
      this._objItems.delete(id);
    }
    show(this.objectives, items.length > 0);
  }

  /** Restart the tick-and-glow animation on one objective. */
  flashObjective(id) {
    const item = this._objItems.get(String(id));
    if (!item) return;
    item.root.classList.remove('is-flash');
    void item.root.offsetWidth; // restart the CSS animation
    item.root.classList.add('is-flash');
  }

  // ------------------------------------------------------------------------------------------- prompt

  setPrompt(text, key) {
    const sig = text ? `${key}\u0001${text}` : null;
    if (sig === this._promptSig) return;
    this._promptSig = sig;
    if (text) {
      setKeycap(this._promptKey, key);
      setText(this._promptText, text);
    }
    show(this.prompt, !!text);
  }

  // ------------------------------------------------------------------------------------------- marker

  setMarker(pos, label) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      if (this._markerOn) {
        this._markerOn = false;
        show(this.marker, false);
      }
      return;
    }
    const { width, height } = this.viewport();
    // the bottom strip belongs to the health bar and the task meter: a clamped marker stays above it
    const bottom = Math.max(MARKER_MARGIN * 3, height * 0.14);
    const x = Math.round(Math.min(width - MARKER_MARGIN, Math.max(MARKER_MARGIN, pos.x)));
    const y = Math.round(Math.min(height - bottom, Math.max(MARKER_MARGIN * 2, pos.y)));
    if (x !== this._markerX || y !== this._markerY) {
      this._markerX = x;
      this._markerY = y;
      this.marker.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    const edge = x !== Math.round(pos.x) || y !== Math.round(pos.y);
    if (edge !== this._markerEdge) {
      this._markerEdge = edge;
      this.marker.classList.toggle('is-edge', edge);
    }
    if (edge) {
      // the target is off screen: an arrow at the edge points from the middle of the screen toward it
      const angle = Math.round((Math.atan2(pos.y - height / 2, pos.x - width / 2) * 180) / Math.PI / 2) * 2;
      if (angle !== this._markerAngle) {
        this._markerAngle = angle;
        this._markerArrow.style.transform = `rotate(${angle}deg) translate3d(0.75em, 0, 0)`;
      }
    }
    setText(this._markerLabel, label ? String(label) : '');
    this.marker.classList.toggle('has-label', !!label);
    if (!this._markerOn) {
      this._markerOn = true;
      show(this.marker, true);
    }
  }

  // ------------------------------------------------------------------------------------------- breath

  setBreath(value) {
    const v = value === null ? null : Math.round(value * 400) / 400;
    if (v === this._breath) return;
    const wasOn = this._breath !== null;
    this._breath = v;
    if (v === null) {
      show(this.breath, false);
      return;
    }
    this._breathFill.style.transform = `scaleX(${v})`;
    this.breath.classList.toggle('is-low', v < BREATH_LOW);
    if (!wasOn) show(this.breath, true);
  }

  // ------------------------------------------------------------------------------------------- health, cold

  /** value 0..1, or null to hide. `name` is the hero's first name (player text: set as text, never as markup). */
  setHealth(value, name) {
    const v = value === null ? null : Math.round(value * 400) / 400;
    if (name !== undefined && v !== null) setText(this._healthName, String(name));
    if (v === this._health) return;
    const before = this._health;
    this._health = v;
    if (v === null) {
      show(this.health, false);
      return;
    }
    this._healthFill.style.transform = `scaleX(${v})`;
    this.health.classList.toggle('is-low', v < HEALTH_LOW);
    if (before === null) show(this.health, true);
    else if (v < before - HURT_STEP) {
      // taking damage flashes the bar
      this.health.classList.remove('is-hurt');
      void this.health.offsetWidth; // restart the CSS animation
      this.health.classList.add('is-hurt');
    }
  }

  /** The second pair of lungs: value 0..1 | null (hidden), and whose they are. */
  setBuddy(value, name = '') {
    const v = value === null ? null : Math.round(value * 400) / 400;
    if (v === this._buddy) return;
    const wasOn = this._buddy !== null;
    this._buddy = v;
    if (v === null) {
      show(this.buddy, false);
      return;
    }
    setText(this._buddyName, String(name || ''));
    this._buddyFill.style.transform = `scaleX(${v})`;
    this.buddy.classList.toggle('is-low', v < BREATH_LOW);
    if (!wasOn) show(this.buddy, true);
  }

  /** The chain strip: [{ text, fresh }] (one line per chain; `fresh` lines flash), or null / [] to hide. */
  setChain(lines) {
    const list = lines || [];
    const sig = list.map((l) => `${l.text}|${l.fresh ? 1 : 0}`).join('\u0001');
    if (sig === this._chainSig) return;
    this._chainSig = sig;
    this.chain.replaceChildren(...list.map((l) => el('div', l.fresh ? 'cw-chain__line is-fresh' : 'cw-chain__line', String(l.text))));
    show(this.chain, list.length > 0);
  }

  /** The water in the boat: value 0 dry .. 1 awash | null (hidden); `heavy` 0..1 where it gets too heavy to paddle. */
  setBilge(value, heavy = 0.4) {
    const v = value === null ? null : Math.round(value * 400) / 400;
    if (v === this._bilge) return;
    const wasOn = this._bilge !== null;
    this._bilge = v;
    if (v === null) {
      show(this.bilge, false);
      return;
    }
    this._bilgeFill.style.transform = `scaleX(${v})`;
    this._bilgeMark.style.left = `${Math.round(heavy * 1000) / 10}%`;
    const level = this._bilgeIcon.querySelector?.('.cw-bilge__level');
    if (level) level.style.transform = `scaleY(${v})`;
    this.bilge.classList.toggle('is-low', v >= heavy);
    if (!wasOn) show(this.bilge, true);
  }

  setCold(value) {
    const v = value === null ? null : Math.round(value * 400) / 400;
    if (v === this._cold) return;
    const wasOn = this._cold !== null;
    this._cold = v;
    if (v === null) {
      show(this.cold, false);
      return;
    }
    this._coldFill.style.transform = `scaleX(${v})`;
    this.cold.classList.toggle('is-low', v < COLD_LOW);
    if (!wasOn) show(this.cold, true);
  }

  setCharge(value) {
    const v = value === null ? null : Math.round(value * 400) / 400;
    if (v === this._charge) return;
    const wasOn = this._charge !== null;
    this._charge = v;
    if (v === null) {
      show(this.charge, false);
      return;
    }
    this._chargeFill.style.transform = `scaleX(${v})`;
    this.charge.classList.toggle('is-low', v < CHARGE_LOW);
    if (!wasOn) show(this.charge, true);
  }

  // ------------------------------------------------------------------------------------------- tints

  setDanger(v) {
    this._danger = v;
  }

  setUnderwater(on) {
    show(this.water, on);
  }

  // ------------------------------------------------------------------------------------------- toasts

  /** Add a toast that slides away by itself after `seconds`; the oldest is dropped when too many stack up. */
  toast(text, seconds, tone) {
    const kind = TOAST_ICONS[tone] ? tone : 'info';
    const node = el('div', `cw-toast cw-toast--${kind}`, art(TOAST_ICONS[kind], 'cw-toast__icon'), el('span', 'cw-toast__text', String(text)));
    this.toasts.append(node);
    const entry = { node, timer: 0, left: Math.max(0.2, seconds) * 1000, due: 0, holding: true };
    this._toastList.push(entry);
    while (this._toastList.length > MAX_TOASTS) this._dropToast(this._toastList[0]);
    if (!this._paused) this._armToast(entry);
  }

  _armToast(entry) {
    entry.due = Date.now() + entry.left;
    entry.timer = setTimeout(() => {
      entry.holding = false;
      entry.node.classList.add('is-out');
      entry.timer = setTimeout(() => this._dropToast(entry), TOAST_OUT_MS);
    }, entry.left);
  }

  /** Toasts count game time: hold them while the game is paused and give them back the time they had left. */
  setPaused(paused) {
    paused = !!paused;
    if (paused === this._paused) return;
    this._paused = paused;
    for (const entry of this._toastList) {
      if (!entry.holding) continue;
      if (paused) {
        clearTimeout(entry.timer);
        entry.timer = 0;
        entry.left = Math.max(0, entry.due - Date.now());
      } else if (!entry.timer) this._armToast(entry);
    }
  }

  _dropToast(entry) {
    clearTimeout(entry.timer);
    entry.node.remove();
    const i = this._toastList.indexOf(entry);
    if (i >= 0) this._toastList.splice(i, 1);
  }

  dispose() {
    for (const entry of [...this._toastList]) this._dropToast(entry);
  }
}
