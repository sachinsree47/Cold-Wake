// Keyboard (+ mouse-drag look) input with per-frame edge detection.
//
//   input.isDown('forward')        held right now
//   input.wasPressed('interact')   went down this frame (auto-repeat is ignored)
//   input.pressCount('interact')   number of distinct presses this frame (for button-mashing)
//   input.wasReleased('run')
//   input.axis()                   { x: right-left, y: forward-back }, length <= 1
//   input.look                     { dx, dy, dragging } mouse-drag deltas in px accumulated this frame
//   input.consume('confirm')       swallow this frame's press so no other system reacts to it
//
// THE MOUSE AS A HAND (from Part 3 on some tasks are done with it: picking a handhold, gripping, striking)
//   input.pointer                  { x, y, inside, down, pressed, released, dx, dy }
//                                    x, y      CSS pixels from the top-left of the game's canvas (where it was last seen)
//                                    inside    it has been seen over the canvas
//                                    down      the LEFT button is held
//                                    pressed / released   times it went down / came up this frame
//                                    dx, dy    pixels moved this frame, button held or not
//   input.pointerMode              'look' (default): dragging with either button turns the camera, as always
//                                  'aim': the left button and the mouse's movement belong to a task: dragging with the
//                                  LEFT button no longer turns the camera (the right button still does), and the
//                                  system cursor is hidden over the game (the task draws its own: ui.setCursor)
//   input.setPointerMode(mode)
//   input.simulatePointer(x, y, down?)   tests and autopilots: move the mouse to x, y (CSS pixels) and, if `down` is
//                                  given, press or release the left button
//
// Keys typed into a text field (INPUT, TEXTAREA, SELECT, content-editable) are left entirely to the field.
// Shift is only ever HELD (five quick taps open the Sticky Keys dialog on Windows). Ctrl, Alt and the Windows /
// Command key are never bound, and a key pressed together with one of them is ignored, so browser shortcuts work.
//
// Game calls input.endFrame() once per frame after everything has updated.

export const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'], // sprint while moving
  brace: ['ShiftLeft', 'ShiftRight'], // brace, steady, hold on, duck: the same keys, a separate action so they can be split later
  jump: ['Space'],
  interact: ['KeyF'],
  confirm: ['Enter', 'NumpadEnter'],
  skip: ['Enter', 'NumpadEnter'], // Escape always pauses; it never skips
  pause: ['Escape', 'KeyP'],
  mute: ['KeyM'],
  debug: ['Backquote'],
};

export const ACTIONS = Object.keys(DEFAULT_BINDINGS);

/** Is this keyboard event aimed at something the player types into? */
export function isTextTarget(e) {
  const el = e && e.target;
  if (!el || typeof el !== 'object') return false;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

export class Input {
  /**
   * @param {{ pointerTarget?: HTMLElement }} [opts] element that receives mouse-drag look (usually the canvas)
   */
  constructor(opts = {}) {
    this.enabled = true;
    this.bindings = JSON.parse(JSON.stringify(DEFAULT_BINDINGS));
    this._boundCodes = new Set(Object.values(this.bindings).flat());
    this._down = new Set();
    this._pressed = new Map(); // code -> presses this frame
    this._released = new Set();
    this._any = false;
    this._axis = { x: 0, y: 0 };
    this.look = { dx: 0, dy: 0, dragging: false };
    this.pointer = { x: 0, y: 0, inside: false, down: false, pressed: 0, released: 0, dx: 0, dy: 0 };
    this.pointerMode = 'look';
    this._dragButton = -1;
    /** Total presses per action since start - handy for tests. */
    this.totals = Object.create(null);

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
      document.addEventListener('visibilitychange', this._onBlur);
      const el = opts.pointerTarget;
      if (el) this._bindPointer(el);
    }
  }

  _bindPointer(el) {
    this._pointerEl = el;
    const seen = (e) => {
      const p = this.pointer;
      const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
      p.x = r ? e.clientX - r.left : e.offsetX || 0;
      p.y = r ? e.clientY - r.top : e.offsetY || 0;
      p.inside = true;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      seen(e);
      const left = e.pointerType !== 'mouse' || e.button === 0;
      if (left) this._pointerButton(true);
      // in 'aim' mode the left button is a hand, not the camera
      if (!(left && this.pointerMode === 'aim')) {
        this.look.dragging = true;
        this._dragButton = left ? 0 : 2;
      }
      this._pointerId = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    });
    el.addEventListener('pointermove', (e) => {
      seen(e);
      this.pointer.dx += e.movementX || 0;
      this.pointer.dy += e.movementY || 0;
      if (!this.look.dragging || e.pointerId !== this._pointerId) return;
      this.look.dx += e.movementX || 0;
      this.look.dy += e.movementY || 0;
    });
    const end = (e) => {
      const left = e.pointerType !== 'mouse' || e.button === 0;
      if (left) this._pointerButton(false);
      if (e.pointerId !== this._pointerId) return;
      // letting go of the button that was not dragging the view (the left one, in 'aim' mode) leaves the drag alone
      if (e.type === 'pointerup' && this.look.dragging && e.pointerType === 'mouse' && e.button !== this._dragButton) return;
      this.look.dragging = false;
      this._dragButton = -1;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _onKeyDown(e) {
    // Typing into a text field (the name field) belongs to the field: nothing is prevented and nothing is
    // recorded, so every letter can be typed and M does not mute the game.
    if (isTextTarget(e)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    const code = e.code;
    if (this._boundCodes.has(code)) e.preventDefault(); // stop Space / arrows from scrolling the page
    if (e.repeat) return;
    this._press(code);
  }

  _onKeyUp(e) {
    // A key-up is honoured wherever it lands: a key that went down in the game and comes up inside a field
    // (Enter opening the name step) must not stay held. Releasing a key that was never recorded does nothing.
    this._release(e.code);
  }

  _onBlur() {
    // Keys released while the window is unfocused never send keyup - drop everything.
    for (const code of [...this._down]) this._release(code);
    this.look.dragging = false;
    this._dragButton = -1;
    this._pointerButton(false);
  }

  _pointerButton(down) {
    const p = this.pointer;
    if (p.down === down) return;
    p.down = down;
    if (down) p.pressed++;
    else p.released++;
  }

  setPointerMode(mode) {
    const next = mode === 'aim' ? 'aim' : 'look';
    if (next === this.pointerMode) return;
    this.pointerMode = next;
    // a view drag begun with the left button does not carry over into a task
    if (next === 'aim' && this._dragButton === 0) {
      this.look.dragging = false;
      this._dragButton = -1;
    }
    if (this._pointerEl && this._pointerEl.style) this._pointerEl.style.cursor = next === 'aim' ? 'none' : '';
  }

  /** Programmatic mouse (tests, autopilots): CSS pixels from the canvas's top-left; `down` presses / releases the left button. */
  simulatePointer(x, y, down) {
    const p = this.pointer;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (p.inside) {
        p.dx += x - p.x;
        p.dy += y - p.y;
      }
      p.x = x;
      p.y = y;
      p.inside = true;
    }
    if (down !== undefined) this._pointerButton(!!down);
  }

  _press(code) {
    if (this._down.has(code)) return;
    this._down.add(code);
    this._pressed.set(code, (this._pressed.get(code) || 0) + 1);
    this._any = true;
    for (const action of ACTIONS) {
      if (this.bindings[action].includes(code)) this.totals[action] = (this.totals[action] || 0) + 1;
    }
  }

  _release(code) {
    if (!this._down.has(code)) return;
    this._down.delete(code);
    this._released.add(code);
  }

  /** Programmatic key state (tests / scripted input). `code` is a KeyboardEvent.code such as 'KeyW'. */
  simulate(code, down) {
    if (down) this._press(code);
    else this._release(code);
  }

  isDown(action) {
    if (!this.enabled) return false;
    const codes = this.bindings[action];
    if (!codes) return false;
    for (const c of codes) if (this._down.has(c)) return true;
    return false;
  }

  pressCount(action) {
    if (!this.enabled) return 0;
    const codes = this.bindings[action];
    if (!codes) return 0;
    let n = 0;
    for (const c of codes) n += this._pressed.get(c) || 0;
    return n;
  }

  wasPressed(action) {
    return this.pressCount(action) > 0;
  }

  wasReleased(action) {
    if (!this.enabled) return false;
    const codes = this.bindings[action];
    if (!codes) return false;
    for (const c of codes) if (this._released.has(c)) return true;
    return false;
  }

  /** True if any key at all went down this frame ("press any key"). */
  anyPressed() {
    return this.enabled && this._any;
  }

  /** Swallow this frame's presses of an action. */
  consume(action) {
    const codes = this.bindings[action];
    if (!codes) return;
    for (const c of codes) this._pressed.delete(c);
  }

  /** Movement intent: x = right - left, y = forward - back. Diagonals are normalised. */
  axis() {
    let x = 0;
    let y = 0;
    if (this.isDown('right')) x += 1;
    if (this.isDown('left')) x -= 1;
    if (this.isDown('forward')) y += 1;
    if (this.isDown('back')) y -= 1;
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    this._axis.x = x;
    this._axis.y = y;
    return this._axis;
  }

  /** Clear per-frame edges. Called by Game at the end of every frame. */
  endFrame() {
    this._pressed.clear();
    this._released.clear();
    this._any = false;
    this.look.dx = 0;
    this.look.dy = 0;
    const p = this.pointer;
    p.pressed = 0;
    p.released = 0;
    p.dx = 0;
    p.dy = 0;
  }

  /** Forget everything, including held keys. */
  reset() {
    this._down.clear();
    this.pointer.down = false;
    this.endFrame();
  }

  dispose() {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onBlur);
  }
}
