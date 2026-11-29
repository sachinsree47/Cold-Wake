#!/usr/bin/env node
// Screenshot / scripted-interaction tool. Renders the game in headless Edge (real GPU) and saves PNGs.
//
//   node tools/shot.mjs <urlPath> <out.png> [<urlPath> <out.png> ...] [options]
//   node tools/shot.mjs <urlPath> --steps steps.json [options]
//
// Examples
//   node tools/shot.mjs "/sandbox.html?scene=example&cam=2,2,1.5&look=-1.5,1,-2.2&freeze=1" C:/tmp/cabin.png
//   node tools/shot.mjs "/?start=level1&nointro=1&mute=1" --steps my-steps.json
//
// Options
//   --size 1280x720      viewport (default 1280x720)
//   --wait 300           extra milliseconds to wait after the page reports ready, before each screenshot
//   --steps file.json    run a scripted interaction (see runSteps in tools/lib/harness.mjs for the step format)
//   --base http://...    use an already-running dev server instead of starting a private one
//   --timeout 30000      page ready timeout in ms
//   --allow-errors       exit 0 even when the page logged errors
//
// Output: one line per screenshot, then any console errors / warnings the page produced.
// Exit code 1 when the page threw, logged console errors, failed to load something, or a step failed.

import fs from 'node:fs';
import path from 'node:path';
import { startServer, launchBrowser, openPage, gotoReady, runSteps, reportLog } from './lib/harness.mjs';

function parseArgs(argv) {
  const opts = { pairs: [], size: [1280, 720], wait: 300, steps: null, base: null, timeout: 30000, allowErrors: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--size') {
      const [w, h] = argv[++i].split('x').map((n) => parseInt(n, 10));
      opts.size = [w, h];
    } else if (a === '--wait') opts.wait = parseInt(argv[++i], 10);
    else if (a === '--steps') opts.steps = argv[++i];
    else if (a === '--base') opts.base = argv[++i].replace(/\/$/, '');
    else if (a === '--timeout') opts.timeout = parseInt(argv[++i], 10);
    else if (a === '--allow-errors') opts.allowErrors = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else positional.push(a);
  }
  if (opts.steps) {
    opts.pairs = positional.length ? [[positional[0], null]] : [];
  } else {
    for (let i = 0; i + 1 < positional.length; i += 2) opts.pairs.push([positional[i], positional[i + 1]]);
    if (positional.length % 2 === 1) opts.bad = `missing output file for "${positional[positional.length - 1]}"`;
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help || opts.bad || !opts.pairs.length) {
  if (opts.bad) console.error('error: ' + opts.bad);
  console.error(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 22).join('\n').replace(/^\/\/ ?/gm, ''));
  process.exit(opts.help ? 0 : 2);
}

let server = null;
let browser = null;
let exitCode = 0;
try {
  const base = opts.base || (server = await startServer()).url;
  browser = await launchBrowser();
  for (const [urlPath, out] of opts.pairs) {
    const { page, context, log } = await openPage(browser, { width: opts.size[0], height: opts.size[1] });
    try {
      const url = base + (urlPath.startsWith('/') ? urlPath : '/' + urlPath);
      const ms = await gotoReady(page, url, { timeout: opts.timeout });
      console.log(`READY ${urlPath} (${ms} ms)`);
      if (opts.steps) {
        const steps = JSON.parse(fs.readFileSync(opts.steps, 'utf8'));
        const { failures } = await runSteps(page, steps);
        if (failures.length) exitCode = 1;
      } else {
        await page.waitForTimeout(opts.wait);
        fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
        await page.screenshot({ path: path.resolve(out) });
        console.log(`SHOT ${path.resolve(out)}`);
      }
    } catch (err) {
      console.log(`FAIL ${urlPath}: ${String(err.message).split('\n')[0]}`);
      exitCode = 1;
    }
    if (reportLog(log) > 0 && !opts.allowErrors) exitCode = 1;
    await context.close();
  }
} catch (err) {
  console.error('shot.mjs failed:', err);
  exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
}
process.exit(exitCode);
