// Helpers shared by the smoke tests (files starting with "_" are not run as tests).

/** Walk a circle through a CollisionWorld in small steps, resolving after each. Returns the final {x, z}. */
export function walk(collision, start, dir, distance, radius = 0.28, step = 0.04) {
  const p = { x: start.x, y: 0, z: start.z };
  const n = Math.ceil(distance / step);
  for (let i = 0; i < n; i++) {
    p.x += dir.x * step;
    p.z += dir.z * step;
    collision.resolveCircle(p, radius, 0.05, 1.7);
  }
  return p;
}

/** Is a standing spot free (resolving a circle there does not move it)? */
export function isFree(collision, x, z, radius = 0.28) {
  const p = { x, y: 0, z };
  collision.resolveCircle(p, radius, 0.05, 1.7);
  return Math.hypot(p.x - x, p.z - z) < 0.003;
}

/** Breadth-first search over a grid of free cells: can a body of `radius` get from `from` to `to`? */
export function pathExists(collision, from, to, bounds, radius = 0.28, cell = 0.1) {
  const nx = Math.ceil((bounds.maxX - bounds.minX) / cell);
  const nz = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
  const idx = (ix, iz) => iz * nx + ix;
  const toCell = (p) => [
    Math.min(nx - 1, Math.max(0, Math.floor((p.x - bounds.minX) / cell))),
    Math.min(nz - 1, Math.max(0, Math.floor((p.z - bounds.minZ) / cell))),
  ];
  const free = new Int8Array(nx * nz).fill(-1);
  const isCellFree = (ix, iz) => {
    const i = idx(ix, iz);
    if (free[i] === -1) {
      free[i] = isFree(collision, bounds.minX + (ix + 0.5) * cell, bounds.minZ + (iz + 0.5) * cell, radius) ? 1 : 0;
    }
    return free[i] === 1;
  };
  const [sx, sz] = toCell(from);
  const [tx, tz] = toCell(to);
  const seen = new Uint8Array(nx * nz);
  const queue = [[sx, sz]];
  seen[idx(sx, sz)] = 1;
  while (queue.length) {
    const [x, z] = queue.shift();
    if (Math.abs(x - tx) <= 1 && Math.abs(z - tz) <= 1) return true;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const ax = x + dx;
      const az = z + dz;
      if (ax < 0 || az < 0 || ax >= nx || az >= nz) continue;
      const i = idx(ax, az);
      if (seen[i] || !isCellFree(ax, az)) continue;
      seen[i] = 1;
      queue.push([ax, az]);
    }
  }
  return false;
}

/** Run fn(dt, t) for `seconds` of simulated time, yielding to the event loop now and then so promises can settle. */
export async function simulate(seconds, fn, dt = 1 / 60) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    fn(dt, i * dt);
    if (i % 20 === 19) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

export const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
