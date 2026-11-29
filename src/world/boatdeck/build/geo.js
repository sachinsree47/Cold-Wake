// Small geometry helpers for the boat deck's builders (everything ends up in a GeoBatch).

import * as THREE from 'three';

const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * A tube swept along a polyline of [x, y, z] points. radius: number or (i, n) => number. seg: sides.
 * Rings are oriented with parallel transport, so a bent davit arm does not twist. uv: u around, v along (metres).
 */
export function tubeGeo(points, radius, seg = 8, closeEnds = false) {
  const n = points.length;
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const P = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  let along = 0;
  const prevN = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (i < n - 1) _t.subVectors(P[i + 1], P[i]);
    else _t.subVectors(P[i], P[i - 1]);
    if (i > 0 && i < n - 1) _t.normalize().add(_b.subVectors(P[i], P[i - 1]).normalize());
    _t.normalize();
    if (i === 0) {
      _up.set(0, 1, 0);
      if (Math.abs(_t.dot(_up)) > 0.9) _up.set(1, 0, 0);
      _n.crossVectors(_t, _up).normalize();
    } else {
      // parallel transport: remove the tangent component from the previous normal
      _n.copy(prevN).addScaledVector(_t, -prevN.dot(_t)).normalize();
    }
    prevN.copy(_n);
    _b.crossVectors(_t, _n).normalize();
    if (i > 0) along += P[i].distanceTo(P[i - 1]);
    const r = typeof radius === 'function' ? radius(i, n) : radius;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const cx = Math.cos(a);
      const sx = Math.sin(a);
      const dx = _n.x * cx + _b.x * sx;
      const dy = _n.y * cx + _b.y * sx;
      const dz = _n.z * cx + _b.z * sx;
      pos.push(P[i].x + dx * r, P[i].y + dy * r, P[i].z + dz * r);
      nor.push(dx, dy, dz);
      uv.push(s / seg, along);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < seg; s++) {
      const a = i * (seg + 1) + s;
      const c = a + seg + 1;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  if (closeEnds) {
    for (const [i, sgn] of [
      [0, -1],
      [n - 1, 1],
    ]) {
      const base = pos.length / 3;
      const t = (i === 0 ? P[1].clone().sub(P[0]) : P[n - 1].clone().sub(P[n - 2])).normalize().multiplyScalar(sgn);
      pos.push(P[i].x, P[i].y, P[i].z);
      nor.push(t.x, t.y, t.z);
      uv.push(0.5, 0.5);
      for (let s = 0; s < seg; s++) {
        const a = i * (seg + 1) + s;
        if (sgn < 0) idx.push(base, a + 1, a);
        else idx.push(base, a, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Points along a sagging line (a catenary-ish parabola) from a to b, `sag` metres at the middle. */
export function sagLine(a, b, sag, n = 8) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/** A flat spiral of rope lying on the deck: `turns` turns from r0 to r1 around (x, z), stacked a little. */
export function coilPoints(x, y, z, r0, r1, turns, ropeR, steps = 14) {
  const out = [];
  const n = Math.round(turns * steps);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * turns * Math.PI * 2;
    const r = r0 + (r1 - r0) * t;
    out.push([x + Math.cos(a) * r, y + ropeR + (i % steps < 2 ? 0.2 : 0) * ropeR * (1 - t), z + Math.sin(a) * r]);
  }
  return out;
}

/** Ellipse ring geometry helpers: an elliptic cylinder shell from y0 to y1 (open), raked by `shift` (dx at the top). */
export function ellipticShell(rx, rz, y0, y1, seg, rings, shift = 0, inside = false) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= rings; j++) {
    const v = j / rings;
    const y = y0 + (y1 - y0) * v;
    const dx = shift * v;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      pos.push(dx + c * rx, y, sn * rz);
      const nx = c / rx;
      const nz = sn / rz;
      const l = Math.hypot(nx, nz) || 1;
      nor.push(((inside ? -1 : 1) * nx) / l, 0, ((inside ? -1 : 1) * nz) / l);
      uv.push(s / seg, v);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let s = 0; s < seg; s++) {
      const a = j * (seg + 1) + s;
      const c = a + seg + 1;
      if (inside) idx.push(a, a + 1, c, a + 1, c + 1, c);
      else idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
