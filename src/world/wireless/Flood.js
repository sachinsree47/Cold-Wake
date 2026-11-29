// Flood - the sea coming in under the wireless room's door late in Part 6: a thin sheet of dark water, level in the
// WORLD (for the tilt the level gives the room: opts trimDeg / listDeg), so it gathers first in the low corner by the
// bow and starboard and spreads aft as it rises; and a wet run across the threshold, from under the door, wherever
// there is any water at all. Hidden at 0.
//
//   new Flood(parent, opts)    opts: { trimDeg = 7, listDeg = 4 }
//   setLevel(y)      0 .. 0.35: the water's height above the floor at the room's middle (NaN ignored, clamped)
//   level            the y last set
//   depthAt(x, z)    the depth of water over the floor at room-local (x, z) (0 where it is dry)
//   setAttitude(listDeg, trimDeg)   re-level the sheet for another tilt
//   mesh, run        the sheet and the run under the door
//   update(dt, time), dispose()

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { makeCanvasTexture } from '../../core/textures.js';
import { HX, HZ, AFT, WT, DOOR } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const MAX = 0.35;
const DEG = Math.PI / 180;

/** A tiling ripple height field for the water's bump map. */
function paintRipple(ctx, w, h) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x / w) * Math.PI * 2;
      const v = (y / h) * Math.PI * 2;
      const s = 0.5 + 0.18 * Math.sin(u * 3 + Math.sin(v * 2) * 1.5) + 0.14 * Math.sin(v * 5 + u * 2) + 0.1 * Math.sin((u - v) * 7) + 0.06 * Math.sin(u * 11 + v * 4);
      const c = Math.round(clamp(s) * 255);
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = c;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export class Flood {
  constructor(parent, opts = {}) {
    this.level = 0;
    this._n = new THREE.Vector3(0, 1, 0); // world up, in the room's frame
    this.tex = makeCanvasTexture('wireless:ripple', 128, 128, paintRipple, { srgb: false });
    this.tex.repeat.set(3, 3);
    this.mat = new THREE.MeshPhongMaterial({ color: 0x081014, specular: 0xffffff, shininess: 260, transparent: true, opacity: 0.8, depthWrite: false, bumpMap: this.tex, bumpScale: 0.6 });
    this.mat.name = 'wireless:flood';
    this.runMat = new THREE.MeshPhongMaterial({ color: 0x0c1418, specular: 0x9aaab8, shininess: 110, transparent: true, opacity: 0, depthWrite: false, bumpMap: this.tex, bumpScale: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.runMat.name = 'wireless:floodRun';
    this.group = new THREE.Group();
    this.group.name = 'Flood';
    parent.add(this.group);
    // the sheet: a little larger than the floor, its plane through (0, level, 0), normal = world up
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2 + 0.2, HZ * 2 + 0.2, 1, 1).rotateX(-Math.PI / 2), this.mat);
    this.mesh.name = 'Flood:sheet';
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.group.add(this.mesh);
    // the run: a wet tongue on the lino from under the door, widening into the room
    const g = new THREE.BufferGeometry();
    const x0 = AFT - WT;
    const pts = [
      [x0, DOOR.z0 + 0.05], [x0, DOOR.z1 - 0.05],
      [AFT + 0.5, DOOR.z0 - 0.1], [AFT + 0.5, DOOR.z1 + 0.05],
      [AFT + 1.4, DOOR.z0 - 0.35], [AFT + 1.4, DOOR.z1 + 0.2],
    ]; // prettier-ignore
    const pos = [];
    const uv = [];
    for (const [x, z] of pts) {
      pos.push(x, 0.003, z);
      uv.push(x * 0.8, z * 0.8);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
    g.computeVertexNormals();
    this.run = new THREE.Mesh(g, this.runMat);
    this.run.name = 'Flood:run';
    this.run.visible = false;
    this.group.add(this.run);
    this.setAttitude(opts.listDeg ?? 4, opts.trimDeg ?? 7);
  }

  setAttitude(listDeg, trimDeg) {
    if (!finite(listDeg) || !finite(trimDeg)) return;
    const R = new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(listDeg, -30, 30) * DEG, 0, -clamp(trimDeg, -30, 30) * DEG, 'XYZ'));
    this.mesh.quaternion.copy(R).invert();
    this._n.set(0, 1, 0).applyQuaternion(this.mesh.quaternion);
    this._pose();
  }

  setLevel(y) {
    if (!finite(y)) return;
    this.level = clamp(y, 0, MAX);
    this._pose();
  }

  depthAt(x, z) {
    if (this.level <= 0 || !finite(x) || !finite(z)) return 0;
    const n = this._n;
    // the plane n . (p - (0, level, 0)) = 0, along the room's up at (x, z)
    return Math.max(0, this.level - (n.x * x + n.z * z) / n.y);
  }

  _pose() {
    const on = this.level > 0.0005;
    this.mesh.visible = on;
    this.run.visible = on;
    this.mesh.position.set(0, this.level, 0);
    this.runMat.opacity = on ? 0.55 + 0.3 * Math.min(1, this.level / 0.05) : 0;
  }

  update(dt, time) {
    if (!(dt > 0) || this.level <= 0) return;
    const t = finite(time) ? time : 0;
    this.tex.offset.set(t * 0.031, t * 0.017);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.run.geometry.dispose();
    this.mat.dispose();
    this.runMat.dispose();
    this.tex.dispose();
    this.group.removeFromParent();
  }
}
