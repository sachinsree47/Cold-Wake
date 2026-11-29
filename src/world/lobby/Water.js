// WaterSurface - a small, dark, slowly heaving sheet of water filling a rectangle (the lift shaft, the stairwell).
// A grid whose vertices are moved on the CPU every update by a few travelling ripples (normals analytic), so the
// torch and the red emergency lamp throw moving highlights on it. One draw call.
//
//   new WaterSurface(material, { x0, x1, z0, z1, nx = 8, nz = 8, amp = 0.012, name })
//   mesh: THREE.Mesh     lobby-local; mesh.position.y is the level
//   setLevel(y)          (NaN ignored)
//   level: number
//   update(dt, t)        moves the ripples (a no-op for dt <= 0 or NaN)
//   dispose()            its geometry (the material is the owner's)

import * as THREE from 'three';

export class WaterSurface {
  constructor(material, o) {
    this.x0 = o.x0;
    this.x1 = o.x1;
    this.z0 = o.z0;
    this.z1 = o.z1;
    this.amp = o.amp ?? 0.012;
    const nx = o.nx ?? 8;
    const nz = o.nz ?? 8;
    const g = new THREE.PlaneGeometry(o.x1 - o.x0, o.z1 - o.z0, nx, nz);
    g.rotateX(-Math.PI / 2);
    g.translate((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2);
    this.geometry = g;
    this._base = Float32Array.from(g.attributes.position.array);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = o.name || 'WaterSurface';
    this.mesh.receiveShadow = true;
    this.level = 0;
    this._t = 0;
    this._ripple(0);
  }

  setLevel(y) {
    if (!(typeof y === 'number' && Number.isFinite(y))) return;
    this.level = y;
    this.mesh.position.y = y;
  }

  _ripple(t) {
    const p = this.geometry.attributes.position;
    const n = this.geometry.attributes.normal;
    const a = this.amp;
    for (let i = 0; i < p.count; i++) {
      const x = this._base[i * 3];
      const z = this._base[i * 3 + 2];
      const p1 = x * 5.1 + z * 2.3 - t * 1.7;
      const p2 = -x * 2.2 + z * 6.3 - t * 2.3;
      const p3 = x * 9.0 - z * 7.0 + t * 3.1;
      const y = a * (Math.sin(p1) + 0.7 * Math.sin(p2) + 0.3 * Math.sin(p3));
      const dx = a * (5.1 * Math.cos(p1) - 0.7 * 2.2 * Math.cos(p2) + 0.3 * 9.0 * Math.cos(p3));
      const dz = a * (2.3 * Math.cos(p1) + 0.7 * 6.3 * Math.cos(p2) - 0.3 * 7.0 * Math.cos(p3));
      p.setY(i, y);
      const l = Math.hypot(dx, 1, dz);
      n.setXYZ(i, -dx / l, 1 / l, -dz / l);
    }
    p.needsUpdate = true;
    n.needsUpdate = true;
  }

  update(dt, t) {
    if (!(dt > 0)) return;
    this._t = typeof t === 'number' && Number.isFinite(t) ? t : this._t + dt;
    this._ripple(this._t);
  }

  dispose() {
    this.geometry.dispose();
    this.mesh.removeFromParent();
  }
}
