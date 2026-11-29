// IceContact - the berg's flank where it meets the Meridian: a long wall of ice built onto the ship-facing side of
// the berg, whose face is CRUSHED against the starboard plating wherever the hull drives into it. Ice and steel then
// touch along a real contact line (as long as the overlap: tens of metres while the ice grinds aft along her side)
// and never pass through each other.
//
//   new IceContact(berg, { reach, flare, z0, z1, top, seed, gap })
//       Built in the berg's local frame (local -X faces the ship, +Z runs aft along her side, y up): the face is the
//       plane x = -reach + flare * (y - 0.5), roughened, from z0 to z1, receding into the berg at both ends; the top
//       stands about `top` metres out of the water and slopes up into the berg behind. Drawn with berg.material.
//   mesh                       child of berg.group
//   penetration(toShip) -> m   deepest point of the UNCRUSHED face inside the plating (+ gap); toShip is the
//                              berg-local -> ship-local matrix. > 0: the hull is biting into the wall
//   crush(toShip, fromShip, statsOnly?)   lay the face on the plating (gap metres off it) wherever the hull is inside
//                              it; every other point keeps its rest shape. Pure: depends only on the two matrices.
//                              TRUE BY CONSTRUCTION, not only at the vertices: each point inside the hull is moved out
//                              along the ship's +Z to the clearance surface, then every triangle near the hull is
//                              sampled (edges and interior) and pushed out too wherever its flat face would sag
//                              into the curved plating between its corners. statsOnly: measure the contact, leave the
//                              mesh alone (the build-time tables)
//   contact                    after crush(): { n, x0, x1, xm, ym, top } ship-local; n = crushed points, x0..x1 the
//                              length of the contact line at the waterline band (aft .. fore), xm / ym its middle,
//                              top the highest crushed point
//   clearance(x, y) -> m       (static) the half-breadth ice must stay outside of at ship-local (x, y): the plating,
//                              the rubbing strake and the hawse / stowed anchor standing proud of it; 0 = no hull
//   carve(geometry, bite)      once at build: pull the berg body's vertices (berg-local, non-indexed) back behind the
//                              face by bite + a margin, so the wall is what the hull meets and the body never is
//   dispose()                  the geometry (the material is the berg's)
//
// The plating is hull.js halfBeam(x, y), up to the top of the bulwark (ice above it stands outboard of her side).

import * as THREE from 'three';
import { RNG, clamp, smoothstep, valueNoise2 } from '../core/mathx.js';
import { finishIce } from '../world/seascape/Iceberg.js';
import { DRAFT, halfBeam, hullY, sheerY, topY } from '../world/ship/hull.js';

const NZ = 34; // columns along the wall
const FRONT_Y = [-7, -4.5, -2.4, -1.1, -0.35, 0.3, 1.0, 1.9, 3.0]; // face rows up to 3 m, then four more to the top
const TOP_BACK = [[0.9, 0.5], [2.6, 1.4], [5.2, 2.5], [8.8, 3.3], [13, 3.8]]; // [back, up] from the top edge
const BACK = 15; // the buried back of the wall, metres behind the face
const MARGIN = 0.8; // body clearance behind the bitten face

const _q = new THREE.Vector3();

/** Half-breadth of the plating at ship-local (x, y), up to the bulwark top; 0 where there is no hull. */
function plating(x, y) {
  if (y < -DRAFT + 0.05) return 0;
  const s = sheerY(x);
  if (y <= s) return halfBeam(x, y);
  // (above the sheer the widest of the bulwark and the sheer line: amidships she has a little tumblehome)
  return Math.max(halfBeam(x, Math.min(y, topY(x))), halfBeam(x, s));
}

/**
 * The half-breadth ice must stay outside of: the plating plus what stands proud of it where the flank can reach -
 * the rubbing strake (fittings.js: a 0.1 m tube 0.07 m off the plating at plating height 8.45) and the hawse pipe
 * with the stowed anchor (x 90.5 .. 93.7, y 8.4 .. 12.7). 0 where there is no hull.
 */
export function clearance(x, y) {
  const hb = plating(x, y);
  if (hb <= 0) return 0;
  let proud = 0;
  if (x > -84 && x < 86) {
    // (the tube stands 0.17 m proud at its middle and 0.07 m at 0.1 m above or below it: this envelope covers it)
    const d = Math.abs(y - hullY(x, 8.45));
    if (d < 0.17) proud = 0.19 * (1 - smoothstep(0.06, 0.17, d));
  }
  if (x > 90.3 && x < 93.9 && y > 8.2 && y < 12.9) proud = Math.max(proud, 0.65);
  return hb + proud;
}

// sample points of a triangle (barycentric weights): the three edge midpoints and the centre (the flank's faces are
// at most ~2.6 m across, so the sag left between samples is a few millimetres; tools/smoke/film.mjs checks finer)
const TRI = [[0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5], [1 / 3, 1 / 3, 1 / 3]];
const NEAR = -0.4; // a face whose corners all stand further than this off her side cannot sag into it
const _cross = new Float64Array(9);
const STRAKE_LINES = [-0.1, 0, 0.1];

export class IceContact {
  constructor(berg, opts) {
    this.berg = berg;
    const o = (this.opts = { gap: 0.02, seed: 5, ...opts });
    this.gap = o.gap;
    const rng = new RNG(o.seed * 131 + 7);

    // where the berg's own waterline is at each z of the wall (local -X side), so the ends can sink into it
    const edge = (z) => {
      let best = Infinity;
      let x = 0;
      for (let a = Math.PI * 0.5; a <= Math.PI * 1.5; a += Math.PI / 360) {
        const r = berg.waterlineRadius(a);
        const d = Math.abs(Math.sin(a) * r - z);
        if (d < best) {
          best = d;
          x = Math.cos(a) * r;
        }
      }
      return x;
    };
    // forward, the wall sinks back into the berg over 7 m; aft it ends in a sheared cliff standing on her plating
    // (the aft end of the contact line, where the ice breaks away)
    const core = (z) => smoothstep(o.z0, o.z0 + 7, z) * (1 - smoothstep(o.z1 - 1.5, o.z1, z));
    this._core = core;
    const mid = 0.5 * (o.z0 + o.z1);
    this._back = (z) => (1 - core(z)) * (z < mid ? Math.max(0, edge(z) + 1.6 + o.reach) : 0.6);
    this._face = (z, y) => -o.reach + o.flare * (y - 0.5) + this._back(z);

    // the grid of unique points: NZ columns x R rows round a closed profile, plus the two end-cap centres
    const rows = [];
    const cols = [];
    for (let c = 0; c < NZ; c++) {
      const z = o.z0 + ((o.z1 - o.z0) * (c + (c > 0 && c < NZ - 1 ? rng.range(-0.3, 0.3) : 0))) / (NZ - 1);
      const k = core(z);
      const top = Math.max(3.6, o.top * (0.45 + 0.55 * k) * (0.85 + 0.3 * valueNoise2(z * 0.21, 1.7, o.seed)) + (valueNoise2(z * 0.7, 3.3, o.seed + 1) - 0.5) * 2.2);
      const ring = [];
      const rough = (y, s = 1) => ((valueNoise2(z * 0.42, y * 0.55, o.seed + 2) - 0.5) * 0.8 + (valueNoise2(z * 1.4, y * 1.6, o.seed + 3) - 0.5) * 0.35) * s;
      const ys = [...FRONT_Y, ...[0.25, 0.5, 0.75, 1].map((f) => 3.0 + (top - 3.0) * f)];
      for (const y of ys) ring.push([this._face(z, y) + rough(y) * (y > -0.5 ? 1 : 0.5), y]);
      const fx = this._face(z, top);
      for (const [b, u] of TOP_BACK) ring.push([fx + b + rough(top + u, 1.4), top + u + (valueNoise2(z * 0.9, b, o.seed + 4) - 0.5) * 1.1]);
      const bx = -o.reach + BACK + this._back(z) * 0.4;
      ring.push([bx, 1.5], [bx, -7]);
      cols.push(z);
      rows.push(ring);
    }
    const R = rows[0].length;
    const pts = new Float32Array((NZ * R + 2) * 3);
    for (let c = 0; c < NZ; c++) {
      for (let r = 0; r < R; r++) {
        const i = (c * R + r) * 3;
        pts[i] = rows[c][r][0];
        pts[i + 1] = rows[c][r][1];
        pts[i + 2] = cols[c];
      }
    }
    // end caps: fans round each end ring's centre
    for (const [slot, c] of [[NZ * R, 0], [NZ * R + 1, NZ - 1]]) {
      let x = 0;
      let y = 0;
      for (const [px, py] of rows[c]) {
        x += px;
        y += py;
      }
      pts.set([x / R, y / R, cols[c] + (c ? 1.2 : -1.2)], slot * 3); // a shallow broken point, not a flat cut
    }
    const idx = [];
    const at = (c, r) => c * R + (r % R);
    for (let c = 0; c < NZ - 1; c++) {
      for (let r = 0; r < R; r++) {
        const a = at(c, r);
        const b = at(c, r + 1);
        const d = at(c + 1, r);
        const e = at(c + 1, r + 1);
        idx.push(a, d, b, b, d, e);
      }
    }
    for (let r = 0; r < R; r++) {
      idx.push(NZ * R, at(0, r), at(0, r + 1));
      idx.push(NZ * R + 1, at(NZ - 1, r + 1), at(NZ - 1, r));
    }
    this.points = pts; // rest shape, unique points
    this._crushed = new Float32Array(pts.length);
    this._ship = new Float64Array(pts.length); // the points in the ship's frame while crushing
    this._need = new Float64Array(NZ * R + 2); // how far each point is inside the clearance surface (> 0: inside)
    this._moved = new Uint8Array(NZ * R + 2);
    this._map = Uint32Array.from(idx); // non-indexed vertex -> unique point (also the triangle list)
    this._isFace = new Uint8Array(NZ * R + 2);
    for (let c = 0; c < NZ; c++) for (let r = 0; r < FRONT_Y.length + 4 + TOP_BACK.length; r++) this._isFace[c * R + r] = 1;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.slice(), 3));
    geo.setIndex(idx);
    const ice = finishIce(geo, rng, { yMin: -7, yMax: o.top + 4, wetLine: true, uvScale: 0.07 });
    // ice can only ever be pushed back toward the berg: the bounds built from the rest shape stay valid
    this.mesh = new THREE.Mesh(ice, berg.material);
    this.mesh.name = 'IceContact';
    berg.group.add(this.mesh);
    this.contact = { n: 0, x0: 0, x1: 0, xm: 0, ym: 0, top: 0 };
  }

  penetration(toShip) {
    const p = this.points;
    const gap = this.gap;
    let deepest = -Infinity;
    for (let i = 0; i < this._isFace.length; i++) {
      if (!this._isFace[i]) continue;
      _q.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(toShip);
      const hb = clearance(_q.x, _q.y);
      if (hb <= 0 || _q.z < -hb) continue;
      const pen = hb + gap - _q.z;
      if (pen > deepest) deepest = pen;
    }
    return deepest;
  }

  crush(toShip, fromShip, statsOnly = false) {
    const p = this.points;
    const q = this._ship;
    const need = this._need;
    const moved = this._moved;
    const gap = this.gap;
    const n = need.length;
    // how far ship-local (x, y, z) is inside the clearance surface plus the gap (-Infinity: nowhere near the hull)
    const inside = (x, y, z) => {
      const hb = clearance(x, y);
      return hb <= 0 || z < -hb ? -Infinity : hb + gap - z;
    };
    // 1. every point inside the hull goes out along her +Z to the clearance surface (the face is laid on her plating)
    for (let i = 0; i < n; i++) {
      _q.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(toShip);
      q[i * 3] = _q.x;
      q[i * 3 + 1] = _q.y;
      q[i * 3 + 2] = _q.z;
      const d = inside(_q.x, _q.y, _q.z);
      need[i] = d;
      moved[i] = d > 0 ? 1 : 0;
      if (d > 0) q[i * 3 + 2] += d;
    }
    // 2. the faces between the points: a flat triangle spanning curved plating sags into it between its corners, so
    // sample each triangle near the hull and push its corners out by what its deepest sample still lacks
    if (!statsOnly) {
      const tri = this._map;
      // the faces near her side (and, after the first pass, only those a corner of which was just pushed)
      let list = this._near || (this._near = []);
      list.length = 0;
      for (let k = 0; k < tri.length; k += 3) if (Math.max(need[tri[k]], need[tri[k + 1]], need[tri[k + 2]]) >= NEAR) list.push(k);
      const bumped = this._bumped || (this._bumped = new Uint8Array(n));
      for (let pass = 0; pass < 4 && list.length; pass++) {
        let any = false;
        bumped.fill(0);
        for (const k of list) {
          const a = tri[k];
          const b = tri[k + 1];
          const c = tri[k + 2];
          let worst = 0;
          for (const [wa, wb, wc] of TRI) {
            const d = inside(
              q[a * 3] * wa + q[b * 3] * wb + q[c * 3] * wc,
              q[a * 3 + 1] * wa + q[b * 3 + 1] * wb + q[c * 3 + 1] * wc,
              q[a * 3 + 2] * wa + q[b * 3 + 2] * wb + q[c * 3 + 2] * wc,
            );
            if (d > worst) worst = d;
          }
          // the rubbing strake is a narrow band: sample exactly where the face crosses its line and the lines 0.1 m
          // above and below it (and along each between its crossings)
          for (const off of STRAKE_LINES) {
            let m = 0;
            for (const [u, v] of [[a, b], [b, c], [c, a]]) {
              const yu = q[u * 3 + 1];
              const yv = q[v * 3 + 1];
              const ys = hullY(0.5 * (q[u * 3] + q[v * 3]), 8.45) + off;
              if ((yu - ys) * (yv - ys) >= 0) continue;
              const f = (ys - yu) / (yv - yu);
              for (let j = 0; j < 3; j++) _cross[m * 3 + j] = q[u * 3 + j] + (q[v * 3 + j] - q[u * 3 + j]) * f;
              const d = inside(_cross[m * 3], _cross[m * 3 + 1], _cross[m * 3 + 2]);
              if (d > worst) worst = d;
              m++;
            }
            if (m !== 2) continue;
            for (const f of [0.25, 0.5, 0.75]) {
              const d = inside(_cross[0] + (_cross[3] - _cross[0]) * f, _cross[1] + (_cross[4] - _cross[1]) * f, _cross[2] + (_cross[5] - _cross[2]) * f);
              if (d > worst) worst = d;
            }
          }
          if (worst <= 1e-4) continue;
          any = true;
          q[a * 3 + 2] += worst + 1e-4;
          q[b * 3 + 2] += worst + 1e-4;
          q[c * 3 + 2] += worst + 1e-4;
          moved[a] = moved[b] = moved[c] = 1;
          bumped[a] = bumped[b] = bumped[c] = 1;
        }
        if (!any) break;
        list = list.filter((k) => bumped[tri[k]] || bumped[tri[k + 1]] || bumped[tri[k + 2]]);
      }
    }
    // 3. the contact line (the points that touch her) and the crushed shape back in the berg's frame
    const out = this._crushed;
    const c = this.contact;
    c.n = 0;
    c.x0 = Infinity;
    c.x1 = -Infinity;
    c.top = -Infinity;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      out[i * 3] = p[i * 3];
      out[i * 3 + 1] = p[i * 3 + 1];
      out[i * 3 + 2] = p[i * 3 + 2];
      if (!moved[i]) continue;
      const x = q[i * 3];
      const y = q[i * 3 + 1];
      if (need[i] > 0) {
        c.n++;
        sx += x;
        sy += y;
        if (y > c.top) c.top = y;
        if (y > -1.2 && y < 2.5) {
          if (x < c.x0) c.x0 = x;
          if (x > c.x1) c.x1 = x;
        }
      }
      if (statsOnly) continue;
      _q.set(x, y, q[i * 3 + 2]).applyMatrix4(fromShip);
      out[i * 3] = _q.x;
      out[i * 3 + 1] = _q.y;
      out[i * 3 + 2] = _q.z;
    }
    if (c.n) {
      c.xm = sx / c.n;
      c.ym = sy / c.n;
    }
    if (!(c.x1 >= c.x0)) c.x0 = c.x1 = c.xm;
    if (statsOnly) return c;
    const pos = this.mesh.geometry.attributes.position;
    const arr = pos.array;
    const map = this._map;
    for (let j = 0; j < map.length; j++) {
      const k = map[j] * 3;
      arr[j * 3] = out[k];
      arr[j * 3 + 1] = out[k + 1];
      arr[j * 3 + 2] = out[k + 2];
    }
    pos.needsUpdate = true;
    return c;
  }

  carve(geometry, bite) {
    const pos = geometry.attributes.position;
    const { z0, z1 } = this.opts;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (x >= 0 || z <= z0 || z >= z1) continue;
      const y = pos.getY(i);
      const limit = this._face(z, clamp(y, -9, 40)) + (bite + MARGIN) * this._core(z);
      if (x < limit) pos.setX(i, limit);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.removeFromParent();
  }
}
