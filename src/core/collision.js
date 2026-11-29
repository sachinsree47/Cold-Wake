// Tiny collision world made of axis-aligned boxes. Dependency-free (plain {x,y,z} objects) so the same
// code can run on a game server later. All coordinates are in whatever local space the owner defines
// (for the cabin: room-local).

let nextId = 1;

// Hoisted so the per-frame queries below allocate nothing.
const AXES = ['x', 'y', 'z'];
const RING = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const _probe = { x: 0, y: 0, z: 0 };

/**
 * @typedef {{ id: number, min: {x:number,y:number,z:number}, max: {x:number,y:number,z:number},
 *             tag: string, enabled: boolean, blocksPlayer: boolean, blocksCamera: boolean, jumpable: boolean }} Box
 *
 * A `jumpable` box is a low obstacle the hero may hop over (a suitcase on the floor): it is skipped by
 * resolveCircle while his feet are above its top. Keep such boxes no taller than PLAYER.jumpableMaxHeight and no
 * thicker than PLAYER.jumpableMaxDepth. Every other box stops him whatever his height, so a jump can never put him
 * on top of or inside furniture, walls or people.
 */

export class CollisionWorld {
  constructor() {
    /** @type {Box[]} */
    this.boxes = [];
    /** Optional hard limits for the player's centre, a safety net against tunnelling: {minX,maxX,minZ,maxZ}. */
    this.bounds = null;
  }

  /**
   * @param {{ min: number[]|{x,y,z}, max: number[]|{x,y,z}, tag?: string, enabled?: boolean,
   *           blocksPlayer?: boolean, blocksCamera?: boolean, jumpable?: boolean }} def
   * @returns {Box}
   */
  addBox(def) {
    const v = (p) => (Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] } : { x: p.x, y: p.y, z: p.z });
    const a = v(def.min);
    const b = v(def.max);
    const box = {
      id: nextId++,
      min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) },
      max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) },
      tag: def.tag || '',
      enabled: def.enabled !== false,
      blocksPlayer: def.blocksPlayer !== false,
      blocksCamera: def.blocksCamera !== false,
      jumpable: !!def.jumpable,
    };
    this.boxes.push(box);
    return box;
  }

  remove(box) {
    const i = this.boxes.indexOf(box);
    if (i >= 0) this.boxes.splice(i, 1);
  }

  getByTag(tag) {
    return this.boxes.filter((b) => b.tag === tag);
  }

  /** Enable/disable every box with this tag (e.g. the door leaf once it swings open). */
  setEnabled(tag, enabled) {
    for (const b of this.boxes) if (b.tag === tag) b.enabled = enabled;
  }

  /**
   * Push a vertical cylinder (circle of `radius` in the XZ plane spanning [y0, y1]) out of all boxes.
   * Mutates pos.x / pos.z. Returns true if anything was touched.
   * feetY: height of the feet above the floor (a jump). Only `jumpable` boxes take it into account: they are
   * skipped while the feet are above their top. The span [y0, y1] is always the standing body's.
   */
  resolveCircle(pos, radius, y0 = 0, y1 = 1.8, iterations = 4, feetY = 0) {
    let touched = false;
    for (let it = 0; it < iterations; it++) {
      let moved = false;
      for (const b of this.boxes) {
        if (!b.enabled || !b.blocksPlayer) continue;
        if (b.max.y <= y0 || b.min.y >= y1) continue;
        if (b.jumpable && feetY > b.max.y) continue;
        const cx = pos.x < b.min.x ? b.min.x : pos.x > b.max.x ? b.max.x : pos.x;
        const cz = pos.z < b.min.z ? b.min.z : pos.z > b.max.z ? b.max.z : pos.z;
        let dx = pos.x - cx;
        let dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // centre is inside the box: leave through the nearest face
          const left = pos.x - b.min.x;
          const right = b.max.x - pos.x;
          const near = pos.z - b.min.z;
          const far = b.max.z - pos.z;
          const m = Math.min(left, right, near, far);
          if (m === left) pos.x = b.min.x - radius;
          else if (m === right) pos.x = b.max.x + radius;
          else if (m === near) pos.z = b.min.z - radius;
          else pos.z = b.max.z + radius;
        }
        moved = true;
        touched = true;
      }
      if (!moved) break;
    }
    if (this.bounds) {
      const bd = this.bounds;
      if (pos.x < bd.minX) pos.x = bd.minX;
      else if (pos.x > bd.maxX) pos.x = bd.maxX;
      if (pos.z < bd.minZ) pos.z = bd.minZ;
      else if (pos.z > bd.maxZ) pos.z = bd.maxZ;
    }
    return touched;
  }

  /**
   * Ray vs boxes (slab test). `dir` must be normalised.
   * @param {(box: Box) => boolean} [filter] defaults to camera-blocking boxes
   * @returns {number} distance to the nearest hit, or Infinity
   */
  raycast(origin, dir, maxDist = Infinity, filter = null) {
    let best = Infinity;
    for (const b of this.boxes) {
      if (!b.enabled) continue;
      if (filter ? !filter(b) : !b.blocksCamera) continue;
      let tmin = 0;
      let tmax = maxDist;
      let hit = true;
      for (let a = 0; a < 3; a++) {
        const ax = AXES[a];
        const o = origin[ax];
        const d = dir[ax];
        if (Math.abs(d) < 1e-9) {
          if (o < b.min[ax] || o > b.max[ax]) {
            hit = false;
            break;
          }
        } else {
          let t1 = (b.min[ax] - o) / d;
          let t2 = (b.max[ax] - o) / d;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          if (t1 > tmin) tmin = t1;
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) {
            hit = false;
            break;
          }
        }
      }
      if (hit && tmin < best) best = tmin;
    }
    return best;
  }

  /**
   * How far a camera of `radius` can sit from `origin` along `dir` (normalised) without poking through geometry.
   * Casts a centre ray plus four offset rays to approximate a sphere sweep.
   */
  cameraDistance(origin, dir, desired, radius = 0.18) {
    let best = this.raycast(origin, dir, desired + radius);
    // build two axes perpendicular to dir
    const ux = Math.abs(dir.y) > 0.9 ? 1 : 0;
    const uy = Math.abs(dir.y) > 0.9 ? 0 : 1;
    let ax = dir.y * 0 - dir.z * uy;
    let ay = dir.z * ux - dir.x * 0;
    let az = dir.x * uy - dir.y * ux;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al;
    ay /= al;
    az /= al;
    const bx = dir.y * az - dir.z * ay;
    const by = dir.z * ax - dir.x * az;
    const bz = dir.x * ay - dir.y * ax;
    const o = _probe;
    for (let i = 0; i < 4; i++) {
      const sa = RING[i][0];
      const sb = RING[i][1];
      o.x = origin.x + (ax * sa + bx * sb) * radius;
      o.y = origin.y + (ay * sa + by * sb) * radius;
      o.z = origin.z + (az * sa + bz * sb) * radius;
      const d = this.raycast(o, dir, desired + radius);
      if (d < best) best = d;
    }
    return Math.max(0, Math.min(desired, best - radius));
  }

  /** True if the point is inside any enabled box. */
  containsPoint(p, filter = null) {
    for (const b of this.boxes) {
      if (!b.enabled) continue;
      if (filter && !filter(b)) continue;
      if (p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z) {
        return true;
      }
    }
    return false;
  }
}
