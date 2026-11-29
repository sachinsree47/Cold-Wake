// Kit: the collector every ship builder writes into. Static parts are merged per material, repeated parts become one
// InstancedMesh each, windows are one instanced quad set, glows one sprite batch and rigging one LineSegments.
// build(group) turns everything into (few) draw calls; nothing here is drawn per item.

import * as THREE from 'three';
import { Batch, boxGeo, normalise } from './geo.js';
import { GlowSprites } from './materials.js';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Matrix from position, yaw and optional non-uniform scale / pitch / roll (Euler order YXZ). */
export function trs(x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

/** Matrix whose local +Z points along `normal` and local +Y stays as close to world up as possible. */
export function basisAt(pos, normal, scale = 1) {
  const zAxis = normal.clone().normalize();
  const up = Math.abs(zAxis.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3().crossVectors(up, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis);
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis).scale(_s.set(scale, scale, scale));
  m.setPosition(pos);
  return m;
}

const WINDOW_LIT = [
  [1.0, 0.6, 0.25],
  [1.05, 0.68, 0.33],
  [0.95, 0.52, 0.2],
  [1.0, 0.58, 0.3],
];

export class Kit {
  /** @param {import('./materials.js').ShipMaterials} materials */
  constructor(materials) {
    this.materials = materials;
    this.batch = new Batch();
    this.instanced = new Map();
    this.windows = [];
    this.glows = new GlowSprites(materials.uniforms);
    this.lines = [];
    this.lights = [];
    this.meshes = [];
  }

  /** Queue a static geometry under a material key (see ShipMaterials). `color` tints it through vertex colours. */
  add(key, geo, color) {
    this.batch.add(key, geo, color);
    return geo;
  }

  /** Axis-aligned box between two corners with metric UVs (`tile` metres per texture repeat). */
  box(key, x0, x1, y0, y1, z0, z1, color, tile = key === 'white' ? 4 : key === 'wood' ? 1 : 2) {
    const g = boxGeo(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), tile);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(key, g, color);
  }

  /**
   * One instance of a repeated part. `make` builds the shared geometry the first time `name` is used.
   * `color` (sRGB hex) tints this instance (multiplies its vertex colours).
   */
  instance(name, make, materialKey, matrix, color) {
    let set = this.instanced.get(name);
    if (!set) {
      set = { geometry: normalise(make()), materialKey, items: [] };
      this.instanced.set(name, set);
    }
    set.items.push({ matrix, color });
  }

  /** A window pane facing local +Z after `matrix` (w x h metres). lit: true / false / 0..1 dimmer. */
  window(matrix, w, h, lit, seed = this.windows.length) {
    const m = matrix.clone().multiply(new THREE.Matrix4().makeScale(w, h, 1));
    let c;
    if (lit) {
      const base = WINDOW_LIT[seed % WINDOW_LIT.length];
      const k = lit === true ? 1 : lit;
      c = [base[0] * k, base[1] * k, base[2] * k];
    } else {
      c = [0.035, 0.045, 0.06];
    }
    this.windows.push({ matrix: m, color: c });
  }

  /** Rigging / wires: straight segment, or a polyline when given more than two points. */
  line(...points) {
    for (let i = 0; i < points.length - 1; i++) this.lines.push(...points[i], ...points[i + 1]);
  }

  /** A rope with a little sag (catenary-ish), as a polyline of `n` segments. */
  sagLine(a, b, sag = 0.3, n = 6) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
    }
    this.line(...pts);
  }

  /** A real light source request; ShipExterior creates at most six of them. */
  light(x, y, z, color, intensity, distance) {
    this.lights.push({ x, y, z, color, intensity, distance });
  }

  /** Create every mesh and add it to `group`. Returns the created objects. */
  build(group) {
    const out = this.meshes;
    const mats = this.materials;
    for (const key of this.batch.keys()) {
      const geo = this.batch.merge(key);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mats.get(key));
      mesh.name = `ship:${key}`;
      out.push(mesh);
    }
    const tint = new THREE.Color();
    for (const [name, set] of this.instanced) {
      const mesh = new THREE.InstancedMesh(set.geometry, mats.get(set.materialKey), set.items.length);
      // untinted instances stay white: three fills a new instanceColor buffer with 1
      set.items.forEach((it, i) => {
        mesh.setMatrixAt(i, it.matrix);
        if (it.color !== undefined) mesh.setColorAt(i, tint.set(it.color));
      });
      mesh.computeBoundingSphere();
      mesh.name = `ship:${name}`;
      out.push(mesh);
    }
    if (this.windows.length) {
      const plane = new THREE.PlaneGeometry(1, 1);
      const mesh = new THREE.InstancedMesh(plane, mats.window, this.windows.length);
      this.windows.forEach((w, i) => {
        mesh.setMatrixAt(i, w.matrix);
        mesh.setColorAt(i, tint.setRGB(w.color[0], w.color[1], w.color[2]));
      });
      mesh.computeBoundingSphere();
      mesh.name = 'ship:windows';
      out.push(mesh);
    }
    if (this.lines.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(this.lines, 3));
      geo.computeBoundingSphere();
      this.lineMaterial = new THREE.LineBasicMaterial({ color: 0x161616 });
      const lines = new THREE.LineSegments(geo, this.lineMaterial);
      lines.name = 'ship:rigging';
      out.push(lines);
    }
    if (this.glows.items.length) out.push(this.glows.build());
    for (const o of out) group.add(o);
    return out;
  }

  dispose() {
    for (const o of this.meshes) {
      if (o === this.glows.mesh) continue;
      o.geometry.dispose();
      o.removeFromParent();
      if (o.isInstancedMesh) o.dispose();
    }
    this.lineMaterial?.dispose();
    this.glows.dispose();
    this.meshes.length = 0;
  }
}
