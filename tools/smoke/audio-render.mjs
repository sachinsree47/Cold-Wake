// The score and the beds MEASURED (run: node tools/smoke.mjs audio-render). Nobody can listen from a terminal, so
// this renders every score state at three energies, every place's bed, and the changes between them on an
// OfflineAudioContext in a headless browser (src/audio/scenecheck.js), and checks:
//   no clipping      the mix before the safety limiter stays under full scale, and nothing is NaN
//   no silence       no 50 ms window of a state or a bed falls to silence
//   loudness         every state gets louder as its energy rises
//   states differ    every pair of states differs clearly in tempo (onsets), register (centroid) or spectrum
//   places differ    every pair of beds differs clearly in centroid, low or high share, or onset rate
//   no clicks        the largest sample-to-sample step around a change is no larger than in the steady stretches
//   sound effects    an impact stands out of a peak score and its bed, and the music ducks under it
// It needs the installed Edge or Chrome (tools/lib/harness.mjs). Without one it reports that and checks nothing.
// Set COLDWAKE_BASE=http://localhost:5173 to use a running dev server instead of a private one.

import { startServer, launchBrowser, openPage } from '../lib/harness.mjs';

const log2 = (a, b) => Math.abs(Math.log2(Math.max(a, 1e-9) / Math.max(b, 1e-9)));

/** How far apart two measurements are, per feature, in units of "clearly different". */
function distance(a, b) {
  return {
    centroid: log2(a.centroid, b.centroid) / 0.3, // ~23 % in brightness
    onsets: Math.abs(a.onsets - b.onsets) / Math.max(0.6, 0.3 * Math.max(a.onsets, b.onsets)),
    low: Math.abs(a.low - b.low) / 0.08,
    high: Math.abs(a.high - b.high) / 0.04,
    fluct: Math.abs(a.fluct - b.fluct) / 0.12, // how much the level moves
    width: Math.abs(a.width - b.width) / 0.1, // how wide it sits
  };
}
const biggest = (d) => Object.entries(d).sort((x, y) => y[1] - x[1])[0];

export default async function (t) {
  let server = null;
  let browser = null;
  try {
    try {
      browser = await launchBrowser();
    } catch (err) {
      t.info(`no browser to render in (${err.message.split('\n')[0]}): nothing measured`);
      return;
    }
    const base = process.env.COLDWAKE_BASE || (server = await startServer()).url;
    const { page, log } = await openPage(browser);
    // a bare page of the same origin (a source file shown as text): the modules import, and no game competes
    // with the renders
    await page.goto(`${base}/src/audio/scenes.js`, { waitUntil: 'load', timeout: 120000 });
    page.setDefaultTimeout(1800000);
    const t0 = Date.now();
    const m = await page.evaluate(async () => (await import('/src/audio/scenecheck.js')).measureScenes());
    t.info(`rendered in ${Math.round((Date.now() - t0) / 1000)} s at ${m.sampleRate} Hz`);
    const errors = [...log.pageErrors, ...log.errors.filter((e) => !/404/.test(e))]; // (the bare page has no favicon)
    t.ok(!errors.length, `no errors in the page (${errors.slice(0, 3).join(' | ')})`);

    // ------------------------------------------------------------------------------------------ the states
    const states = Object.keys(m.states);
    for (const s of states) {
      const rows = Object.entries(m.states[s]).sort((a, b) => a[0] - b[0]);
      const line = rows.map(([E, f]) => `E${E}: rms ${f.rms} pre ${f.pre} c${f.centroid} on/s ${f.onsets} ${f.bpm}bpm`).join(' | ');
      t.info(`${s}: ${line}`);
      t.ok(rows.every(([, f]) => !f.nan && f.pre < 1), `${s}: no clipping (peak before the limiter ${Math.max(...rows.map(([, f]) => f.pre)).toFixed(3)})`); // prettier-ignore
      t.ok(rows.every(([, f]) => f.quietest > 2e-4), `${s}: never silent (quietest 50 ms ${Math.min(...rows.map(([, f]) => f.quietest))})`); // prettier-ignore
      const rms = rows.map(([, f]) => f.rms);
      t.ok(rms.every((v, i) => i === 0 || v > rms[i - 1]), `${s}: louder as the energy rises (${rms.join(' < ')})`);
    }
    const mid = (s) => m.states[s][0.5];
    let worst = null;
    for (let i = 0; i < states.length; i++) {
      for (let j = i + 1; j < states.length; j++) {
        const [feature, amount] = biggest(distance(mid(states[i]), mid(states[j])));
        if (!worst || amount < worst.amount) worst = { pair: `${states[i]}/${states[j]}`, feature, amount };
        t.ok(amount >= 1, `${states[i]} and ${states[j]} differ (most in ${feature}: ${amount.toFixed(2)})`);
      }
    }
    t.info(`closest pair of states: ${worst.pair} (${worst.feature} ${worst.amount.toFixed(2)})`);
    const bpm = states.map((s) => `${s} ${mid(s).bpm}`).join(', ');
    t.info(`tempo composed at energy 0.5: ${bpm}`);

    // ------------------------------------------------------------------------------------------ the places
    const places = Object.keys(m.places);
    for (const p of places) {
      const f = m.places[p];
      t.info(`${p}: rms ${f.rms} pre ${f.pre} c${f.centroid} low ${f.low} high ${f.high} on/s ${f.onsets} fluct ${f.fluct} width ${f.width}`);
      t.ok(!f.nan && f.pre < 1, `${p}: no clipping (${f.pre})`);
      t.ok(f.quietest > 2e-4, `${p}: never silent (quietest 50 ms ${f.quietest})`);
    }
    for (let i = 0; i < places.length; i++) {
      for (let j = i + 1; j < places.length; j++) {
        const [feature, amount] = biggest(distance(m.places[places[i]], m.places[places[j]]));
        t.ok(amount >= 1, `${places[i]} and ${places[j]} sound different (most in ${feature}: ${amount.toFixed(2)})`);
      }
    }

    // ---------------------------------------------------------------------------------------- transitions
    for (const [name, x] of Object.entries(m.transitions)) {
      t.ok(x.ratio < 1.5, `${name}: no click (largest step around the change ${x.around} against ${Math.max(x.before, x.after)} steady: x${x.ratio})`); // prettier-ignore
      if (name !== 'score off') t.ok(x.quietest > 2e-4, `${name}: no gap (quietest 50 ms ${x.quietest})`);
    }

    // -------------------------------------------------------------------------------------- the mix
    t.ok(m.mix.standsOutDb > 3, `an impact stands ${m.mix.standsOutDb} dB out of a peak score in the stair hall`);
    t.ok(m.mix.duckMin < 0.85, `the music ducks under it (to ${m.mix.duckMin})`);
  } finally {
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
  }
}
