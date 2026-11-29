// DoorLeak - the sea forcing its way round the shut doors to the grand staircase (Part 3, "The Lift Shaft"), and the
// water that comes in once they have gone. Used by ExitDoors.js; all of it lit by the scene's lights.
//
// THE LEAK (setLeak k, while the doors are shut). There are metres of water on the far side, so every crack is a jet
// under pressure, harder the lower it is (the speed out of a crack goes as the root of the head of water over it):
//   seam     the meeting seam (the latch side, where the bolt is): a thin hard sheet fanned out in the seam's own
//            plane, every level of it on its own parabola: low down it shoots well out into the room, high up it
//            only spurts and falls; each part breaks up into spray where it ends
//   sill     under the doors: the strongest, a hard flat sheet skating out over the carpet and breaking into a foaming
//            edge
//   hinges   the hinge seams: weaker sheets, angled out
//   face     water running down the lobby face of both leaves from the head and the panel joints (rivulets)
//   pool     the carpet dark and wet in a widening fan in front of the doors, a film of standing water rippling on it
//   spray, mist   LitSpray: drops torn off the sheets' ends, mist where the sill sheet breaks and at the seam's foot
// THE STREAM (setStream k, level): once the doors have gone, the sea keeps coming through the doorway at the level of
//   the flood: a moving sheet from the far end of the vestibule out into the lobby, a standing wave over the sill.
//
//   new DoorLeak(mats, doorGroup, lobbyGroup)   doorGroup: ExitDoors' frame (x 0 at the bow wall's face, -x into the
//                                      lobby, z along the doorway); lobbyGroup: the lobby frame (spray lives there)
//   setLeak(k), leak; setStream(k, level), stream
//   drop(x, y, z, vx, vy, vz, life, size, big)   one drop (big: a mist puff), lobby frame (the burst uses it too)
//   update(dt, time, open)             open: the doors' opening (the leak shows only while they are shut)
//   dispose()

import * as THREE from 'three';
import { spriteTexture } from '../../core/textures.js';
import { clamp, smoothstep, RNG } from '../../core/mathx.js';
import { gushMaterial, wetMaterial } from './waterMat.js';
import { LitSpray } from './LitSpray.js';
import { EXIT, BOW } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const G = 9.8;
const FACE_X = -0.088; // just in front of the shut leaves' lobby face (door frame)
const HEAD = 3.4; // metres of sea over the floor on the far side (the head of water driving the jets)
const VMAX = 6.2; // speed out of a crack at the floor at full leak (m/s)
const HALF = EXIT.w / 2;
const NR = 16; // rows of a fan (levels)
const NT = 9; // points along each row
const NSILL = 14; // streamlines across the sill sheet
const NV = 12; // along the stream

/** Grid geometry with dynamic attributes: rows x cols, indexed as quads. */
function grid(rows, cols) {
  const n = rows * cols;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aWater', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const idx = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  }
  g.setIndex(idx);
  return g;
}

/** Normals of a grid from its rows and columns (either way up: the material is two-sided). */
function gridNormals(g, rows, cols, upY = false) {
  const p = g.attributes.position.array;
  const nor = g.attributes.normal.array;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const k = i * cols + j;
      const i0 = Math.max(0, i - 1) * cols + j;
      const i1 = Math.min(rows - 1, i + 1) * cols + j;
      const j0 = i * cols + Math.max(0, j - 1);
      const j1 = i * cols + Math.min(cols - 1, j + 1);
      const ax = p[i1 * 3] - p[i0 * 3];
      const ay = p[i1 * 3 + 1] - p[i0 * 3 + 1];
      const az = p[i1 * 3 + 2] - p[i0 * 3 + 2];
      const bx = p[j1 * 3] - p[j0 * 3];
      const by = p[j1 * 3 + 1] - p[j0 * 3 + 1];
      const bz = p[j1 * 3 + 2] - p[j0 * 3 + 2];
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1;
      const s = (upY ? (ny >= 0 ? 1 : -1) : nx <= 0 ? 1 : -1) / l; // (toward the room: -x, or up)
      nor[k * 3] = nx * s;
      nor[k * 3 + 1] = ny * s;
      nor[k * 3 + 2] = nz * s;
    }
  }
  g.attributes.normal.needsUpdate = true;
}

export class DoorLeak {
  constructor(mats, doorGroup, lobbyGroup) {
    this._rng = new RNG(5521);
    this.leak = 0;
    this.stream = 0;
    this._level = 0;
    this._posed = -1;
    this._t = 0;
    this._reach = 0;
    this._acc = { seam: 0, sill: 0, hinge: 0, face: 0, mist: 0, stream: 0 };
    this._geos = [];
    this.group = new THREE.Group();
    this.group.name = 'DoorLeak';
    doorGroup.add(this.group);

    // ---- the sheets (seam fan, two hinge fans, the sill sheet): one material
    this._jetMat = mats.track(gushMaterial('lobby:doorJets'));
    this._jetU = this._jetMat.userData.uniforms;
    this._jetU.uSpeed.value = 4.5;
    this._jetU.uShift.value.set(BOW, 0, EXIT.z);
    const mk = (geo, name, order = 4) => {
      this._geos.push(geo);
      const m = new THREE.Mesh(geo, this._jetMat);
      m.name = name;
      m.frustumCulled = false;
      m.renderOrder = order;
      m.visible = false;
      this.group.add(m);
      return m;
    };
    this.seam = mk(grid(NR, NT), 'DoorLeak:seam');
    this.hinges = [mk(grid(NR, NT), 'DoorLeak:hingePort'), mk(grid(NR, NT), 'DoorLeak:hingeStbd')];
    this.sill = mk(grid(NSILL, NT + 3), 'DoorLeak:sill', 3);

    // ---- water running down the door faces: two static sheets, flowing down (aUv.y = metres down from the head)
    {
      const rows = 10;
      const cols = 6;
      const pos = [];
      const nor = [];
      const uv = [];
      const wat = [];
      const idx = [];
      for (const side of [-1, 1]) {
        const base = pos.length / 3;
        for (let i = 0; i < rows; i++) {
          const v = i / (rows - 1);
          const y = EXIT.h - 0.03 - v * (EXIT.h - 0.04);
          for (let j = 0; j < cols; j++) {
            const u = j / (cols - 1);
            const z = side * (0.03 + u * (HALF - 0.06));
            pos.push(FACE_X, y, z);
            nor.push(-1, 0, 0);
            uv.push(z * 2.2, EXIT.h - y);
            // more water lower down (it gathers), and along the meeting seam
            const edge = Math.min(u, 1 - u);
            wat.push(0.12 + 0.2 * (1 - u), 0.1 + 0.25 * v, smoothstep(0, 0.12, edge) * (0.35 + 0.65 * v) * (u < 0.25 ? 1.3 : 1));
          }
        }
        for (let i = 0; i < rows - 1; i++) {
          for (let j = 0; j < cols - 1; j++) {
            const a = base + i * cols + j;
            idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aWater', new THREE.Float32BufferAttribute(wat, 3));
      g.setIndex(idx);
      this._geos.push(g);
      this._faceMat = mats.track(gushMaterial('lobby:doorFace'));
      this._faceU = this._faceMat.userData.uniforms;
      this._faceU.uSpeed.value = 1.4;
      this.face = new THREE.Mesh(g, this._faceMat);
      this.face.name = 'DoorLeak:face';
      this.face.renderOrder = 3;
      this.face.visible = false;
      this.group.add(this.face);
    }

    // ---- the pool: the carpet wet in a fan before the doors, and a film of water standing on it
    const pg = new THREE.PlaneGeometry(4.2, 4.6, 1, 1);
    pg.rotateX(-Math.PI / 2);
    pg.translate(-2.0, 0.0042, 0);
    this._geos.push(pg);
    const decal = (name, gloss, y) => {
      const m = mats.track(wetMaterial(name));
      const U = m.userData.uniforms;
      U.uOrigin.value.set(0, 0);
      U.uDir.value.set(-1, 0);
      U.uSpread.value.set(HALF + 0.1, 0.55);
      U.uGloss.value = gloss;
      const mesh = new THREE.Mesh(pg, m);
      mesh.name = name;
      mesh.position.y = y;
      mesh.renderOrder = 1;
      mesh.visible = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return { mesh, U };
    };
    // (one sheet: the carpet darkened, with a rippling film of standing water on it)
    this._wet = decal('DoorLeak:pool', 0.75, 0);

    // ---- the stream through the doorway after the burst
    this._streamGeo = grid(NV, 9);
    this._geos.push(this._streamGeo);
    this._streamMat = mats.track(gushMaterial('lobby:doorStream'));
    this._streamU = this._streamMat.userData.uniforms;
    this._streamU.uSpeed.value = 0.9;
    this.streamMesh = new THREE.Mesh(this._streamGeo, this._streamMat);
    this.streamMesh.name = 'DoorLeak:stream';
    this.streamMesh.frustumCulled = false;
    this.streamMesh.renderOrder = 4;
    this.streamMesh.visible = false;
    this.group.add(this.streamMesh);

    // ---- spray and mist (lobby frame)
    this.spray = new LitSpray({ capacity: 1300, texture: spriteTexture('drop'), stretch: 0.05, albedo: 0.78, maxOut: 0.58, renderOrder: 9, name: 'DoorLeak:spray' });
    this.mist = new LitSpray({ capacity: 220, texture: spriteTexture('smoke'), albedo: 0.5, maxOut: 0.4, renderOrder: 10, name: 'DoorLeak:mist' });
    lobbyGroup.add(this.spray.mesh, this.mist.mesh);
    this._p = { x: 0, y: 0, t: 0 };
  }

  setLeak(k) {
    if (!finite(k)) return;
    this.leak = clamp(k);
  }

  setStream(k, level) {
    if (finite(k)) this.stream = clamp(k);
    if (finite(level)) this._level = clamp(level, 0, 1.6);
  }

  drop(x, y, z, vx, vy, vz, life, size, big) {
    if (big) this.mist.emit(x, y, z, vx, vy, vz, life, size, size * 2.2, 0.12, -0.3, 0.9, this._rng.range(-0.5, 0.5));
    else this.spray.emit(x, y, z, vx, vy, vz, life, size * 0.6, size, 0.72, -G, 0.25);
  }

  /** Speed out of a crack at height y (m/s) at leak k. */
  _speed(y, k) {
    return VMAX * Math.sqrt(Math.max(0, (HEAD - y) / HEAD)) * (0.35 + 0.65 * k);
  }

  /** How far (seconds of flight) the sheet stays whole before it breaks up, at height y. */
  _whole(y, k) {
    return (0.035 + 0.1 * k) * (1 - 0.45 * (y / EXIT.h));
  }

  /** Pose a fan of jets out of a vertical crack at z = z0, heading `dir` (angle off -x toward +z), strength s. */
  _poseFan(mesh, z0, dir, s, k) {
    const g = mesh.geometry;
    const pos = g.attributes.position.array;
    const uv = g.attributes.aUv.array;
    const wat = g.attributes.aWater.array;
    const cx = -Math.cos(dir);
    const cz = Math.sin(dir);
    for (let i = 0; i < NR; i++) {
      const fr = i / (NR - 1);
      const y0 = 0.07 + fr * (EXIT.h - 0.22);
      const v = this._speed(y0, k) * s;
      const tw = this._whole(y0, k) * (0.6 + 0.4 * s);
      for (let j = 0; j < NT; j++) {
        const q = j / (NT - 1);
        const t = tw * q;
        const d = v * t;
        const k3 = (i * NT + j) * 3;
        pos[k3] = FACE_X + cx * d;
        pos[k3 + 1] = Math.max(0.01, y0 - 0.5 * G * t * t);
        // (each jet opens sideways as it goes, alternately one way and the other: from in front of the doors the
        // seam is a ragged curtain of jets, not a pane seen edge-on)
        pos[k3 + 2] = z0 + cz * d + (i % 2 ? 1 : -1) * (0.05 + 0.3 * (0.5 + 0.5 * Math.sin(i * 2.7))) * d;
        uv[(i * NT + j) * 2] = y0 * 1.3;
        uv[(i * NT + j) * 2 + 1] = d;
        // glassy and hard at the crack, whiter and ragged as it goes, gone at its end
        wat[k3] = clamp(0.12 + 0.75 * q * q, 0, 1);
        wat[k3 + 1] = clamp(0.3 - 0.2 * q, 0, 1);
        // (not one pane: separate hard jets where the seam is worst, a thin film between them)
        const jet = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(fr * 47 + 1.3), 3);
        wat[k3 + 2] = clamp(0.6 * jet * (1 - smoothstep(0.45, 1, q)) * smoothstep(0, 0.08, Math.min(fr, 1 - fr) + 0.02) * smoothstep(0.02, 0.3, k * s), 0, 1);
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.aUv.needsUpdate = true;
    g.attributes.aWater.needsUpdate = true;
    gridNormals(g, NR, NT);
  }

  _poseSill(k) {
    const g = this.sill.geometry;
    const cols = NT + 3;
    const pos = g.attributes.position.array;
    const uv = g.attributes.aUv.array;
    const wat = g.attributes.aWater.array;
    const v = this._speed(0, k);
    const L = (0.25 + 1.25 * k) * (0.85 + 0.15 * Math.sin(this._t * 2.3));
    for (let i = 0; i < NSILL; i++) {
      const u = i / (NSILL - 1);
      const lob = 1 + 0.12 * Math.sin(u * 17.3) + 0.06 * Math.sin(u * 41 + this._t * 3);
      for (let j = 0; j < cols; j++) {
        const q = j / (cols - 1);
        const d = L * lob * q;
        const z = (u - 0.5) * (EXIT.w - 0.06) * (1 + 0.55 * d);
        const k3 = (i * cols + j) * 3;
        pos[k3] = FACE_X + 0.02 - d;
        // a hard thin sheet, lifting a little as it slows and piles into its foaming edge
        pos[k3 + 1] = 0.006 + 0.006 * (1 - q) + 0.02 * Math.exp(-((q - 0.92) * (q - 0.92)) / 0.004) * k;
        pos[k3 + 2] = z;
        uv[(i * cols + j) * 2] = z;
        uv[(i * cols + j) * 2 + 1] = d * (v / 4);
        const edge = Math.min(u, 1 - u);
        wat[k3] = clamp(0.1 + 0.25 * q + 0.7 * Math.exp(-((q - 0.9) * (q - 0.9)) / 0.01), 0, 1);
        wat[k3 + 1] = clamp(0.35 - 0.2 * q, 0, 1);
        wat[k3 + 2] = clamp(smoothstep(0, 0.1, edge) * (1 - smoothstep(0.92, 1, q)) * smoothstep(0.02, 0.2, k), 0, 1);
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.aUv.needsUpdate = true;
    g.attributes.aWater.needsUpdate = true;
    gridNormals(g, NSILL, cols, true);
    this._sillLen = L;
  }

  _poseStream() {
    const g = this._streamGeo;
    const cols = 9;
    const pos = g.attributes.position.array;
    const uv = g.attributes.aUv.array;
    const wat = g.attributes.aWater.array;
    const y0 = this._level;
    const xFar = EXIT.hallX - BOW - 0.3;
    const xNear = -2.6;
    for (let i = 0; i < NV; i++) {
      const q = i / (NV - 1);
      const x = xFar + (xNear - xFar) * q;
      // in the vestibule it fills the passage; out in the lobby it fans out and thins
      const half = x > 0 ? HALF + 0.03 : HALF + 0.03 + -x * 0.75;
      // a standing wave where it comes over the threshold, smaller downstream
      const hump = 0.045 * Math.exp(-((x + 0.15) * (x + 0.15)) / 0.05) + 0.015 * Math.sin(x * 7 + this._t * 4);
      for (let j = 0; j < cols; j++) {
        const u = j / (cols - 1);
        const k3 = (i * cols + j) * 3;
        const z = (u - 0.5) * 2 * half;
        pos[k3] = x;
        pos[k3 + 1] = y0 + 0.012 + hump * this.stream * (1 - 0.5 * Math.abs(u - 0.5) * 2);
        pos[k3 + 2] = z;
        uv[(i * cols + j) * 2] = z;
        uv[(i * cols + j) * 2 + 1] = xFar - x;
        const edge = Math.min(u, 1 - u);
        wat[k3] = clamp(0.1 + 0.55 * Math.exp(-((x + 0.15) * (x + 0.15)) / 0.08) + 0.25 * (1 - smoothstep(0, 0.2, edge)), 0, 1);
        wat[k3 + 1] = 0.2;
        wat[k3 + 2] = clamp(smoothstep(0, 0.25, edge) * (1 - smoothstep(0.7, 1, q)) * (x > 0 ? 0.55 : 1), 0, 1);
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.aUv.needsUpdate = true;
    g.attributes.aWater.needsUpdate = true;
    gridNormals(g, NV, cols, true);
  }

  _emit(h, k) {
    const r = this._rng;
    const OX = BOW;
    const OZ = EXIT.z;
    // the seam fan breaking up: drops from the ends of its rows (lower = faster, further)
    this._acc.seam += 150 * k * h;
    while (this._acc.seam >= 1) {
      this._acc.seam -= 1;
      const fr = r.next() ** 1.6;
      const y0 = 0.07 + fr * (EXIT.h - 0.22);
      const v = this._speed(y0, k);
      const t = this._whole(y0, k) * r.range(0.75, 1.05);
      const x = FACE_X - v * t;
      const y = Math.max(0.02, y0 - 0.5 * G * t * t);
      this.spray.emit(OX + x, y, OZ + r.range(-0.03, 0.03), -v * r.range(0.6, 0.95), -G * t + r.range(-0.4, 0.6), r.range(-0.7, 0.7), r.range(0.25, 0.6), 0.02, r.range(0.035, 0.07), 0.7, -G, 0.3);
    }
    // the sill sheet's foaming edge throwing drops up
    this._acc.sill += 110 * k * h;
    while (this._acc.sill >= 1) {
      this._acc.sill -= 1;
      const L = this._sillLen || 0.5;
      this.spray.emit(OX + FACE_X - L * r.range(0.8, 1.05), 0.02, OZ + r.range(-1, 1) * (HALF + 0.3 * L), -r.range(0.4, 1.6), r.range(0.4, 1.4), r.range(-0.5, 0.5), r.range(0.25, 0.5), 0.018, r.range(0.03, 0.06), 0.65, -G, 0.4);
    }
    // the hinge jets
    this._acc.hinge += 120 * k * h;
    while (this._acc.hinge >= 1) {
      this._acc.hinge -= 1;
      const side = r.next() < 0.5 ? -1 : 1;
      const y0 = 0.1 + r.next() ** 1.4 * (EXIT.h - 0.3);
      const v = this._speed(y0, k) * 0.8;
      this.spray.emit(OX + FACE_X - 0.05, y0, OZ + side * (HALF + 0.02), -v * Math.cos(0.4), r.range(-0.3, 0.4), side * v * Math.sin(0.4), r.range(0.25, 0.5), 0.016, r.range(0.03, 0.05), 0.6, -G, 0.3);
    }
    // weeping all along the head and off the panel rails, running down the face
    this._acc.face += 90 * k * h;
    while (this._acc.face >= 1) {
      this._acc.face -= 1;
      const head = r.next() < 0.6;
      this.spray.emit(OX + FACE_X - 0.01 - (head ? r.range(0, 0.12) : 0), head ? EXIT.h - 0.01 : r.range(0.4, EXIT.h - 0.1), OZ + r.range(-HALF - 0.05, HALF + 0.05), -r.range(0.1, head ? 0.9 : 0.25), -r.range(0, 0.5), r.range(-0.1, 0.1), r.range(0.4, 0.8), 0.016, 0.03, 0.6, -G, 0.1);
    }
    // mist where the sill sheet breaks and at the seam's foot
    this._acc.mist += 9 * k * h;
    while (this._acc.mist >= 1) {
      this._acc.mist -= 1;
      const L = this._sillLen || 0.5;
      this.mist.emit(OX + FACE_X - r.range(0.1, L), r.range(0.05, 0.35), OZ + r.range(-HALF, HALF), -r.range(0.1, 0.5), r.range(0.05, 0.3), r.range(-0.2, 0.2), r.range(1.4, 2.4), 0.3, r.range(0.7, 1.2), 0.1, 0.05, 0.9, r.range(-0.4, 0.4));
    }
  }

  update(dt, time, open = 0) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._t += h;
    const t = finite(time) ? time : this._t;
    const k = this.leak * (open < 0.05 ? 1 : 0);
    const on = k > 0.01;
    this.seam.visible = on;
    this.hinges[0].visible = this.hinges[1].visible = on;
    this.sill.visible = on;
    this.face.visible = on;
    if (on) {
      // (the fans are posed again only when the leak has changed: they hold still otherwise; the sill sheet breathes)
      if (Math.abs(k - this._posed) > 0.01) {
        this._posed = k;
        this._poseFan(this.seam, 0, 0, 1, k);
        this._poseFan(this.hinges[0], -HALF + 0.01, -0.42, 0.8, k);
        this._poseFan(this.hinges[1], HALF - 0.01, 0.42, 0.8, k);
      }
      this._poseSill(k);
      this._emit(h, k);
      // the pool spreads out toward its size for this leak
      const target = 0.6 + 2.4 * k;
      this._reach += (target - this._reach) * (1 - Math.exp(-0.35 * h));
    }
    if (this._reach > 0.02) {
      this._wet.mesh.visible = true;
      this._wet.U.uReach.value = this._reach;
      this._wet.U.uK.value = Math.min(1, this._reach * 1.5);
      this._wet.U.uTime.value = t;
    }
    this._jetU.uTime.value = t;
    this._jetU.uFlow.value = 1;
    this._faceU.uTime.value = t;
    this._faceU.uFlow.value = clamp(k * 1.4);
    // the stream through the doorway
    this.streamMesh.visible = this.stream > 0.01 && this._level > 0.03;
    if (this.streamMesh.visible) {
      this._poseStream();
      this._streamU.uTime.value = t;
      this._streamU.uFlow.value = this.stream;
      this._acc.stream += 40 * this.stream * h;
      const r = this._rng;
      while (this._acc.stream >= 1) {
        this._acc.stream -= 1;
        this.spray.emit(BOW - r.range(0.05, 0.35), this._level + 0.03, EXIT.z + r.range(-HALF, HALF), -r.range(0.3, 1.0), r.range(0.3, 0.9), r.range(-0.3, 0.3), r.range(0.25, 0.5), 0.018, 0.04, 0.6, -G, 0.4);
      }
    }
    this.spray.update(h);
    this.mist.update(h);
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    this.spray.dispose();
    this.mist.dispose();
    this.group.removeFromParent();
  }
}
