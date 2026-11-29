// Game: owns the renderer, post-processing, main loop, shared services and the state machine.
//
// Services available to every module through the `game` object:
//   game.renderer   THREE.WebGLRenderer          game.input   Input (core/Input.js)
//   game.audio      AudioEngine (audio/)         game.ui      UI (ui/)
//   game.shake      CameraShake (core/shake.js)  game.events  Emitter ('state', 'resize', 'pause', 'blur')
//                   'blur' fires when the window loses focus or the tab is hidden (levels pause on it)
//   game.time       { elapsed, dt, frame, scale }
//   game.viewport   { width, height, aspect, pixelRatio }
//   game.debug      DEBUG (core/debug.js)
//
// A state is any object with: async enter(params), update(dt, elapsed), exit(), and either
// `scene` + `camera` properties (rendered automatically) or its own render() method. Optional onResize(w, h).

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { Input } from './Input.js';
import { Emitter } from './Events.js';
import { CameraShake } from './shake.js';
import { DEBUG } from './debug.js';
import { AdaptiveResolution } from './perf.js';
import { setDefaultAnisotropy } from './textures.js';
import { QUALITY, CAMERA } from '../config.js';
import { AudioEngine } from '../audio/AudioEngine.js';
import { UI } from '../ui/UI.js';

export class Game {
  /**
   * @param {{ canvas: HTMLCanvasElement, uiRoot: HTMLElement }} opts
   */
  constructor({ canvas, uiRoot }) {
    this.canvas = canvas;
    this.debug = DEBUG;
    this.events = new Emitter();
    this.input = new Input({ pointerTarget: canvas });
    this.shake = new CameraShake();
    this.quality = { ...QUALITY, post: QUALITY.post && DEBUG.post, shadows: QUALITY.shadows && DEBUG.shadows };
    this.time = { elapsed: 0, dt: 0, realDt: 0, frame: 0, scale: DEBUG.speed };
    this.viewport = { width: 1, height: 1, aspect: 1, pixelRatio: 1 };
    this.stats = { fps: 60, calls: 0, triangles: 0 };
    this.paused = false;
    /** Extra lines states may append to the ?debug=1 overlay each frame. */
    this.debugLines = [];

    /** @type {any} current state instance */
    this.state = null;
    this.stateName = null;
    this._states = new Map();
    this._transitioning = false;
    this._queued = null;
    this._errors = 0;
    this._errorStreak = 0; // frame errors in a row; five of them stop the state and put a message on screen
    this._crashed = false;
    this._crashEl = null;
    this._prScale = 1;
    this._perf = new AdaptiveResolution();

    const renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.quality.post, // with post-processing the MSAA lives on the composer target
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    }));
    renderer.setClearColor(0x000000, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping; // authored colours are shown as painted
    renderer.shadowMap.enabled = !!this.quality.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Count draw calls over the whole frame (scene + post passes) instead of only the last pass; reset in _tick.
    renderer.info.autoReset = false;
    setDefaultAnisotropy(renderer.capabilities.getMaxAnisotropy());

    this._setupPost();

    this.audio = new AudioEngine(this);
    this.ui = new UI(uiRoot, this);
    if (DEBUG.mute) this.audio.setMuted(true);
    if (!DEBUG.hud) uiRoot.style.display = 'none';

    this._tick = this._tick.bind(this);
    this._resize = this._resize.bind(this);
    window.addEventListener('resize', this._resize);
    // A hidden tab stops requestAnimationFrame (so the world freezes) but not the AudioContext: suspend the mix too,
    // otherwise the ambience keeps rushing in a background tab while the music clock (driven by update) stalls.
    this._hidden = false;
    this._onVisibility = () => {
      this._hidden = document.visibilityState === 'hidden';
      this.audio.setPaused?.(this.paused || this._hidden);
      if (this._hidden) this.events.emit('blur');
      else this._perf.settle(1); // the first frame back spans the whole time away: do not read it as a slow machine
    };
    document.addEventListener('visibilitychange', this._onVisibility);
    this._onBlur = () => this.events.emit('blur');
    window.addEventListener('blur', this._onBlur);
    this._resize();

    if (DEBUG.overlay) this._createOverlay();
  }

  // ------------------------------------------------------------------------------------------ rendering

  _setupPost() {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: this.quality.msaa,
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.82);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  /**
   * Tune the bloom for the current scene (night exterior wants more glow than the cabin).
   * @param {{ strength?: number, radius?: number, threshold?: number }} p
   */
  setBloom(p = {}) {
    if (p.strength !== undefined) this.bloomPass.strength = p.strength;
    if (p.radius !== undefined) this.bloomPass.radius = p.radius;
    if (p.threshold !== undefined) this.bloomPass.threshold = p.threshold;
  }

  /** Render a scene through the post-processing chain (or directly when ?post=0). */
  render(scene, camera) {
    if (this.quality.post) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }

  /** Convenience: a perspective camera already matching the viewport aspect. */
  makeCamera(fov = CAMERA.fov, near = CAMERA.near, far = CAMERA.far) {
    return new THREE.PerspectiveCamera(fov, this.viewport.aspect, near, far);
  }

  _resize() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    let pr = Math.min(dpr, this.quality.maxPixelRatio, Math.sqrt(this.quality.maxPixels / (w * h)));
    pr *= this._prScale;
    if (DEBUG.pr > 0) pr = DEBUG.pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.viewport = { width: w, height: h, aspect: w / h, pixelRatio: pr };
    const st = this.state;
    if (st) {
      if (st.onResize) st.onResize(w, h);
      else if (st.camera && st.camera.isPerspectiveCamera) {
        st.camera.aspect = w / h;
        st.camera.updateProjectionMatrix();
      }
    }
    this.events.emit('resize', this.viewport);
  }

  // ------------------------------------------------------------------------------------------ states

  registerState(name, StateClass) {
    this._states.set(name, StateClass);
  }

  /** Is there a state of this name (the chapter list offers only chapters that exist)? */
  hasState(name) {
    return this._states.has(name);
  }

  /**
   * Switch state. The old state is exited first, then the new one is constructed and `await enter(params)`ed.
   * Nothing is updated or rendered while the switch is in flight (fade to black first with ui.fade()).
   */
  async setState(name, params = {}) {
    if (this._transitioning) {
      this._queued = [name, params];
      return;
    }
    const StateClass = this._states.get(name);
    if (!StateClass) throw new Error(`Unknown game state "${name}"`);
    this._transitioning = true;
    try {
      const prev = this.state;
      this.state = null;
      if (prev) {
        try {
          prev.exit?.();
        } catch (err) {
          console.error('[game] state exit failed', err);
        }
      }
      this.shake.reset();
      this.setPaused(false);
      const next = new StateClass(this);
      next.name = name;
      await next.enter(params);
      this.input.endFrame();
      this.state = next;
      this.stateName = name;
      this._perf.settle(3); // let the new scene warm up before judging performance
      this._resize();
      this.events.emit('state', name);
    } finally {
      this._transitioning = false;
    }
    if (this._queued) {
      const [n, p] = this._queued;
      this._queued = null;
      return this.setState(n, p);
    }
  }

  setPaused(paused) {
    paused = !!paused;
    if (this.paused === paused) return;
    this.paused = paused;
    this.audio.setPaused?.(paused || this._hidden);
    this.events.emit('pause', paused);
  }

  // ------------------------------------------------------------------------------------------ main loop

  start() {
    this._last = performance.now();
    this._raf = requestAnimationFrame(this._tick);
  }

  stop() {
    cancelAnimationFrame(this._raf);
  }

  _tick(now) {
    this._raf = requestAnimationFrame(this._tick);
    let realDt = (now - this._last) / 1000;
    this._last = now;
    if (!(realDt >= 0)) realDt = 0;
    const rawDt = realDt; // the frame-rate tracker needs the true frame time, however long it was
    if (realDt > 0.25) realDt = 1 / 60; // tab was hidden or a long hitch: do not simulate one giant step
    const dt = this.paused ? 0 : Math.min(realDt, 1 / 20) * this.time.scale;

    this.time.frame++;
    this.time.realDt = realDt;
    this.time.dt = dt;
    this.time.elapsed += dt;

    if (this._crashed) {
      // the state keeps failing: hold the last picture under the message and wait for Enter
      if (this.input.wasPressed('confirm')) this._recover();
      this.input.endFrame();
      return;
    }

    if (this.input.wasPressed('mute')) this.audio.setMuted(!this.audio.muted);

    const state = this.state;
    if (state) {
      this.stats.calls = this.renderer.info.render.calls;
      this.stats.triangles = this.renderer.info.render.triangles;
      this.renderer.info.reset();
      this.shake.update(dt);
      try {
        state.update(dt, this.time.elapsed);
        this.audio.update(dt);
        this.ui.update(realDt);
        if (this.state === state) {
          if (state.render) state.render();
          else if (state.scene && state.camera) this.render(state.scene, state.camera);
        }
        this._errorStreak = 0;
      } catch (err) {
        if (this._errors++ < 5) console.error('[game] frame error', err);
        if (++this._errorStreak >= 5) this._showCrash();
      }
    }

    this.input.endFrame();
    this._trackPerf(rawDt);
  }

  /**
   * Adaptive resolution (core/perf.js): step the internal resolution down when the machine cannot keep up and
   * back up when it clearly can. rawDt is the unclamped frame time, so a very slow machine reads as slow.
   */
  _trackPerf(rawDt) {
    const perf = this._perf;
    const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
    const change = perf.step(rawDt, visible && !this.paused && !(DEBUG.pr > 0));
    if (perf.measured) {
      this.stats.fps = perf.fps;
      if (this._overlay) this._updateOverlay();
    }
    if (change) {
      this._prScale = perf.scale;
      this._resize();
    }
  }

  // ------------------------------------------------------------------------------------------ repeated errors

  /** The state failed five frames running: say so instead of leaving a frozen picture. */
  _showCrash() {
    if (this._crashed) return;
    this._crashed = true;
    if (typeof document === 'undefined') return;
    const box = (this._crashEl = document.createElement('div'));
    box.setAttribute('role', 'alert');
    box.style.cssText =
      'position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'gap:14px;padding:24px;text-align:center;background:rgba(4,8,14,.84);color:#e9e4d6;font:18px/1.5 Georgia,serif;';
    const head = document.createElement('div');
    head.textContent = 'Something went wrong.';
    head.style.cssText = 'font-size:28px;letter-spacing:.06em;color:#e9c977;';
    const hint = document.createElement('div');
    hint.textContent = 'Press Enter to restart the chapter';
    box.append(head, hint);
    document.body.appendChild(box);
  }

  /** Enter on the error message: start the current state again from its beginning. */
  _recover() {
    this._crashEl?.remove();
    this._crashEl = null;
    this._crashed = false;
    this._errorStreak = 0;
    this._errors = 0;
    this.input.consume('confirm');
    this.setState(this.stateName || 'title', { skipIntro: true }).catch((err) => {
      console.error('[game] restart failed', err);
      this._showCrash();
    });
  }

  // ------------------------------------------------------------------------------------------ debug overlay

  _createOverlay() {
    const el = (this._overlay = document.createElement('pre'));
    el.style.cssText =
      'position:fixed;right:8px;top:8px;margin:0;padding:6px 8px;z-index:9999;pointer-events:none;' +
      'font:11px/1.35 Consolas,monospace;color:#9f9;background:rgba(0,0,0,.55);white-space:pre;';
    document.body.appendChild(el);
  }

  _updateOverlay() {
    const s = this.stats;
    const lines = [
      `${s.fps.toFixed(0)} fps  ${s.calls} calls  ${(s.triangles / 1000).toFixed(1)}k tris`,
      `state: ${this.stateName}  pr: ${this.viewport.pixelRatio.toFixed(2)}`,
      ...this.debugLines,
    ];
    this._overlay.textContent = lines.join('\n');
  }
}
