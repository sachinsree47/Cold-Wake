// Shared plumbing for tools/shot.mjs and tools/e2e.mjs:
// a private throwaway Vite dev server + a headless Edge/Chrome driven through playwright-core.
// No browser is downloaded - the Edge (or Chrome) already installed on the machine is used.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Start a private dev server on a free port. Returns { url, close }. */
export async function startServer() {
  const { createServer } = await import('vite');
  const server = await createServer({
    root: ROOT,
    logLevel: 'silent',
    clearScreen: false,
    server: { port: 5300 + Math.floor(Math.random() * 600), strictPort: false, host: '127.0.0.1', hmr: false, watch: null, open: false },
  });
  await server.listen();
  const address = server.httpServer.address();
  return { url: `http://127.0.0.1:${address.port}`, close: () => server.close() };
}

/** Launch the installed Edge (falls back to Chrome) headless with real GPU WebGL and muted audio. */
export async function launchBrowser() {
  const { chromium } = await import('playwright-core');
  const args = ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'];
  // Direct3D is Windows-only. Elsewhere let the browser pick its backend and allow the software fallback,
  // so the tools also run on macOS, Linux and machines without a GPU.
  if (process.platform === 'win32') args.unshift('--use-angle=d3d11');
  else args.push('--enable-unsafe-swiftshader');
  let lastError;
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: true, args });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

/** New page with console / error capture. */
export async function openPage(browser, { width = 1280, height = 720 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const log = { errors: [], warnings: [], pageErrors: [], failed: [] };
  page.on('console', (m) => {
    const type = m.type();
    if (type === 'error') log.errors.push(m.text());
    else if (type === 'warning') log.warnings.push(m.text());
  });
  page.on('pageerror', (e) => log.pageErrors.push(String(e && e.stack ? e.stack : e)));
  page.on('requestfailed', (r) => log.failed.push(`${r.failure()?.errorText || 'failed'} ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) log.failed.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return { page, context, log };
}

/** Navigate and wait until the app says it is ready (window.__ready) or reports a boot error. */
export async function gotoReady(page, url, { timeout = 30000 } = {}) {
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load', timeout });
  await page.waitForFunction('window.__ready === true || !!window.__bootError', null, { timeout, polling: 50 });
  const bootError = await page.evaluate('window.__bootError || null');
  if (bootError) throw new Error('boot error: ' + bootError);
  return Date.now() - t0;
}

function ensureDir(file) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
}

/**
 * Run a scripted interaction. Each step is an object with ONE of:
 *   { "wait": 500 }                                  milliseconds
 *   { "waitFor": "js expression", "timeout": 20000 } poll until truthy
 *   { "down": "KeyW" } / { "up": "KeyW" }            hold / release a key (KeyboardEvent.code names)
 *   { "press": "KeyF" }                              tap a key
 *   { "mash": "KeyF", "times": 30, "interval": 90 }  tap repeatedly
 *   { "type": "Ada" }                                type text into whatever has the keyboard focus (a text field)
 *   { "click": [x, y] }                              mouse click at viewport coordinates
 *   { "drag": [x1, y1, x2, y2] }                     mouse drag
 *   The mouse as a hand (the hand tasks of Part 3 on):
 *   { "mouseAt": "js expression" }                   move the mouse to the { x, y } (viewport px) the expression
 *                                                    gives in the page; with "follow": ms it keeps re-evaluating and
 *                                                    following for that long (a moving target), and with "until":
 *                                                    "js expression" it stops following as soon as that is truthy
 *   { "mouseDown": true } / { "mouseUp": true }      press / release the left button where the mouse is
 *   { "stroke": 6, "axis": "y", "by": 220 }          with the button as it is: draw the mouse `by` px along the axis
 *                                                    (toward the player for y, to the right for x) and lift it back,
 *                                                    that many times ("until": "js expression" stops early)
 *   { "eval": "js expression" }                      evaluate in the page and print the JSON result
 *   { "expect": "js expression", "message": "..." }  like eval, but fails the run when falsy
 *   { "shot": "path/to/file.png" }                   screenshot
 *   { "log": "text" }                                print a marker
 * Returns { failures: string[] }.
 */
export async function runSteps(page, steps, { print = console.log } = {}) {
  const failures = [];
  const mouse = { x: 640, y: 360 }; // where the scripted mouse is
  const moveTo = async (x, y, n = 1) => {
    mouse.x = x;
    mouse.y = y;
    await page.mouse.move(x, y, { steps: n });
  };
  for (const step of steps) {
    if ('mouseAt' in step) {
      const end = Date.now() + (step.follow ?? 0);
      let seen = false;
      do {
        let at = null;
        try {
          at = await page.evaluate(step.mouseAt);
        } catch {
          at = null;
        }
        if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) {
          seen = true;
          await moveTo(at.x, at.y, 2);
        }
        if (step.until) {
          let done = false;
          try {
            done = await page.evaluate(step.until);
          } catch {
            done = false;
          }
          if (done) break;
        }
        if (Date.now() < end) await page.waitForTimeout(30);
      } while (Date.now() < end);
      if (!seen) {
        const msg = `mouseAt gave no point: ${step.mouseAt}`;
        failures.push(msg);
        print('FAIL ' + msg);
      }
      continue;
    }
    if ('mouseDown' in step) {
      await page.mouse.down();
      continue;
    }
    if ('mouseUp' in step) {
      await page.mouse.up();
      continue;
    }
    if ('stroke' in step) {
      const by = step.by ?? 220;
      const dx = step.axis === 'x' ? by : 0;
      const dy = step.axis === 'x' ? 0 : by;
      for (let i = 0; i < step.stroke; i++) {
        const { x, y } = mouse;
        await moveTo(x + dx, y + dy, 10);
        await page.waitForTimeout(30);
        await moveTo(x, y, 2);
        await page.waitForTimeout(60);
        if (step.until) {
          let done = false;
          try {
            done = await page.evaluate(step.until);
          } catch {
            done = false;
          }
          if (done) break;
        }
      }
      continue;
    }
    if ('wait' in step) {
      await page.waitForTimeout(step.wait);
    } else if ('waitFor' in step) {
      try {
        await page.waitForFunction(step.waitFor, null, { timeout: step.timeout ?? 20000, polling: 50 });
      } catch {
        const msg = `waitFor timed out: ${step.waitFor}`;
        failures.push(msg);
        print('FAIL ' + msg);
        if (step.fatal !== false) break;
      }
    } else if ('down' in step) {
      await page.keyboard.down(step.down);
    } else if ('up' in step) {
      await page.keyboard.up(step.up);
    } else if ('press' in step) {
      await page.keyboard.press(step.press, { delay: step.delay ?? 40 });
    } else if ('mash' in step) {
      for (let i = 0; i < (step.times ?? 10); i++) {
        await page.keyboard.press(step.mash, { delay: 25 });
        await page.waitForTimeout(step.interval ?? 90);
      }
    } else if ('type' in step) {
      await page.keyboard.type(String(step.type), { delay: step.delay ?? 25 });
    } else if ('click' in step) {
      await page.mouse.click(step.click[0], step.click[1]);
    } else if ('drag' in step) {
      const [x1, y1, x2, y2] = step.drag;
      await page.mouse.move(x1, y1);
      await page.mouse.down();
      await page.mouse.move(x2, y2, { steps: 12 });
      await page.mouse.up();
    } else if ('eval' in step) {
      try {
        const value = await page.evaluate(step.eval);
        const src = step.eval.replace(/\s+/g, ' ');
        print(`EVAL ${src.length > 110 ? src.slice(0, 110) + '...' : src}  =>  ${JSON.stringify(value)}`);
      } catch (err) {
        const msg = `eval threw: ${step.eval} :: ${String(err.message).split('\n')[0]}`;
        failures.push(msg);
        print('FAIL ' + msg);
      }
    } else if ('expect' in step) {
      let value;
      try {
        value = await page.evaluate(step.expect);
      } catch (err) {
        value = false;
        print(`expect threw: ${String(err.message).split('\n')[0]}`);
      }
      if (value) print(`PASS ${step.message || step.expect}`);
      else {
        const msg = step.message || step.expect;
        failures.push(msg);
        print('FAIL ' + msg);
      }
    } else if ('shot' in step) {
      ensureDir(step.shot);
      await page.screenshot({ path: path.resolve(step.shot) });
      print(`SHOT ${path.resolve(step.shot)}`);
    } else if ('log' in step) {
      print(`---- ${step.log}`);
    }
  }
  return { failures };
}

/** Print captured console output. Returns the number of hard errors. */
export function reportLog(log, { print = console.log, maxLines = 12 } = {}) {
  const clip = (s) => (s.length > 400 ? s.slice(0, 400) + '...' : s);
  const section = (title, list) => {
    if (!list.length) return;
    print(`${title}: ${list.length}`);
    for (const line of [...new Set(list)].slice(0, maxLines)) print('   ' + clip(line.replace(/\s+/g, ' ')));
  };
  section('PAGE ERRORS (uncaught exceptions)', log.pageErrors);
  section('CONSOLE ERRORS', log.errors);
  section('FAILED REQUESTS', log.failed);
  section('console warnings', log.warnings);
  return log.pageErrors.length + log.errors.length + log.failed.length;
}
