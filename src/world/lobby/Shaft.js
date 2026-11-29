// Shaft - the moving and breakable parts of the lift well that are not the car (see the contract in Lobby.js):
//   the service ladder's rungs (Ladder: the holds a climber takes on the way down the bow wall, the rotten and the
//   missing ones, the grips beside the gaps) and the fallen joist across the well.
//
//   new ShaftParts(mats, parent, fx)
//   holds: [{ id, x, y, z, ok, kind }]   sorted from the top down (see Lobby.js shaft.holds)
//   breakHold(id)        that hold gives way: a rung snaps in the middle (one half hangs from its stile, the other falls
//                        down the well), a bracket tears off and falls. Unknown or already broken ids are ignored.
//   broken: Set<id>
//   setWater(y)          where falling pieces disappear (the water in the well)
//   joist: { group, cross: {x, y, z}, ring(strength), shift(), shifted }   the fallen joist; ring(): it rings and
//                        shakes (a decaying wobble); shift(): it lurches a few centimetres along and down, once
//   update(dt), dispose()
//
// Rungs are two InstancedMeshes (sound steel; rotten, a rust texture that only shows in a light); a broken rung's
// instance is scaled to nothing and its halves are drawn by a small debris InstancedMesh per material.

import * as THREE from 'three';
import { clamp, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { SHAFT, LADDER, RAILS, JOIST } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
const X = new THREE.Vector3(1, 0, 0);

/** Rungs that are not there at all, and rungs rusted through (y, lobby-local). */
export const MISSING = [-2.1, -2.4, -4.2];
export const ROTTEN = [0.6, -0.3, -1.2, -2.7];
/** The bow rail's bracket beside the gap (it is a hold, so it is built here, not in the static batch). */
export const GAP_BRACKET_Y = (() => {
  let best = RAILS.bracketY0;
  for (let y = RAILS.bracketY0; y < SHAFT.top - 0.2; y += RAILS.bracketEvery) if (Math.abs(y + 2.2) < Math.abs(best + 2.2)) best = y;
  return best;
})();
const DEBRIS = 8;

export class ShaftParts {
  constructor(mats, parent, fx) {
    this.fx = fx;
    this._mats = mats;
    this._rng = new RNG(7303);
    this._geos = [];
    this.broken = new Set();
    this.water = SHAFT.water;
    this.group = new THREE.Group();
    this.group.name = 'Shaft';
    parent.add(this.group);
    this._buildLadder();
    this._buildJoist();
  }

  // ------------------------------------------------------------------------------------------ the ladder

  _buildLadder() {
    const mats = this._mats;
    const near = (y, list) => list.some((v) => Math.abs(v - y) < 0.01);
    const rungs = [];
    for (let y = LADDER.top; y >= LADDER.bottom - 1e-6; y -= LADDER.spacing) {
      const yy = Math.round(y * 1000) / 1000;
      if (near(yy, MISSING)) continue;
      rungs.push({ y: yy, ok: !near(yy, ROTTEN) });
    }
    const len = LADDER.half * 2 - 0.012;
    const geo = new THREE.CylinderGeometry(LADDER.r, LADDER.r, len, 8, 1, true);
    geo.rotateX(Math.PI / 2); // along z
    this._rungGeo = geo;
    this._geos.push(geo);
    const make = (mat, n, name) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      m.count = n;
      this.group.add(m);
      return m;
    };
    const good = rungs.filter((r) => r.ok);
    const bad = rungs.filter((r) => !r.ok);
    this.rungs = make(mats.rung, good.length, 'Shaft:rungs');
    this.rotten = make(mats.rust, bad.length, 'Shaft:rottenRungs');
    // the debris of broken rungs: halves, one set per material
    const half = new THREE.CylinderGeometry(LADDER.r, LADDER.r, len / 2, 6, 1, false);
    half.rotateX(Math.PI / 2);
    half.translate(0, 0, len / 4); // from its stile end (z = 0) out to the break
    this._geos.push(half);
    this.debrisGood = make(mats.rung, DEBRIS * 2, 'Shaft:rungDebris');
    this.debrisBad = make(mats.rust, DEBRIS * 2, 'Shaft:rottenDebris');
    for (const d of [this.debrisGood, this.debrisBad]) {
      for (let i = 0; i < DEBRIS * 2; i++) d.setMatrixAt(i, _zero);
      d.count = 0;
      d.frustumCulled = false;
    }
    this._debris = [];

    // the holds: rungs, then the grips beside the gaps
    const holds = [];
    const meta = new Map();
    let gi = 0;
    let bi = 0;
    for (const r of rungs) {
      const id = `rung${String(Math.round((LADDER.top - r.y) / LADDER.spacing)).padStart(2, '0')}`;
      const mesh = r.ok ? this.rungs : this.rotten;
      const index = r.ok ? gi++ : bi++;
      _m.makeTranslation(LADDER.x, r.y, LADDER.z);
      mesh.setMatrixAt(index, _m);
      holds.push({ id, x: LADDER.x, y: r.y, z: LADDER.z, ok: r.ok, kind: 'rung' });
      meta.set(id, { kind: 'rung', mesh, index, y: r.y, ok: r.ok });
    }
    this.rungs.instanceMatrix.needsUpdate = true;
    this.rotten.instanceMatrix.needsUpdate = true;
    this.rungs.computeBoundingSphere();
    this.rotten.computeBoundingSphere();

    // grips where rungs are missing: the bow rail's bracket, a clip on the pipe, a cable hook
    const grips = [
      { id: 'railBracket', x: RAILS.bow.flange + 0.08, y: GAP_BRACKET_Y + 0.03, z: RAILS.z, build: (b) => this._railBracket(b) },
      { id: 'pipeClip', x: SHAFT.x1 - 0.05, y: -2.27, z: SHAFT.z0 + 0.1, build: (b) => this._pipeClip(b, -2.27) },
      { id: 'cableHook', x: SHAFT.x1 - 0.06, y: -4.12, z: LADDER.z + 0.27, build: (b) => this._cableHook(b, -4.12) },
    ];
    this.brackets = {};
    for (const g of grips) {
      const b = new GeoBatch();
      g.build(b);
      const grp = new THREE.Group();
      grp.name = `Shaft:${g.id}`;
      // build in place, then move the origin to the grip so it can tumble about itself
      for (const m of b.build((k) => (k === 'rust' ? mats.rust : mats.set[k]), grp, `Shaft:${g.id}`)) {
        m.geometry.translate(-g.x, -g.y, -g.z);
        m.castShadow = true;
        this._geos.push(m.geometry);
      }
      grp.position.set(g.x, g.y, g.z);
      this.group.add(grp);
      this.brackets[g.id] = grp;
      holds.push({ id: g.id, x: g.x, y: g.y, z: g.z, ok: true, kind: 'bracket' });
      meta.set(g.id, { kind: 'bracket', group: grp });
    }
    holds.sort((a, b) => b.y - a.y);
    this.holds = holds;
    this._meta = meta;
  }

  _railBracket(b) {
    const R = RAILS.bow;
    const y = GAP_BRACKET_Y;
    b.box('metal', R.flange, y, RAILS.z - 0.1, R.wall, y + 0.06, RAILS.z + 0.1, { tint: 0x3a3a38 });
    b.box('metal', R.wall - 0.012, y - 0.06, RAILS.z - 0.12, R.wall, y + 0.12, RAILS.z + 0.12, { tint: 0x2e2e2c });
  }

  _pipeClip(b, y) {
    const x = SHAFT.x1 - 0.05;
    const z = SHAFT.z0 + 0.1;
    b.geo('metal', new THREE.TorusGeometry(0.031, 0.007, 4, 12), { at: [x, y, z], rot: [Math.PI / 2, 0, 0], tint: 0x6a6a62 });
    b.box('metal', x + 0.02, y - 0.015, z - 0.006, SHAFT.x1, y + 0.015, z + 0.006, { tint: 0x5a5a54 });
  }

  _cableHook(b, y) {
    const x = SHAFT.x1 - 0.06;
    const z = LADDER.z + 0.27;
    b.box('metal', SHAFT.x1 - 0.012, y - 0.04, z - 0.03, SHAFT.x1, y + 0.06, z + 0.03, { tint: 0x2e2e2c });
    b.cyl('metal', 0.008, [SHAFT.x1 - 0.01, y, z], [x, y, z], { tint: 0x5a5a54, seg: 5 });
    b.geo('metal', new THREE.TorusGeometry(0.03, 0.008, 4, 10, Math.PI * 1.3), { at: [x, y + 0.03, z], rot: [0, Math.PI / 2, -Math.PI / 2], tint: 0x5a5a54 });
  }

  setWater(y) {
    if (finite(y)) this.water = y;
  }

  breakHold(id) {
    const m = this._meta.get(id);
    if (!m || this.broken.has(id)) return;
    this.broken.add(id);
    const r = this._rng;
    const h = this.holds.find((o) => o.id === id);
    if (m.kind === 'rung') {
      m.mesh.setMatrixAt(m.index, _zero);
      m.mesh.instanceMatrix.needsUpdate = true;
      const dm = m.ok ? this.debrisGood : this.debrisBad;
      // one half hangs from its stile, swinging down; the other tears away and falls
      const side = r.sign();
      for (const s of [side, -side]) {
        const slot = dm.count < DEBRIS * 2 ? dm.count++ : r.int(0, DEBRIS * 2 - 1);
        const z = LADDER.z + s * (LADDER.half - 0.006);
        this._debris.push({
          mesh: dm,
          slot,
          hang: s === side,
          s,
          pos: new THREE.Vector3(LADDER.x, h.y, z),
          vel: new THREE.Vector3(r.range(-0.6, -0.2), r.range(0.2, 0.8), -s * r.range(0.1, 0.4)),
          ang: 0,
          angVel: s === side ? 0 : r.range(4, 9),
          roll: 0,
          alive: true,
        });
      }
    } else {
      const g = m.group;
      this._debris.push({
        group: g,
        pos: g.position.clone(),
        vel: new THREE.Vector3(r.range(-0.9, -0.4), r.range(0.3, 0.9), r.range(-0.3, 0.3)),
        ang: 0,
        angVel: r.range(5, 10),
        roll: 0,
        hang: false,
        alive: true,
      });
    }
    // flakes of rust and grit
    for (let i = 0; i < 18; i++) {
      this.fx.emit({
        position: [h.x + r.range(-0.03, 0.03), h.y, h.z + r.range(-0.15, 0.15)],
        velocity: [r.range(-0.5, 0.2), r.range(-0.2, 0.6), r.range(-0.3, 0.3)],
        life: r.range(0.6, 1.4),
        size: r.range(0.008, 0.02),
        color: 0x6a3a1c,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.3,
        gravity: -9.8,
        drag: 0.6,
        rotation: 0,
      });
    }
  }

  // ------------------------------------------------------------------------------------------ the joist

  _buildJoist() {
    const J = JOIST;
    const b = new GeoBatch();
    // local frame: +X along the joist toward its bow end, y = 0 at the underside where it lies over the crosshead
    const x0 = Math.max(J.sOut, -1.66);
    const x1 = Math.min(J.sBow, 0.72);
    const D = J.depth;
    const F = J.flange;
    const t = 0x3a3632;
    b.box('metal', x0, 0, -F / 2, x1, 0.018, F / 2, { tint: t });
    b.box('metal', x0, D - 0.018, -F / 2, x1, D, F / 2, { tint: t });
    b.box('metal', x0, 0.018, -0.007, x1, D - 0.018, 0.007, { tint: 0x46423c });
    // rust bleeding along the flanges
    b.box('rust', x0 + 0.3, -0.001, -F / 2 - 0.001, x0 + 0.9, 0.012, F / 2 + 0.001, {});
    // the bow end: torn, bent up; a twisted bracket still bolted to it
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x1 + 0.02, D * 0.6, 0.02), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.3, 0.7)), new THREE.Vector3(1, 1, 1));
    b.geo('metal', new THREE.BoxGeometry(0.2, 0.012, 0.16), { matrix: m, tint: 0x4a4640 });
    const m2 = new THREE.Matrix4().compose(new THREE.Vector3(x1 - 0.02, -0.06, -0.06), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, 0.9, 1.2)), new THREE.Vector3(1, 1, 1));
    b.geo('metal', new THREE.BoxGeometry(0.22, 0.01, 0.1), { matrix: m2, tint: 0x5a5650 });
    // a broken pipe dragged down with it, lashed under the outboard end, its end torn open
    b.cyl('metal', 0.03, [x0 + 0.05, -0.04, 0.05], [x0 + 0.85, -0.03, 0.06], { tint: 0x55524c, seg: 8 });
    b.cyl('metal', 0.03, [x0 + 0.85, -0.03, 0.06], [x0 + 1.05, -0.32, 0.1], { tint: 0x55524c, seg: 8 });
    b.cyl('metal', 0.034, [x0 + 1.05, -0.32, 0.1], [x0 + 1.08, -0.37, 0.1], { r1: 0.04, tint: 0x6a5a4a, seg: 8, open: true });
    this.joistGroup = new THREE.Group();
    this.joistGroup.name = 'Shaft:joist';
    for (const mesh of b.build((k) => (k === 'rust' ? this._mats.rust : this._mats.set[k]), this.joistGroup, 'Shaft:joist')) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this._geos.push(mesh.geometry);
    }
    this._joistBase = {
      pos: new THREE.Vector3(J.cross.x, J.under, J.cross.z),
      yaw: Math.atan2(-J.dir.z, J.dir.x),
      pitch: Math.atan(J.slope),
    };
    this.group.add(this.joistGroup);
    this._ring = 0;
    this._ringT = 0;
    this._shift = 0;
    const self = this;
    this.joist = {
      group: this.joistGroup,
      cross: { x: J.cross.x, y: J.under, z: J.cross.z },
      shifted: false,
      ring(strength = 1) {
        const s = finite(strength) ? clamp(strength, 0, 2) : 1;
        self._ring = Math.max(self._ring, s);
      },
      shift() {
        if (this.shifted) return;
        this.shifted = true;
        self._shiftTarget = 1;
      },
    };
    this._shiftTarget = 0;
    this._poseJoist();
  }

  _poseJoist() {
    const B = this._joistBase;
    const k = this._shift;
    const w = this._ring * Math.sin(this._ringT * 47) * 0.006;
    _p.copy(B.pos);
    // the lurch: 4 cm along toward the outboard wall and 2.5 cm down, a little roll
    _p.x -= JOIST.dir.x * 0.04 * k;
    _p.z -= JOIST.dir.z * 0.04 * k;
    _p.y += -0.025 * k + w * 0.5;
    this.joistGroup.position.copy(_p);
    this.joistGroup.rotation.set(0, 0, 0);
    _q.setFromAxisAngle(_s.set(0, 1, 0), B.yaw);
    _q2.setFromAxisAngle(_s.set(0, 0, 1), B.pitch + w);
    _q.multiply(_q2);
    _q2.setFromAxisAngle(X, 0.05 * k + w * 1.5);
    _q.multiply(_q2);
    this.joistGroup.quaternion.copy(_q);
  }

  // ------------------------------------------------------------------------------------------ frame

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    // the joist
    if (this._ring > 0 || this._shift !== this._shiftTarget) {
      this._ringT += h;
      this._ring = Math.max(0, this._ring - h * 0.9);
      this._shift = Math.min(this._shiftTarget, this._shift + h * 6);
      this._poseJoist();
    }
    // debris
    for (const d of this._debris) {
      if (!d.alive) continue;
      if (d.hang) {
        // swing down about the stile end: a damped pendulum toward hanging straight down
        const target = 1.57;
        d.angVel += (-(d.ang - target) * 30 - d.angVel * 2.2) * h;
        if (d.ang === 0) d.angVel += 6;
        d.ang += d.angVel * h;
      } else {
        d.vel.y -= 9.8 * h;
        d.pos.addScaledVector(d.vel, h);
        d.ang += d.angVel * h;
        d.roll += d.angVel * 0.6 * h;
        if (d.pos.y < this.water - 0.3 || d.pos.y < SHAFT.y0) d.alive = false;
      }
      if (d.group) {
        d.group.position.copy(d.pos);
        d.group.rotation.set(d.ang, d.roll, d.ang * 0.4);
        if (!d.alive) d.group.visible = false;
        continue;
      }
      if (!d.alive) {
        d.mesh.setMatrixAt(d.slot, _zero);
      } else {
        // a half runs from its stile end toward the middle (+z in its frame); s = -1 halves are turned round
        _q.setFromAxisAngle(_s.set(0, 1, 0), d.s > 0 ? Math.PI : 0);
        _q2.setFromEuler(_e.set(d.hang ? (d.s > 0 ? -d.ang : d.ang) : d.ang, d.hang ? 0 : d.roll, 0));
        _q.premultiply(_q2);
        _m.compose(d.pos, _q, _s.set(1, 1, 1));
        d.mesh.setMatrixAt(d.slot, _m);
      }
      d.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    for (const m of [this.rungs, this.rotten, this.debrisGood, this.debrisBad]) m.dispose();
    this.group.removeFromParent();
  }
}
