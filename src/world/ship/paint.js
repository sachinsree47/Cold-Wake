// Canvas-painted textures for the ship exterior. Everything is drawn once at load time and cached under "ship:*" keys
// (see core/textures.js); ShipExterior.dispose() releases the GPU copies, which re-upload if a new ship is built.

import * as THREE from 'three';
import { makeCanvasTexture, paintNoise, paintStreaks, paintBlotches, hexCss, rgbaCss } from '../../core/textures.js';
import { RNG } from '../../core/mathx.js';
import { PALETTE, STORY, SHIP } from '../../config.js';
import { HULL_TEX } from './hull.js';

// ------------------------------------------------------------------------------------------------ hull plating

/** Porthole rows (plating height h, see hull.js hullH), fore-and-aft pitch and radius, all in metres. */
export const PORTS = { rows: [2.3, 4.6, 7.0, 11.7], pitch: 2.0, radius: 0.2 };
const STRIPE = [9.5, 9.72]; // the gold sheer stripe
const BOOT = [-1.1, 0.65]; // boot-topping band around the waterline

/** Deterministic porthole layout over one hull texture tile: [{ x, h, lit }]. Cabin C-47's porthole is always lit. */
export function portholeLayout() {
  const rng = new RNG(4713);
  const out = [];
  const n = Math.round(HULL_TEX.tileX / PORTS.pitch);
  const heroX = ((SHIP.heroPorthole.x % HULL_TEX.tileX) + HULL_TEX.tileX) % HULL_TEX.tileX;
  PORTS.rows.forEach((h, row) => {
    for (let i = 0; i < n; i++) {
      const x = i * PORTS.pitch;
      const hero = Math.abs(h - SHIP.heroPorthole.y) < 0.3 && Math.abs(x - heroX) < 0.5;
      // gaps where watertight bulkheads and stores interrupt the rows
      if (!hero && ((i + row * 2) % 7 === 6 || rng.chance(0.07))) continue;
      const lit = hero || rng.chance(h > 10 ? 0.62 : 0.4);
      out.push({ x, h, lit });
    }
  });
  return out;
}

/** Hull colour map: navy riveted plating, gold sheer stripe, oxide boot-topping, red anti-fouling, portholes. */
export function hullTexture() {
  const tex = makeCanvasTexture('ship:hull', HULL_TEX.width, HULL_TEX.height, (ctx, w, h) => {
    const { lo, hi, tileX } = HULL_TEX;
    const px = w / tileX;
    const py = h / (hi - lo);
    const Y = (hh) => (hi - hh) * py;
    const rng = new RNG(911);

    // base coats
    ctx.fillStyle = hexCss(PALETTE.hull);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8c2f24';
    ctx.fillRect(0, Y(BOOT[0]), w, h);
    ctx.fillStyle = hexCss(PALETTE.bootTopping);
    ctx.fillRect(0, Y(BOOT[1]), w, Y(BOOT[0]) - Y(BOOT[1]));

    // strakes of plating, each a row of staggered plates with a lapped seam on top and rivets along every edge
    const strake = 1.55;
    let row = 0;
    for (let s = lo; s < hi; s += strake, row++) {
      const plate = 7;
      const off = (row % 2) * plate * 0.5;
      for (let x = -plate; x < tileX + plate; x += plate) {
        const shade = rng.range(-0.07, 0.08);
        ctx.fillStyle = shade > 0 ? `rgba(120,150,190,${shade})` : `rgba(0,0,0,${-shade * 1.6})`;
        ctx.fillRect((x + off) * px, Y(s + strake), plate * px, strake * py);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, Y(s + strake), w, 2);
      ctx.fillStyle = 'rgba(160,180,210,0.15)';
      ctx.fillRect(0, Y(s + strake) + 2, w, 2);
      for (let x = 0; x < tileX; x += plate) {
        const bx = (x + off) * px;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(bx % w, Y(s + strake), 1.5, strake * py);
        ctx.fillStyle = 'rgba(170,190,220,0.18)';
        for (let r = s + 0.2; r < s + strake; r += 0.3) ctx.fillRect((bx + 3) % w, Y(r), 1, 1);
      }
      ctx.fillStyle = 'rgba(170,190,220,0.16)';
      for (let x = 0; x < tileX; x += 0.3) ctx.fillRect(x * px, Y(s + strake) + 4, 1, 1);
    }

    // salt scum just above the waterline, rain runs and rust bleeding down the plating
    const scum = ctx.createLinearGradient(0, Y(2.2), 0, Y(BOOT[1]));
    scum.addColorStop(0, 'rgba(150,170,175,0)');
    scum.addColorStop(1, 'rgba(150,170,175,0.12)');
    ctx.fillStyle = scum;
    ctx.fillRect(0, Y(2.2), w, Y(BOOT[1]) - Y(2.2));
    paintStreaks(ctx, w, h, { seed: 31, count: 520, color: '#9aa8b8', alpha: 0.05, direction: 'y', minLen: 0.04, maxLen: 0.25, width: 1.5 });
    paintStreaks(ctx, w, h, { seed: 32, count: 260, color: '#6a3a20', alpha: 0.07, direction: 'y', minLen: 0.03, maxLen: 0.14, width: 1 });
    paintBlotches(ctx, w, h, { seed: 33, count: 90, color: '#000', alpha: 0.12, minR: 0.02, maxR: 0.08 });

    // the gold sheer stripe with a darker keyline
    ctx.fillStyle = hexCss(PALETTE.hullStripe);
    ctx.fillRect(0, Y(STRIPE[1]), w, Y(STRIPE[0]) - Y(STRIPE[1]));
    ctx.fillStyle = 'rgba(255,240,190,0.35)';
    ctx.fillRect(0, Y(STRIPE[1]), w, 1.5);
    ctx.fillStyle = 'rgba(60,40,10,0.5)';
    ctx.fillRect(0, Y(STRIPE[0]) - 1, w, 1.5);

    // a crisp waterline between boot-topping and anti-fouling
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, Y(BOOT[0]) - 1, w, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, Y(BOOT[1]), w, 2);

    // portholes: dull brass rim, dark glass with a moonlit glint, a rust tear below some of them
    const rx = PORTS.radius * px;
    const ry = PORTS.radius * py;
    for (const p of portholeLayout()) {
      for (const wrap of [0, -w, w]) {
        const cx = p.x * px + wrap;
        const cy = Y(p.h);
        if (cx < -20 || cx > w + 20) continue;
        if (rng.chance(0.3)) {
          ctx.fillStyle = 'rgba(110,60,30,0.22)';
          ctx.fillRect(cx - 1, cy + ry, 2, rng.range(0.3, 1.1) * py);
        }
        ctx.fillStyle = '#5c5034';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 1.3, ry * 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.lit ? '#d8a860' : '#0b1118';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(200,220,255,0.35)';
        ctx.fillRect(cx - rx * 0.4, cy - ry * 0.55, 2, 2);
      }
    }
    paintNoise(ctx, w, h, { seed: 34, strength: 0.035 });
  });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Emissive map matching hullTexture: warm light behind the lit portholes, black elsewhere. */
export function hullGlowTexture() {
  const tex = makeCanvasTexture('ship:hull-glow', HULL_TEX.width / 2, HULL_TEX.height / 2, (ctx, w, h) => {
    const { lo, hi, tileX } = HULL_TEX;
    const px = w / tileX;
    const py = h / (hi - lo);
    const rng = new RNG(77);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    for (const p of portholeLayout()) {
      if (!p.lit) continue;
      const warm = rng.range(0.75, 1);
      for (const wrap of [0, -w, w]) {
        const cx = p.x * px + wrap;
        const cy = (hi - p.h) * py;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(px / py, 1);
        const r = PORTS.radius * py;
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, `rgba(255,${(214 * warm) | 0},${(130 * warm) | 0},1)`);
        g.addColorStop(0.75, `rgba(255,${(180 * warm) | 0},${(90 * warm) | 0},0.9)`);
        g.addColorStop(1, 'rgba(255,160,70,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ------------------------------------------------------------------------------------------------ superstructure

/** Cream-white riveted steel for house sides, bulkheads and fittings. Tiles every 4 m. */
export function whiteTexture() {
  return makeCanvasTexture('ship:white', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = hexCss(PALETTE.superstructure);
    ctx.fillRect(0, 0, w, h);
    paintBlotches(ctx, w, h, { seed: 41, count: 40, color: '#8f8a78', alpha: 0.08, minR: 0.05, maxR: 0.3 });
    // plate joints every 2 m, a horizontal joint at mid-height, rivet lines beside every joint
    for (let i = 0; i < 2; i++) {
      const x = i * 128 + 2;
      ctx.fillStyle = 'rgba(70,64,50,0.28)';
      ctx.fillRect(x, 0, 1.5, h);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(x + 1.5, 0, 1, h);
      ctx.fillStyle = 'rgba(80,72,56,0.35)';
      for (let y = 4; y < h; y += 8) ctx.fillRect(x + 5, y, 1.5, 1.5);
    }
    ctx.fillStyle = 'rgba(70,64,50,0.22)';
    ctx.fillRect(0, 128, w, 1.5);
    ctx.fillStyle = 'rgba(80,72,56,0.3)';
    for (let x = 4; x < w; x += 8) ctx.fillRect(x, 132, 1.5, 1.5);
    paintStreaks(ctx, w, h, { seed: 42, count: 60, color: '#7a5a3a', alpha: 0.07, direction: 'y', minLen: 0.05, maxLen: 0.3 });
    paintStreaks(ctx, w, h, { seed: 43, count: 90, color: '#6c6a60', alpha: 0.05, direction: 'y', minLen: 0.1, maxLen: 0.6 });
    paintNoise(ctx, w, h, { seed: 44, strength: 0.03 });
  });
}

/** Neutral grime for vertex-coloured fittings (boats, vents, chairs, bollards). Tiles every 2 m. */
export function grimeTexture() {
  return makeCanvasTexture('ship:grime', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(0, 0, w, h);
    paintBlotches(ctx, w, h, { seed: 51, count: 30, color: '#777', alpha: 0.12, minR: 0.08, maxR: 0.35 });
    paintStreaks(ctx, w, h, { seed: 52, count: 50, color: '#555', alpha: 0.07, direction: 'y', minLen: 0.1, maxLen: 0.5 });
    paintNoise(ctx, w, h, { seed: 53, strength: 0.05 });
  });
}

/** Scrubbed pine deck planking running fore-and-aft (u = x). Tiles every 4 m. */
export function deckTexture() {
  return makeCanvasTexture('ship:deck', 256, 256, (ctx, w, h) => {
    const rng = new RNG(61);
    const planks = 32;
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      let x = -rng.range(0, 90);
      while (x < w) {
        const len = rng.range(70, 150);
        const t = rng.range(-14, 14);
        ctx.fillStyle = `rgb(${138 + t},${108 + t * 0.8},${72 + t * 0.6})`;
        ctx.fillRect(x, i * ph, len, ph);
        ctx.fillStyle = 'rgba(30,20,10,0.55)';
        ctx.fillRect(x, i * ph, 1, ph);
        if (x + len > w) {
          ctx.fillStyle = `rgb(${138 + t},${108 + t * 0.8},${72 + t * 0.6})`;
          ctx.fillRect(x - w, i * ph, len, ph);
        }
        x += len;
      }
    }
    paintStreaks(ctx, w, h, { seed: 62, count: 500, color: '#3a2814', alpha: 0.12, direction: 'x', minLen: 0.05, maxLen: 0.4 });
    paintBlotches(ctx, w, h, { seed: 63, count: 26, color: '#2a2016', alpha: 0.1, minR: 0.04, maxR: 0.2 });
    ctx.fillStyle = 'rgba(20,14,8,0.8)';
    for (let i = 0; i < planks; i++) ctx.fillRect(0, i * ph, w, 1);
    paintNoise(ctx, w, h, { seed: 64, strength: 0.04 });
  });
}

/** Varnished teak for rails, benches and doors. Tiles every 1 m, grain along u. */
export function woodTexture() {
  return makeCanvasTexture('ship:wood', 128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#7a4a26';
    ctx.fillRect(0, 0, w, h);
    paintStreaks(ctx, w, h, { seed: 71, count: 160, color: '#3a1c0a', alpha: 0.25, direction: 'x', minLen: 0.3, maxLen: 1, wobble: 3 });
    paintStreaks(ctx, w, h, { seed: 72, count: 60, color: '#c08a50', alpha: 0.15, direction: 'x', minLen: 0.2, maxLen: 0.8, wobble: 2 });
    paintNoise(ctx, w, h, { seed: 73, strength: 0.04 });
  });
}

/** Funnel: crimson riveted rings, white band, black top, soot runs. u around, v = 0 at the boat deck .. 1 at the top. */
export function funnelTexture() {
  return makeCanvasTexture('ship:funnel', 128, 512, (ctx, w, h) => {
    const V = (v) => (1 - v) * h;
    ctx.fillStyle = hexCss(PALETTE.funnel);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = hexCss(PALETTE.funnelBand);
    ctx.fillRect(0, V(0.835), w, V(0.77) - V(0.835));
    ctx.fillStyle = hexCss(PALETTE.funnelCap);
    ctx.fillRect(0, 0, w, V(0.86));
    // riveted ring joints every metre or so
    for (let v = 0.06; v < 0.86; v += 0.072) {
      ctx.fillStyle = 'rgba(40,0,0,0.35)';
      ctx.fillRect(0, V(v), w, 1.5);
      ctx.fillStyle = 'rgba(255,200,180,0.12)';
      ctx.fillRect(0, V(v) + 1.5, w, 1);
      ctx.fillStyle = 'rgba(30,0,0,0.3)';
      for (let x = 2; x < w; x += 5) ctx.fillRect(x, V(v) - 3, 1, 1);
    }
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = 'rgba(40,0,0,0.25)';
      ctx.fillRect(x, V(0.86), 1, V(0) - V(0.86));
    }
    // soot drifting down from the cap, heavier at the top
    const soot = ctx.createLinearGradient(0, V(1), 0, V(0.55));
    soot.addColorStop(0, 'rgba(10,8,8,0.5)');
    soot.addColorStop(1, 'rgba(10,8,8,0)');
    ctx.fillStyle = soot;
    ctx.fillRect(0, V(0.86), w, V(0.55) - V(0.86));
    paintStreaks(ctx, w, h, { seed: 81, count: 90, color: '#100808', alpha: 0.18, direction: 'y', minLen: 0.05, maxLen: 0.35 });
    paintBlotches(ctx, w, h, { seed: 82, count: 20, color: '#300', alpha: 0.12, minR: 0.1, maxR: 0.3 });
    paintNoise(ctx, w, h, { seed: 83, strength: 0.04 });
  });
}

/**
 * Window pane with alpha: transparent frame and muntins (the wall shows through), a softly lit interior with drawn
 * curtains. White; instance colours make it a warm lit window or a dark one.
 */
export function windowTexture() {
  return makeCanvasTexture(
    'ship:window',
    64,
    64,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w * 0.5, h * 0.45, 2, w * 0.5, h * 0.5, w * 0.62);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.6, '#d8ccb8');
      g.addColorStop(1, '#8a7a68');
      ctx.fillStyle = g;
      ctx.fillRect(5, 5, w - 10, h - 10);
      // curtains gathered at both sides
      for (const side of [0, 1]) {
        const x0 = side ? w - 5 - 12 : 5;
        const cg = ctx.createLinearGradient(x0, 0, x0 + 12, 0);
        cg.addColorStop(side ? 1 : 0, 'rgba(140,60,40,0.85)');
        cg.addColorStop(side ? 0 : 1, 'rgba(140,60,40,0.2)');
        ctx.fillStyle = cg;
        ctx.fillRect(x0, 5, 12, h - 10);
      }
      ctx.clearRect(w / 2 - 1.5, 5, 3, h - 10);
      ctx.clearRect(5, h * 0.36, w - 10, 3);
    },
    { wrap: 'clamp' },
  );
}

/** Churned foam for the wake ribbon: white streaks and lace on transparent, brightest along the middle (u = 0.5). */
export function foamTexture() {
  return makeCanvasTexture('ship:foam', 128, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = new RNG(131);
    for (let i = 0; i < 900; i++) {
      const u = rng.gauss() * 0.2 + 0.5;
      if (u < 0 || u > 1) continue;
      const x = u * w;
      const y = rng.range(0, h);
      const len = rng.range(4, 26);
      const a = rng.range(0.05, 0.3) * (1 - Math.abs(u - 0.5) * 1.6);
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, a)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rng.range(0.8, 3.5), len, rng.range(-0.15, 0.15), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x, y - h, rng.range(0.8, 3.5), len, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x, y + h, rng.range(0.8, 3.5), len, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// ------------------------------------------------------------------------------------------------ lettering

function letter(ctx, text, x, y, size, spacing) {
  ctx.font = `bold ${size}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillStyle = 'rgba(40,26,6,0.9)';
  ctx.fillText(text, x + 2, y + 2);
  ctx.fillStyle = hexCss(PALETTE.hullStripe);
  ctx.fillText(text, x, y);
}

/** "MERIDIAN" in gilt capitals for the bows (transparent background). */
export function bowNameTexture() {
  return makeCanvasTexture(
    'ship:name-bow',
    512,
    64,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      letter(ctx, STORY.shipShortName.toUpperCase(), w / 2, h / 2 + 2, 52, 10);
    },
    { wrap: 'clamp' },
  );
}

/** Name and port of registry for the counter stern. */
export function sternNameTexture() {
  return makeCanvasTexture(
    'ship:name-stern',
    512,
    128,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      letter(ctx, STORY.shipShortName.toUpperCase(), w / 2, 40, 54, 10);
      letter(ctx, STORY.departure.toUpperCase(), w / 2, 98, 30, 8);
    },
    { wrap: 'clamp' },
  );
}

/**
 * Plating scored by grinding ice, for showDamage(): long fore-and-aft scrapes down to bare steel, rust bleeding
 * from them, and dented plates (dark hollows with a lit lip). Transparent background, dense in the middle band.
 */
export function scoreTexture() {
  return makeCanvasTexture(
    'ship:score',
    1024,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const rng = new RNG(311);
      const band = (y) => Math.sin(Math.PI * Math.min(1, Math.max(0, y / h))); // fades out at top and bottom
      // dents first, under the scratches
      for (let i = 0; i < 26; i++) {
        const x = rng.range(30, w - 30);
        const y = rng.range(h * 0.2, h * 0.85);
        const rx = rng.range(18, 60);
        const ry = rx * rng.range(0.35, 0.7);
        const g = ctx.createRadialGradient(x, y + ry * 0.2, 1, x, y, rx);
        g.addColorStop(0, 'rgba(0,0,0,0.55)');
        g.addColorStop(0.7, 'rgba(8,10,14,0.35)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(150,160,172,${0.35 * band(y)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(x, y, rx * 0.95, ry * 0.95, 0, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      }
      // the scrapes: long, nearly level, a little ragged
      for (let i = 0; i < 230; i++) {
        const y0 = rng.range(4, h - 4);
        const a = band(y0);
        if (rng.next() > a + 0.15) continue;
        const x0 = rng.range(-80, w);
        const len = rng.range(60, 420);
        const steel = rng.chance(0.72);
        ctx.strokeStyle = steel ? `rgba(${rng.int(150, 205)},${rng.int(156, 210)},${rng.int(162, 214)},${(0.35 + 0.5 * rng.next()) * a})` : `rgba(140,72,36,${0.5 * a})`;
        ctx.lineWidth = rng.range(0.8, steel ? 3.2 : 2.2);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        const steps = 6;
        for (let s = 1; s <= steps; s++) ctx.lineTo(x0 + (len * s) / steps, y0 + rng.range(-1.6, 1.6) + s * 0.4);
        ctx.stroke();
        // rust weeping down from a deep scrape
        if (!steel || rng.chance(0.25)) {
          ctx.fillStyle = `rgba(120,58,28,${0.3 * a})`;
          ctx.fillRect(x0 + rng.range(0, len), y0, rng.range(1, 3), rng.range(6, 26));
        }
      }
    },
    { wrap: 'clamp' },
  );
}

/** A torn, buckled gash for showDamage(): dark hole, bent plate edges and rust. Transparent background. */
export function gashTexture() {
  return makeCanvasTexture(
    'ship:gash',
    512,
    128,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const rng = new RNG(97);
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const x = 20 + (i / 24) * (w - 40);
        const k = Math.sin((i / 24) * Math.PI);
        pts.push([x, h * 0.6 + rng.range(-7, 7) * k, (8 + 22 * k) * rng.range(0.6, 1.25)]);
      }
      // paint scraped back to bare, rust-streaked steel around the tear, then the dented, buckled plating edge
      ctx.fillStyle = 'rgba(168,146,124,0.8)';
      ctx.beginPath();
      pts.forEach(([x, y, r], i) => (i ? ctx.lineTo(x, y - r * 1.9) : ctx.moveTo(x, y - r * 1.9)));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + pts[i][2] * 1.9);
      ctx.fill();
      for (let i = 0; i < 60; i++) {
        const [x, y, r] = pts[rng.int(0, pts.length - 1)];
        ctx.fillStyle = rng.chance(0.5) ? 'rgba(150,80,40,0.5)' : 'rgba(190,196,204,0.45)';
        ctx.fillRect(x + rng.range(-10, 10), y + rng.range(-r * 1.7, r * 1.7), rng.range(2, 9), 1.5);
      }
      ctx.fillStyle = '#020304';
      ctx.beginPath();
      pts.forEach(([x, y, r], i) => (i ? ctx.lineTo(x, y - r) : ctx.moveTo(x, y - r)));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + pts[i][2] * 0.7);
      ctx.fill();
      ctx.strokeStyle = rgbaCss(0xc8d0d8, 0.85);
      ctx.lineWidth = 3;
      ctx.beginPath();
      pts.forEach(([x, y, r], i) => (i ? ctx.lineTo(x, y - r) : ctx.moveTo(x, y - r)));
      ctx.stroke();
    },
    { wrap: 'clamp' },
  );
}
