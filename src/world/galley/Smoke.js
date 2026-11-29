// Smoke - the layer of smoke under the ceiling of the Part 5 passage. Three parts, all driven by the same state:
//   * the field (smokeField.js): every surface of the set is seen through the smoke between it and the eye, so the
//     upper walls and the ceiling go into the smoke with a soft edge exactly where the clear air ends;
//   * the underside: a few horizontal layers just at and above the edge, noise-carved into billows that roll slowly
//     aft, lit orange from below near the fire (one mesh, one ShaderMaterial, sorted by the camera each frame);
//   * puffs: dark smoke pouring out of the galley door's head and the doorway's, drifting aft under the ceiling, and a
//     thin drift beyond the bulkhead while there is any.
//
//   new Smoke(parent, smokeUniforms, { noise })
//   setFloor(y)        the height of the clear air under it (clamped 0.4 .. GALLEY.height); floor: number
//   setDensity(k)      0..1 overall                                   density
//   setBeyond(k)       0..1 how much smoke there is beyond the bulkhead   beyond
//   floorAt(x)         where the smoke's lower edge lies over x (a little lower toward the fire)
//   densityAt(x, y)    0..~1 the field (no noise) at a point: 0 in clear air
//   mesh (the billow layers), puffs (ParticleSystem), uniforms (the shared smoke uniforms)
//   setGlow(door, galley, lamps)   how strongly the fires and the lamps light it (Fire drives it)
//   update(dt, time, matrixWorld), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp } from '../../core/mathx.js';
import { makeFxMaterial } from './fxMaterial.js';
import { smokeFloorAt, smokeDensityAt } from './smokeField.js';
import { L, H, HZ, BH, GDOOR, STBD, G } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const FLOOR_MIN = 0.4;
// the billow layers: height above the smoke's edge (m), and how dense each is
const LAYERS = [
  { off: -0.07, k: 0.55 },
  { off: 0.04, k: 0.8 },
  { off: 0.16, k: 1.0 },
  { off: 0.34, k: 1.0 },
];
const NX = 40;

const VERT = /* glsl */ `
  attribute vec2 aLayer;   // x: index 0..1 (bottom to top), y: offset above the edge (m)
  uniform float uSmFloor;
  uniform float uSmLower;
  varying vec3 vLocal;
  varying vec3 vNw;
  varying float vLayer;
  float edgeAt(float x) { return uSmFloor - uSmLower * smoothstep(5.5, 11.4, x) * step(x, ${BH.x.toFixed(3)}); }
  void main() {
    vec3 p = position;
    p.y = min(edgeAt(p.x) + aLayer.y, ${(H - 0.04).toFixed(3)});
    vLocal = p;
    vLayer = aLayer.x;
    vNw = normalize((modelMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vSmW = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform float uK[${LAYERS.length}];
  varying vec3 vLocal;
  varying vec3 vNw;
  varying float vLayer;
  void main() {
    vec3 P = vLocal;
    float li = vLayer * ${(LAYERS.length - 1).toFixed(1)};
    float t = uSmTime;
    // billows: two octaves rolling slowly aft (the texture runs toward -x), the layers offset from each other
    float n1 = texture2D(uSmNoise, P.xz * vec2(0.32, 0.45) + vec2(t * 0.045, vLayer * 0.37)).r;
    float n2 = texture2D(uSmNoise, P.xz * vec2(0.85, 1.05) + vec2(t * 0.085 + n1 * 0.3, vLayer * 0.61 - t * 0.012)).g;
    float n3 = texture2D(uSmNoise, P.xz * vec2(1.9, 2.3) + vec2(t * 0.14, vLayer * 0.83)).b;
    float billow = n1 * 0.6 + n2 * 0.38 + n3 * 0.18 - 0.08;
    float lo = 0.5 - 0.22 * vLayer;
    float dens = smoothstep(lo, lo + 0.32, billow);
    float D = P.x < ${BH.x.toFixed(3)} ? mix(0.7, 1.0, smoothstep(1.0, 11.0, P.x)) : uSmBeyond * 0.5;
    // keep off the walls and the ends (the field already darkens the walls; no lines where a layer meets them)
    float wall = smoothstep(0.0, 0.3, ${HZ.toFixed(3)} - abs(P.z)) * smoothstep(0.0, 0.4, P.x) * smoothstep(0.0, 0.4, ${L.toFixed(3)} - P.x);
    wall *= smoothstep(0.0, 0.12, abs(P.x - ${BH.x.toFixed(3)}));
    float layerK = 0.0;
    for (int i = 0; i < ${LAYERS.length}; i++) if (abs(float(i) - li) < 0.5) layerK = uK[i];
    dens *= D * uSmDensity * wall * layerK;
    vec3 V = normalize(vSmW - cameraPosition);
    float c = max(abs(dot(V, vNw)), 0.14);
    float a = (1.0 - exp(-dens * 0.75 / c)) * 0.9;
    // a layer at the eye's own height would show as a hard band: fade the ones the eye is in or right by
    vec3 Cl = (uSmToLocal * vec4(cameraPosition, 1.0)).xyz;
    a *= smoothstep(0.03, 0.22, abs(P.y - Cl.y)) * smoothstep(0.2, 0.9, length(P - Cl));
    if (a < 0.004) discard;
    vec3 smC;
    float smT = smokeTrans(vSmW, smC);
    // a little light and shade in the billows: tops dark, the hanging lobes catch the light from below
    vec3 col = smC * (0.75 + 0.6 * n2) + smC * (1.0 - vLayer) * 0.25;
    gl_FragColor = vec4(col, a * mix(1.0, smT, 0.85));
    fxFinish();
  }
`;

export class Smoke {
  constructor(parent, uniforms, opts = {}) {
    this.uniforms = uniforms;
    this.floor = G.smoke.floorStart;
    this.density = 1;
    this.beyond = 0.4;
    this._t = 0;
    this._acc = { gd: 0, door: 0, beyond: 0 };
    this._rng = new RNG(6161);
    this._camY = NaN;
    this.group = new THREE.Group();
    this.group.name = 'Smoke';
    parent.add(this.group);

    // ---- the billow layers: one strip per layer, x 0..L, z +-HZ, NX segments along x
    const pos = [];
    const lay = [];
    this._layerIdx = [];
    const nL = LAYERS.length;
    for (let li = 0; li < nL; li++) {
      const base = pos.length / 3;
      for (let i = 0; i <= NX; i++) {
        const x = (i / NX) * L;
        for (const z of [-HZ + 0.01, HZ - 0.01]) {
          pos.push(x, 0, z);
          lay.push(li / (nL - 1), LAYERS[li].off);
        }
      }
      const idx = [];
      for (let i = 0; i < NX; i++) {
        const a = base + i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      this._layerIdx.push(idx);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aLayer', new THREE.Float32BufferAttribute(lay, 2));
    this._index = new THREE.Uint16BufferAttribute(new Uint16Array(this._layerIdx.reduce((n, a) => n + a.length, 0)), 1);
    g.setIndex(this._index);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, -HZ), new THREE.Vector3(L, H, HZ));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    this._geo = g;
    this._order(Infinity);

    this.material = makeFxMaterial({
      name: 'galley:smokeLayers',
      vertexShader: VERT,
      fragmentShader: FRAG,
      smoke: uniforms,
      uniforms: { uK: { value: LAYERS.map((l) => l.k) } },
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'Smoke:layers';
    this.mesh.renderOrder = 15;
    this.mesh.frustumCulled = false;
    // draw the layers farthest from the eye first (they are transparent and do not write depth)
    this.mesh.onBeforeRender = (renderer, scene, camera) => {
      _v.setFromMatrixPosition(camera.matrixWorld);
      _m.copy(this.mesh.matrixWorld).invert();
      _v.applyMatrix4(_m);
      if (Math.abs(_v.y - this._camY) > 0.01) this._order(_v.y);
    };
    this.group.add(this.mesh);

    // ---- puffs
    this.puffs = new ParticleSystem({ capacity: 150, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 14 });
    this.puffs.mesh.name = 'Smoke:puffs';
    this.group.add(this.puffs.mesh);
    this._apply();
  }

  /** Index buffer order: layers sorted far-to-near from a camera at local height camY. */
  _order(camY) {
    this._camY = camY;
    const fb = smokeFloorAt(this.floor, 6);
    const order = LAYERS.map((l, i) => i).sort((a, b) => Math.abs(fb + LAYERS[b].off - camY) - Math.abs(fb + LAYERS[a].off - camY));
    const arr = this._index.array;
    let o = 0;
    for (const i of order) for (const v of this._layerIdx[i]) arr[o++] = v;
    this._index.needsUpdate = true;
  }

  setFloor(y) {
    if (!finite(y)) return;
    this.floor = clamp(y, FLOOR_MIN, H);
    this._camY = NaN;
    this._apply();
  }

  setDensity(k) {
    if (!finite(k)) return;
    this.density = clamp(k);
    this._apply();
  }

  setBeyond(k) {
    if (!finite(k)) return;
    this.beyond = clamp(k);
    this._apply();
  }

  floorAt(x) {
    return smokeFloorAt(this.floor, finite(x) ? x : 0);
  }

  densityAt(x, y) {
    if (!finite(x) || !finite(y)) return 0;
    return smokeDensityAt(this, x, y);
  }

  setGlow(door, galley, lamps) {
    const g = this.uniforms.uSmGlow.value;
    if (finite(door)) g.x = door;
    if (finite(galley)) g.y = galley;
    if (finite(lamps)) g.z = lamps;
  }

  _apply() {
    const u = this.uniforms;
    u.uSmFloor.value = this.floor;
    u.uSmDensity.value = this.density;
    u.uSmBeyond.value = this.beyond;
  }

  _puff(x, y, z, vx, size, color, colorEnd, alpha, life) {
    const r = this._rng;
    this.puffs.emit({
      position: [x, y, z],
      velocity: [vx, r.range(-0.03, 0.05), r.range(-0.12, 0.12)],
      life,
      size: [size * 0.45, size],
      color,
      colorEnd,
      alpha,
      fadeIn: 0.2,
      fadeOut: 0.45,
      gravity: 0.03,
      drag: 0.25,
      rotation: r.range(0, 6.28),
      spin: r.range(-0.25, 0.25),
    });
  }

  _emit(h) {
    const r = this._rng;
    const d = this.density;
    const acc = this._acc;
    // out of the galley door's head, rolling into the passage and away aft
    acc.gd += 2.6 * d * h;
    while (acc.gd >= 1) {
      acc.gd -= 1;
      const x = r.range(GDOOR.x0, GDOOR.x1);
      const y = Math.max(this.floorAt(x) + 0.35, H - r.range(0.3, 0.5));
      this._puff(x, y, STBD - r.range(0.2, 0.5), -r.range(0.18, 0.4), r.range(1.0, 1.5), 0x4a2a16, 0x1c1612, 0.32 * d, r.range(7, 10));
    }
    // out of the doorway's head
    acc.door += 2.2 * d * h;
    while (acc.door >= 1) {
      acc.door -= 1;
      const x = BH.x0 - r.range(0.2, 0.5);
      const y = Math.max(this.floorAt(x) + 0.35, H - r.range(0.3, 0.55));
      this._puff(x, y, r.range(-0.55, 0.55), -r.range(0.25, 0.5), r.range(1.0, 1.6), 0x5a3018, 0x1e1814, 0.3 * d, r.range(7, 11));
    }
    // beyond the bulkhead: a thin drift toward the bow while there is any
    acc.beyond += 1.2 * this.beyond * h;
    while (acc.beyond >= 1) {
      acc.beyond -= 1;
      const x = BH.x1 + r.range(0.2, 0.6);
      this._puff(x, H - r.range(0.3, 0.5), r.range(-0.5, 0.5), r.range(0.15, 0.3), r.range(0.9, 1.3), 0x3a2a20, 0x2a2420, 0.14 * this.beyond, r.range(6, 9));
    }
  }

  update(dt, time, matrixWorld) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const u = this.uniforms;
    u.uSmTime.value = this._t;
    if (matrixWorld) u.uSmToLocal.value.copy(matrixWorld).invert();
    this._emit(h);
    this.puffs.update(h);
    this.puffs.mesh.visible = this.puffs.count > 0;
    this.mesh.visible = this.density > 0.001;
  }

  dispose() {
    this.puffs.dispose();
    this._geo.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
