// Small geometry toolkit for the ship builders: primitives with metric UVs (so one tiling texture has the same
// texel density on every part), loft / sweep / lathe helpers, and a Batch that merges everything sharing a material
// into a single draw call (see kit.js, which also handles instancing).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP = new Set(['position', 'normal', 'uv', 'color']);
const _color = new THREE.Color();

/** Paint every vertex with one colour (an sRGB hex). */
export function setColor(geo, hex) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  _color.set(hex);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = _color.r;
    arr[i * 3 + 1] = _color.g;
    arr[i * 3 + 2] = _color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Box whose UVs advance one unit per `tile` metres on every face. */
export function boxGeo(sx, sy, sz, tile = 1) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (four vertices each).
  const dims = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / tile, (uv.getY(k) * dims[f][1]) / tile);
    }
  }
  return g;
}

/** Upright cylinder / cone frustum centred on the origin with metric UVs. */
export function cylGeo(rTop, rBottom, height, radial = 12, { open = false, tile = 1, heightSegments = 1 } = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, height, radial, heightSegments, open);
  const uv = g.attributes.uv;
  const around = (Math.PI * 2 * Math.max(rTop, rBottom)) / tile;
  const sideCount = (radial + 1) * (heightSegments + 1);
  for (let i = 0; i < uv.count; i++) {
    if (i < sideCount) uv.setXY(i, uv.getX(i) * around, (uv.getY(i) * height) / tile);
    else uv.setXY(i, (uv.getX(i) * 2 * rBottom) / tile, (uv.getY(i) * 2 * rBottom) / tile);
  }
  return g;
}

/**
 * Lofted grid of nu x nv vertices. pos(i, j) -> [x, y, z], uv(i, j) -> [u, v]. The surface normal points along
 * (d/di) x (d/dj); pass flip to reverse it. Zero-area cells (collapsed rows) are dropped.
 */
export function gridGeo(nu, nv, pos, uv, flip = false) {
  const positions = new Float32Array(nu * nv * 3);
  const uvs = new Float32Array(nu * nv * 2);
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const k = i * nv + j;
      const p = pos(i, j);
      positions[k * 3] = p[0];
      positions[k * 3 + 1] = p[1];
      positions[k * 3 + 2] = p[2];
      if (uv) {
        const t = uv(i, j, p);
        uvs[k * 2] = t[0];
        uvs[k * 2 + 1] = t[1];
      }
    }
  }
  const same = (a, b) =>
    Math.abs(positions[a * 3] - positions[b * 3]) < 1e-6 &&
    Math.abs(positions[a * 3 + 1] - positions[b * 3 + 1]) < 1e-6 &&
    Math.abs(positions[a * 3 + 2] - positions[b * 3 + 2]) < 1e-6;
  const index = [];
  const tri = (a, b, c) => {
    if (same(a, b) || same(b, c) || same(a, c)) return;
    if (flip) index.push(a, c, b);
    else index.push(a, b, c);
  };
  for (let i = 0; i < nu - 1; i++) {
    for (let j = 0; j < nv - 1; j++) {
      const a = i * nv + j;
      const b = (i + 1) * nv + j;
      const c = (i + 1) * nv + j + 1;
      const d = i * nv + j + 1;
      tri(a, b, c);
      tri(a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const _ref = new THREE.Vector3();

/**
 * Sweep a regular polygon along a polyline (pipes, davits, stays). `points` are THREE.Vector3 or [x, y, z];
 * the radius can taper from `radius` to `radiusEnd`. Open ended.
 */
export function tubeGeo(points, radius, sides = 6, radiusEnd = radius) {
  const P = points.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
  const n = P.length;
  const positions = [];
  const normals = [];
  const uvs = [];
  let dist = 0;
  // A fixed reference keeps the cross-section from twisting along gently curved paths.
  _t.subVectors(P[n - 1], P[0]).normalize();
  _ref.set(0, 1, 0);
  if (Math.abs(_t.y) > 0.9) _ref.set(0, 0, 1);
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)];
    const c = P[Math.min(n - 1, i + 1)];
    _t.subVectors(c, a).normalize();
    _n.crossVectors(_ref, _t).normalize();
    _b.crossVectors(_t, _n).normalize();
    if (i > 0) dist += P[i].distanceTo(P[i - 1]);
    const r = radius + ((radiusEnd - radius) * i) / (n - 1);
    for (let s = 0; s <= sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const cx = Math.cos(ang);
      const sy = Math.sin(ang);
      const nx = _n.x * cx + _b.x * sy;
      const ny = _n.y * cx + _b.y * sy;
      const nz = _n.z * cx + _b.z * sy;
      positions.push(P[i].x + nx * r, P[i].y + ny * r, P[i].z + nz * r);
      normals.push(nx, ny, nz);
      uvs.push(s / sides, dist);
    }
  }
  const index = [];
  const ring = sides + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * ring + s;
      const b = a + 1;
      const c = a + ring;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}

/** Surface of revolution about the Y axis from a profile of [radius, y] pairs listed bottom to top. */
export function latheGeo(profile, segments = 12) {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
}

/** Turn a geometry inside out (reverse the winding and the normals), e.g. for the inner face of a tub. */
export function flipGeo(geo) {
  if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i));
  const idx = geo.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i + 1];
    idx[i + 1] = idx[i + 2];
    idx[i + 2] = t;
  }
  geo.index.needsUpdate = true;
  const n = geo.attributes.normal;
  if (n) for (let i = 0; i < n.array.length; i++) n.array[i] = -n.array[i];
  return geo;
}

/** Strip every geometry down to the same attribute set so anything can be merged with anything. */
export function normalise(geo) {
  for (const name of Object.keys(geo.attributes)) if (!KEEP.has(name)) geo.deleteAttribute(name);
  const count = geo.attributes.position.count;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  // collapsed loft vertices (stem, stern, pointed ends) can end up with zero normals, which turn into NaN on the GPU
  const nrm = geo.attributes.normal.array;
  for (let i = 0; i < nrm.length; i += 3) {
    if (!(Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) > 1e-4)) {
      nrm[i] = 0;
      nrm[i + 1] = 1;
      nrm[i + 2] = 0;
    }
  }
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  if (!geo.attributes.color) setColor(geo, 0xffffff);
  if (!geo.index) geo.setIndex(Array.from({ length: count }, (_, i) => i));
  geo.morphAttributes = {};
  geo.clearGroups();
  return geo;
}

/** Collects geometries per material key and merges each list into one mesh. */
export class Batch {
  constructor() {
    this.parts = new Map();
  }

  /** Take ownership of `geo` and queue it under `key`. `color` (sRGB hex) tints it through vertex colours. */
  add(key, geo, color) {
    if (color !== undefined && color !== null) setColor(geo, color);
    normalise(geo);
    let list = this.parts.get(key);
    if (!list) this.parts.set(key, (list = []));
    list.push(geo);
    return geo;
  }

  has(key) {
    return this.parts.has(key);
  }

  /** Merge everything queued under `key` into a single geometry (null when nothing was queued). */
  merge(key) {
    const list = this.parts.get(key);
    if (!list || !list.length) return null;
    const merged = mergeGeometries(list, false);
    if (!merged) throw new Error(`[ship] could not merge geometries for "${key}"`);
    for (const g of list) g.dispose();
    this.parts.delete(key);
    return merged;
  }

  keys() {
    return [...this.parts.keys()];
  }
}
