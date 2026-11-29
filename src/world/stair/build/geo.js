// Small geometry helpers for the staircase builders (pure three.js, no DOM).
//
//   railGeometry(points, w, h, z)          a rail of rounded section swept along a polyline [[x, y], ...] at fixed z
//                                          (u = metres along, v = round the section)
//   wallBand(xs, yLo(x), yHi(x), z, dir)   a vertical strip on a wall plane z, from yLo to yHi, sampled at xs,
//                                          facing dir (+1 = +z, -1 = -z); uv in metres (u along x, v up)
//   slopedPanel(x0, x1, yLo(x), yHi(x), z) a flat panel in the plane z whose bottom and top edges follow two lines;
//                                          uv 0..1 (u along x, v from the bottom edge to the top edge), both faces
//   ceilingRing(cx, r, half, y, seg)       the ceiling between a square hole of side 2*half and a circle of radius r
//                                          centred at (cx, 0), facing down

import * as THREE from 'three';

function build(pos, nor, uv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Rail swept along [[x, y], ...] in the plane z. Section: `w` wide (z), `h` tall, rounded corners (8 sides). */
export function railGeometry(points, w, h, z) {
  const sec = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // a squashed superellipse: flat-ish sides, rounded top (a hand-rail section)
    const c = Math.cos(a);
    const s = Math.sin(a);
    sec.push([Math.sign(c) * Math.pow(Math.abs(c), 0.7) * (w / 2), Math.sign(s) * Math.pow(Math.abs(s), 0.7) * (h / 2), c, s]);
  }
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  let along = 0;
  for (let p = 0; p < points.length; p++) {
    const [x, y] = points[p];
    if (p > 0) along += Math.hypot(x - points[p - 1][0], y - points[p - 1][1]);
    // the section stays vertical (a rail does not lean with the pitch); mitre is ignored at these angles
    for (let i = 0; i <= n; i++) {
      const [sz, sy, nz, ny] = sec[i % n];
      pos.push(x, y + sy, z + sz);
      nor.push(0, ny, nz);
      uv.push(along, i / n);
    }
  }
  for (let p = 0; p < points.length - 1; p++) {
    for (let i = 0; i < n; i++) {
      const a = p * (n + 1) + i;
      const b = a + n + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = build(pos, nor, uv, idx);
  return g;
}

/** Vertical strip on the wall plane z between yLo(x) and yHi(x), sampled at xs. Faces dir * z. */
export function wallBand(xs, yLo, yHi, z, dir) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  xs.forEach((x, i) => {
    const y0 = yLo(x);
    const y1 = yHi(x);
    pos.push(x, y0, z, x, y1, z);
    nor.push(0, 0, dir, 0, 0, dir);
    uv.push(x, y0, x, y1);
    if (i > 0) {
      const a = (i - 1) * 2;
      if (dir > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  return build(pos, nor, uv, idx);
}

/** A flat panel in the plane z (both faces) between yLo(x) and yHi(x), x0..x1; uv 0..1 over it. */
export function slopedPanel(x0, x1, yLo, yHi, z) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (const dir of [1, -1]) {
    const base = pos.length / 3;
    for (const [x, u] of [[x0, 0], [x1, 1]]) {
      pos.push(x, yLo(x), z, x, yHi(x), z);
      nor.push(0, 0, dir, 0, 0, dir);
      uv.push(u, 0, u, 1);
    }
    if (dir > 0) idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    else idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  return build(pos, nor, uv, idx);
}

/** The ceiling between a square hole (side 2 * half) and a circle of radius r, centred at (cx, *, 0), facing -y. */
export function ceilingRing(cx, r, half, y, seg = 32) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = half / Math.max(Math.abs(c), Math.abs(s)); // ray from the centre to the square's edge
    const ix = cx + c * r;
    const iz = s * r;
    const ox = cx + c * k;
    const oz = s * k;
    pos.push(ix, y, iz, ox, y, oz);
    nor.push(0, -1, 0, 0, -1, 0);
    uv.push(ix / 1.2, iz / 1.2, ox / 1.2, oz / 1.2);
    if (i > 0) {
      const a0 = (i - 1) * 2;
      idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
    }
  }
  return build(pos, nor, uv, idx);
}
