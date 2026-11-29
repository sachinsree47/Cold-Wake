// Inline SVG artwork for the interface: compass rose, sunburst, icons and the cracks of the door meter.
// Everything here is a pure string builder (no DOM access), so the module imports cleanly under Node.
// The markup is static and trusted; it reaches the document through dom.js `art()`.

import { mulberry32 } from '../core/mathx.js';

const r2 = (n) => Math.round(n * 100) / 100;

/** Point on a circle, measured clockwise from "north" like a compass bearing. */
const bearing = (cx, cy, radius, deg) => {
  const a = (deg * Math.PI) / 180;
  return `${r2(cx + Math.sin(a) * radius)} ${r2(cy - Math.cos(a) * radius)}`;
};

/** Eight-point compass rose inside a graduated ring. Drawn in currentColor. */
export function compassRose() {
  let ticks = '';
  for (let i = 0; i < 32; i++) {
    const deg = (i * 360) / 32;
    ticks += `M${bearing(50, 50, i % 4 === 0 ? 37.5 : 40, deg)}L${bearing(50, 50, 43.5, deg)}`;
  }
  // Each point is a kite split down the middle: one lit facet, one shaded.
  const point = (deg, length, half) =>
    `<g transform="rotate(${deg} 50 50)">` +
    `<path d="M50 ${50 - length}L50 50L${50 - half} ${50 - half}Z"/>` +
    `<path class="cw-rose__shade" d="M50 ${50 - length}L${50 + half} ${50 - half}L50 50Z"/></g>`;
  let points = '';
  for (let i = 0; i < 4; i++) points += point(45 + i * 90, 29, 4.4);
  for (let i = 0; i < 4; i++) points += point(i * 90, 49, 6.6);
  return (
    '<svg class="cw-rose" viewBox="0 0 100 100" aria-hidden="true">' +
    '<g fill="none" stroke="currentColor">' +
    '<circle cx="50" cy="50" r="45.5" stroke-width="1.1"/><circle cx="50" cy="50" r="35.5" stroke-width=".8"/>' +
    `<path d="${ticks}" stroke-width=".9"/></g>` +
    `<g fill="currentColor">${points}</g>` +
    '<circle cx="50" cy="50" r="3.4" fill="currentColor"/><circle class="cw-rose__pin" cx="50" cy="50" r="1.3"/></svg>'
  );
}

/** Art-deco fan of rays rising from the bottom centre (level-complete crest). */
export function sunburst() {
  let rays = '';
  for (let i = -11; i <= 11; i++) {
    const deg = i * 7.6;
    rays += `M${bearing(100, 100, 31, deg)}L${bearing(100, 100, i % 2 === 0 ? 98 : 78, deg)}`;
  }
  return (
    '<svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMax meet" aria-hidden="true">' +
    `<g fill="none" stroke="currentColor"><path d="${rays}" stroke-width=".55"/>` +
    '<path d="M69 100A31 31 0 0 1 131 100" stroke-width=".9"/><path d="M75 100A25 25 0 0 1 125 100" stroke-width=".5"/></g></svg>'
  );
}

const dir1 = (rnd) => (rnd() < 0.5 ? -1 : 1);

/**
 * A fracture across the door meter at a stage notch, different for every seed: a jagged split straight through the
 * bar with hairline branches running along it either side, like a cracked enamel gauge. The box is stretched to
 * the bar, so the CSS draws the strokes with a non-scaling width.
 */
export function crack(seed) {
  const rnd = mulberry32(seed);
  const steps = 5;
  const points = [];
  let main = '';
  for (let i = 0; i <= steps; i++) {
    const y = (i / steps) * 40;
    const x = 50 + (i === 0 || i === steps ? (rnd() - 0.5) * 4 : (rnd() - 0.5) * 10);
    points.push([x, y]);
    main += `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`;
  }
  let branches = '';
  for (let i = 1; i < steps; i++) {
    const [x0, y0] = points[i];
    for (const dir of rnd() < 0.5 ? [-1, 1] : [dir1(rnd)]) {
      let x = x0;
      let y = y0;
      branches += `M${r2(x)} ${r2(y)}`;
      const segs = 2 + Math.floor(rnd() * 3);
      for (let s = 0; s < segs; s++) {
        x += dir * (6 + rnd() * 12);
        y = Math.min(39, Math.max(1, y + (rnd() - 0.5) * 12));
        branches += `L${r2(x)} ${r2(y)}`;
      }
    }
  }
  return (
    '<svg class="cw-notch__crack" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">' +
    `<path d="${main}" pathLength="1"/><path class="cw-notch__twig" d="${branches}" pathLength="1"/></svg>`
  );
}

/**
 * A drawn portrait for the "Who are you?" cards: a bust in an oval frame, in the interface's cream and brass.
 * gender 'm' = short hair with a parting, shirt and braces; 'f' = chin-length waves and a blouse.
 * (The cards show a render of the real 3D avatar when one is supplied; this is the fallback and the placeholder.)
 */
export function portrait(gender) {
  const f = gender === 'f';
  const skin = '#e4bd9f';
  const shade = '#c99878';
  const hair = f ? '#6a4226' : '#3a2a1f';
  const cloth = f ? '#efe9da' : '#e2dccb';
  const id = f ? 'cw-pf' : 'cw-pm';
  const shoulders = f
    ? 'M17 152C18 124 36 113 52 107L60 118 68 107C84 113 102 124 103 152Z'
    : 'M10 152C12 121 32 110 49 105L60 117 71 105C88 110 108 121 110 152Z';
  const collar = f
    ? '<path d="M52 107L60 122 68 107" fill="none" stroke="#b9ad92" stroke-width="1.6" stroke-linejoin="round"/><path d="M60 122V152" stroke="#cfc6ae" stroke-width="1"/>'
    : '<path d="M49 105L57 118 60 114 63 118 71 105" fill="#f3efe3" stroke="#b9ad92" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M36 112L42 152M84 112L78 152" stroke="#5a3324" stroke-width="4"/>';
  const back = f
    ? `<path d="M35 84C27 54 38 27 60 27 82 27 93 54 85 84 83 93 74 93 73 84L47 84C46 93 37 93 35 84Z" fill="${hair}"/>`
    : '';
  const top = f
    ? `<path d="M41 63C39 45 48 36 61 36 74 36 82 46 79 63 76 52 70 47 62 47 55 47 50 50 47 55 45 58 43 61 41 63Z" fill="${hair}"/>` +
      `<path d="M40 64C38 72 39 80 43 86M80 64C82 72 81 80 77 86" fill="none" stroke="${hair}" stroke-width="5" stroke-linecap="round"/>`
    : `<path d="M39 60C36 41 47 31 61 31 76 31 85 42 81 60 79 51 75 46 68 45 60 44 52 45 46 49 42 52 40 56 39 60Z" fill="${hair}"/>` +
      '<path d="M52 33C55 38 62 42 71 43" fill="none" stroke="#5b4534" stroke-width="1"/>';
  const face = f
    ? '<path d="M49 60q4-3 8 0M63 60q4-3 8 0" fill="none" stroke="#4a2f20" stroke-width="1.5" stroke-linecap="round"/>' +
      '<ellipse cx="53" cy="64" rx="2.3" ry="1.7" fill="#2b2019"/><ellipse cx="67" cy="64" rx="2.3" ry="1.7" fill="#2b2019"/>' +
      `<path d="M60 66v8l-3 2" fill="none" stroke="${shade}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>` +
      '<path d="M54 82q6 3.4 12 0-6-2.4-12 0Z" fill="#b5523b"/>'
    : '<path d="M47 59h9M64 59h9" stroke="#2f2119" stroke-width="2" stroke-linecap="round"/>' +
      '<ellipse cx="52" cy="64" rx="2.2" ry="1.6" fill="#2b2019"/><ellipse cx="68" cy="64" rx="2.2" ry="1.6" fill="#2b2019"/>' +
      `<path d="M60 65v9l-3.4 2" fill="none" stroke="${shade}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>` +
      '<path d="M54 83h12" stroke="#8a5646" stroke-width="1.8" stroke-linecap="round"/>';
  return (
    `<svg viewBox="0 0 120 152" aria-hidden="true"><defs><clipPath id="${id}"><ellipse cx="60" cy="76" rx="50" ry="70"/></clipPath></defs>` +
    '<ellipse cx="60" cy="76" rx="50" ry="70" fill="#101b2e"/>' +
    `<g clip-path="url(#${id})">${back}` +
    `<path d="${shoulders}" fill="${cloth}"/>${collar}` +
    `<path d="M52 88L51 106 60 117 69 106 68 88Z" fill="${shade}"/>` +
    `<ellipse cx="38.5" cy="66" rx="3" ry="5" fill="${shade}"/><ellipse cx="81.5" cy="66" rx="3" ry="5" fill="${shade}"/>` +
    `<path d="M40 60C40 44 49 37 60 37 71 37 80 44 80 60 80 76 72 92 60 92 48 92 40 76 40 60Z" fill="${skin}"/>` +
    `${top}${face}</g>` +
    '<ellipse cx="60" cy="76" rx="50" ry="70" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<ellipse cx="60" cy="76" rx="54" ry="74" fill="none" stroke="currentColor" stroke-width=".6" opacity=".6"/></svg>'
  );
}

const icon = (viewBox, body) => `<svg viewBox="${viewBox}" aria-hidden="true">${body}</svg>`;

export const ICON_TICK = icon(
  '0 0 16 16',
  '<path d="M3.4 8.5l3.1 3.1 6.1-7" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>',
);

/** A pair of lungs under a windpipe (breath meter). */
export const ICON_LUNGS = icon(
  '0 0 32 32',
  '<path d="M16 3.5v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M16 13.2l-3.2 3.1M16 13.2l3.2 3.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
    '<path d="M13.6 9.2c-1-.9-2.3-.6-3.6.6C6.6 13 4 17.9 4 23c0 2.9 1.5 4.3 4 4 3.5-.5 6.2-2.2 6.2-5.8V11c0-.7-.2-1.4-.6-1.8z" fill="currentColor"/>' +
    '<path d="M18.4 9.2c1-.9 2.3-.6 3.6.6 3.4 3.2 6 8.1 6 13.2 0 2.9-1.5 4.3-4 4-3.5-.5-6.2-2.2-6.2-5.8V11c0-.7.2-1.4.6-1.8z" fill="currentColor"/>',
);

/** A heart (health bar). */
export const ICON_HEART = icon(
  '0 0 32 32',
  '<path d="M16 28C9.5 22.6 3.5 17.4 3.5 11.2 3.5 7.2 6.6 4.2 10.4 4.2c2.3 0 4.3 1.1 5.6 3 1.3-1.9 3.3-3 5.6-3 3.8 0 6.9 3 6.9 7 0 6.2-6 11.4-12.5 16.8z" fill="currentColor"/>' +
    '<path d="M9.6 8.4c-1.6.5-2.7 1.9-2.7 3.6" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.6" stroke-linecap="round"/>',
);

/** A snowflake (cold meter). */
export const ICON_COLD = icon(
  '0 0 32 32',
  '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M16 3v26M4.7 9.5l22.6 13M27.3 9.5l-22.6 13"/>' +
    '<path d="M12.6 5.4L16 8.6l3.4-3.2M12.6 26.6L16 23.4l3.4 3.2M5.3 14.2l4.5-1.3-1.1-4.6M26.7 17.8l-4.5 1.3 1.1 4.6M26.7 14.2l-4.5-1.3 1.1-4.6M5.3 17.8l4.5 1.3-1.1 4.6"/></g>',
);

/** An accumulator cell with its two terminals and a bolt of charge (the wireless set's battery meter). */
export const ICON_BATTERY = icon(
  '0 0 32 32',
  '<path d="M10 4.5v3.2M22 4.5v3.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' +
    '<rect x="5" y="7.6" width="22" height="20" rx="2.2" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M17.6 10.6l-5.4 8h3.9l-1.6 6 5.5-8.2h-3.9z" fill="currentColor"/>',
);

/**
 * A boat seen end-on, afloat, with the water inside it (the bilge gauge of part 5). The water inside is a rect of class
 * `cw-bilge__level` that the HUD scales from the bottom of the hull (0 dry .. 1 to the gunwales); the sea outside is
 * two short waves at its waterline.
 */
export const ICON_HULL = icon(
  '0 0 32 32',
  '<defs><clipPath id="cw-hull-in"><path d="M7.4 8.6V22.6c0 1.6 1 2.6 2.6 2.6h12c1.6 0 2.6-1 2.6-2.6V8.6z"/></clipPath></defs>' +
    '<rect class="cw-bilge__level" x="6" y="8.6" width="20" height="16.6" clip-path="url(#cw-hull-in)"/>' +
    '<path d="M5.6 6.8V22.8c0 2.6 1.8 4.2 4.2 4.2h12.4c2.4 0 4.2-1.6 4.2-4.2V6.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>' +
    '<path d="M3.6 6.8h5.4M23 6.8h5.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' +
    '<path d="M.8 19.6q1.2-1.2 2.4 0t2.4 0M26.4 19.6q1.2-1.2 2.4 0t2.4 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>',
);

/** Loudspeaker with sound waves and a cross; CSS shows one or the other (.is-muted on an ancestor). */
export const ICON_SOUND = icon(
  '0 0 22 20',
  '<path d="M2.5 7.3h3.3L10 3.8v12.4l-4.2-3.5H2.5z" fill="currentColor"/>' +
    '<g class="cw-snd__waves" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' +
    '<path d="M12.9 7.2a3.9 3.9 0 0 1 0 5.6"/><path d="M15.2 4.8a7.2 7.2 0 0 1 0 10.4"/></g>' +
    '<path class="cw-snd__cross" d="M13.6 7.4l5.2 5.2m0-5.2l-5.2 5.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
);

export const ICON_INFO = icon(
  '0 0 20 20',
  '<path d="M10 1.8l8.2 8.2-8.2 8.2L1.8 10z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M10 6.3l3.7 3.7-3.7 3.7L6.3 10z" fill="currentColor"/>',
);

export const ICON_WARN = icon(
  '0 0 20 20',
  '<path d="M10 2.4l8.2 14.8H1.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M10 7.8v4.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
    '<circle cx="10" cy="14.7" r="1.1" fill="currentColor"/>',
);

export const ICON_GOOD = icon(
  '0 0 20 20',
  '<path d="M10 1.8l8.2 8.2-8.2 8.2L1.8 10z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M6.3 10.2l2.6 2.6 4.8-5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
);
