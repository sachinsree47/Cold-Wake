// Geometry helpers of the open-sea set: a profile swept along a path, raised stroke letters, the frame of a surface.

import * as THREE from 'three';

/**
 * Sweep a closed 2D profile along a path.
 * @param {{x:number,y:number,z:number,nx:number,nz:number}[]} path   points with a horizontal outward normal
 * @param {[number, number][]} profile   [across (along the normal), up] pairs, counter-clockwise seen from the path's start
 * @param {{ tile?: number, closed?: boolean }} [o]
 */
export function sweepGeometry(path, profile, o = {}) {
  const tile = o.tile ?? 1;
  const P = [];
  const UV = [];
  const I = [];
  const m = profile.length;
  let arc = 0;
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (i > 0) arc += Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y, p.z - path[i - 1].z);
    for (let j = 0; j <= m; j++) {
      const [a, b] = profile[j % m];
      P.push(p.x + p.nx * a, p.y + b, p.z + p.nz * a);
      UV.push(arc / tile, j / m);
    }
  }
  for (let i = 0; i < path.length - 1; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j;
      const b = a + m + 1;
      I.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  // make sure the faces point out of the profile: flip if the first face's normal points inward
  const n = g.attributes.normal;
  const p0 = new THREE.Vector3().fromBufferAttribute(g.attributes.position, 0);
  const c = new THREE.Vector3(path[0].x, path[0].y, path[0].z);
  let cx = 0;
  let cy = 0;
  for (const [a, b] of profile) {
    cx += a / m;
    cy += b / m;
  }
  c.x += path[0].nx * cx;
  c.y += cy;
  c.z += path[0].nz * cx;
  const out = p0.sub(c);
  if (out.dot(new THREE.Vector3().fromBufferAttribute(n, 0)) < 0) {
    const idx = g.index;
    for (let i = 0; i < idx.count; i += 3) {
      const t = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, t);
    }
    g.computeVertexNormals();
  }
  if (o.capEnds !== false) {
    // close both ends with fans so the profile reads as solid
    const base = g.attributes.position.count;
    const pos = Array.from(g.attributes.position.array);
    const uv = Array.from(g.attributes.uv.array);
    const idx = Array.from(g.index.array);
    for (const [end, dir] of [[0, -1], [path.length - 1, 1]]) {
      const p = path[end];
      const k = pos.length / 3;
      pos.push(p.x + p.nx * cx, p.y + cy, p.z + p.nz * cx);
      uv.push(0, 0);
      for (let j = 0; j < m; j++) {
        const a = end * (m + 1) + j;
        if (dir < 0) idx.push(k, a + 1, a);
        else idx.push(k, a, a + 1);
      }
    }
    const h = new THREE.BufferGeometry();
    h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    h.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    h.setIndex(idx);
    h.computeVertexNormals();
    g.dispose();
    void base;
    return h;
  }
  return g;
}

// -------------------------------------------------------------------------------------------- stroke letters

/** Glyphs as stroke polylines in a box of width w (relative to the height) and height 1. */
const arc = (cx, cy, rx, ry, a0, a1, n = 8) => {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
};
const bowl = (x0, x1, y0, y1) => [[0, y1], ...arc(x0, (y0 + y1) / 2, x1 - x0, (y1 - y0) / 2, Math.PI / 2, -Math.PI / 2, 6), [0, y0]];

export const GLYPHS = {
  M: { w: 0.86, s: [[[0, 0], [0, 1], [0.5, 0.42], [1, 1], [1, 0]]] },
  E: { w: 0.6, s: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.52], [0.82, 0.52]]] },
  R: { w: 0.68, s: [bowl(0.55, 1, 0.5, 1), [[0, 0], [0, 1]], [[0.5, 0.5], [1, 0]]] },
  I: { w: 0.16, s: [[[0.5, 0], [0.5, 1]]] },
  D: { w: 0.74, s: [[[0, 0], [0, 1]], [[0, 1], ...arc(0.42, 0.5, 0.58, 0.5, Math.PI / 2, -Math.PI / 2, 10), [0, 0]]] },
  A: { w: 0.78, s: [[[0, 0], [0.43, 1], [0.57, 1], [1, 0]], [[0.2, 0.36], [0.8, 0.36]]] },
  N: { w: 0.72, s: [[[0, 0], [0, 1], [1, 0], [1, 1]]] },
  P: { w: 0.66, s: [[[0, 0], [0, 1]], bowl(0.55, 1, 0.46, 1)] },
  O: { w: 0.82, s: [arc(0.5, 0.5, 0.5, 0.5, 0, Math.PI * 2, 16)] },
  T: { w: 0.7, s: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]] },
  H: { w: 0.72, s: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.52], [1, 0.52]]] },
  L: { w: 0.58, s: [[[0, 1], [0, 0], [1, 0]]] },
  ' ': { w: 0.4, s: [] },
};

/**
 * Raised letters of `text`, `height` tall, as one geometry in a local frame: x to the right, y up, z out of the
 * surface (the letters stand from z = -0.01 to z = depth). Returns { geometry, width }.
 */
export function strokeText(text, height, { stroke = 0.13, depth = 0.04, spacing = 0.22 } = {}) {
  const parts = [];
  let x = 0;
  const th = stroke * height;
  for (const ch of text) {
    const g = GLYPHS[ch] || GLYPHS[' '];
    const w = g.w * height;
    for (const line of g.s) {
      for (let i = 0; i < line.length - 1; i++) {
        const ax = x + line[i][0] * w;
        const ay = line[i][1] * height;
        const bx = x + line[i + 1][0] * w;
        const by = line[i + 1][1] * height;
        const len = Math.hypot(bx - ax, by - ay);
        if (len < 1e-5) continue;
        const box = new THREE.BoxGeometry(len + th * 0.92, th, depth + 0.01);
        box.rotateZ(Math.atan2(by - ay, bx - ax));
        box.translate((ax + bx) / 2, (ay + by) / 2, depth / 2 - 0.005);
        parts.push(box);
      }
    }
    x += w + spacing * height;
  }
  const width = x - spacing * height;
  const geo = mergeAll(parts);
  geo.translate(-width / 2, -height / 2, 0);
  return { geometry: geo, width };
}

/** Merge BufferGeometries that share position / normal / uv (all indexed). */
export function mergeAll(list) {
  const P = [];
  const N = [];
  const U = [];
  const I = [];
  for (const g of list) {
    const base = P.length / 3;
    P.push(...g.attributes.position.array);
    N.push(...g.attributes.normal.array);
    U.push(...g.attributes.uv.array);
    for (const i of g.index.array) I.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  out.setIndex(I);
  return out;
}

/** Matrix of a frame at `pos` whose z axis is `normal` and whose y axis is as close to `up` as possible. */
export function surfaceFrame(pos, normal, up = new THREE.Vector3(0, 1, 0)) {
  const z = normal.clone().normalize();
  const x = new THREE.Vector3().crossVectors(up, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(pos);
}
