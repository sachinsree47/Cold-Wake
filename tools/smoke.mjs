#!/usr/bin/env node
// Node-side smoke / contract tests (no browser, no GPU). three.js scene graphs build fine under Node, so this
// checks that modules construct, honour the documented API and stay within budgets.
//
//   node tools/smoke.mjs                 run every test in tools/smoke/
//   node tools/smoke.mjs cabin flood     run tools/smoke/cabin.mjs and tools/smoke/flood.mjs
//
// A test file default-exports `async function (t)`. `t` offers:
//   t.ok(cond, msg)   t.eq(a, b, msg)   t.near(a, b, eps, msg)   t.noThrow(fn, msg)   t.info(msg)
//   t.game()          a fake `game` object (real Input / shake / events, stub renderer)
//   t.THREE           three.js
//   t.count(obj)      { meshes, triangles } under an Object3D
//   t.bounds(obj)     THREE.Box3 of an Object3D (world space, matrices refreshed)
//   await t.settle()  let pending promises resolve

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'smoke');

const { Input } = await import('../src/core/Input.js');
const { Emitter } = await import('../src/core/Events.js');
const { CameraShake } = await import('../src/core/shake.js');
const { DEBUG } = await import('../src/core/debug.js');
const { countGeometry } = await import('../src/core/dispose.js');
const { QUALITY } = await import('../src/config.js');
const { AudioEngine } = await import('../src/audio/AudioEngine.js');
const { UI } = await import('../src/ui/UI.js');

function fakeGame() {
  const game = {
    debug: DEBUG,
    events: new Emitter(),
    input: new Input(),
    shake: new CameraShake(),
    time: { elapsed: 0, dt: 0, realDt: 0, frame: 0, scale: 1 },
    viewport: { width: 1280, height: 720, aspect: 16 / 9, pixelRatio: 1 },
    quality: { ...QUALITY },
    stats: { fps: 60, calls: 0, triangles: 0 },
    paused: false,
    debugLines: [],
    renderer: null,
    canvas: null,
    setBloom() {},
    render() {},
    setPaused(p) {
      this.paused = !!p;
    },
    setState() {
      return Promise.resolve();
    },
    makeCamera(fov = 58, near = 0.08, far = 400) {
      return new THREE.PerspectiveCamera(fov, 16 / 9, near, far);
    },
  };
  game.audio = new AudioEngine(game);
  game.ui = new UI(null, game);
  return game;
}

// Tests left out of a run of "every test" (name them on the command line to run them anyway):
//   level7, level8   the first Chapter 4 levels (27-28 Nov 2026), never run to the end and not in the game: one of
//                    them loops for ever. They go when Chapter 4 is rebuilt to the story of 28 Nov.
const PARKED = ['level7', 'level8']; // (cut from the story: not registered in src/main.js)

const requested = process.argv.slice(2);
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.mjs') && !f.startsWith('_'))
  .filter((f) => (requested.length ? requested.includes(f.replace(/\.mjs$/, '')) : !PARKED.includes(f.replace(/\.mjs$/, ''))))
  .sort();
if (!requested.length) console.log(`(parked, not run: ${PARKED.join(', ')})`);

if (!files.length) {
  console.error(`no smoke tests matched (${requested.join(', ') || 'none found'}) in ${dir}`);
  process.exit(2);
}

let failed = 0;
for (const file of files) {
  const name = file.replace(/\.mjs$/, '');
  const fails = [];
  let checks = 0;
  const t = {
    THREE,
    game: fakeGame,
    ok(cond, msg) {
      checks++;
      if (!cond) fails.push(msg || 'assertion failed');
    },
    eq(a, b, msg) {
      checks++;
      if (a !== b) fails.push(`${msg || 'eq'}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
    },
    near(a, b, eps, msg) {
      checks++;
      if (!(Math.abs(a - b) <= eps)) fails.push(`${msg || 'near'}: got ${a}, expected ${b} +/- ${eps}`);
    },
    noThrow(fn, msg) {
      checks++;
      try {
        return fn();
      } catch (err) {
        fails.push(`${msg || 'threw'}: ${err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err}`);
        return undefined;
      }
    },
    info(msg) {
      console.log(`    ${msg}`);
    },
    count: (obj) => countGeometry(obj),
    bounds(obj) {
      obj.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(obj, true);
    },
    settle: () => new Promise((resolve) => setTimeout(resolve, 0)),
  };
  const t0 = Date.now();
  console.log(`> ${name}`);
  try {
    const mod = await import(pathToFileURL(path.join(dir, file)).href);
    await mod.default(t);
  } catch (err) {
    fails.push(`test crashed: ${err && err.stack ? err.stack.split('\n').slice(0, 6).join('\n      ') : err}`);
  }
  const ms = Date.now() - t0;
  if (fails.length) {
    failed++;
    console.log(`  FAIL ${name}: ${fails.length} of ${checks} checks failed (${ms} ms)`);
    for (const f of fails.slice(0, 25)) console.log(`    - ${f}`);
  } else {
    console.log(`  ok   ${name}: ${checks} checks (${ms} ms)`);
  }
}

console.log(failed ? `\n${failed} test file(s) FAILED` : '\nall smoke tests passed');
process.exit(failed ? 1 : 0);
