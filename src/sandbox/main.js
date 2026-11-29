// Development sandbox: view one module in isolation.
//
//   /sandbox.html                         lists the available scenes
//   /sandbox.html?scene=<name>            runs src/sandbox/scenes/<name>.js
//
// Common parameters (see also core/debug.js):
//   cam=x,y,z & look=x,y,z   fixed camera (otherwise: the scene's own camera, or a mouse-orbit camera)
//   fov=50                   field of view for the fixed / orbit camera
//   t=4.5                    fast-forward the scene by this many seconds (in 1/60 s steps) before the first frame
//   freeze=1                 stop time after the fast-forward - deterministic screenshots
//   hud=0  post=0  mute=1  debug=1
//
// A scene module default-exports an async function (ctx) returning:
//   {
//     scene,                               THREE.Scene (required)
//     camera?,                             a camera the scene drives itself (omit to get the orbit camera)
//     view?: { position:[x,y,z], target:[x,y,z], fov? },   default orbit view
//     update?(dt, t),                      per-frame
//     dispose?(),
//     api?                                 anything; exposed as window.__sandbox for tools/shot.mjs "eval" steps
//   }
// ctx = { game, THREE, DEBUG }.
// When the first frames have rendered, window.__ready is set to true (tools/shot.mjs waits for it).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Game } from '../core/Game.js';
import { DEBUG } from '../core/debug.js';

const sceneModules = import.meta.glob('./scenes/*.js');
const names = Object.keys(sceneModules)
  .map((p) => p.replace('./scenes/', '').replace(/\.js$/, ''))
  .sort();

class SandboxState {
  constructor(game) {
    this.game = game;
    this.frames = 0;
  }

  async enter({ factory }) {
    const game = this.game;
    const impl = (this.impl = await factory({ game, THREE, DEBUG }));
    if (!impl || !impl.scene) throw new Error('sandbox scene must return { scene }');
    this.scene = impl.scene;
    const cam = DEBUG.vec('cam');
    const look = DEBUG.vec('look');
    const fov = DEBUG.num('fov', impl.view?.fov ?? 50);

    if (cam) {
      this.camera = game.makeCamera(fov, 0.05, 8000);
      this.fixed = { pos: cam, look: look || [0, 1, 0] };
    } else if (impl.camera) {
      this.camera = impl.camera;
    } else {
      this.camera = game.makeCamera(fov, 0.05, 8000);
      const v = impl.view || { position: [4, 3, 6], target: [0, 1, 0] };
      this.camera.position.fromArray(v.position);
      this.orbit = new OrbitControls(this.camera, game.canvas);
      this.orbit.target.fromArray(v.target || [0, 1, 0]);
      this.orbit.update();
    }
    this._applyFixed();

    this.t = 0;
    const steps = Math.round(DEBUG.t * 60);
    for (let i = 0; i < steps; i++) {
      this.t += 1 / 60;
      impl.update?.(1 / 60, this.t);
    }
    window.__sandbox = impl.api || impl;
  }

  _applyFixed() {
    if (!this.fixed) return;
    this.camera.position.fromArray(this.fixed.pos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.fixed.look[0], this.fixed.look[1], this.fixed.look[2]);
  }

  update(dt) {
    if (DEBUG.freeze) dt = 0;
    this.t += dt;
    this.impl.update?.(dt, this.t);
    this.orbit?.update();
    this._applyFixed();
    if (++this.frames === 4) window.__ready = true;
  }

  onResize(w, h) {
    for (const c of new Set([this.camera, this.impl?.camera])) {
      if (c && c.isPerspectiveCamera) {
        c.aspect = w / h;
        c.updateProjectionMatrix();
      }
    }
  }

  exit() {
    this.impl?.dispose?.();
  }
}

function showIndex() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;padding:32px;color:#ddd;background:#101418;font:15px/1.8 system-ui,sans-serif;overflow:auto';
  el.innerHTML =
    '<h2 style="margin-top:0">Cold Wake sandbox</h2>' +
    (names.length ? names.map((n) => `<div><a style="color:#8cf" href="?scene=${n}">${n}</a></div>`).join('') : '<p>No scenes yet.</p>');
  document.body.appendChild(el);
  window.__ready = true;
}

async function boot() {
  const name = DEBUG.str('scene');
  if (!name) return showIndex();
  const loader = sceneModules[`./scenes/${name}.js`];
  if (!loader) throw new Error(`Unknown sandbox scene "${name}". Available: ${names.join(', ')}`);
  const mod = await loader();
  const game = new Game({
    canvas: document.getElementById('game-canvas'),
    uiRoot: document.getElementById('ui-root'),
  });
  window.__game = game;
  game.registerState('sandbox', SandboxState);
  game.start();
  await game.setState('sandbox', { factory: mod.default });
}

boot().catch((err) => {
  console.error('[sandbox] failed to start', err);
  window.__bootError = String(err && err.stack ? err.stack : err);
});
