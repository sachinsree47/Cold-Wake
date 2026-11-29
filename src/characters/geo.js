// Geometry helpers shared by the body, head, hair and hand builders. No scene graph, no DOM: safe under Node.
//
// Conventions (rig space, figure facing +Z, his left toward +X): a "loft" is a stack of elliptical rings along a bone;
// loft UVs run around the segment with the FRONT (+Z) at u = 0.5 and his right side (-X) at u = 0.25, v along the bone.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const gauss = (d, s) => Math.exp(-(d * d) / (2 * s * s));

/**
 * Loft of rings along `axis`. ring = [pos, rx, rz, cx = 0, cz = 0]: for axis 'y' the ring lies in XZ; for axis 'z'
 * (feet) rx is the half-width, rz the half-height and cz the centre height. sq > 2 squares the cross-section.
 * v = (pos - v0) / (v1 - v0). Winding is fixed up automatically so faces point outward.
 */
export function loft(rings, { sides = 8, sq = 2, v0 = rings[0][0], v1 = rings[rings.length - 1][0], axis = 'y' } = {}) {
  const n = rings.length;
  const pos = new Float32Array(n * (sides + 1) * 3);
  const uv = new Float32Array(n * (sides + 1) * 2);
  const ex = 2 / sq;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const [p, rx, rz, cx = 0, cz = 0] = rings[i];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * TAU;
      const s = Math.sin(a);
      const c = Math.cos(a);
      const x = cx - rx * Math.sign(s) * Math.abs(s) ** ex;
      const d = cz - rz * Math.sign(c) * Math.abs(c) ** ex;
      if (axis === 'y') pos.set([x, p, d], k * 3);
      else pos.set([x, d, p], k * 3);
      uv[k * 2] = j / sides;
      uv[k * 2 + 1] = (p - v0) / (v1 - v0);
      k++;
    }
  }
  const index = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + 1;
      const d = a + sides + 1;
      const c = d + 1;
      index.push(a, b, d, b, c, d);
    }
  }
  // outward check on a quad near the middle of the loft
  const mid = Math.floor((n - 1) / 2) * (sides + 1) + 1;
  const va = new THREE.Vector3().fromArray(pos, mid * 3);
  const vb = new THREE.Vector3().fromArray(pos, (mid + 1) * 3);
  const vd = new THREE.Vector3().fromArray(pos, (mid + sides + 1) * 3);
  const normal = new THREE.Vector3().crossVectors(vb.clone().sub(va), vd.clone().sub(va));
  const [p, , , cx = 0, cz = 0] = rings[Math.floor((n - 1) / 2)];
  const centre = axis === 'y' ? new THREE.Vector3(cx, p, cz) : new THREE.Vector3(cx, cz, p);
  if (normal.dot(va.clone().sub(centre)) < 0) flipWinding(index);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  weldSeam(g, n, sides);
  return g;
}

export function flipWinding(index) {
  for (let i = 0; i < index.length; i += 3) {
    const t = index[i + 1];
    index[i + 1] = index[i + 2];
    index[i + 2] = t;
  }
  return index;
}

/** Average the normals of the duplicated seam column so the back of every segment shades smoothly. */
export function weldSeam(g, rings, sides, first = 0) {
  const nrm = g.attributes.normal;
  for (let i = 0; i < rings; i++) {
    const a = first + i * (sides + 1);
    const b = a + sides;
    const x = nrm.getX(a) + nrm.getX(b);
    const y = nrm.getY(a) + nrm.getY(b);
    const z = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(a, x / l, y / l, z / l);
    nrm.setXYZ(b, x / l, y / l, z / l);
  }
}

/** Give every vertex of one row (a pole: all at the same point) the same averaged normal. */
export function weldRow(g, row, sides, first = 0) {
  const nrm = g.attributes.normal;
  const a = first + row * (sides + 1);
  let x = 0;
  let y = 0;
  let z = 0;
  for (let j = 0; j <= sides; j++) {
    x += nrm.getX(a + j);
    y += nrm.getY(a + j);
    z += nrm.getZ(a + j);
  }
  const l = Math.hypot(x, y, z) || 1;
  for (let j = 0; j <= sides; j++) nrm.setXYZ(a + j, x / l, y / l, z / l);
}

/**
 * Regular grid of rows x (cols + 1) vertices. vertex(i, j, P, UV) fills P = [x, y, z] and UV = [u, v].
 * poles: row indices whose vertices all share one point (the degenerate triangles are left out).
 * outward: flip the winding if the closed surface would face inward (signed volume).
 */
export function grid(rows, cols, vertex, { poles = [], outward = true, wrap = true } = {}) {
  const n = rows * (cols + 1);
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const P = [0, 0, 0];
  const UV = [0, 0];
  let k = 0;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j <= cols; j++) {
      vertex(i, j, P, UV);
      pos.set(P, k * 3);
      uv.set(UV, k * 2);
      k++;
    }
  }
  const index = [];
  for (let i = 0; i < rows - 1; i++) {
    const poleA = poles.includes(i);
    const poleB = poles.includes(i + 1);
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + 1;
      const d = a + cols + 1;
      const c = d + 1;
      if (!poleA) index.push(a, b, d);
      if (!poleB) index.push(b, c, d);
    }
  }
  if (outward) {
    let vol = 0;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 3;
      const b = index[i + 1] * 3;
      const c = index[i + 2] * 3;
      vol +=
        pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) +
        pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) +
        pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
    }
    if (vol < 0) flipWinding(index);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  if (wrap) weldSeam(g, rows, cols);
  for (const r of poles) weldRow(g, r, cols);
  return g;
}

/** Merge geometries (same attribute sets) and dispose the inputs. */
export function merge(list) {
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  return g;
}

/** Scale ring radii (not positions along the bone) by `w`, adding `pad` for cloth thickness. */
export const widen = (rings, w, pad = 0) => rings.map(([p, rx, rz, cx = 0, cz = 0]) => [p, rx > 0.012 ? rx * w + pad : rx, rz > 0.012 ? rz * w + pad : rz, cx * w, cz * w]);

/** Mirror ring centres in X (the other arm / leg of an asymmetric segment). */
export const mirrorRings = (rings) => rings.map(([p, rx, rz, cx = 0, cz = 0]) => [p, rx, rz, -cx, cz]);

/**
 * Smooth lookup in a table of rows [key, v1, v2, ...] sorted by ASCENDING key (Catmull-Rom between rows, clamped
 * outside). Writes the interpolated values (without the key) to `out` and returns it.
 */
export function sampleTable(table, key, out = []) {
  const n = table.length;
  let i = 0;
  if (key <= table[0][0]) {
    for (let k = 1; k < table[0].length; k++) out[k - 1] = table[0][k];
    return out;
  }
  if (key >= table[n - 1][0]) {
    for (let k = 1; k < table[n - 1].length; k++) out[k - 1] = table[n - 1][k];
    return out;
  }
  while (i < n - 2 && key > table[i + 1][0]) i++;
  const p1 = table[i];
  const p2 = table[i + 1];
  const p0 = table[Math.max(0, i - 1)];
  const p3 = table[Math.min(n - 1, i + 2)];
  const h = p2[0] - p1[0];
  const t = (key - p1[0]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  for (let k = 1; k < p1.length; k++) {
    // tangents from the neighbours' slopes (non-uniform keys), limited so the curve cannot overshoot wildly
    const m1 = i > 0 ? ((p2[k] - p0[k]) / (p2[0] - p0[0])) * h : p2[k] - p1[k];
    const m2 = i < n - 2 ? ((p3[k] - p1[k]) / (p3[0] - p1[0])) * h : p2[k] - p1[k];
    out[k - 1] = (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2;
  }
  return out;
}
