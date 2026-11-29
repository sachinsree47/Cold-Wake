// LeadIn - the aerial's lead-in on the roof of the wireless house (Part 6): a rubber-covered wire hanging from the
// middle of the spreader high overhead, torn loose at its lower end, where a porcelain egg insulator and a brass
// thimble are still on it. ROOF frame (roof/layout.js).
//
//   new LeadIn(parent, mats)
//   top              Vector3: where it hangs from (the owner moves it with the spreader every frame)
//   free             true: its end whips about over the middle of the roof by itself, in fast irregular sweeps
//                    (a seeded motion that depends only on the clock and the gust: repeatable), between FREE.y0 and
//                    FREE.y1 above the roof, within FREE.x / FREE.z, wider and faster in a gust
//   setFree(on)      on: let go (not held, not fast) and whipping;  off: made fast on the post, quietly (no sparks)
//   hold(p | null)   p: a roof-frame point the hero's hand is at (call it every frame): the end follows it and the
//                    wire runs taut up to the spreader;  null: let go (it whips again)
//   fasten(post)     made fast on the insulator at roof-frame `post`: taut, humming, sparks for a moment
//   fastened, held   state;  tip: Vector3 (roof frame, live);  tipPosition(out) -> out (roof frame)
//   onSpark(x, y, z, n)   set by the owner: sparks at the insulator
//   mesh, end        the wire (a tube rebuilt from a rope of points) and its end fittings
//   update(dt, gust), dispose()

import * as THREE from 'three';
import { valueNoise2, clamp } from '../../../core/mathx.js';
import { GeoBatch } from '../../cabin/build/GeoBatch.js';

const N = 30;
const RADIAL = 5;
const RADIUS = 0.012;
const UP = new THREE.Vector3(0, 1, 0);

/** Where the free end sweeps (roof frame): its middle, and the box it stays in. */
export const FREE = { cx: 0.3, cz: -0.15, y0: 1.2, y1: 2.2, x: [-2.4, 2.8], z: [-2.0, 2.0] };
/** The wind on the roof blows from the bow aft, a little to starboard (roof frame, unit). */
export const WIND_DIR = new THREE.Vector3(-0.97, 0, 0.24).normalize();

const _a = new THREE.Vector3();
const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _bn = new THREE.Vector3();
const _pn = new THREE.Vector3();
const _ref = new THREE.Vector3(0, 0, 1);
const _side = new THREE.Vector3();

export class LeadIn {
  constructor(parent, mats) {
    this.top = new THREE.Vector3(6, 13.3, 0);
    this.tip = new THREE.Vector3(FREE.cx, 1.7, FREE.cz);
    this.free = true;
    this.fastened = false;
    this.held = false;
    this.onSpark = null;
    this._hold = new THREE.Vector3();
    this._post = new THREE.Vector3();
    this._k = 0; // 0 whipping .. 1 at the target (held / fast)
    this._ph = 0; // the whip's own clock (runs faster in a gust)
    this._t = 0;
    this._g = 0;
    this._spark = 0;
    this._free = new THREE.Vector3();
    this.p = [];
    for (let i = 0; i < N; i++) this.p.push(new THREE.Vector3());

    const geo = new THREE.BufferGeometry();
    this._pos = new Float32Array(N * RADIAL * 3);
    this._nor = new Float32Array(N * RADIAL * 3);
    const idx = [];
    for (let i = 0; i < N - 1; i++) {
      for (let j = 0; j < RADIAL; j++) {
        const a = i * RADIAL + j;
        const b2 = i * RADIAL + ((j + 1) % RADIAL);
        idx.push(a, a + RADIAL, b2, b2, a + RADIAL, b2 + RADIAL);
      }
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(this._nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * RADIAL * 3).fill(0.17), 3));
    this.mesh = new THREE.Mesh(geo, mats.set.bakelite);
    this.mesh.name = 'LeadIn:wire';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    parent.add(this.mesh);

    // the end: a brass thimble and a porcelain egg a hand's length up the wire (origin at the tip, wire along +Y)
    const eb = new GeoBatch();
    eb.cyl('metal', 0.012, [0, 0, 0], [0, 0.05, 0], { seg: 6, tint: 0xb08a40 });
    eb.geo('metal', new THREE.TorusGeometry(0.018, 0.005, 4, 8), { at: [0, -0.012, 0], tint: 0xb08a40 });
    eb.lathe('porcelain', [[0.001, 0.07], [0.022, 0.08], [0.03, 0.11], [0.022, 0.14], [0.001, 0.15]], { seg: 8, tint: 0xf0ece0 });
    this.end = new THREE.Group();
    this.end.name = 'LeadIn:end';
    this.endMeshes = eb.build((k) => mats.set[k], this.end, 'leadInEnd');
    parent.add(this.end);
    this._freeTip(0, 0, this._free);
    this.tip.copy(this._free);
    this._shape(0);
  }

  setFree(on) {
    if (on) {
      this.free = true;
      this.fastened = false;
      this.held = false;
    } else {
      this.free = false;
      this.held = false;
      this.fastened = true;
    }
  }

  hold(p) {
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) {
      if (this.fastened) return;
      this.held = true;
      this.free = false;
      this._hold.set(p.x, p.y, p.z);
    } else if (this.held) {
      this.held = false;
      this.free = true;
    }
  }

  fasten(post) {
    if (post) this._post.set(post.x, post.y, post.z);
    if (this.fastened) return;
    this.fastened = true;
    this.held = false;
    this.free = false;
    this._spark = 1.2;
  }

  setPost(post) {
    this._post.set(post.x, post.y, post.z);
  }

  tipPosition(out = new THREE.Vector3()) {
    return out.copy(this.tip);
  }

  /** The free end's position at whip-clock `ph` with spread `A` (roof frame). */
  _freeTip(ph, g, out) {
    const A = 1 + 0.55 * g;
    const nx = valueNoise2(ph * 0.9, 1.7, 501) - 0.5;
    const nz = valueNoise2(ph * 0.8, 4.1, 503) - 0.5;
    const ny = valueNoise2(ph * 1.1, 8.3, 507) - 0.5;
    const x = FREE.cx + A * (0.78 * Math.sin(ph * 1.9 + 0.3) + 0.34 * Math.sin(ph * 4.3 + 1.1) + 0.6 * nx);
    const z = FREE.cz + A * (0.95 * Math.sin(ph * 1.37) + 0.38 * Math.sin(ph * 3.7 + 2.0) + 0.7 * nz);
    const y = 1.7 + (0.3 * Math.sin(ph * 2.6 + 0.7) + 0.12 * Math.sin(ph * 5.1) + 0.3 * ny) * (0.8 + 0.2 * A);
    out.set(clamp(x, FREE.x[0], FREE.x[1]), clamp(y, FREE.y0 + 0.02, FREE.y1 - 0.02), clamp(z, FREE.z[0], FREE.z[1]));
    return out;
  }

  update(dt, gust = 0) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    this._g += (clamp(gust) - this._g) * Math.min(1, h * 2.5);
    const g = this._g;
    this._ph += h * (1.15 + 0.85 * g);
    this._freeTip(this._ph, g, this._free);
    const target = this.held ? this._hold : this.fastened ? this._post : null;
    this._k = target ? Math.min(1, this._k + h * 7) : Math.max(0, this._k - h * 4);
    if (target) this.tip.lerpVectors(this._free, target, this._k * this._k * (3 - 2 * this._k));
    else this.tip.lerpVectors(this._free, this.tip, this._k); // let go: it swings off from where it was
    if (this._spark > 0) {
      this._spark -= h;
      if (this.onSpark && this.fastened) this.onSpark(this._post.x, this._post.y, this._post.z, this._spark > 0.9 ? 6 : 1);
    } else if (this.fastened && this.onSpark && Math.sin(this._t * 3.1) > 0.995) this.onSpark(this._post.x, this._post.y, this._post.z, 1);
    this._shape(g);
  }

  /** Lay the rope from top to tip: blown aft and sagging when free, taut when held or fast, a travelling whip on it. */
  _shape(g) {
    const k = this._k;
    const T = this.top;
    const P = this.tip;
    const bow = (1.7 * (1 - k) + 0.12 * k) * (1 + 0.4 * g);
    const sag = 0.9 * (1 - k) + (this.fastened ? 0.04 : 0.22) * k;
    const whip = (0.16 + 0.2 * g) * (1 - k) + (this.fastened ? 0.004 + 0.01 * g : 0.06 + 0.12 * g) * k;
    const w = this.fastened && k > 0.9 ? 60 : 9 + 6 * g;
    _side.subVectors(T, P).cross(UP);
    if (_side.lengthSq() < 1e-6) _side.set(0, 0, 1);
    _side.normalize();
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1); // 0 at the tip, 1 at the top
      const v = this.p[i].lerpVectors(P, T, s);
      const env = 4 * s * (1 - s);
      v.addScaledVector(WIND_DIR, bow * env);
      v.y -= sag * env;
      const wave = Math.sin(Math.PI * s) * (Math.sin(s * 9 - this._t * w) + 0.35 * Math.sin(s * 17 - this._t * w * 1.7 + 1.3));
      v.addScaledVector(_side, whip * wave * (0.4 + 0.6 * (1 - s)));
      v.y += whip * 0.5 * wave * Math.cos(this._t * 2.3);
    }
    this._writeTube();
    // the end fittings ride the tip, along the wire
    this.end.position.copy(P);
    _a.subVectors(this.p[2], this.p[0]).normalize();
    this.end.quaternion.setFromUnitVectors(UP, _a);
  }

  _writeTube() {
    const p = this.p;
    _pn.set(1, 0, 0);
    for (let i = 0; i < N; i++) {
      _t.subVectors(p[Math.min(N - 1, i + 1)], p[Math.max(0, i - 1)]).normalize();
      _n.copy(_pn).addScaledVector(_t, -_pn.dot(_t));
      if (_n.lengthSq() < 1e-6) _n.crossVectors(_t, _ref);
      _n.normalize();
      _pn.copy(_n);
      _bn.crossVectors(_t, _n);
      for (let j = 0; j < RADIAL; j++) {
        const a = (j / RADIAL) * Math.PI * 2;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const kk = (i * RADIAL + j) * 3;
        const nx = _n.x * c + _bn.x * sn;
        const ny = _n.y * c + _bn.y * sn;
        const nz = _n.z * c + _bn.z * sn;
        this._pos[kk] = p[i].x + nx * RADIUS;
        this._pos[kk + 1] = p[i].y + ny * RADIUS;
        this._pos[kk + 2] = p[i].z + nz * RADIUS;
        this._nor[kk] = nx;
        this._nor[kk + 1] = ny;
        this._nor[kk + 2] = nz;
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    for (const m of this.endMeshes) m.geometry.dispose();
    this.mesh.removeFromParent();
    this.end.removeFromParent();
  }
}
