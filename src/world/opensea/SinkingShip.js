// The S.S. Meridian going down by the bow: the film's ShipExterior, posed by setSink(k), with what the film ship
// never needed - her screws, shafts and a shaped rudder under the counter, the foam where her hull cuts the sea,
// the water streaming off her as she lifts, and at the end the boil over the place she went down.
//
// Ship-local frame as ShipExterior (+X bow, +Y up, +Z starboard, origin amidships at the waterline).
// The film ship's own stern fittings (taffrail, ensign staff, bollards, capstans, the painted name, the boxy rudder)
// are taken out of her merged meshes here; SternRail.js puts a close-up stern in their place.

import * as THREE from 'three';
import { ShipExterior } from '../ship/ShipExterior.js';
import { LAYOUT, deckY, sheerY, topY, halfBeam, hullSurface, bottomY } from '../ship/hull.js';
import { funnelCx } from '../ship/structure.js';
import { SHIP, OPENSEA } from '../../config.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { RNG, TAU, clamp, smoothstep } from '../../core/mathx.js';
import { AFT_DIR, HEADING, DEG, RAIL, sinkKey } from './layout.js';
import { PartRecorder, disposeParts } from './parts.js';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** Top of the open deck at station x (forecastle / poop raised, wells and amidships at the sheer). */
export function deckLevel(x) {
  return x > LAYOUT.fcBreak || x < LAYOUT.poopBreak ? deckY(x) : sheerY(x);
}

/** Half-breadth of the rail line round the poop at station x (the plating less the inset). */
function railHalf(x) {
  return halfBeam(x, deckY(x)) - RAIL.inset;
}

/**
 * The taffrail line, ship-local, from the starboard side at RAIL.from round the counter to the port side at
 * RAIL.from. Each point: { x, y (deck), z, nx, nz (outward, horizontal) }.
 */
export function taffrailLine(n = 90) {
  // the stern end of the line, where the rail crosses the centreline
  let lo = -99;
  let hi = RAIL.from;
  for (let i = 0; i < 50; i++) {
    const mid = 0.5 * (lo + hi);
    if (railHalf(mid) > 0) hi = mid;
    else lo = mid;
  }
  const tip = hi;
  const pts = [];
  const at = (u, side) => {
    const x = tip + (RAIL.from - tip) * u * u; // dense near the stern, where the line turns
    return { x, y: deckY(x), z: side * Math.max(0, railHalf(x)) };
  };
  for (let i = n; i > 0; i--) pts.push(at(i / n, 1));
  pts.push({ x: tip, y: deckY(tip), z: 0 });
  for (let i = 1; i <= n; i++) pts.push(at(i / n, -1));
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    pts[i].nx = tz / l;
    pts[i].nz = -tx / l;
  }
  return pts;
}

/**
 * The jump point: on the taffrail where its outward normal, once the ship is turned to HEADING, points along
 * world +X (her port quarter). Returns the rail point (deck level) and its outward normal, ship-local.
 */
export function jumpRailPoint(line = taffrailLine(400)) {
  // world +X seen from the ship: Ry(PI + heading) inverse applied to (1, 0, 0)
  const tx = -Math.cos(HEADING);
  const tz = -Math.sin(HEADING);
  let best = line[0];
  let bestDot = -2;
  for (const p of line) {
    const d = p.nx * tx + p.nz * tz;
    if (d > bestDot) {
      bestDot = d;
      best = p;
    }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ the gear aft

function bladeGeometry(R, chord, root) {
  const s = new THREE.Shape();
  const n = 12;
  const lead = [];
  const trail = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = root + (R - root) * t;
    const w = chord * Math.pow(Math.sin(Math.PI * (0.18 + 0.82 * t)), 0.6) * (0.75 + 0.35 * t * (1 - t) * 4) * 0.5;
    lead.push([w * 1.15 + 0.08 * t, r]);
    trail.push([-w * 0.85 + 0.12 * t, r]);
  }
  s.moveTo(trail[0][0], trail[0][1]);
  for (const p of lead) s.lineTo(p[0], p[1]);
  for (let i = trail.length - 1; i >= 0; i--) s.lineTo(trail[i][0], trail[i][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -0.035);
  return g;
}

/** A screw on the ship-local X axis at (x, y, z): hub and `blades` blades of radius R. */
function screw(b, x, y, z, R, blades, phase, hand) {
  b.lathe('bronze', [[0.001, 0], [0.42, 0.05], [0.46, 0.5], [0.4, 0.95], [0.22, 1.25], [0.001, 1.35]], { seg: 14, at: [x + 0.55, y, z], rot: [0, 0, Math.PI / 2] });
  const blade = bladeGeometry(R, R * 0.62, 0.35);
  for (let i = 0; i < blades; i++) {
    const a = phase + (i / blades) * TAU;
    // blade plane: radial along local Y, chord along local X then twisted about the radius (pitch), then round the shaft
    _m.makeRotationX(a).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2 + hand * 0.62));
    _m.setPosition(x, y, z);
    b.geo('bronze', blade.clone(), { matrix: _m.clone() });
  }
  blade.dispose();
}

/** Screws (two wing, one centre), shafts, bossings, A-brackets and a shaped rudder: one or two draw calls. */
function buildGear(ship) {
  const b = new GeoBatch();
  const hullAt = (x, y) => Math.max(0.2, halfBeam(x, y));
  for (const side of [1, -1]) {
    const z = side * 5.8;
    const y = -5;
    // bossing faired into the plating, then the bare shaft out to the screw
    b.cyl('anti', 0.36, [-62, y, z * 0.92], [-74, y, z], { r1: 0.85, seg: 12, tint: 0x8d3a2a });
    b.cyl('bronze', 0.27, [-74, y, z], [-85.2, y, z], { seg: 10, tint: 0x5a5048 });
    // the A-bracket: two struts from the hull to a boss just forward of the screw
    b.cyl('bronze', 0.42, [-84.2, y, z], [-85.0, y, z], { seg: 12 });
    for (const dy of [2.2, -2.4]) {
      const hy = y + dy;
      const hz = side * (hullAt(-82.6, hy) - 0.1);
      b.cyl('anti', 0.13, [-84.6, y, z], [-82.6, hy, hz], { seg: 6, tint: 0x8d3a2a });
    }
    screw(b, -86.25, y, z, 2.45, 3, side > 0 ? 0.3 : 1.2, side);
  }
  // centre screw in the aperture between the sternpost and the rudder
  b.cyl('bronze', 0.3, [-88.2, -4.2, 0], [-89.0, -4.2, 0], { seg: 10 });
  screw(b, -89.75, -4.2, 0, 2.1, 4, 0.5, 1);
  // the rudder: a streamlined blade hung on the sternpost, its stock running up into the counter
  const s = new THREE.Shape();
  const top = 0.85;
  const lead = -90.35;
  const pts = [[lead, top], [-93.05, top - 0.1], [-93.25, -2], [-93.2, -6.6], [-92.6, -7.9], [-91.5, -8.15], [lead, -8.1]];
  s.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) s.lineTo(p[0], p[1]);
  const rud = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 2 });
  rud.translate(0, 0, -0.13);
  b.geo('anti', rud, { tint: 0x8d3a2a, uv: [0.5, 0.5] });
  b.cyl('bronze', 0.17, [-90.6, top - 0.2, 0], [-90.6, bottomY(-90.6) + 0.6, 0], { seg: 8, tint: 0x4a4440 });
  // heel bearing at the foot of the sternpost
  b.box('anti', -90.45, -8.4, -0.25, -88.2, -8.0, 0.25, { tint: 0x8d3a2a });
  const mats = ship.materials;
  const meshes = [];
  const g1 = b.geometry('anti');
  if (g1) meshes.push(new THREE.Mesh(g1, mats.paint));
  const g2 = b.geometry('bronze');
  if (g2) {
    // bronze: lighter, warm, a little shine (tints multiply the grime map)
    const col = g2.attributes.color;
    for (let i = 0; i < col.count; i++) {
      if (col.getX(i) > 0.99 && col.getY(i) > 0.99) col.setXYZ(i, 0.62, 0.43, 0.22);
    }
    meshes.push(new THREE.Mesh(g2, mats.metal));
  }
  meshes.forEach((m, i) => {
    m.name = i === 0 ? 'opensea:ship:gear' : 'opensea:ship:screws';
    ship.group.add(m);
  });
  return meshes;
}

// ------------------------------------------------------------------------------------------------ taking out the film stern

/**
 * Remove the film ship's own low-detail stern fittings where the close-up stern stands: every triangle (or
 * instance, or glow, or rigging segment) of hers that lies wholly aft of RAIL.from and above the poop deck, except
 * the steering-gear house, plus the painted stern name and the boxy rudder.
 */
function hideFilmStern(ship) {
  // (the steering-gear house went too, 29 Nov 2026: in Part 8 she stands on end and Ward drops from the rail straight
  // down the poop past where it stood; the close-up stern's planking covers its footprint)
  // (the house's walls go 0.4 m down into the deck: their feet must count as inside too, or a white wall stays behind)
  const region = (x, y) => x < RAIL.from + 0.05 && y > deckY(x) - 0.5;
  const rudder = (x, y, z) => x > -92.75 && x < -90.15 && y < 1.0 && y > -8.7 && Math.abs(z) < 0.3;
  let removed = 0;
  for (const o of ship.kit.meshes) {
    if (o.name === 'ship:hull') continue;
    if (o.name === 'ship:nameStern') {
      o.visible = false;
      removed++;
      continue;
    }
    const g = o.geometry;
    if (o.isInstancedMesh) {
      // keep the instances outside the region, packed at the front, and draw only those
      const m = new THREE.Matrix4();
      const col = new THREE.Color();
      let keep = 0;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        _v.setFromMatrixPosition(m);
        if (region(_v.x, _v.y, _v.z)) {
          removed++;
          continue;
        }
        if (keep !== i) {
          o.setMatrixAt(keep, m);
          if (o.instanceColor) {
            o.getColorAt(i, col);
            o.setColorAt(keep, col);
          }
        }
        keep++;
      }
      o.count = keep;
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
      continue;
    }
    if (g.attributes.iPos && g.attributes.iSize) {
      const p = g.attributes.iPos;
      const s = g.attributes.iSize;
      for (let i = 0; i < p.count; i++) {
        if (region(p.getX(i), p.getY(i), p.getZ(i))) {
          s.setXY(i, 0, 0);
          removed++;
        }
      }
      s.needsUpdate = true;
      continue;
    }
    const pos = g.attributes.position;
    if (!pos) continue;
    const inside = (i) => {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      return region(x, y, z) || (o.name === 'ship:paint' && rudder(x, y, z));
    };
    if (o.isLineSegments) {
      for (let i = 0; i + 1 < pos.count; i += 2) {
        if (inside(i) && inside(i + 1)) {
          pos.setXYZ(i + 1, pos.getX(i), pos.getY(i), pos.getZ(i));
          removed++;
        }
      }
      pos.needsUpdate = true;
      continue;
    }
    if (g.index) {
      // drop the triangles from the index altogether
      const idx = g.index;
      const kept = [];
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i);
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        if (inside(a) && inside(b) && inside(c)) removed++;
        else kept.push(a, b, c);
      }
      if (kept.length !== idx.count) g.setIndex(pos.count > 65535 ? new THREE.Uint32BufferAttribute(kept, 1) : new THREE.Uint16BufferAttribute(kept, 1));
    } else {
      for (let i = 0; i + 2 < pos.count; i += 3) {
        if (inside(i) && inside(i + 1) && inside(i + 2)) {
          for (const k of [1, 2]) pos.setXYZ(i + k, pos.getX(i), pos.getY(i), pos.getZ(i));
          removed++;
        }
      }
      pos.needsUpdate = true;
    }
  }
  return removed;
}

// ------------------------------------------------------------------------------------------------ waterline proxy

/** A coarse closed-ish shell of the ship (hull, open decks, superstructure, funnels, poop house), ship-local. */
function buildProxy() {
  const P = [];
  const I = [];
  const v = (x, y, z) => {
    P.push(x, y, z);
    return P.length / 3 - 1;
  };
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  const xs = [-97.95, -97.4, -96.6, -95.2, -93.4, -91.4, -89.2];
  for (let x = -86; x < 96; x += 5) xs.push(x);
  xs.push(96.4, 97.4, 97.95);
  const levels = [-9, -7, -5, -3, -1.5, 0, 1.5, 3, 5, 7, 9];
  const p = new THREE.Vector3();
  for (const side of [1, -1]) {
    const rows = [];
    for (const x of xs) {
      const t = topY(x);
      const lo = Math.min(bottomY(x), t);
      const ys = levels.filter((y) => y < t - 0.2).concat([t]);
      while (ys.length < levels.length + 1) ys.push(t);
      rows.push(ys.map((y) => {
        hullSurface(x, clamp(y, lo, t), side, p);
        return v(p.x, p.y, p.z);
      }));
    }
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < rows[i].length - 1; j++) quad(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
    }
  }
  // open decks, port edge to starboard edge
  let prev = null;
  for (const x of xs) {
    const y = deckLevel(x);
    const h = Math.max(0.05, halfBeam(x, y));
    const cur = [v(x, y, -h), v(x, y, h)];
    if (prev) quad(prev[0], cur[0], cur[1], prev[1]);
    prev = cur;
  }
  // superstructure: the two-deck house, then the upper house round the bridge
  const box = (x0, x1, y0, y1, hz, step = 7) => {
    const n = Math.max(1, Math.round((x1 - x0) / step));
    const ring = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      ring.push([v(x, y0, -hz), v(x, y1, -hz), v(x, y1, hz), v(x, y0, hz)]);
    }
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const c = ring[i + 1];
      quad(a[0], c[0], c[1], a[1]);
      quad(a[1], c[1], c[2], a[2]);
      quad(a[2], c[2], c[3], a[3]);
    }
    quad(ring[0][0], ring[0][1], ring[0][2], ring[0][3]);
    quad(ring[n][0], ring[n][1], ring[n][2], ring[n][3]);
  };
  box(LAYOUT.houseAft, LAYOUT.houseFwd, SHIP.deckY.weather, SHIP.deckY.boat + 0.2, LAYOUT.boatEdgeZ - 0.3);
  box(-40, LAYOUT.houseFwd, SHIP.deckY.boat, SHIP.deckY.bridgeTop, 7.2);
  // funnels
  for (const fx of LAYOUT.funnelX) {
    const n = 10;
    const lo = [];
    const hi = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      lo.push(v(funnelCx(fx, SHIP.deckY.boat) + Math.cos(a) * LAYOUT.funnelA, SHIP.deckY.boat, Math.sin(a) * LAYOUT.funnelB));
      hi.push(v(funnelCx(fx, SHIP.funnelTopY) + Math.cos(a) * LAYOUT.funnelA, SHIP.funnelTopY, Math.sin(a) * LAYOUT.funnelB));
    }
    for (let i = 0; i < n; i++) quad(lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]);
  }
  return { pos: new Float32Array(P), index: new Uint32Array(I) };
}

// ------------------------------------------------------------------------------------------------ flotsam

function buildFlotsam() {
  const b = new GeoBatch();
  const rec = new PartRecorder(b, 'f');
  const items = [];
  const add = (fn, size) => {
    rec.begin([0, 0, 0]);
    fn();
    rec.end();
    items.push({ size });
  };
  // a deck chair, folded flat
  add(() => {
    for (let i = 0; i < 7; i++) b.box('f', -0.75 + i * 0.22, 0, -0.27, -0.6 + i * 0.22, 0.03, 0.27, { tint: 0x8a6440 });
    for (const z of [-0.3, 0.3]) b.box('f', -0.8, 0.03, z - 0.025, 0.8, 0.08, z + 0.025, { tint: 0x6e4c30 });
  }, 0.8);
  // a crate
  add(() => b.box('f', -0.35, -0.3, -0.3, 0.35, 0.3, 0.3, { tint: 0x9a7a52, uv: 0.5 }), 0.4);
  // a lifebuoy
  add(() => b.geo('f', new THREE.TorusGeometry(0.33, 0.1, 6, 14), { rot: [Math.PI / 2, 0, 0], tint: 0xc8c2b4 }), 0.4);
  // a long plank
  add(() => b.box('f', -1.6, -0.04, -0.12, 1.6, 0.04, 0.12, { tint: 0x7a5a3a }), 1.6);
  // a barrel
  add(() => b.geo('f', new THREE.CylinderGeometry(0.3, 0.3, 0.85, 10), { rot: [0, 0, Math.PI / 2], tint: 0x6a5036 }), 0.45);
  // a cork lifejacket
  add(() => b.box('f', -0.3, -0.06, -0.24, 0.3, 0.06, 0.24, { tint: 0xd8cfb8 }), 0.35);
  // a deckhouse door torn off
  add(() => b.box('f', -0.95, -0.03, -0.4, 0.95, 0.03, 0.4, { tint: 0xe0dccf }), 1);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = rec.build(mat, 'opensea:flotsam');
  return { mesh, items, material: mat };
}

// ------------------------------------------------------------------------------------------------ the ship

export class SinkingShip {
  /**
   * @param {object} game
   * @param {{ sea: import('../seascape/Seascape.js').Seascape, foam: import('./FoamField.js').FoamField,
   *           spray: import('./Spray.js').Spray, seed?: number }} fx
   */
  constructor(game, fx) {
    this.sea = fx.sea;
    this.foam = fx.foam;
    this.spray = fx.spray;
    this.rng = new RNG(fx.seed ?? 31);
    this.exterior = new ShipExterior(game, { effects: false });
    this.exterior.setSpeed(0);
    this.group = this.exterior.group;
    this.group.name = 'opensea:ship';
    this.removed = hideFilmStern(this.exterior);
    this.gear = buildGear(this.exterior);

    // the jump point on the taffrail (the top of the teak cap) and the way out over it
    const rp = jumpRailPoint();
    this.railPoint = rp;
    this.stern = new THREE.Object3D();
    this.stern.name = 'opensea:stern';
    this.stern.position.set(rp.x, rp.y + RAIL.deckThick + RAIL.height, rp.z);
    this.stern.rotation.y = Math.atan2(rp.nx, rp.nz);
    this.group.add(this.stern);

    this._proxy = buildProxy();
    this._world = new Float32Array(this._proxy.pos.length);
    this._depth = new Float32Array(this._proxy.pos.length / 3);
    this._buildStreams();

    const f = buildFlotsam();
    this.flotsam = f.mesh;
    this.flotsamMaterial = f.material;
    this._flot = f.items.map((it, i) => ({
      ...it,
      dx: this.rng.range(-14, 14),
      dz: this.rng.range(-14, 14),
      at: 1.2 + i * 1.7 + this.rng.range(0, 1.2),
      yaw: this.rng.range(0, TAU),
      y: -3,
      vy: 0,
      up: false,
      seen: false,
    }));
    this._hideFlotsam();

    this.sink = 0;
    this.lights = 1;
    this.agitation = 0;
    this.gone = 0;
    this._lastSink = 0;
    // where she goes down: under her stern rail as it goes under (standing on end she sinks almost straight down, so
    // the boil wells up where the last of her was seen)
    this._pose(0.95);
    this.group.updateMatrixWorld(true);
    this.stern.getWorldPosition(_v);
    this.wreck = { x: _v.x, z: _v.z };
    this._pose(0);
    this.group.updateMatrixWorld(true);
    this.flotsam.position.set(this.wreck.x, 0, this.wreck.z);
  }

  /** Pose the ship for sink k (no side effects beyond the transform). */
  _pose(k) {
    const pitch = sinkKey('pitch', k) * DEG;
    const list = sinkKey('list', k) * DEG;
    const y = sinkKey('y', k);
    const back = sinkKey('back', k);
    const q = this.group.quaternion;
    q.setFromAxisAngle(Y_AXIS, Math.PI + HEADING);
    q.multiply(_qa.setFromAxisAngle(X_AXIS, -list));
    q.multiply(_qa.setFromAxisAngle(Z_AXIS, -pitch));
    _v.copy(this.stern.position).applyQuaternion(q);
    this.group.position.set(OPENSEA.jump.x - AFT_DIR.x * back - _v.x, y - _v.y, OPENSEA.jump.z - AFT_DIR.z * back - _v.z);
  }

  setSink(k) {
    if (!Number.isFinite(k)) return;
    this.sink = clamp(k, 0, 1);
    this._pose(this.sink);
    this.group.updateMatrixWorld(true);
  }

  setLights(k) {
    if (!Number.isFinite(k)) return;
    this.lights = clamp(k, 0, 1);
    this.exterior.setLights(this.lights);
  }

  // ---------------------------------------------------------------------------------------------- streams

  _buildStreams() {
    const pts = [];
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (const side of [1, -1]) {
      for (let x = -95; x < 93; x += 7) {
        const t = topY(x);
        hullSurface(x, t - 0.25, side, p, n);
        pts.push({ p: p.clone().addScaledVector(n, 0.06), n: n.clone(), rate: 1, wet: 1 });
      }
      // the counter and the quarters, where she lifts first
      for (const y of [4, 8, 11]) {
        hullSurface(-95.5, y, side, p, n);
        pts.push({ p: p.clone().addScaledVector(n, 0.06), n: n.clone(), rate: 1.2, wet: 1 });
      }
    }
    // her bottom plating, which faces the swimmers once she stands on end
    for (let x = -84; x < 40; x += 9) pts.push({ p: new THREE.Vector3(x, -9.1, 0), n: new THREE.Vector3(0, -1, 0), rate: 1, wet: 1 });
    // drips off the screws' blade tips and the rudder's heel
    for (const [x, y, z, r] of [[-86.25, -5, 5.8, 2.45], [-86.25, -5, -5.8, 2.45], [-89.75, -4.2, 0, 2.1]]) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 0.4;
        pts.push({ p: new THREE.Vector3(x, y + Math.cos(a) * r, z + Math.sin(a) * r), n: new THREE.Vector3(-0.3, -1, 0).normalize(), rate: 0.5, wet: 1, drip: true });
      }
    }
    pts.push({ p: new THREE.Vector3(-92, -8.1, 0), n: new THREE.Vector3(-0.3, -1, 0).normalize(), rate: 0.6, wet: 1, drip: true });
    this._streams = pts;
  }

  _updateStreams(dt) {
    const sea = this.sea;
    const m = this.group.matrixWorld;
    const nm = _q.setFromRotationMatrix(m);
    const spray = this.spray;
    let budget = 850 * dt; // particles this frame, at most
    const r = this.rng;
    for (const s of this._streams) {
      _v.copy(s.p).applyMatrix4(m);
      const h = sea.getHeightAt(_v.x, _v.z);
      const d = _v.y - h;
      if (d < 0) {
        s.wet = 1;
        s.acc = 0;
        continue;
      }
      s.wet = Math.max(0, s.wet - dt / (s.drip ? 60 : 22));
      if (d > 40 || budget <= 0) continue;
      const rate = s.rate * (s.drip ? 4 + 16 * s.wet : 24 + 20 * s.wet) * (1 + this.agitation);
      s.acc = (s.acc || 0) + rate * dt;
      _n.copy(s.n).applyQuaternion(nm);
      while (s.acc >= 1 && budget > 0) {
        s.acc -= 1;
        budget -= 1;
        const out = s.drip ? 0.05 : r.range(0.1, 0.45) * (0.5 + s.wet);
        const fall = Math.sqrt((2 * Math.max(0.2, d)) / 9.8);
        spray.drop(
          [_v.x + r.range(-0.12, 0.12), _v.y + r.range(-0.1, 0.05), _v.z + r.range(-0.12, 0.12)],
          [_n.x * out + r.range(-0.1, 0.1), _n.y * out - r.range(0, 0.6), _n.z * out + r.range(-0.1, 0.1)],
          s.drip ? 0.07 : r.range(0.1, 0.17),
          s.drip ? 0.55 : r.range(0.3, 0.5),
          Math.min(3.2, fall + 0.12),
        );
        if (!s.drip && s.wet > 0.35 && r.next() < 0.12) {
          const t = fall;
          spray.mist(_v.x + _n.x * out * t, h + 0.3, _v.z + _n.z * out * t, 1.4, 0.12, 1.8);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------------------------- waterline

  _updateWaterline(dt) {
    const sea = this.sea;
    const P = this._proxy.pos;
    const W = this._world;
    const D = this._depth;
    const e = this.group.matrixWorld.elements;
    let any = false;
    for (let i = 0, j = 0; i < P.length; i += 3, j++) {
      const x = P[i];
      const y = P[i + 1];
      const z = P[i + 2];
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      W[i] = wx;
      W[i + 1] = wy;
      W[i + 2] = wz;
      D[j] = wy - (Math.abs(wy) < 6 ? sea.getHeightAt(wx, wz) : 0);
      if (D[j] > 0) any = true;
    }
    if (!any) return;
    const I = this._proxy.index;
    const foam = this.foam;
    const ag = this.agitation;
    const seg = [];
    const cross = (a, b) => {
      const t = D[a] / (D[a] - D[b]);
      seg.push(W[a * 3] + (W[b * 3] - W[a * 3]) * t, W[a * 3 + 2] + (W[b * 3 + 2] - W[a * 3 + 2]) * t);
    };
    let n = 0;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i];
      const b = I[i + 1];
      const c = I[i + 2];
      const sa = D[a] > 0;
      const sb = D[b] > 0;
      const sc = D[c] > 0;
      if (sa === sb && sb === sc) continue;
      seg.length = 0;
      if (sa !== sb) cross(a, b);
      if (sb !== sc) cross(b, c);
      if (sc !== sa) cross(c, a);
      if (seg.length < 4) continue;
      const dx = seg[2] - seg[0];
      const dz = seg[3] - seg[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      n++;
      // an elongated band along the cut, wider and busier while she is moving
      foam.frame(
        (seg[0] + seg[2]) * 0.5,
        (seg[1] + seg[3]) * 0.5,
        len * 0.5 + 1.1 + ag * 1.5,
        1.5 + 2.6 * ag + 0.5 * Math.min(1, len / 4),
        Math.atan2(dz, dx),
        0.78,
        'band',
        (i % 97) * 0.37,
      );
      // churned white water and spray where the sea runs along her
      if (this.rng.next() < dt * (0.25 + 4 * ag) * Math.min(3, len)) {
        const t = this.rng.next();
        const px = seg[0] + dx * t;
        const pz = seg[1] + dz * t;
        const h = sea.getHeightAt(px, pz);
        if (ag > 0.15) this.spray.burst(px, h, pz, 0.25 + 0.6 * ag);
        else this.spray.bubble(px, h, pz, 0.5);
      }
    }
    this.waterlineSegments = n;
  }

  // ---------------------------------------------------------------------------------------------- the boil

  _hideFlotsam() {
    for (const p of this.flotsam.userData.parts) {
      p.bone.position.set(0, -50, 0);
      p.bone.scale.setScalar(1e-3);
    }
    for (const f of this._flot) {
      f.up = false;
      f.seen = false;
      f.y = -3;
      f.vy = 0;
    }
  }

  _updateBoil(dt, time) {
    if (this.sink < 0.985) {
      if (this.gone > 0) this._hideFlotsam();
      this.gone = 0;
      return;
    }
    this.gone += dt;
    const g = this.gone;
    const sea = this.sea;
    const wx = this.wreck.x;
    const wz = this.wreck.z;
    // strong for the first half minute, lingering for minutes
    const boil = Math.exp(-g / 40) * smoothstep(0, 1.5, g);
    this.boil = boil;
    if (boil > 0.01) {
      const pulse = 0.85 + 0.15 * Math.sin(time * 1.7);
      // DARK CHURNING WATER, WHITE ONLY IN ITS SEAMS (no dome, no sheet): the water heaves up a little over her (an
      // invisible dome lifts the decals laid on it), and torn streaks of foam are born and broken up along the seams
      // where the upwelling water meets the swell: on rings round the middle, never a white disc
      const r = this.rng;
      void pulse;
      this._seamAcc = (this._seamAcc || 0) + dt * (4 + 18 * boil);
      while (this._seamAcc >= 1) {
        this._seamAcc -= 1;
        const a = r.range(0, TAU);
        const d = r.range(2, 5 + 8 * (1 - boil * 0.5));
        this.foam.add({
          x: wx + Math.cos(a) * d,
          z: wz + Math.sin(a) * d,
          kind: 'band',
          length: r.range(1.2, 3.2),
          width: r.range(0.25, 0.6),
          angle: a + Math.PI / 2 + r.range(-0.4, 0.4), // along the ring: a seam
          grow: 1.5,
          life: r.range(1.8, 3.2),
          fadeIn: 0.15,
          alpha: 0.75 + 0.25 * boil,
        });
      }
      for (let i = 0; i < 40 * boil * dt * 60 && i < 1; i++) {
        const a = r.range(0, TAU);
        const d = Math.sqrt(r.next()) * 13;
        const px = wx + Math.cos(a) * d;
        const pz = wz + Math.sin(a) * d;
        const h = sea.getHeightAt(px, pz) + 0.8 * boil * Math.max(0, 1 - (d / 15) ** 2);
        this.spray.bubble(px, h, pz, r.range(0.2, 0.45));
      }
      if (r.next() < dt * 0.8 * boil) {
        const a = r.range(0, TAU);
        const d = r.range(0, 7);
        const px = wx + Math.cos(a) * d;
        const pz = wz + Math.sin(a) * d;
        this.spray.burst(px, sea.getHeightAt(px, pz) + 0.3 * boil, pz, 0.35 + 0.45 * boil);
      }
      if (r.next() < dt * 1.5 * boil) {
        this.foam.add({ x: wx + r.range(-6, 6), z: wz + r.range(-6, 6), kind: 'ring', length: 5, width: 5, ring: 0.2, ringTo: 0.95, grow: 2.0, life: 3, alpha: 0.55 });
      }
    }
    // flotsam pops up, one piece at a time, and floats
    const parts = this.flotsam.userData.parts;
    this._flot.forEach((f, i) => {
      const bone = parts[i].bone;
      if (g < f.at) return;
      const px = wx + f.dx;
      const pz = wz + f.dz;
      const s = sea.getSurfaceAt(px, pz, undefined, {});
      if (!f.up) {
        f.up = true;
        f.y = s.height - 1.6;
        f.vy = 3.6;
      }
      const under = s.height - f.y;
      const a = under > 0 ? 38 * under - 3.2 * f.vy : -9.8 - 0.4 * f.vy;
      f.vy += a * dt;
      f.y += f.vy * dt;
      if (!f.seen && f.y > s.height) {
        f.seen = true;
        this.spray.burst(px, s.height, pz, 0.45 + 0.25 * f.size);
        this.foam.add({ x: px, z: pz, kind: 'ring', length: 2 + f.size * 2, ring: 0.3, ringTo: 0.95, grow: 2.4, life: 3.5, alpha: 0.7 });
      }
      bone.scale.setScalar(1);
      bone.position.set(f.dx, f.y, f.dz);
      _n.set(-s.dx, 1, -s.dz).normalize();
      bone.quaternion.setFromUnitVectors(Y_AXIS, _n).multiply(_qa.setFromAxisAngle(Y_AXIS, f.yaw + g * 0.02));
    });
  }

  /**
   * Taken up again some time after she went: the boil `seconds` old, and everything that came up from her already
   * afloat (rather than all of it popping up out of the sea at once).
   */
  ageBoil(seconds) {
    if (!(seconds > 0)) return;
    this.gone = Math.max(this.gone, seconds);
    for (const f of this._flot) {
      if (f.at > this.gone) continue;
      f.up = true;
      f.seen = true;
      f.vy = 0;
      f.y = this.sea.getHeightAt(this.wreck.x + f.dx, this.wreck.z + f.dz) - 0.05;
    }
  }

  update(dt, time) {
    const dk = Math.abs(this.sink - this._lastSink) / Math.max(dt, 1e-3);
    this._lastSink = this.sink;
    // how hard the sea is being stirred: from how fast she is going down
    this.agitation += (clamp(dk * 6, 0, 1) - this.agitation) * (1 - Math.exp(-dt * 2));
    this.exterior.update(dt, time);
    if (this.sink < 0.999) {
      this._updateWaterline(dt);
      this._updateStreams(dt);
    } else this.waterlineSegments = 0;
    this._updateBoil(dt, time);
  }

  dispose() {
    for (const m of this.gear) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    disposeParts(this.flotsam);
    this.flotsamMaterial.dispose();
    this.exterior.dispose();
  }
}
