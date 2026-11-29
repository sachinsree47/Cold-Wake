// The task meter and prompt strip: an urgent label and a segmented bar that fills and heats from brass through
// orange to white-hot, with the keys of the task beside it. Completed stages crack their notch and throw sparks;
// every hit shakes the whole meter, harder as the job gives. Driven every frame by UI.showMash() and animated in
// update(dt) with transforms only. It sits in the lower third of the screen, below the hero's feet.
//
// Two ways to show the keys:
//   key: 'F'                      one big key cap that punches down on every press (the old door meter)
//   keys: [{ key, state }]        the prompt strip: one cap per key of the task, each in a state
//                                   'next'       press it now (lit, pulsing)
//                                   'hold'       keep it held (sea-green, labelled HOLD)
//                                   'idle'       part of the task, not wanted right now (dim)
//                                   'forbidden'  do not press (red, struck through)
// marks: stage thresholds along the bar (0..1], when they are not equal segments.

import { DOOR_MASH } from '../config.js';
import { el, art, keycap, setKeycap, setText, show } from './dom.js';
import { crack } from './art.js';

const SPARKS = 12;
const RINGS = 3;

// Heat ramp of the leading edge: brass -> forge orange -> white-hot.
const HEAT = [
  [0, [201, 162, 74]],
  [0.55, [255, 120, 36]],
  [1, [255, 244, 222]],
];

function heatColor(t) {
  let i = 0;
  while (i < HEAT.length - 2 && t > HEAT[i + 1][0]) i++;
  const [t0, c0] = HEAT[i];
  const [t1, c1] = HEAT[i + 1];
  const k = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  return `rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * k)).join(',')})`;
}

/** Stage thresholds along the bar: as given, else the configured door stages when they match, else equal segments. */
function stageMarks(stages, marks) {
  if (Array.isArray(marks) && marks.length === stages) return marks.slice();
  if (stages === DOOR_MASH.stages.length) return DOOR_MASH.stages.slice();
  return Array.from({ length: stages }, (_, i) => (i + 1) / stages);
}

const KEY_STATES = ['next', 'hold', 'idle', 'forbidden'];

export class MashMeter {
  /**
   * @param {HTMLElement} layer
   * @param {{ reducedMotion: boolean }} opts  no shaking when the player asked for reduced motion
   */
  constructor(layer, { reducedMotion = false } = {}) {
    this.reducedMotion = reducedMotion;

    this._cap = keycap('F', 'mash');
    this._rings = Array.from({ length: RINGS }, () => el('span', 'cw-mash__ring'));
    this._ringIndex = 0;
    const capWrap = el('div', 'cw-mash__capwrap', ...this._rings, this._cap);

    this._label = el('div', 'cw-mash__label');
    this._fill = el('span', 'cw-mash__fill');
    this._fillWrap = el('span', 'cw-mash__fillwrap', this._fill);
    this._edge = el('span', 'cw-mash__edge');
    this._edgeWrap = el('span', 'cw-mash__edgewrap', this._edge);
    this._notches = el('span', 'cw-mash__notches');
    this._sparks = el('span', 'cw-mash__sparks');
    this._sparkNodes = Array.from({ length: SPARKS }, () => el('i', 'cw-spark'));
    this._sparks.append(...this._sparkNodes);
    this._bar = el('div', 'cw-mash__bar', el('span', 'cw-mash__track'), this._fillWrap, this._notches, this._edgeWrap, this._sparks);
    this._count = el('span', 'cw-mash__count');
    this._hint = el('span', 'cw-mash__hint');
    const meta = el('div', 'cw-mash__meta', this._hint, this._count);

    // the prompt strip: one cap per key of the task (shown instead of the single big cap when `keys` is given)
    this._keys = el('div', 'cw-mash__keys');
    this._keyNodes = [];
    this._keySig = '';
    this._strip = false;
    this._marksSig = '';

    this._body = el('div', 'cw-mash__body', capWrap, this._keys, el('div', 'cw-mash__main', this._label, this._bar, meta));
    this.root = el('div', 'cw-mash', this._body);
    layer.append(this.root);

    this._on = false;
    this._stages = 0;
    this._stage = 0;
    this._progress = -1;
    this._heat = -1;
    this._key = null;
    this._label.textContent = '';
    this._notchNodes = [];
    this._marks = [];

    // spring state
    this._punch = 0;
    this._shake = 0;
    this._shakeT = 0;
    this._dirty = false;
  }

  show({ label, progress, stage, stages, key, keys, hint, marks }) {
    if (!this._on) {
      this._on = true;
      this._resetStages();
      show(this.root, true);
    }
    const strip = Array.isArray(keys) && keys.length > 0;
    if (strip !== this._strip) {
      this._strip = strip;
      this.root.classList.toggle('cw-mash--strip', strip);
      this._key = null;
      this._keySig = '';
    }
    if (strip) {
      this._setKeys(keys);
      setText(this._hint, hint || '');
    } else if (key !== this._key) {
      this._key = key;
      setKeycap(this._cap, key);
      setText(this._hint, hint || `Hammer ${key}`);
    }
    setText(this._label, label);
    const marksSig = Array.isArray(marks) ? marks.join() : '';
    if (stages !== this._stages || marksSig !== this._marksSig) {
      this._marksSig = marksSig;
      this._buildNotches(stages, marks);
    }
    if (stage < this._stage) this._resetStages();
    while (this._stage < stage) this._breakStage(this._stage++);

    const p = Math.round(progress * 1000) / 1000;
    if (p !== this._progress) {
      this._progress = p;
      // Reveal trick: the wrapper slides left by the empty part and its child slides back, so the gradient stays
      // fixed along the bar (it is literally hotter towards the end) while only transforms change.
      this._fillWrap.style.transform = `translate3d(${(p - 1) * 100}%, 0, 0)`;
      this._fill.style.transform = `translate3d(${(1 - p) * 100}%, 0, 0)`;
      this._edgeWrap.style.transform = `translate3d(${(p - 1) * 100}%, 0, 0)`;
      this._edge.style.opacity = p > 0.003 ? '1' : '0';
    }
    const heat = Math.round(progress * 50) / 50;
    if (heat !== this._heat) {
      this._heat = heat;
      this.root.style.setProperty('--cw-heat', heatColor(heat));
      this.root.style.setProperty('--cw-heat-k', String(heat));
      this.root.classList.toggle('is-hot', heat >= 0.66);
    }
    // a job with one stage has nothing to count
    setText(this._count, stages > 1 ? `${Math.min(stage, stages)} / ${stages}` : '');
  }

  /** The prompt strip: one cap per key, re-labelled and re-coloured only when something changed. */
  _setKeys(list) {
    let sig = '';
    for (const k of list) sig += `${k.key}:${k.state}|`;
    if (sig === this._keySig) return;
    this._keySig = sig;
    while (this._keyNodes.length < list.length) {
      const cap = keycap('F', 'strip');
      this._keyNodes.push(cap);
      this._keys.append(cap);
    }
    this._keyNodes.forEach((cap, i) => {
      const k = list[i];
      cap.style.display = k ? '' : 'none'; // a shorter strip than the last one: the spare caps go
      if (!k) return;
      setKeycap(cap, k.key);
      const state = KEY_STATES.includes(k.state) ? k.state : 'idle';
      for (const s of KEY_STATES) cap.classList.toggle(`is-${s}`, s === state);
    });
  }

  hide() {
    if (!this._on) return;
    this._on = false;
    show(this.root, false);
    this._punch = 0;
    this._shake = 0;
    this._applyMotion(true);
  }

  /** One press: punch the key cap, ripple a ring out of it and kick the shake. */
  pulse(strength = 1) {
    if (!this._on) return;
    const s = Math.max(0, Math.min(2, strength));
    this._punch = Math.min(1.2, this._punch * 0.3 + s);
    const p = Math.max(0, this._progress);
    this._shake = Math.min(1.6, this._shake + s * (0.35 + p * 0.9));
    const ring = this._rings[this._ringIndex];
    this._ringIndex = (this._ringIndex + 1) % RINGS;
    ring.classList.remove('is-go');
    void ring.offsetWidth; // restart the CSS animation
    ring.classList.add('is-go');
    this.root.classList.remove('is-hit');
    void this.root.offsetWidth;
    this.root.classList.add('is-hit');
  }

  update(dt) {
    if (!this._on || (this._punch <= 0 && this._shake <= 0)) return;
    this._punch = this._punch > 0.004 ? this._punch * Math.exp(-dt * 13) : 0;
    this._shake = this._shake > 0.004 ? this._shake * Math.exp(-dt * 7.5) : 0;
    this._shakeT += dt;
    this._applyMotion(false);
  }

  _applyMotion(reset) {
    if (reset || (this._punch === 0 && this._shake === 0)) {
      this._cap.style.transform = '';
      this._body.style.transform = '';
      return;
    }
    const k = this._punch;
    this._cap.style.transform = `translate3d(0, ${(k * 0.16).toFixed(3)}em, 0) scale(${(1 - k * 0.1).toFixed(3)}, ${(1 - k * 0.16).toFixed(3)})`;
    if (this.reducedMotion) return;
    // Two incommensurate sines plus a random kick: reads as a violent rattle, not a wobble.
    const a = this._shake;
    const t = this._shakeT;
    const x = (Math.sin(t * 71) * 0.6 + (Math.random() - 0.5) * 0.8) * a * 0.42;
    const y = (Math.sin(t * 53 + 1.3) * 0.6 + (Math.random() - 0.5) * 0.8) * a * 0.3;
    const r = Math.sin(t * 47) * a * 1.1;
    this._body.style.transform = `translate3d(${x.toFixed(3)}em, ${y.toFixed(3)}em, 0) rotate(${r.toFixed(2)}deg)`;
  }

  _buildNotches(stages, marks) {
    this._stages = stages;
    this._marks = stageMarks(stages, marks);
    this._notches.replaceChildren();
    this._notchNodes = this._marks.map((mark, i) => {
      // The final mark is the end of the bar: it gets no notch of its own.
      const last = i === this._marks.length - 1;
      const node = el('span', last ? 'cw-notch cw-notch--end' : 'cw-notch', last ? null : art(crack(1913 + i * 7), 'cw-notch__art'));
      node.style.left = `${mark * 100}%`;
      this._notches.append(node);
      return node;
    });
    this._resetStages();
  }

  _resetStages() {
    this._stage = 0;
    for (const node of this._notchNodes) node.classList.remove('is-broken');
    this.root.classList.remove('is-stage');
  }

  /** A stage was completed: crack its notch, throw sparks from it and flash the meter. */
  _breakStage(index) {
    const node = this._notchNodes[index];
    if (!node) return;
    node.classList.add('is-broken');
    const mark = this._marks[index];
    this._sparks.style.left = `${mark * 100}%`;
    for (const spark of this._sparkNodes) {
      const angle = -Math.PI * (0.08 + Math.random() * 0.84);
      const dist = 2.2 + Math.random() * 3.6;
      spark.style.setProperty('--dx', `${(Math.cos(angle) * dist).toFixed(2)}em`);
      spark.style.setProperty('--dy', `${(Math.sin(angle) * dist).toFixed(2)}em`);
      spark.style.setProperty('--d', `${(0.45 + Math.random() * 0.45).toFixed(2)}s`);
      spark.classList.remove('is-go');
    }
    void this._sparks.offsetWidth; // restart the burst
    for (const spark of this._sparkNodes) spark.classList.add('is-go');
    this.root.classList.remove('is-stage');
    void this.root.offsetWidth;
    this.root.classList.add('is-stage');
    this._shake = Math.min(1.8, this._shake + 0.9);
  }
}
