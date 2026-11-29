// ExitDoors - the double doors in the lobby's bow wall, the way on to the grand staircase (Part 3, "The Lift Shaft"):
// two mahogany leaves with glazed upper panels, brass push plates and kick plates, chalked across both leaves in A.P.'s
// hand WATER BEYOND. / DO NOT OPEN. A.P., held by a heavy brass slide bolt at about y 1.15. The sea is on the far side:
// water sprays through the seams and under the doors (setLeak), and when the bolt is drawn the leaves are thrown open
// TOWARD THE LOBBY by a wall of water (burst), each swinging back against the bow wall beside the doorway, and the water
// comes straight across the floor. See the contract in Lobby.js (lobby.exit).
//
//   new ExitDoors(mats, parent, { boxes: { shut, open: [..] }, waveMaterial })
//   group                   at the middle of the doorway on the bow wall face
//   leaves: [port, starboard]   the hinge pivots (on the lobby side of the casing)
//   setOpen(k), open        0 shut .. 1 both swung back against the wall (EXIT.openDeg); poses at once (a wobble
//                           follows in update). 'exit' blocks while open < 0.85; 'exitOpen' (the leaves against the wall)
//                           from there
//   setLeak(k), leak        0 dry .. 1 the sea forced through the seams and under the doors under pressure (while they
//                           are shut): hard thin sheets and jets, spray and mist, water down the face, a spreading wet
//                           pool with a film of water on it (DoorLeak.js)
//   setStream(k, level)     after the burst: the sea still coming through the open doorway at the flood's level
//   leakFx: DoorLeak; jets: the seam's sheet (a Mesh)
//   bolt: { anchor, setDrawn(k), drawn }   0 shot (across the meeting seam into its keeper) .. 1 drawn back
//   burst() -> seconds      the bolt goes back if it was not, the leaves are flung open and a wall of water and spray
//                           comes in along the floor (the level raises lobby.flood itself meanwhile); bursting: boolean
//   wave: Mesh              the wall of water (visible during a burst)
//   update(dt), dispose()

import * as THREE from 'three';
import { clamp, smoothstep, DEG, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { TINT } from '../cabin/build/room.js';
import { latlasRect } from './paint.js';
import { EXIT, BOW, HZ } from './layout.js';
import { DoorLeak } from './DoorLeak.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const LA = (n) => latlasRect(n);
const BURST_S = 2.6;
const HINGE_X = -0.036 - EXIT.thick / 2; // pivot, from the bow wall face: in front of the casing
const CHALK = { y: 1.58, h: 0.78, w: 1.56 };
const BOLT_TRAVEL = 0.1;

/**
 * One leaf in its pivot frame: from the hinge (z = 0) along s * Z to the meeting edge (s * w); its lobby face at
 * x = -t/2 (toward -X), its far face at +t/2.
 */
function buildLeaf(b, s) {
  const w = EXIT.leafW - 0.004;
  const h = EXIT.h - 0.012;
  const t = EXIT.thick;
  const tint = 0xc8a088;
  const Z = (a, b2) => [Math.min(s * a, s * b2), Math.max(s * a, s * b2)];
  const box = (key, za, zb, y0, y1, x0 = -t / 2, x1 = t / 2, o = {}) => {
    const [z0, z1] = Z(za, zb);
    b.box(key, x0, y0, z0, x1, y1, z1, o);
  };
  const st = 0.11;
  box('varnish', 0, st, 0.006, h, -t / 2, t / 2, { uv: 0.5, rot: true, tint });
  box('varnish', w - st, w, 0.006, h, -t / 2, t / 2, { uv: 0.5, rot: true, tint });
  for (const [y0, y1] of [[0.006, 0.24], [0.98, 1.1], [h - 0.11, h]]) box('varnish', st, w - st, y0, y1, -t / 2, t / 2, { uv: 0.5, tint }); // prettier-ignore
  box('varnish', st, w - st, 0.24, 0.98, -t / 2 + 0.008, t / 2 - 0.008, { uv: 0.5, rot: true, tint: 0xa88068 });
  box('varnish', st + 0.05, w - st - 0.05, 0.29, 0.93, -t / 2 - 0.004, t / 2 + 0.004, { uv: 0.5, rot: true, tint: 0xd8b098 });
  const g0 = 1.1;
  const g1 = h - 0.11;
  box('varnish', w / 2 - 0.015, w / 2 + 0.015, g0, g1, -0.012, 0.012, { uv: 0.5, rot: true, tint });
  for (const y of [g0 + (g1 - g0) / 3, g0 + (2 * (g1 - g0)) / 3]) box('varnish', st, w - st, y - 0.015, y + 0.015, -0.012, 0.012, { uv: 0.5, tint });
  box('glass', st, w - st, g0, g1, -0.003, 0.003);
  for (const xs of [-1, 1]) {
    const x0 = xs < 0 ? -t / 2 - 0.003 : t / 2;
    const x1 = xs < 0 ? -t / 2 : t / 2 + 0.003;
    box('metal', w - st - 0.02, w - 0.02, 1.0, 1.35, x0, x1, { tint: TINT.brass });
    box('metal', 0.02, w - 0.02, 0.02, 0.2, x0, x1, { tint: 0xb08840 });
  }
  // the pull handle on the lobby side, low (the bolt is over it)
  const hz = s * (w - 0.07);
  b.cyl('metal', 0.012, [-t / 2 - 0.05, 0.78, hz], [-t / 2 - 0.05, 1.02, hz], { tint: TINT.brass, seg: 8 });
  for (const y of [0.8, 1.0]) b.cyl('metal', 0.008, [-t / 2, y, hz], [-t / 2 - 0.05, y, hz], { tint: TINT.brass, seg: 5 });
  for (const y of [0.3, 1.0, h - 0.3]) b.cyl('metal', 0.011, [-t / 2, y - 0.06, 0], [-t / 2, y + 0.06, 0], { tint: TINT.brass, seg: 6 });
  // A.P.'s chalk: this leaf's half of it, just proud of the lobby face
  const half = CHALK.w / 2;
  const r = latlasRect('chalk');
  const um = (r[0] + r[2]) / 2;
  const rect = s > 0 ? [r[0], r[1], um, r[3]] : [um, r[1], r[2], r[3]];
  // the port leaf (s = +1) runs from its hinge (lobby z = -w) to the middle: the left half of the chalk
  b.quad('latlas', '-x', -t / 2 - 0.0045, CHALK.y, s * (EXIT.leafW - half / 2), half, CHALK.h, { rect });
}

/** The bolt's housing on the port leaf and its keeper on the starboard leaf (pivot frames), and the sliding rod. */
function buildBoltStatic(bPort, bStbd) {
  const t = EXIT.thick;
  const w = EXIT.leafW - 0.004;
  const y = EXIT.boltY;
  bPort.box('metal', -t / 2 - 0.032, y - 0.04, w - 0.2, -t / 2, y + 0.04, w - 0.04, { tint: 0xc89a48 });
  for (const zz of [w - 0.18, w - 0.06]) bPort.geo('metal', new THREE.SphereGeometry(0.006, 6, 4), { at: [-t / 2 - 0.033, y + 0.028, zz], tint: 0x8a6a2a });
  // the keeper: a heavy staple on the starboard leaf, just past the meeting seam
  bStbd.box('metal', -t / 2 - 0.032, y - 0.035, -w + 0.012, -t / 2, y - 0.022, -w + 0.1, { tint: 0xc89a48 });
  bStbd.box('metal', -t / 2 - 0.032, y + 0.022, -w + 0.012, -t / 2, y + 0.035, -w + 0.1, { tint: 0xc89a48 });
  bStbd.box('metal', -t / 2 - 0.006, y - 0.035, -w + 0.09, -t / 2, y + 0.035, -w + 0.1, { tint: 0xb08840 });
}

function buildBoltRod(b) {
  const t = EXIT.thick;
  const w = EXIT.leafW - 0.004;
  const y = EXIT.boltY;
  const x = -t / 2 - 0.016;
  // shot: from inside the housing across the seam to the keeper's far side
  b.cyl('metal', 0.0115, [x, y, w - 0.16], [x, y, w + 0.084], { tint: 0xe0b860, seg: 10 });
  b.cyl('metal', 0.007, [x, y, w - 0.12], [x - 0.05, y, w - 0.12], { tint: 0xe0b860, seg: 8 }); // the knob's stem
  b.geo('metal', new THREE.SphereGeometry(0.016, 10, 8), { at: [x - 0.055, y, w - 0.12], tint: 0xe8c070 });
}

export class ExitDoors {
  constructor(mats, parent, opts) {
    this._boxes = opts.boxes;
    this._wet = opts.wet;
    this._rng = new RNG(9401);
    this._geos = [];
    this.open = 0;
    this.leak = 0;
    this.bursting = false;
    this._burst = -1;
    this._wob = 0;
    this._wobVel = 0;
    this._acc = 0;
    this.group = new THREE.Group();
    this.group.name = 'ExitDoors';
    this.group.position.set(BOW, 0, EXIT.z);
    parent.add(this.group);
    const matFor = (k) => (k === 'glass' ? mats.glass : mats.set[k]);
    const keep = (meshes) => {
      for (const m of meshes) {
        this._geos.push(m.geometry);
        m.castShadow = m.material !== mats.glass && m.material !== mats.set.latlas;
        m.receiveShadow = true;
      }
    };
    const bp = new GeoBatch();
    const bs = new GeoBatch();
    buildBoltStatic(bp, bs);
    this.leaves = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.name = `ExitDoors:${side < 0 ? 'port' : 'starboard'}`;
      pivot.position.set(HINGE_X, 0, side * (EXIT.w / 2));
      const b = side < 0 ? bp : bs;
      buildLeaf(b, -side);
      keep(b.build(matFor, pivot, 'exitLeaf'));
      pivot.userData.side = side;
      this.group.add(pivot);
      return pivot;
    });
    // the sliding rod of the bolt, on the port leaf
    const rod = new THREE.Group();
    rod.name = 'ExitDoors:boltRod';
    const rb = new GeoBatch();
    buildBoltRod(rb);
    keep(rb.build(matFor, rod, 'exitBolt'));
    this.leaves[0].add(rod);
    const anchor = new THREE.Object3D();
    anchor.name = 'ExitDoors:boltAnchor';
    anchor.position.set(-EXIT.thick / 2 - 0.07, EXIT.boltY, EXIT.leafW - 0.004 - 0.12);
    rod.add(anchor);
    const self = this;
    this.bolt = {
      anchor,
      rod,
      drawn: 0,
      setDrawn(k) {
        if (!finite(k)) return;
        this.drawn = clamp(k);
        rod.position.z = -this.drawn * BOLT_TRAVEL;
        self._apply();
      },
    };

    // ---- the leak round the shut doors, and the stream through the doorway once they have gone (DoorLeak.js)
    this.leakFx = new DoorLeak(mats, this.group, parent);
    this.jets = this.leakFx.seam;

    // ---- the wall of water (a grid recomputed each frame of a burst)
    this._wave = this._buildWave(opts.waveMaterial);
    this.wave = this._wave.mesh;
    this.group.add(this.wave);

    this._apply();
  }

  _buildWave(material) {
    const NU = 14;
    const NV = 18;
    const n = (NU + 1) * (NV + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const water = new Float32Array(n * 3);
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const k = j * (NU + 1) + i;
        const edge = 1 - smoothstep(0, 0.12, Math.min(u, 1 - u));
        water[k * 3] = clamp(0.6 + 0.5 * (1 - smoothstep(0, 0.15, v)) + 0.6 * smoothstep(0.55, 0.95, v) + 0.3 * edge, 0, 1);
        water[k * 3 + 1] = 0.85 - 0.5 * v;
        water[k * 3 + 2] = 1 - edge * 0.7;
      }
    }
    g.setAttribute('aWater', new THREE.BufferAttribute(water, 3));
    const idx = [];
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = j * (NU + 1) + i;
        const d = a + NU + 1;
        idx.push(a, d, a + 1, a + 1, d, d + 1);
      }
    }
    g.setIndex(idx);
    this._geos.push(g);
    const mesh = new THREE.Mesh(g, material);
    mesh.name = 'ExitDoors:wave';
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.visible = false;
    return { mesh, NU, NV, u: material.userData.uniforms };
  }

  /** Pose the wall of water at burst time c (group frame: x 0 at the bow wall face, -x into the lobby). */
  _poseWave(c, time) {
    const W = this._wave;
    const { NU, NV } = W;
    const pos = W.mesh.geometry.attributes.position.array;
    const nor = W.mesh.geometry.attributes.normal.array;
    const uv = W.mesh.geometry.attributes.aUv.array;
    const front = -0.1 - 5.4 * (1 - Math.exp(-c / 0.55)); // the front runs in along the floor
    const hd = 1.75 * Math.exp(-c / 1.1) + 0.45; // at the doorway
    const hf = (0.85 * (1 - smoothstep(0.7, 2.3, c)) + 0.28) * smoothstep(0, 0.1, c); // the crest
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      const x = -0.04 + (front + 0.04) * v;
      const base = hd + (hf - hd) * Math.pow(v, 0.6);
      const crest = 0.22 * hf * Math.exp(-((v - 0.86) * (v - 0.86)) / 0.004);
      const y = base * (1 - smoothstep(0.9, 1, v)) + crest;
      const halfW = Math.min(HZ - 0.06, 0.88 + -x * 0.85);
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const k = j * (NU + 1) + i;
        const z = (u - 0.5) * 2 * halfW;
        const chop = 0.05 * Math.sin(z * 4 + time * 6 + v * 9) * (0.4 + v);
        const edgeDrop = 1 - 0.55 * smoothstep(0.7, 1, Math.abs(u - 0.5) * 2);
        pos[k * 3] = x + 0.04 * Math.sin(u * 7 + time * 3) * v;
        pos[k * 3 + 1] = Math.max(0.01, y * edgeDrop + chop);
        pos[k * 3 + 2] = z;
        uv[k * 2] = z;
        uv[k * 2 + 1] = -x + pos[k * 3 + 1] * 1.6 + 3;
      }
    }
    // normals: (d/dv) x (d/du), facing up and toward the lobby
    for (let j = 0; j <= NV; j++) {
      for (let i = 0; i <= NU; i++) {
        const k = j * (NU + 1) + i;
        const j0 = Math.max(0, j - 1) * (NU + 1) + i;
        const j1 = Math.min(NV, j + 1) * (NU + 1) + i;
        const i0 = j * (NU + 1) + Math.max(0, i - 1);
        const i1 = j * (NU + 1) + Math.min(NU, i + 1);
        const ax = pos[j1 * 3] - pos[j0 * 3];
        const ay = pos[j1 * 3 + 1] - pos[j0 * 3 + 1];
        const az = pos[j1 * 3 + 2] - pos[j0 * 3 + 2];
        const bx = pos[i1 * 3] - pos[i0 * 3];
        const by = pos[i1 * 3 + 1] - pos[i0 * 3 + 1];
        const bz = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
        let nx = ay * bz - az * by;
        let ny = az * bx - ax * bz;
        let nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        if (ny < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        nor[k * 3] = nx;
        nor[k * 3 + 1] = ny;
        nor[k * 3 + 2] = nz;
      }
    }
    W.mesh.geometry.attributes.position.needsUpdate = true;
    W.mesh.geometry.attributes.normal.needsUpdate = true;
    W.mesh.geometry.attributes.aUv.needsUpdate = true;
    this._front = front;
    this._crest = hf;
  }

  setOpen(k) {
    if (!finite(k)) return;
    const v = clamp(k);
    if (Math.abs(v - this.open) > 0.01) this._wobVel += (v - this.open) * 1.2;
    this.open = v;
    this._apply();
  }

  setLeak(k) {
    if (!finite(k)) return;
    this.leak = clamp(k);
  }

  burst() {
    if (this.bolt.drawn < 1) this.bolt.setDrawn(1);
    this._burst = 0;
    this._open0 = this.open;
    this.bursting = true;
    this.wave.visible = true;
    const r = this._rng;
    for (let i = 0; i < 160; i++) {
      this.leakFx.drop(BOW - 0.1, r.range(0.05, EXIT.h), EXIT.z + r.range(-0.9, 0.9), -r.range(3, 8), r.range(-0.5, 2.5), r.range(-2.5, 2.5), r.range(0.5, 1.1), r.range(0.05, 0.1), r.next() < 0.15);
    }
    return BURST_S;
  }

  _apply() {
    const a = smoothstep(0, 1, this.open) * EXIT.openDeg * DEG + this._wob * (this.open > 0.02 ? 1 : 0);
    // port leaf (hinge at -Z, runs toward +Z): its free edge into the lobby (-X) is a negative turn about Y
    for (const p of this.leaves) p.rotation.y = p.userData.side < 0 ? -a : a;
    const shut = this.open < 0.85;
    this._boxes.shut.enabled = shut;
    for (const bx of this._boxes.open) bx.enabled = !shut;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    const t = finite(time) ? time : 0;
    // the burst: the leaves flung back, the wall of water coming in
    if (this._burst >= 0) {
      this._burst += h;
      const c = this._burst;
      const k = Math.max(this._open0, smoothstep(0, 0.32, c));
      if (k > this.open) {
        if (k >= 1 && this.open < 1) this._wobVel -= 2.4; // it slams against the wall and bounces
        this.open = k;
      }
      this._poseWave(c, t);
      const U = this._wave.u;
      U.uFlow.value = smoothstep(0, 0.06, c) * (1 - smoothstep(BURST_S - 0.9, BURST_S, c));
      U.uTime.value = t;
      U.uFoamUp.value = 0.3; // (the wave's material is gushMaterial: its own foam already breaks it up)
      U.uShift.value.set(BOW, 0, EXIT.z);
      // spray: at the doorway, and off the crest as it comes
      const r = this._rng;
      const n = Math.round((c < 1.4 ? 520 : 140) * h);
      for (let i = 0; i < n; i++) {
        if (r.next() < 0.45) this.leakFx.drop(BOW - 0.15, r.range(0.1, 2.0) * (1 - c / BURST_S), EXIT.z + r.range(-0.9, 0.9), -r.range(2, 6), r.range(0, 2.5), r.range(-2, 2), r.range(0.4, 0.9), r.range(0.05, 0.1), r.next() < 0.15);
        else {
          const fx = BOW + this._front;
          this.leakFx.drop(fx + r.range(-0.1, 0.3), this._crest * r.range(0.6, 1.3), EXIT.z + r.range(-1.6, 1.6) * Math.min(1, 0.5 - this._front * 0.4), -r.range(1.5, 4), r.range(0.8, 3), r.range(-1, 1), r.range(0.35, 0.8), r.range(0.05, 0.1), r.next() < 0.12);
        }
      }
      if (c >= BURST_S) {
        this._burst = -1;
        this.bursting = false;
        this.wave.visible = false;
      }
    }
    this._wobVel += (-120 * this._wob - 6 * this._wobVel) * h;
    this._wob += this._wobVel * h;
    this._apply();
    // the leak (pressurised jets round the shut doors) and the stream through the open doorway
    this.leakFx.setLeak(this.leak);
    this.leakFx.update(h, t, this.open);
  }

  /** The sea still coming through the open doorway at the flood's level (0..1, level in m over the floor). */
  setStream(k, level) {
    this.leakFx.setStream(k, level);
  }

  dispose() {
    this.leakFx.dispose();
    for (const g of this._geos) g.dispose();
    this.group.removeFromParent();
  }
}
