// Scene-graph cleanup and inspection helpers.

/** Dispose every geometry / material / texture under `root` and detach it from its parent. */
export function disposeObject(root) {
  if (!root) return;
  const materials = new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
    }
  });
  for (const m of materials) {
    for (const key of Object.keys(m)) {
      const v = m[key];
      if (v && v.isTexture) v.dispose();
    }
    if (m.uniforms) {
      for (const u of Object.values(m.uniforms)) {
        if (u && u.value && u.value.isTexture) u.value.dispose();
      }
    }
    m.dispose();
  }
  root.removeFromParent();
}

/** Count meshes / triangles under `root` (for budgets and smoke tests). */
export function countGeometry(root) {
  let meshes = 0;
  let triangles = 0;
  root.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    meshes++;
    const g = o.geometry;
    if (!g) return;
    let n = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
    if (g.isInstancedBufferGeometry) n *= Math.max(1, Math.min(g.instanceCount, 1e6) || 1);
    if (o.isInstancedMesh) n *= o.count;
    triangles += Math.floor(n);
  });
  return { meshes, triangles };
}
