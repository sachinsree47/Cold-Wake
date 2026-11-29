// Lift - the passenger lift (Part 3, "The Lift Shaft"): the openwork brass car with its flat roof, roof hatch, sling
// and crosshead, the safety brake on the bow guide rail, the three landing gates (C, B, A deck) and the car's own gate,
// the interlock on B deck's gate, the counterweight, the hoist ropes over the sheave, the floor indicator's needle.
// The well itself is static (build/shaft.js); the ladder and the joist are Shaft.js; the water is ShaftWater.js.
// See the contract in Lobby.js (lobby.lift).
//
//   new Lift(mats, parent, { fx, sparks, joist, boxes: { gate } })
//   setY(y), y            the car's floor (lobby-local y), clamped to LIFT.minY .. LIFT.maxY (the jam); poses at once:
//                         the counterweight goes the other way (until the rope parts) and the ropes follow
//   cage                  Object3D, origin = the middle of the car's floor (parent the boy to it while inside)
//   roof                  Object3D, origin = the middle of the top of the roof
//   roofY                 lobby-local y of the roof's top now
//   crosshead: { y }      the crosshead's underside, metres over the roof's top
//   hatch: { setOpen(k), open, x, z, size, lid }   0 shut (flush) .. 1 thrown right back (lying flat on the roof);
//                         x, z relative to `roof`
//   brake: { anchor, hit() -> blowsLeft, released, shoe }   3 blows; sparks each time; the last knocks the shoe off
//                         the rail and it falls down the well
//   shudder(strength)     the car shakes (a decaying envelope)
//   jam()                 the crosshead strikes the joist: sparks, dust, the joist rings and lurches, a hard shudder
//   rope: { fray(k), frayed, part(), parted, strands }   fray: 0 sound .. 1 one strand of three left (wires spring out
//                         as it goes; the first rope lets go at 0.4, the second at 0.75); part(): the last goes, the
//                         ends whip, the counterweight falls to its buffer and its rope runs away over the sheave
//   setGate(k), gate      B deck's landing gate and the car's own gate, 0 shut .. 1 folded; 'liftGate' blocks < 0.85
//   lock: { anchor, hit() -> blowsLeft, broken }   the interlock on B deck's gate: 2 blows
//   counterweight, landingGate, cageGate, cGate, aGate, needle, body (the car's shaking body)
//   update(dt), dispose()

import * as THREE from 'three';
import { clamp, DEG, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { TINT } from '../cabin/build/room.js';
import { latlasRect, DIAL_PX } from './paint.js';
import { FoldingGate } from './FoldingGate.js';
import { LIFT, SHAFT, RAILS, CW, SHEAVE, DIAL, STBD, LOCK } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const LA = (n) => latlasRect(n);
const BRASS = 0xd8aa58;
const IRON = 0x2e2e30;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _s = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);

const ROPES = 3;
const ARC = 8;
const PER_ROPE = 3 + ARC; // lower car piece, upper car piece, the arc, the counterweight's drop
const WHISKERS = 18;
const ROPE_R = 0.0085;
const FRAY_UP = 0.62; // the fray point, metres over the hitch

/** The car in its own frame: origin at the middle of its floor, the gate side toward -Z (the lobby). */
function buildCar(b, rng) {
  const { w, d, h } = LIFT.cage;
  const hw = w / 2;
  const hd = d / 2;
  const post = 0.045;
  const frieze = 0.2;
  // ---- the floor: a steel frame, cross-bearers, boards
  for (const s of [-1, 1]) {
    b.box('metal', -hw, -0.13, s * hd - (s > 0 ? 0.05 : 0), hw, -0.04, s * hd + (s > 0 ? 0 : 0.05), { tint: 0x3a3a3c });
    b.box('metal', s * hw - (s > 0 ? 0.05 : 0), -0.13, -hd, s * hw + (s > 0 ? 0 : 0.05), -0.04, hd, { tint: 0x3a3a3c });
  }
  for (const x of [-0.35, 0.35]) b.box('metal', x - 0.025, -0.12, -hd, x + 0.025, -0.04, hd, { tint: 0x3a3a3c });
  const boards = 7;
  const bw = (d - 0.02) / boards;
  for (let i = 0; i < boards; i++) {
    const z0 = -hd + 0.01 + i * bw + 0.009;
    const z1 = z0 + bw - 0.018;
    b.box('varnish', -hw + 0.01, -0.04, z0, hw - 0.01, 0, z1, { uv: 0.5, tint: rng.range(0.75, 0.95) > 0.85 ? 0xb08a6a : 0xa07a5a });
  }
  b.box('metal', -hw, -0.005, -hd, hw, 0.004, -hd + 0.03, { tint: TINT.brass });
  // ---- corner posts, top ring, kick plates, the handrail
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('metal', sx * hw - post / 2, 0, sz * hd - post / 2, sx * hw + post / 2, h, sz * hd + post / 2, { tint: BRASS, skip: 'ny' });
  for (const s of [-1, 1]) {
    b.box('metal', -hw, h - 0.05, s * hd - 0.02, hw, h, s * hd + 0.02, { tint: BRASS });
    b.box('metal', s * hw - 0.02, h - 0.05, -hd, s * hw + 0.02, h, hd, { tint: BRASS });
    b.box('metal', -hw, h - frieze - 0.03, s * hd - 0.015, hw, h - frieze, s * hd + 0.015, { tint: BRASS });
    b.box('metal', s * hw - 0.015, h - frieze - 0.03, -hd, s * hw + 0.015, h - frieze, hd, { tint: BRASS });
  }
  b.box('metal', -hw, 0, hd - 0.012, hw, 0.15, hd, { tint: 0xb08840 });
  for (const s of [-1, 1]) b.box('metal', s * hw - (s > 0 ? 0.012 : 0), 0, -hd, s * hw + (s > 0 ? 0 : 0.012), 0.15, hd, { tint: 0xb08840 });
  b.cyl('metal', 0.016, [-hw + 0.08, 0.95, hd - 0.07], [hw - 0.08, 0.95, hd - 0.07], { tint: TINT.brass, seg: 8 });
  for (const x of [-hw + 0.12, hw - 0.12]) b.cyl('metal', 0.008, [x, 0.95, hd - 0.07], [x, 0.95, hd], { tint: TINT.brass, seg: 4 });
  // ---- the openwork: crossed straps on the two sides and the back, a mid rail, vertical bars
  const panel = (frame) => {
    const u0 = -frame.half + 0.03;
    const u1 = frame.half - 0.03;
    const v0 = 0.15;
    const v1 = h - frieze - 0.03;
    const s = 0.16;
    for (const dir of [1, -1]) {
      for (let c = u0 - (v1 - v0); c <= u1 + (v1 - v0); c += s) {
        let ua = c;
        let ub = c + (v1 - v0);
        if (dir < 0) {
          ua = c - (v1 - v0);
          ub = c;
        }
        const vAt = (u) => v0 + (dir > 0 ? u - c : c - u);
        const a = Math.max(ua, u0);
        const z = Math.min(ub, u1);
        if (z - a < 0.02) continue;
        const va = vAt(a);
        const vb = vAt(z);
        const len = Math.hypot(z - a, vb - va);
        const g = new THREE.BoxGeometry(len, 0.012, 0.007);
        const mid = frame.point((a + z) / 2, (va + vb) / 2, dir > 0 ? 0.006 : -0.006);
        const m = new THREE.Matrix4().compose(mid, frame.quat(Math.atan2(vb - va, z - a)), new THREE.Vector3(1, 1, 1));
        b.geo('metal', g, { matrix: m, tint: BRASS });
      }
    }
    for (let u = u0 + 0.31; u < u1 - 0.1; u += 0.31) b.cyl('metal', 0.008, frame.point(u, v0, 0).toArray(), frame.point(u, v1, 0).toArray(), { tint: BRASS, seg: 4 });
    b.cyl('metal', 0.012, frame.point(u0, 1.06, 0).toArray(), frame.point(u1, 1.06, 0).toArray(), { tint: BRASS, seg: 5 });
  };
  const Yv = new THREE.Vector3(0, 1, 0);
  const sideFrame = (x) => ({
    half: hd,
    point: (u, v, n) => new THREE.Vector3(x + n * Math.sign(x), v, u),
    quat: (ang) => new THREE.Quaternion().setFromAxisAngle(Yv, -Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), ang)),
  });
  panel({ half: hw, point: (u, v, n) => new THREE.Vector3(u, v, hd + n), quat: (ang) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), ang) });
  panel(sideFrame(-hw));
  panel(sideFrame(hw));
  // ---- the openwork frieze round the top (both faces show: the atlas material is double sided)
  const fy = h - frieze / 2 - 0.025;
  b.quad('latlas', '-z', 0, fy, -hd, w - post, frieze - 0.02, { rect: LA('frieze') });
  b.quad('latlas', '+z', 0, fy, hd, w - post, frieze - 0.02, { rect: LA('frieze') });
  b.quad('latlas', '-x', -hw, fy, 0, d - post, frieze - 0.02, { rect: LA('frieze') });
  b.quad('latlas', '+x', hw, fy, 0, d - post, frieze - 0.02, { rect: LA('frieze') });

  // ---- the roof: a cream ceiling under a flat steel deck, with the hatch's opening in the lobby-side half
  const Hh = LIFT.hatch;
  const hx0 = Hh.x - Hh.size / 2;
  const hx1 = Hh.x + Hh.size / 2;
  const hz0 = Hh.z - Hh.size / 2;
  const hz1 = Hh.z + Hh.size / 2;
  const rt = LIFT.roofT;
  const plate = (x0, z0, x1, z1) => {
    if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) return;
    b.box('paint', x0, h, z0, x1, h + 0.02, z1, { uv: 0.5, tint: 0xd8ccb0, skip: 'py' });
    b.box('steel', x0, h + 0.02, z0, x1, h + rt, z1, { uv: 0.6, tint: 0x6a6a64, skip: 'ny' });
  };
  plate(-hw, hz1, hw, hd);
  plate(-hw, -hd, hw, hz0);
  plate(-hw, hz0, hx0, hz1);
  plate(hx1, hz0, hw, hz1);
  // the hatch's coaming (flush), its inner edges
  b.box('metal', hx0, h, hz0, hx1, h + rt, hz0 + 0.006, { tint: 0x4a4a46 });
  b.box('metal', hx0, h, hz1 - 0.006, hx1, h + rt, hz1, { tint: 0x4a4a46 });
  b.box('metal', hx0, h, hz0, hx0 + 0.006, h + rt, hz1, { tint: 0x4a4a46 });
  b.box('metal', hx1 - 0.006, h, hz0, hx1, h + rt, hz1, { tint: 0x4a4a46 });
  // non-slip ribs across the deck (2 mm: nothing stands up where people stand)
  for (let x = -hw + 0.08; x < hw - 0.05; x += 0.12) {
    if (x > hx0 - 0.02 && x < hx1 + 0.02) b.box('steel', x - 0.01, h + rt, hz1 + 0.02, x + 0.01, h + rt + 0.003, hd - 0.03, { uv: 0.6, tint: 0x7a7a72 });
    else b.box('steel', x - 0.01, h + rt, -hd + 0.03, x + 0.01, h + rt + 0.003, hd - 0.03, { uv: 0.6, tint: 0x7a7a72 });
  }
  // the dead ceiling lamp inside
  b.geo('paint', new THREE.SphereGeometry(0.08, 10, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), { at: [0, h, 0.32], scale: [1, 0.6, 1], tint: 0xc8c0a8 });

  // ---- the sling: an upright either side, the crosshead over the roof, guide shoes on the rails, the rope hitch
  const sx = LIFT.slingX;
  const ct = LIFT.crossTop;
  const ch = LIFT.crossH;
  for (const s of [-1, 1]) {
    b.box('metal', s * sx - 0.03, -0.2, -0.03, s * sx + 0.03, ct, 0.03, { tint: IRON });
    // guide shoes top and bottom: a back plate and two cheeks either side of the rail's blade
    const tip = s * (LIFT.cage.w / 2 + 0.1);
    for (const y of [-0.2, ct - ch - 0.16]) {
      b.box('metal', Math.min(s * (sx + 0.03), tip - s * 0.004), y, -0.045, Math.max(s * (sx + 0.03), tip - s * 0.004), y + 0.15, 0.045, { tint: 0x3e3e40 });
      for (const zz of [-1, 1]) b.box('metal', Math.min(tip - s * 0.004, tip + s * 0.05), y + 0.01, zz > 0 ? 0.013 : -0.045, Math.max(tip - s * 0.004, tip + s * 0.05), y + 0.14, zz > 0 ? 0.045 : -0.013, { tint: 0x4a4a4c });
    }
  }
  // the crosshead: a deep channel from upright to upright
  b.box('metal', -sx - 0.03, ct - ch, -0.05, sx + 0.03, ct, 0.05, { tint: 0x34343a });
  b.box('metal', -sx - 0.03, ct - ch, -0.06, sx + 0.03, ct - ch + 0.012, 0.06, { tint: 0x3a3a40 });
  // the hitch plate on top, with a socket for each rope
  b.box('metal', -0.08, ct, -0.06, 0.08, ct + 0.02, 0.06, { tint: 0x4a4a4c });
  for (const off of SHEAVE.ropeOff) {
    const x = SHEAVE.n.x * off;
    const z = SHEAVE.n.z * off;
    b.cyl('metal', 0.018, [x, ct + 0.02, z], [x, ct + 0.1], { r1: 0.011, tint: 0x8a8a84, seg: 8 });
  }
  // the safety gear's linkage down the bow upright to the shoe (the shoe itself is its own object)
  b.box('metal', sx + 0.03, h + rt + 0.12, 0.016, sx + 0.045, h + rt + 0.5, 0.036, { tint: 0x5a1a14 });
  // a safety apron under the gate sill
  b.box('metal', -hw, -0.6, -hd - 0.004, hw, -0.13, -hd + 0.004, { tint: IRON });
}

/** The safety brake's shoe: two wedge jaws either side of the bow rail's blade and the bridge behind them. */
function buildBrakeShoe(b) {
  const B = LIFT.brake;
  const tip = LIFT.cage.w / 2 + 0.1; // the blade's tip, car-local x
  const y0 = 0;
  const y1 = B.y1 - B.y0;
  b.box('metal', LIFT.slingX + 0.03, y0, -0.075, tip - 0.003, y1, 0.075, { tint: 0x3a2a24 });
  for (const s of [-1, 1]) {
    b.box('metal', tip - 0.003, y0, s > 0 ? 0.011 : -0.075, tip + 0.12, y1, s > 0 ? 0.075 : -0.011, { tint: 0x6a1c14 });
    b.box('metal', tip + 0.02, y0 + 0.03, s > 0 ? 0.075 : -0.083, tip + 0.1, y1 - 0.03, s > 0 ? 0.083 : -0.075, { tint: 0x8a8a84 });
  }
  // the wedge's bolt heads
  for (const yy of [0.05, y1 - 0.05]) b.cyl('metal', 0.012, [tip + 0.06, yy, -0.09], [tip + 0.06, yy, 0.09], { tint: 0x9a9a90, seg: 6 });
}

/** The interlock: an iron box on the bow jamb, its cover, the roller arm reaching for the gate's leading edge. */
function buildLock(b, cover) {
  const w = 0.1;
  const h = 0.22;
  const d = 0.075;
  b.box('metal', -w / 2, -h / 2, -d / 2, w / 2, h / 2, d / 2, { tint: 0x2a2a2c });
  b.box('metal', -w / 2 - 0.015, -0.03, -0.012, -w / 2, 0.03, 0.012, { tint: 0x4a4a4a });
  b.cyl('metal', 0.012, [-w / 2 - 0.02, 0, -0.012], [-w / 2 - 0.02, 0, 0.012], { tint: 0x8a8a84, seg: 8 });
  b.cyl('metal', 0.01, [0, h / 2, 0.01], [0, h / 2 + 0.35, 0.02], { tint: 0x4a4a46, seg: 6 }); // its conduit
  cover.box('metal', -w / 2 - 0.004, -h / 2 - 0.004, -d / 2 - 0.006, w / 2 + 0.004, h / 2 + 0.004, -d / 2, { tint: 0x3a3a3c });
  cover.quad('latlas', '-z', 0, 0.05, -d / 2 - 0.0065, 0.06, 0.03, { rect: LA('brass') });
  for (const [x, y] of [[-0.04, -0.09], [0.04, -0.09], [-0.04, 0.09], [0.04, 0.09]]) cover.geo('metal', new THREE.SphereGeometry(0.006, 5, 3), { at: [x, y, -d / 2 - 0.006], tint: 0x8a8a84 }); // prettier-ignore
}

/** The counterweight: a frame of stacked iron weights, origin at its bottom centre. */
function buildCounterweight(b) {
  const t = CW.t;
  const w = CW.w;
  const h = CW.h;
  for (const s of [-1, 1]) b.box('metal', -t / 2, 0, s * w / 2 - (s > 0 ? 0.045 : 0), t / 2, h, s * w / 2 + (s > 0 ? 0 : 0.045), { tint: IRON });
  for (let y = 0.07; y < h - 0.12; y += 0.095) b.box('metal', -t / 2 + 0.008, y, -w / 2 + 0.045, t / 2 - 0.008, y + 0.088, w / 2 - 0.045, { tint: 0x4a4644, sx: 2 });
  b.box('metal', -t / 2 - 0.01, h - 0.08, -w / 2, t / 2 + 0.01, h, w / 2, { tint: IRON });
  b.box('metal', -t / 2 - 0.01, 0, -w / 2, t / 2 + 0.01, 0.06, w / 2, { tint: IRON });
  // guide shoes on the rails at its ends
  for (const s of [-1, 1]) for (const y of [0.02, h - 0.17]) b.box('metal', -t / 2, y, s * (w / 2) - (s > 0 ? 0 : 0.045), -t / 2 + 0.09, y + 0.15, s * (w / 2) + (s > 0 ? 0.045 : 0), { tint: 0x3e3e40 }); // prettier-ignore
  // the hitch
  b.box('metal', -0.06, h, -0.08, 0.06, h + 0.03, 0.08, { tint: 0x4a4a4c });
  // white paint on the weights' edges: the mark a lift man reads
  b.box('paint', -t / 2 - 0.002, h * 0.5 - 0.02, -w / 2 + 0.05, t / 2 + 0.002, h * 0.5 + 0.02, w / 2 - 0.05, { tint: 0xc8c4b8 });
}

export class Lift {
  constructor(mats, parent, opts) {
    this._boxes = opts.boxes;
    this.fx = opts.fx;
    this.sparks = opts.sparks;
    this._joist = opts.joist;
    this._mats = mats;
    this._rng = new RNG(5301);
    this._geos = [];
    this._gates = [];
    this.y = LIFT.stuckY;
    this.gate = 0;
    this._shudder = 0;
    this._t = 0;
    this.group = new THREE.Group();
    this.group.name = 'Lift';
    parent.add(this.group);
    const setMat = (k) => (k === 'rust' ? mats.rust : mats.set[k]);
    const keep = (meshes, shadow = true) => {
      for (const m of meshes) {
        this._geos.push(m.geometry);
        m.castShadow = shadow;
        m.receiveShadow = true;
      }
      return meshes;
    };

    // ---- the car
    this.cage = new THREE.Group();
    this.cage.name = 'Lift:cage';
    this.body = new THREE.Group();
    this.body.name = 'Lift:cageBody';
    this.cage.add(this.body);
    const cb = new GeoBatch();
    buildCar(cb, new RNG(5302));
    keep(cb.build(setMat, this.body, 'liftCar'));
    this.cageGate = new FoldingGate(mats.set.metal, { width: 1.2, height: LIFT.cage.h - 0.26, y0: 0.02, bars: 9, tiers: 6, handleZ: 0.03, name: 'Lift:cageGate' });
    this.cageGate.mesh.position.set(-0.6, 0, -LIFT.cage.d / 2 - 0.012);
    this.body.add(this.cageGate.mesh);
    this._gates.push(this.cageGate);
    this.group.add(this.cage);
    this.roof = new THREE.Object3D();
    this.roof.name = 'Lift:roof';
    this.roof.position.set(0, LIFT.roofTop, 0);
    this.body.add(this.roof);
    this.crosshead = { y: LIFT.crossTop - LIFT.crossH - LIFT.roofTop };

    // ---- the hatch: its lid hinged on the opening's aft edge
    {
      const H = LIFT.hatch;
      const s = H.size - 0.012;
      const lb = new GeoBatch();
      lb.box('steel', 0.006, -LIFT.roofT + 0.02, -s / 2, s + 0.006, 0, s / 2, { uv: 0.6, tint: 0x5e5e58 });
      lb.box('paint', 0.006, -LIFT.roofT, -s / 2, s + 0.006, -LIFT.roofT + 0.02, s / 2, { uv: 0.5, tint: 0xd8ccb0 });
      lb.box('metal', s * 0.6, 0, -0.07, s * 0.6 + 0.03, 0.012, 0.07, { tint: 0x8a8a84 }); // the grab handle (flush-ish)
      for (const z of [-s / 2 + 0.08, s / 2 - 0.08]) lb.cyl('metal', 0.01, [0, -0.008, z - 0.04], [0, -0.008, z + 0.04], { tint: 0x5a5a54, seg: 6 });
      const pivot = new THREE.Group();
      pivot.name = 'Lift:hatch';
      pivot.position.set(H.x - H.size / 2, LIFT.roofTop, H.z);
      keep(lb.build(setMat, pivot, 'liftHatch'));
      this.body.add(pivot);
      const self = this;
      this.hatch = {
        lid: pivot,
        open: 0,
        x: H.x,
        z: H.z,
        size: H.size,
        setOpen(k) {
          if (!finite(k)) return;
          this.open = clamp(k);
          pivot.rotation.z = this.open * Math.PI * 0.985;
          self._hatchDirty = true;
        },
      };
    }

    // ---- the safety brake's shoe on the bow rail at the roof's bow edge
    {
      const sb = new GeoBatch();
      buildBrakeShoe(sb);
      const shoe = new THREE.Group();
      shoe.name = 'Lift:brakeShoe';
      shoe.position.set(0, LIFT.roofTop + LIFT.brake.y0, 0);
      keep(sb.build(setMat, shoe, 'liftBrake'));
      this.body.add(shoe);
      const anchor = new THREE.Object3D();
      anchor.name = 'Lift:brakeAnchor';
      anchor.position.set(LIFT.cage.w / 2 + 0.16, LIFT.roofTop + (LIFT.brake.y0 + LIFT.brake.y1) / 2, 0);
      this.body.add(anchor);
      const self = this;
      this.brake = {
        anchor,
        shoe,
        blows: 3,
        released: false,
        hit() {
          if (this.released) return 0;
          this.blows = Math.max(0, this.blows - 1);
          self._strike(anchor, 1);
          self._shudder = Math.max(self._shudder, 0.25);
          if (this.blows === 0) {
            this.released = true;
            self._dropShoe();
          } else {
            shoe.rotation.y = (3 - this.blows) * 0.06;
            shoe.position.y = LIFT.roofTop + LIFT.brake.y0 - (3 - this.blows) * 0.012;
          }
          return this.blows;
        },
      };
    }

    // ---- the landing gates: B deck's (the lobby's own), C deck's and A deck's
    const LD = SHAFT.landings;
    const gate = (o, name) => {
      const g = new FoldingGate(mats.set.metal, { width: o.x1 - o.x0 - 0.03, height: o.y1 - o.y0 - 0.07, y0: o.y0 + 0.02, bars: 9, tiers: 6, name });
      g.mesh.position.set(o.x0, 0, LIFT.landingGateZ);
      this.group.add(g.mesh);
      this._gates.push(g);
      return g;
    };
    this.landingGate = gate(LD.B, 'Lift:landingGate');
    this.cGate = gate(LD.C, 'Lift:cGate');
    this.aGate = gate(LD.A, 'Lift:aGate');

    // ---- the interlock on B deck's gate (its bow jamb, lobby face)
    {
      const lb = new GeoBatch();
      const cb2 = new GeoBatch();
      buildLock(lb, cb2);
      const box = new THREE.Group();
      box.name = 'Lift:interlock';
      box.position.set(LOCK.x, LOCK.y, LOCK.z);
      keep(lb.build(setMat, box, 'liftLock'));
      const cover = new THREE.Group();
      cover.name = 'Lift:interlockCover';
      keep(cb2.build(setMat, cover, 'liftLockCover'));
      box.add(cover);
      this.group.add(box);
      const anchor = new THREE.Object3D();
      anchor.name = 'Lift:lockAnchor';
      anchor.position.set(LOCK.x, LOCK.y, LOCK.z - 0.05);
      this.group.add(anchor);
      const self = this;
      this._lockBox = box;
      this._lockCover = cover;
      this.lock = {
        anchor,
        blows: 2,
        broken: false,
        hit() {
          if (this.broken) return 0;
          this.blows = Math.max(0, this.blows - 1);
          self._strike(anchor, 0.8);
          if (this.blows === 1) {
            box.rotation.set(0.05, 0, -0.12);
            cover.rotation.set(-0.12, 0.08, 0);
            cover.position.set(0, 0.006, -0.008);
          } else {
            this.broken = true;
            box.rotation.set(0.12, 0.1, -0.42);
            box.position.set(LOCK.x + 0.012, LOCK.y - 0.03, LOCK.z);
            // the cover flies off and drops to the floor
            const r = self._rng;
            self._coverFall = { pos: new THREE.Vector3(LOCK.x, LOCK.y, LOCK.z - 0.05), vel: new THREE.Vector3(r.range(-0.6, -0.2), r.range(0.6, 1.2), -r.range(0.6, 1.2)), spin: r.range(8, 14), ang: 0 };
            box.remove(cover);
            self.group.add(cover);
          }
          return this.blows;
        },
      };
    }

    // ---- the counterweight
    this.counterweight = new THREE.Group();
    this.counterweight.name = 'Lift:counterweight';
    const wb = new GeoBatch();
    buildCounterweight(wb);
    keep(wb.build(setMat, this.counterweight, 'liftWeight'));
    this.group.add(this.counterweight);
    this._cwY = CW.bottomFor(this.y);
    this._cwVel = 0;

    // ---- the hoist ropes and the frayed wires: one InstancedMesh of unit cylinders
    {
      const g = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
      g.translate(0, 0.5, 0);
      this._ropeGeo = g;
      this.ropes = new THREE.InstancedMesh(g, mats.rope, ROPES * PER_ROPE + WHISKERS);
      this.ropes.name = 'Lift:ropes';
      this.ropes.castShadow = true;
      this.ropes.frustumCulled = false;
      this.group.add(this.ropes);
      this._whisk = [];
      const r = this._rng;
      for (let i = 0; i < WHISKERS; i++) this._whisk.push({ rope: i % ROPES, a: r.range(0, Math.PI * 2), up: r.range(-0.6, 0.9), len: r.range(0.05, 0.16), at: r.range(0.05, 0.95) });
      this._whip = [0, 0, 0]; // per rope: time since it let go (-1 = sound)
      for (let i = 0; i < ROPES; i++) this._whip[i] = -1;
      const self = this;
      this.rope = {
        frayed: 0,
        parted: false,
        strands: ROPES,
        fray(k) {
          if (!finite(k) || this.parted) return;
          this.frayed = clamp(k);
          const go = (i) => {
            if (self._whip[i] < 0) {
              self._whip[i] = 0;
              self._ropeBurst(i);
            }
          };
          if (this.frayed >= 0.4) go(0);
          if (this.frayed >= 0.75) go(1);
          this.strands = ROPES - (this.frayed >= 0.4 ? 1 : 0) - (this.frayed >= 0.75 ? 1 : 0);
          self._ropesDirty = true;
        },
        part() {
          if (this.parted) return;
          this.frayed = 1;
          for (let i = 0; i < ROPES; i++) {
            if (self._whip[i] < 0) {
              self._whip[i] = 0;
              self._ropeBurst(i);
            }
          }
          this.parted = true;
          this.strands = 0;
          self._partY = self.y;
          self._cwFall = self._cwY;
          self._shudder = Math.max(self._shudder, 0.6);
          self._ropesDirty = true;
        },
      };
    }

    // ---- the indicator needle, pivoted at the dial's hub
    const nb = new GeoBatch();
    nb.box('metal', -0.004, -0.015, -0.004, 0.004, 0.115, 0.002, { tint: 0x141210 });
    nb.geo('metal', new THREE.CylinderGeometry(0.014, 0.014, 0.008, 10), { rot: [Math.PI / 2, 0, 0], tint: TINT.brass });
    this.needle = new THREE.Group();
    this.needle.name = 'Lift:needle';
    const qw = 0.36;
    const qh = 0.21;
    this.needle.position.set(DIAL.x - ((DIAL_PX.cx - 96) / 192) * qw, DIAL.y + qh / 2 - (DIAL_PX.cy / 112) * qh, STBD - 0.036);
    keep(nb.build(setMat, this.needle, 'liftNeedle'), false);
    this.group.add(this.needle);

    this.setY(LIFT.stuckY);
    this.setGate(0);
  }

  get cageFloorY() {
    return this.cage.position.y;
  }

  get roofY() {
    return this.cage.position.y + LIFT.roofTop;
  }

  setY(y) {
    if (!finite(y)) return;
    this.y = clamp(y, LIFT.minY, LIFT.maxY);
    if (!this.rope.parted) this._cwY = CW.bottomFor(this.y);
    this._ropesDirty = true;
    this._apply();
  }

  setGate(k) {
    if (!finite(k)) return;
    this.gate = clamp(k);
    this.landingGate.set(this.gate);
    this.cageGate.set(this.gate);
    this._boxes.gate.enabled = this.gate < 0.85;
  }

  shudder(strength = 1) {
    const s = finite(strength) ? clamp(strength, 0, 2) : 1;
    this._shudder = Math.max(this._shudder, 0.6 * s);
    this._dust(6 + Math.round(10 * s), s);
  }

  jam() {
    const J = this._joist;
    this._shudder = Math.max(this._shudder, 1.2);
    J.ring(1.4);
    J.shift();
    // where the crosshead meets the joist
    const r = this._rng;
    const x = J.cross.x;
    const y = this.y + LIFT.crossTop;
    const z = J.cross.z;
    for (let i = 0; i < 70; i++) {
      this.sparks.emit({
        position: [x + r.range(-0.12, 0.12), y + r.range(-0.02, 0.03), z + r.range(-0.05, 0.05)],
        velocity: [r.range(-2.5, 2.5), r.range(-1.5, 2.5), r.range(-2.5, 2.5)],
        life: r.range(0.25, 0.8),
        size: [r.range(0.02, 0.04), 0.004],
        color: 0xffd890,
        colorEnd: 0xff5a18,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.4,
        gravity: -9.8,
        drag: 0.4,
        rotation: 0,
      });
    }
    // dust and rust shaken off the joist and the walls
    for (let i = 0; i < 40; i++) {
      this.fx.emit({
        position: [x + r.range(-1.0, 1.0), y + r.range(-0.1, 0.5), z + r.range(-0.7, 0.7)],
        velocity: [r.range(-0.3, 0.3), r.range(-0.6, 0.1), r.range(-0.3, 0.3)],
        life: r.range(1.4, 2.8),
        size: [0.08, r.range(0.25, 0.45)],
        color: 0x3a3630,
        alpha: 0.1,
        fadeIn: 0.1,
        fadeOut: 0.7,
        gravity: -0.3,
        drag: 1.2,
        rotation: r.range(0, 6.28),
      });
    }
  }

  /** Sparks where the axe lands on `anchor` (lobby-local, via the anchor's frame). */
  _strike(anchor, k) {
    const r = this._rng;
    anchor.updateWorldMatrix(true, false);
    _a.setFromMatrixPosition(anchor.matrixWorld);
    this.group.parent.updateWorldMatrix(true, false);
    _m.copy(this.group.parent.matrixWorld).invert();
    _a.applyMatrix4(_m);
    for (let i = 0; i < Math.round(26 * k); i++) {
      this.sparks.emit({
        position: [_a.x, _a.y, _a.z],
        velocity: [r.range(-2.2, 2.2), r.range(-0.5, 2.6), r.range(-2.2, 2.2)],
        life: r.range(0.2, 0.55),
        size: [r.range(0.015, 0.03), 0.003],
        color: 0xffe0a0,
        colorEnd: 0xff6020,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.4,
        gravity: -9.8,
        drag: 0.5,
        rotation: 0,
      });
    }
  }

  _dropShoe() {
    const shoe = this.brake.shoe;
    // re-home it in the lift's frame where it is now, then let it fall
    this.cage.updateMatrix();
    this.body.updateMatrix();
    shoe.updateMatrix();
    _m.multiplyMatrices(this.cage.matrix, this.body.matrix).multiply(shoe.matrix);
    this.body.remove(shoe);
    this.group.add(shoe);
    _m.decompose(shoe.position, shoe.quaternion, _s);
    const r = this._rng;
    this._shoeFall = { vel: new THREE.Vector3(r.range(0.1, 0.5), r.range(0.4, 1.0), r.range(-0.3, 0.3)), spin: new THREE.Vector3(r.range(-6, 6), r.range(-4, 4), r.range(-8, 8)) };
  }

  _ropeBurst(i) {
    const r = this._rng;
    const p = this._frayPoint(i, _b);
    for (let k = 0; k < 30; k++) {
      this.sparks.emit({
        position: [p.x, p.y, p.z],
        velocity: [r.range(-1.8, 1.8), r.range(-0.6, 2.2), r.range(-1.8, 1.8)],
        life: r.range(0.15, 0.4),
        size: [0.02, 0.003],
        color: 0xffe8b0,
        colorEnd: 0xff7030,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.4,
        gravity: -9.8,
        drag: 0.6,
        rotation: 0,
      });
    }
    this._shudder = Math.max(this._shudder, 0.35);
  }

  _dust(n, s) {
    const r = this._rng;
    const top = this.cage.position.y + LIFT.roofTop + 0.1;
    for (let i = 0; i < n; i++) {
      this.fx.emit({
        position: [LIFT.x + r.range(-0.6, 0.6), top + r.range(-0.1, 0.4), LIFT.cageZ + r.range(-0.55, 0.55)],
        velocity: [r.range(-0.15, 0.15), r.range(0, 0.25) * s, r.range(-0.15, 0.15)],
        life: r.range(1.2, 2.4),
        size: [0.06, 0.3 + 0.1 * s],
        color: 0x8a8274,
        alpha: 0.09,
        fadeIn: 0.1,
        fadeOut: 0.7,
        gravity: -0.1,
        drag: 1.4,
        rotation: r.range(0, 6.28),
      });
    }
  }

  /** The fray point of rope i (lobby-local), into out. */
  _frayPoint(i, out) {
    const off = SHEAVE.ropeOff[i];
    return out.set(this.cage.position.x + SHEAVE.n.x * off, this.cage.position.y + LIFT.crossTop + 0.1 + FRAY_UP, this.cage.position.z + SHEAVE.n.z * off);
  }

  _seg(i, ax, ay, az, bx, by, bz, r = ROPE_R) {
    _a.set(ax, ay, az);
    _b.set(bx, by, bz);
    _d.subVectors(_b, _a);
    const len = _d.length();
    if (len < 1e-4) {
      this.ropes.setMatrixAt(i, _zero);
      return;
    }
    _q.setFromUnitVectors(_Y, _d.divideScalar(len));
    _m.compose(_a, _q, _s.set(r, len, r));
    this.ropes.setMatrixAt(i, _m);
  }

  _poseRopes() {
    const S = SHEAVE;
    const cx = this.cage.position.x;
    const cz = this.cage.position.z;
    const hitch = this.cage.position.y + LIFT.crossTop + 0.1;
    const cwTop = this._cwY + CW.h + 0.03;
    const t = this._t;
    for (let k = 0; k < ROPES; k++) {
      const off = S.ropeOff[k];
      const ox = S.n.x * off;
      const oz = S.n.z * off;
      const base = k * PER_ROPE;
      const carX = cx + ox;
      const carZ = cz + oz;
      const fy = hitch + FRAY_UP;
      const whip = this._whip[k];
      const tx = S.car.x + ox;
      const ty = S.y;
      const tz = S.car.z + oz;
      if (whip < 0) {
        this._seg(base, carX, hitch, carZ, carX, fy, carZ);
        this._seg(base + 1, carX, fy, carZ, tx, ty, tz);
      } else {
        // let go: the lower end curls back on the crosshead and whips; the upper end springs up and sways
        const e = Math.exp(-whip * 1.5);
        const sw = Math.sin(whip * 13 + k * 2) * 0.12 * e;
        this._seg(base, carX, hitch, carZ, carX + 0.18 + sw, hitch + 0.32 + 0.1 * e, carZ + 0.12 * (k - 1) + sw * 0.6);
        let lowEnd = fy + 0.4;
        if (this.rope.parted) lowEnd += Math.max(0, (this._cwFall ?? this._cwY) - this._cwY); // the counterweight takes it over the sheave
        if (lowEnd >= S.y - 0.05) this.ropes.setMatrixAt(base + 1, _zero);
        else this._seg(base + 1, tx + Math.sin(whip * 9 + k) * 0.15 * e, lowEnd, tz + Math.cos(whip * 7 + k) * 0.1 * e, tx, ty, tz);
      }
      // the arc over the sheave
      let px = tx;
      let py = ty;
      let pz = tz;
      for (let j = 1; j <= ARC; j++) {
        const th = Math.PI * (1 - j / ARC);
        const nx = S.cx + ox + S.d.x * S.r * Math.cos(th);
        const ny = S.y + S.r * Math.sin(th) + 0.01;
        const nz = S.cz + oz + S.d.z * S.r * Math.cos(th);
        this._seg(base + 1 + j, px, py, pz, nx, ny, nz);
        px = nx;
        py = ny;
        pz = nz;
      }
      // down to the counterweight
      this._seg(base + 2 + ARC, S.cw.x + ox, S.y, S.cw.z + oz, CW.x + ox * 0.6, cwTop, CW.z + oz * 0.6);
    }
    // wires springing out of the fray point of the ropes still holding
    const n = Math.round(this.rope.frayed * WHISKERS * (this.rope.parted ? 0 : 1));
    for (let i = 0; i < WHISKERS; i++) {
      const w = this._whisk[i];
      const idx = ROPES * PER_ROPE + i;
      if (i >= n || this._whip[w.rope] >= 0) {
        this.ropes.setMatrixAt(idx, _zero);
        continue;
      }
      const p = this._frayPoint(w.rope, _b);
      const y0 = p.y - 0.06 + w.at * 0.12;
      const quiver = Math.sin(t * 31 + i) * 0.01;
      this._seg(idx, p.x, y0, p.z, p.x + Math.cos(w.a) * w.len, y0 + w.up * w.len + quiver, p.z + Math.sin(w.a) * w.len, 0.0016);
    }
    this.ropes.instanceMatrix.needsUpdate = true;
  }

  _apply() {
    const env = Math.min(1, this._shudder / 0.35) * 0.012;
    const t = this._t;
    const jx = env * Math.sin(t * 61);
    const jz = env * Math.sin(t * 47 + 1.3);
    const y = this.y + env * 0.5 * Math.sin(t * 73);
    this.cage.position.set(LIFT.x + jx, y, LIFT.cageZ + jz);
    this.body.rotation.set(env * 1.2 * Math.sin(t * 39), 0, env * 1.2 * Math.sin(t * 43 + 0.7));
    this.counterweight.position.set(CW.x, this._cwY, CW.z);
    const A = DIAL_PX.angles;
    const deg = A.B + (A.C - A.B) * clamp(-this.y / LIFT.deckGap, -1, 2);
    this.needle.rotation.z = deg * DEG + env * 4 * Math.sin(t * 29);
    const gj = env * 0.3 * Math.sin(t * 83);
    this.landingGate.mesh.position.x = LIFT.open.x0 + gj;
    this._poseRopes();
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._t += h;
    this._shudder = Math.max(0, this._shudder - h);
    for (let i = 0; i < ROPES; i++) if (this._whip[i] >= 0) this._whip[i] += h;
    // after the rope has gone, the counterweight drops down its guides to its buffer
    if (this.rope.parted) {
      const floor = SHAFT.y0 + 0.4;
      if (this._cwY > floor) {
        this._cwVel -= 9.8 * h;
        this._cwY = Math.max(floor, this._cwY + this._cwVel * h);
        if (this._cwY === floor) this._cwVel = 0;
      }
    }
    // the brake shoe falling down the well
    if (this._shoeFall) {
      const s = this.brake.shoe;
      const f = this._shoeFall;
      f.vel.y -= 9.8 * h;
      s.position.addScaledVector(f.vel, h);
      s.rotation.x += f.spin.x * h;
      s.rotation.y += f.spin.y * h;
      s.rotation.z += f.spin.z * h;
      if (s.position.y < SHAFT.y0 + 0.1) {
        s.visible = false;
        this._shoeFall = null;
      }
    }
    // the interlock's cover dropping to the lobby floor
    if (this._coverFall) {
      const c = this._lockCover;
      const f = this._coverFall;
      f.vel.y -= 9.8 * h;
      f.pos.addScaledVector(f.vel, h);
      f.ang += f.spin * h;
      if (f.pos.y <= 0.01) {
        f.pos.y = 0.01;
        c.position.copy(f.pos);
        c.rotation.set(-Math.PI / 2, f.ang, 0);
        this._coverFall = null;
      } else {
        c.position.copy(f.pos);
        c.rotation.set(f.ang, f.ang * 0.7, 0);
      }
    }
    this._apply();
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    for (const g of this._gates) g.dispose();
    this._ropeGeo.dispose();
    this.ropes.dispose();
    this.group.removeFromParent();
  }
}
