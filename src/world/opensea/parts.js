// One draw call for a thing made of loose parts: the parts are batched into one geometry and each vertex is bound
// (weight 1) to the bone of its part, so a hatch cover can come apart plank by plank, a lifeboat's rowers can swing
// with their oars, and the flotsam of the boil can pop up piece by piece - all with stock lit materials.
//
//   const rec = new PartRecorder(batch, key)      // around a GeoBatch bucket
//   rec.begin([x, y, z]); ...add geometry to the batch...; rec.end()      // one part, pivoting at [x, y, z]
//   const mesh = rec.build(material, name)        // THREE.SkinnedMesh; mesh.userData.parts[i] = { bone, rest }
//
// Bones are direct children of the mesh: move bone.position / bone.quaternion in the mesh's local frame
// (bone at rest = part where it was built).

import * as THREE from 'three';

export class PartRecorder {
  constructor(batch, key) {
    this.batch = batch;
    this.key = key;
    this.parts = [];
    this._open = null;
  }

  _count() {
    const b = this.batch.buckets.get(this.key);
    return b ? b.pos.length / 3 : 0;
  }

  begin(origin = [0, 0, 0], data = {}) {
    if (this._open) this.end();
    this._open = { start: this._count(), origin: origin.slice(), data };
  }

  end() {
    const p = this._open;
    if (!p) return;
    p.count = this._count() - p.start;
    this.parts.push(p);
    this._open = null;
  }

  build(material, name = 'parts') {
    if (this._open) this.end();
    const geo = this.batch.geometry(this.key);
    this.batch.buckets.delete(this.key);
    const n = geo.attributes.position.count;
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) sw[v * 4] = 1;
    this.parts.forEach((p, i) => {
      for (let v = p.start; v < p.start + p.count; v++) si[v * 4] = i;
    });
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = name;
    const bones = [];
    const inverses = [];
    const parts = [];
    for (const p of this.parts) {
      const bone = new THREE.Bone();
      bone.position.fromArray(p.origin);
      bone.name = `${name}:part${bones.length}`;
      mesh.add(bone);
      bones.push(bone);
      inverses.push(new THREE.Matrix4().makeTranslation(-p.origin[0], -p.origin[1], -p.origin[2]));
      parts.push({ bone, rest: new THREE.Vector3().fromArray(p.origin), data: p.data });
    }
    mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    mesh.frustumCulled = false; // parts move away from where they were bound
    mesh.userData.parts = parts;
    return mesh;
  }
}

/** Dispose a PartRecorder mesh (geometry and skeleton; the material is the caller's). */
export function disposeParts(mesh) {
  if (!mesh) return;
  mesh.geometry.dispose();
  mesh.skeleton?.dispose();
  mesh.removeFromParent();
}
