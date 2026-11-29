// GeoBatch - accumulates low-poly geometry into one buffer per material so that a whole set (room shell,
// furniture, corridor) ends up as a handful of draw calls. Every vertex carries position, normal, uv and a
// colour: the colour multiplies the material's map, which is how one wood / paint / cloth texture is tinted
// per object and how the painted "ambient occlusion" gradients are baked in.
//
//   const b = new GeoBatch();
//   b.box('wood', x0, y0, z0, x1, y1, z1, { uv: 0.6, tint: 0x8a5a3c, grad: [0.7, 1] });
//   b.quad('signs', '+z', cx, cy, cz, w, h, { rect: [u0, v0, u1, v1] });
//   b.geo('brass', new THREE.SphereGeometry(0.03, 8, 6), { at: [x, y, z] });
//   const meshes = b.build((key) => material, parentGroup);
//
// Texture mapping of boxes is in WORLD METRES (uv = position / tile size), so neighbouring boxes line up and
// texel density stays even. Face names: px nx py ny pz nz.

import * as THREE from 'three';

const _color = new THREE.Color();
const _m4 = new THREE.Matrix4();
const _m3 = new THREE.Matrix3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

// For each face: normal, the axis (index + sign) that runs along u and along v when seen from outside.
const FACE = {
  px: { n: [1, 0, 0], u: [2, -1], v: [1, 1] },
  nx: { n: [-1, 0, 0], u: [2, 1], v: [1, 1] },
  py: { n: [0, 1, 0], u: [0, 1], v: [2, -1] },
  ny: { n: [0, -1, 0], u: [0, 1], v: [2, 1] },
  pz: { n: [0, 0, 1], u: [0, 1], v: [1, 1] },
  nz: { n: [0, 0, -1], u: [0, -1], v: [1, 1] },
};
const FACE_NAMES = Object.keys(FACE);
const QUAD_FACE = { '+x': 'px', '-x': 'nx', '+y': 'py', '-y': 'ny', '+z': 'pz', '-z': 'nz' };

/** Linear-space [r, g, b] for a tint given as 0xRRGGBB (sRGB), a THREE.Color or undefined (white). */
function tintOf(tint) {
  if (tint === undefined || tint === null) return [1, 1, 1];
  if (tint.isColor) return [tint.r, tint.g, tint.b];
  _color.set(tint);
  return [_color.r, _color.g, _color.b];
}

export class GeoBatch {
  constructor() {
    /** @type {Map<string, { pos: number[], nor: number[], uv: number[], col: number[], idx: number[] }>} */
    this.buckets = new Map();
  }

  _bucket(key) {
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { pos: [], nor: [], uv: [], col: [], idx: [] }));
    return b;
  }

  /**
   * Axis-aligned box.
   * @param {object} [o]
   *   uv    tile size in metres: number | [su, sv]  (default 1), or 'fit' to stretch 0..1 over every face
   *   rect  with uv:'fit': atlas rectangle [u0, v0, u1, v1]
   *   rot   swap u and v (turns the grain of a wood texture through 90 degrees)
   *   off   [du, dv] added to world-mapped uvs
   *   tint  0xRRGGBB multiplied into the texture
   *   grad  [bottom, top] brightness multipliers across the box height (cheap baked occlusion)
   *   skip  space separated face names to leave out ('ny' for things standing on the floor, hidden faces...)
   *   sx    split into this many slices along X (gives per-vertex shading something to work with) · sz: along Z
   */
  box(key, x0, y0, z0, x1, y1, z1, o = {}) {
    if (o.sx > 1) {
      const n = o.sx;
      for (let i = 0; i < n; i++) {
        const skip = `${o.skip || ''}${i > 0 ? ' nx' : ''}${i < n - 1 ? ' px' : ''}`;
        this.box(key, x0 + ((x1 - x0) * i) / n, y0, z0, x0 + ((x1 - x0) * (i + 1)) / n, y1, z1, { ...o, sx: 0, skip });
      }
      return this;
    }
    if (o.sz > 1) {
      const n = o.sz;
      for (let i = 0; i < n; i++) {
        const skip = `${o.skip || ''}${i > 0 ? ' nz' : ''}${i < n - 1 ? ' pz' : ''}`;
        this.box(key, x0, y0, z0 + ((z1 - z0) * i) / n, x1, y1, z0 + ((z1 - z0) * (i + 1)) / n, { ...o, sz: 0, skip });
      }
      return this;
    }
    const b = this._bucket(key);
    const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)];
    const hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
    const [tr, tg, tb] = tintOf(o.tint);
    const grad = o.grad || [1, 1];
    const fit = o.uv === 'fit';
    const su = fit ? 1 : Array.isArray(o.uv) ? o.uv[0] : o.uv || 1;
    const sv = fit ? 1 : Array.isArray(o.uv) ? o.uv[1] : o.uv || 1;
    const rect = o.rect || [0, 0, 1, 1];
    const off = o.off || [0, 0];
    const skip = o.skip || '';
    for (const name of FACE_NAMES) {
      if (skip.includes(name)) continue;
      const f = FACE[name];
      const axis = f.n[0] !== 0 ? 0 : f.n[1] !== 0 ? 1 : 2;
      const base = b.pos.length / 3;
      // corners: bottom-left, bottom-right, top-right, top-left as seen from outside
      for (const [cu, cv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 0, 0];
        p[axis] = f.n[axis] > 0 ? hi[axis] : lo[axis];
        p[f.u[0]] = (f.u[1] > 0 ? cu : 1 - cu) ? hi[f.u[0]] : lo[f.u[0]];
        p[f.v[0]] = (f.v[1] > 0 ? cv : 1 - cv) ? hi[f.v[0]] : lo[f.v[0]];
        b.pos.push(p[0], p[1], p[2]);
        b.nor.push(f.n[0], f.n[1], f.n[2]);
        let u;
        let v;
        if (fit) {
          u = rect[0] + (rect[2] - rect[0]) * cu;
          v = rect[1] + (rect[3] - rect[1]) * cv;
        } else {
          u = (p[f.u[0]] * f.u[1]) / su;
          v = (p[f.v[0]] * f.v[1]) / sv;
          if (o.rot) [u, v] = [(p[f.v[0]] * f.v[1]) / su, (p[f.u[0]] * f.u[1]) / sv];
          u += off[0];
          v += off[1];
        }
        b.uv.push(u, v);
        const k = hi[1] > lo[1] ? grad[0] + (grad[1] - grad[0]) * ((p[1] - lo[1]) / (hi[1] - lo[1])) : grad[1];
        b.col.push(tr * k, tg * k, tb * k);
      }
      b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return this;
  }

  /**
   * Flat rectangle facing `facing` ('+x' '-x' '+y' '-y' '+z' '-z'), centred at (cx, cy, cz), `w` along the face's
   * u axis and `h` along its v axis (same axes as box faces, so text reads the right way round from outside).
   * @param {object} [o]  rect: atlas uv rectangle · uv: world tile size (instead of rect) · spin: in-plane rotation
   *                      (radians, anticlockwise seen from outside) · tint · lift: push along the normal
   *                      seg: [nu, nv] subdivisions (so baked vertex shading has vertices to live on)
   *                      off: [du, dv] added to world-mapped uvs · rot: swap world u and v · flipU: mirror the rect
   */
  quad(key, facing, cx, cy, cz, w, h, o = {}) {
    const b = this._bucket(key);
    const f = FACE[QUAD_FACE[facing]];
    const [tr, tg, tb] = tintOf(o.tint);
    const rect = o.rect || [0, 0, 1, 1];
    const c = [cx + f.n[0] * (o.lift || 0), cy + f.n[1] * (o.lift || 0), cz + f.n[2] * (o.lift || 0)];
    const cs = Math.cos(o.spin || 0);
    const sn = Math.sin(o.spin || 0);
    const [nu, nv] = o.seg || [1, 1];
    const off = o.off || [0, 0];
    const base = b.pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const cu = i / nu;
        const cv = j / nv;
        const lu = (cu - 0.5) * w;
        const lv = (cv - 0.5) * h;
        const ru = lu * cs - lv * sn;
        const rv = lu * sn + lv * cs;
        const p = [c[0], c[1], c[2]];
        p[f.u[0]] += ru * f.u[1];
        p[f.v[0]] += rv * f.v[1];
        b.pos.push(p[0], p[1], p[2]);
        b.nor.push(f.n[0], f.n[1], f.n[2]);
        if (o.uv) {
          const s = Array.isArray(o.uv) ? o.uv : [o.uv, o.uv];
          const wu = p[f.u[0]] * f.u[1];
          const wv = p[f.v[0]] * f.v[1];
          if (o.rot) b.uv.push(wv / s[0] + off[0], wu / s[1] + off[1]);
          else b.uv.push(wu / s[0] + off[0], wv / s[1] + off[1]);
        } else {
          const uu = o.flipU ? 1 - cu : cu;
          b.uv.push(rect[0] + (rect[2] - rect[0]) * uu, rect[1] + (rect[3] - rect[1]) * cv);
        }
        b.col.push(tr, tg, tb);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        const d = a + nu + 1;
        b.idx.push(a, a + 1, d + 1, a, d + 1, d);
      }
    }
    return this;
  }

  /**
   * Append any BufferGeometry (it is consumed and disposed).
   * @param {object} [o]  at: [x, y, z] · rot: [rx, ry, rz] · scale: number | [x, y, z] · matrix: THREE.Matrix4 (instead)
   *                      tint · uv: [mulU, mulV] multiplies the geometry's own uvs · rect: remap 0..1 uvs into an
   *                      atlas rectangle · grad: [bottom, top] brightness across the geometry's height · flip: reverse
   *                      the winding and normals (show the inside of a tube or bowl)
   */
  geo(key, geometry, o = {}) {
    const b = this._bucket(key);
    if (o.matrix) _m4.copy(o.matrix);
    else {
      const at = o.at || [0, 0, 0];
      const rot = o.rot || [0, 0, 0];
      const sc = o.scale === undefined ? [1, 1, 1] : Array.isArray(o.scale) ? o.scale : [o.scale, o.scale, o.scale];
      _m4.compose(_pos.set(at[0], at[1], at[2]), _quat.setFromEuler(_euler.set(rot[0], rot[1], rot[2])), _scale.set(sc[0], sc[1], sc[2]));
    }
    _m3.getNormalMatrix(_m4);
    const P = geometry.attributes.position;
    const N = geometry.attributes.normal;
    const UV = geometry.attributes.uv;
    const [tr, tg, tb] = tintOf(o.tint);
    const base = b.pos.length / 3;
    const sign = o.flip ? -1 : 1;
    let yMin = Infinity;
    let yMax = -Infinity;
    if (o.grad) {
      for (let i = 0; i < P.count; i++) {
        _v.fromBufferAttribute(P, i).applyMatrix4(_m4);
        yMin = Math.min(yMin, _v.y);
        yMax = Math.max(yMax, _v.y);
      }
    }
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m4);
      b.pos.push(_v.x, _v.y, _v.z);
      let k = 1;
      if (o.grad) k = yMax > yMin ? o.grad[0] + (o.grad[1] - o.grad[0]) * ((_v.y - yMin) / (yMax - yMin)) : o.grad[1];
      b.col.push(tr * k, tg * k, tb * k);
      if (N) _v.fromBufferAttribute(N, i).applyMatrix3(_m3).normalize().multiplyScalar(sign);
      else _v.set(0, 1, 0);
      b.nor.push(_v.x, _v.y, _v.z);
      let u = UV ? UV.getX(i) : 0;
      let v = UV ? UV.getY(i) : 0;
      if (o.uv) {
        u *= o.uv[0];
        v *= o.uv[1];
      }
      if (o.rect) {
        u = o.rect[0] + (o.rect[2] - o.rect[0]) * u;
        v = o.rect[1] + (o.rect[3] - o.rect[1]) * v;
      }
      b.uv.push(u, v);
    }
    const index = geometry.index;
    const n = index ? index.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;
      if (o.flip) b.idx.push(base + i0, base + i2, base + i1);
      else b.idx.push(base + i0, base + i1, base + i2);
    }
    geometry.dispose();
    return this;
  }

  /**
   * Cylinder (or cone: o.r1 = radius at p1) between two points. o: seg = 8, open = false, tint, uv, grad,
   * segL: rings along the length (long pipes need them so baked vertex shading can vary along them).
   */
  cyl(key, r, p0, p1, o = {}) {
    _a.set(p0[0], p0[1], p0[2]);
    _b.set(p1[0], p1[1], p1[2]);
    const len = _a.distanceTo(_b);
    const g = new THREE.CylinderGeometry(o.r1 ?? r, r, len, o.seg || 8, o.segL || 1, !!o.open);
    _quat.setFromUnitVectors(Y_AXIS, _b.clone().sub(_a).normalize());
    const m = new THREE.Matrix4().compose(_a.clone().add(_b).multiplyScalar(0.5), _quat, _scale.set(1, 1, 1));
    return this.geo(key, g, { ...o, matrix: m });
  }

  /** Surface of revolution about +Y from a profile [[radius, y], ...] (bottom to top). o: seg = 12, at, rot, scale, tint... */
  lathe(key, profile, o = {}) {
    const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
    return this.geo(key, new THREE.LatheGeometry(pts, o.seg || 12), o);
  }

  /** Multiply every vertex colour by fn(x, y, z) -> number (baked falloff / occlusion). Optionally only some buckets. */
  shade(fn, keys = null) {
    for (const [key, b] of this.buckets) {
      if (keys && !keys.includes(key)) continue;
      for (let i = 0; i < b.pos.length; i += 3) {
        const k = fn(b.pos[i], b.pos[i + 1], b.pos[i + 2]);
        b.col[i] *= k;
        b.col[i + 1] *= k;
        b.col[i + 2] *= k;
      }
    }
    return this;
  }

  /** One BufferGeometry for a bucket (or null if it is empty). */
  geometry(key) {
    const b = this.buckets.get(key);
    if (!b || !b.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setIndex(b.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
    return g;
  }

  /**
   * Turn every bucket into a mesh and add it to `parent`.
   * @param {(key: string) => THREE.Material} material
   * @returns {THREE.Mesh[]}
   */
  build(material, parent, name = 'batch') {
    const meshes = [];
    for (const key of this.buckets.keys()) {
      const g = this.geometry(key);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, material(key));
      mesh.name = `${name}:${key}`;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}
