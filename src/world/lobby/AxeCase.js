// AxeCase - the fire-axe case on the lobby's port wall (Part 3), where the lift attendant's cupboard used to be: a red
// steel box with a glass front, lettered IN CASE OF FIRE / BREAK GLASS on its header, the axe hanging inside on two
// clips. See the contract in Lobby.js (lobby.axeCase).
//
//   new AxeCase(mats, parent, fx)
//   anchor: Object3D        the middle of the glass (where the elbow goes through), facing out of the wall
//   break()                 the glass goes: the pane vanishes, jagged pieces stay in the frame, shards fly and lie on
//                           the floor (the level plays the sound). Once only
//   broken: boolean
//   axe: Object3D           the axe hanging inside (a props/FireAxe group): hide it when the hero takes it
//   fireAxe                 the FireAxe itself (axe === fireAxe.group)
//   update(dt), dispose()

import * as THREE from 'three';
import { RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { latlasRect } from './paint.js';
import { FireAxe } from '../props/FireAxe.js';
import { AXE_CASE, PORT } from './layout.js';

const LA = (n) => latlasRect(n);
const RED = 0xb8261c;

export class AxeCase {
  constructor(mats, parent, fx) {
    this.fx = fx;
    this._geos = [];
    this.broken = false;
    this._rng = new RNG(8123);
    const C = AXE_CASE;
    const x0 = C.x - C.w / 2;
    const x1 = C.x + C.w / 2;
    const y0 = C.y - C.h / 2;
    const y1 = C.y + C.h / 2;
    const z0 = PORT;
    const z1 = PORT + C.d;
    const t = 0.018;
    this.group = new THREE.Group();
    this.group.name = 'AxeCase';
    parent.add(this.group);
    const keep = (meshes) => {
      for (const m of meshes) {
        this._geos.push(m.geometry);
        m.castShadow = true;
        m.receiveShadow = true;
      }
      return meshes;
    };

    // ---- the box: back, sides, top, bottom in red-painted steel; the header with its lettering; the glass frame
    const b = new GeoBatch();
    const p = { tint: RED, uv: 0.5 };
    b.box('paint', x0, y0, z0, x1, y1, z0 + 0.008, p); // back
    b.box('paint', x0, y0, z0, x0 + t, y1, z1, p);
    b.box('paint', x1 - t, y0, z0, x1, y1, z1, p);
    b.box('paint', x0, y1 - t, z0, x1, y1, z1, p);
    b.box('paint', x0, y0, z0, x1, y0 + t, z1, p);
    const hy = y1 - C.header;
    b.box('paint', x0 + t, hy, z1 - 0.012, x1 - t, y1 - t, z1, { tint: 0xa02018, uv: 0.5 });
    b.quad('latlas', '+z', C.x, (hy + y1 - t) / 2, z1 + 0.0008, C.w - 2 * t - 0.01, C.header - t - 0.012, { rect: LA('fireSign') });
    // the glass's frame (a narrow bead) and the inside, darker
    const gy0 = y0 + t;
    const gy1 = hy;
    b.box('paint', x0 + t, gy0, z1 - 0.02, x0 + t + 0.012, gy1, z1, { tint: 0x8a1810, uv: 0.5 });
    b.box('paint', x1 - t - 0.012, gy0, z1 - 0.02, x1 - t, gy1, z1, { tint: 0x8a1810, uv: 0.5 });
    b.box('paint', x0 + t, gy0, z1 - 0.02, x1 - t, gy0 + 0.012, z1, { tint: 0x8a1810, uv: 0.5 });
    b.box('paint', x0 + t, gy1 - 0.012, z1 - 0.02, x1 - t, gy1, z1, { tint: 0x8a1810, uv: 0.5 });
    b.quad('paint', '+z', C.x, (gy0 + gy1) / 2, z0 + 0.0085, C.w - 2 * t, gy1 - gy0, { tint: 0x5a120c, uv: 0.5 });
    // the clips the axe hangs on, and a small brass hammer on a chain for the glass
    const ax = C.x;
    const az = z0 + 0.055;
    for (const yy of [gy0 + 0.33, gy0 + 0.72]) {
      b.box('metal', ax - 0.03, yy - 0.012, z0 + 0.008, ax + 0.03, yy + 0.012, az - 0.02, { tint: 0x8a8a84 });
      b.geo('metal', new THREE.TorusGeometry(0.022, 0.004, 4, 10, Math.PI), { at: [ax, yy, az - 0.004], rot: [0, 0, Math.PI], tint: 0x9a9a92 });
    }
    b.box('metal', x1 + 0.005, y1 - 0.25, z0, x1 + 0.03, y1 - 0.2, z0 + 0.02, { tint: 0x9a7a3a });
    b.cyl('metal', 0.003, [x1 + 0.018, y1 - 0.25, z0 + 0.012], [x1 + 0.018, y1 - 0.48, z0 + 0.012], { tint: 0x8a8a84, seg: 3 });
    b.box('metal', x1 + 0.006, y1 - 0.53, z0 + 0.004, x1 + 0.03, y1 - 0.48, z0 + 0.02, { tint: 0xc09a4a });
    keep(b.build((k) => mats.set[k], this.group, 'axeCase'));

    // ---- the glass, and what is left of it once broken
    const gw = C.w - 2 * t - 0.02;
    const gh = gy1 - gy0 - 0.02;
    const gz = z1 - 0.01;
    const gg = new THREE.PlaneGeometry(gw, gh);
    this._geos.push(gg);
    this.glass = new THREE.Mesh(gg, mats.glassCase);
    this.glass.name = 'AxeCase:glass';
    this.glass.position.set(C.x, (gy0 + gy1) / 2, gz);
    this.glass.renderOrder = 4;
    this.group.add(this.glass);
    const rng = this._rng;
    const shards = [];
    const tri = (a, c, d) => shards.push(...a, ...c, ...d);
    // jagged teeth left in the frame round all four edges
    const L = -gw / 2;
    const Rr = gw / 2;
    const B = -gh / 2;
    const T = gh / 2;
    for (let i = 0; i < 7; i++) {
      const u0 = L + (i / 7) * gw;
      const u1 = L + ((i + 1) / 7) * gw;
      tri([u0, T, 0], [u1, T, 0], [(u0 + u1) / 2 + rng.range(-0.02, 0.02), T - rng.range(0.03, 0.14), 0]);
      tri([u0, B, 0], [(u0 + u1) / 2 + rng.range(-0.02, 0.02), B + rng.range(0.03, 0.12), 0], [u1, B, 0]);
    }
    for (let i = 0; i < 12; i++) {
      const v0 = B + (i / 12) * gh;
      const v1 = B + ((i + 1) / 12) * gh;
      tri([L, v0, 0], [L + rng.range(0.02, 0.09), (v0 + v1) / 2, 0], [L, v1, 0]);
      tri([Rr, v0, 0], [Rr, v1, 0], [Rr - rng.range(0.02, 0.09), (v0 + v1) / 2, 0]);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(shards, 3));
    sg.computeVertexNormals();
    this._geos.push(sg);
    this.teeth = new THREE.Mesh(sg, mats.glassCase);
    this.teeth.name = 'AxeCase:teeth';
    this.teeth.position.copy(this.glass.position);
    this.teeth.visible = false;
    this.teeth.renderOrder = 4;
    this.group.add(this.teeth);
    // shards on the floor under it
    const fl = [];
    for (let i = 0; i < 26; i++) {
      const cx = C.x + rng.range(-0.45, 0.45);
      const cz = PORT + 0.06 + Math.abs(rng.gauss()) * 0.25;
      const s = rng.range(0.012, 0.05);
      const a = rng.range(0, Math.PI * 2);
      const y = 0.004 + i * 0.0001;
      fl.push(cx + Math.cos(a) * s, y, cz + Math.sin(a) * s, cx + Math.cos(a + 2.2) * s * 0.8, y, cz + Math.sin(a + 2.2) * s * 0.8, cx + Math.cos(a + 4.1) * s * 0.6, y, cz + Math.sin(a + 4.1) * s * 0.6);
    }
    // wind every floor shard to face up
    for (let i = 0; i < fl.length; i += 9) {
      const ux = fl[i + 3] - fl[i];
      const uz = fl[i + 5] - fl[i + 2];
      const vx = fl[i + 6] - fl[i];
      const vz = fl[i + 8] - fl[i + 2];
      if (uz * vx - ux * vz < 0) for (let k = 0; k < 3; k++) [fl[i + 3 + k], fl[i + 6 + k]] = [fl[i + 6 + k], fl[i + 3 + k]];
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fl, 3));
    fg.computeVertexNormals();
    this._geos.push(fg);
    this.floorShards = new THREE.Mesh(fg, mats.glassCase);
    this.floorShards.name = 'AxeCase:floorShards';
    this.floorShards.visible = false;
    this.group.add(this.floorShards);

    // ---- the axe: hanging head up, its blade along the wall toward the bow
    this.fireAxe = new FireAxe();
    this.axe = this.fireAxe.group;
    this.axe.name = 'AxeCase:axe';
    this.axe.position.set(ax, gy0 + 0.32, az);
    this.axe.rotation.y = Math.PI / 2;
    this.group.add(this.axe);

    this.anchor = new THREE.Object3D();
    this.anchor.name = 'AxeCase:anchor';
    this.anchor.position.set(C.x, (gy0 + gy1) / 2 + 0.1, z1);
    this.group.add(this.anchor);
  }

  break() {
    if (this.broken) return;
    this.broken = true;
    this.glass.visible = false;
    this.teeth.visible = true;
    this.floorShards.visible = true;
    const r = this._rng;
    const p = this.anchor.position;
    for (let i = 0; i < 60; i++) {
      this.fx.emit({
        position: [p.x + r.range(-0.12, 0.12), p.y + r.range(-0.3, 0.2), p.z + 0.01],
        velocity: [r.range(-0.8, 0.8), r.range(-0.5, 1.4), r.range(0.3, 1.8)],
        life: r.range(0.4, 0.9),
        size: r.range(0.008, 0.022),
        color: 0xb8c4c0,
        alpha: 0.85,
        fadeIn: 0,
        fadeOut: 0.3,
        gravity: -9.8,
        drag: 0.3,
        rotation: r.range(0, 6.28),
        spin: r.range(-12, 12),
      });
    }
  }

  update() {}

  dispose() {
    for (const g of this._geos) g.dispose();
    this.fireAxe.dispose();
    this.group.removeFromParent();
  }
}
