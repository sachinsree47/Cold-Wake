// Cabinet - what came down on Hale (Part 6, WP35; it replaces the skylight's hatch, which the owner read as "a
// wardrobe"): the transmitter's aerial-tuning cabinet, a heavy grey-crackle steel cabinet that stood bolted to the
// port wall forward of the accumulators (layout CABINET.wall) and tore off its brackets when she lurched. It toppled to
// starboard (the list), rolled on to its side and lies across the floor, its FRONT to aft (the door's side, so the room
// sees its face): its foot on the floor at the port end, its top end up on the operator's right shoulder where he lies
// face down, his right hand crushed under its edge.
//
// What shows: the louvred plinth; the cracked meter glasses and knobs; behind a grille torn half open, a copper tuning
// coil and two big valves, one envelope cracked and its filament still glowing orange (it flickers, and gives a little
// light of its own); the cable gland on its top end torn open, cut cables hanging out of it, spitting sparks; where it
// stood, the scar on the port wall: unfaded paint in its shape, a rim of grime, four brackets bent out, the bolt holes,
// the conduit with the torn cables hanging out of it (they spark too); scrapes on the floor from the wall to its foot.
//
// Frame: its `pivot` group sits on the line its foot rests on (room x = CABINET.pivot.x0 .. + dep, y 0, z = pivot.z) and
// turns about room X: local x = depth (0 the front .. dep), y = across its width (0 the underside .. wid), z = along
// its length (0 the foot .. len the top end). Room-local everywhere else.
//
//   new Cabinet(mats, parent, fx, collision, opts)   opts.onLand(x, y, z): it has hit the floor (papers fly)
//   setLift(k)       0 at rest on his shoulder .. 1 its top end heaved up as far as it goes (CABINET.liftDeg). It is
//                    carried UP at once (the hands are under it); let down, it FALLS (gravity) to the new angle and
//                    lands with a jolt. NaN ignored, clamped; ignored once dropped.
//   lift             the k last asked for;  angle: degrees its top end is raised now (what is drawn)
//   anchor           Object3D: the middle of the line between the two handholds (follows it)
//   holds            [left, right] Object3D: where the lifter's palms go, the vertical edges of its top end at mid
//                    height (left = the front edge: a lifter facing port has the front on the left)
//   shift()          the weight shifts on him: it settles a little with a groan and comes back (the level makes him cry
//                    out); returns seconds
//   clearBelow()     nobody under it any more: let down now it falls all the way to the floor (Hale has been dragged out)
//   throwOff() -> s  (also drop()) let go from wherever it is: it falls flat on to the floor, lands (dust, sparks, the
//                    cracked valve pops and dies), rocks and lies still (returned: seconds to still). Idempotent.
//   throwing, off    falling / on the floor (off from the first touch);  landed { x, z }: its middle once flat
//   collider         its box ('cabinet'), always (it is in the way whether it lies on him or on the floor)
//   valveLight       the cracked valve's glow (PointLight, never hidden; 0 once it has died, and with the set's power)
//   power            0..1, set by the room every frame from the set's power (a flat battery: no glow)
//   sparks           its own ParticleSystem (the cut ends spitting; the room's sparks stay the key's and the set's)
//   update(dt, t), dispose()
// buildCabinetScar(b)  the scar where it stood, the torn conduit, the scrapes: the room's own static batch builds it
//                      (no meshes of its own); CABINET_WALL_ENDS: where the conduit's cut cables end (room-local)

import * as THREE from 'three';
import { clamp, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { tubeGeo } from '../boatdeck/build/geo.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { watlasRect } from './paint.js';
import { CABINET, PORT } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const DEG = Math.PI / 180;
const R = (n) => watlasRect(n);
const GREY = 0x6e746e;
const DARK = 0x262826;
const COPPER = 0xc07a3c;
const G = 9.81;

export function buildCabinetScar(s) {
  const S = CABINET.wall;
  const z = S.z + 0.003;
  const midX = (S.x0 + S.x1) / 2;
  // unfaded paint where it stood (the wall's sage below the chair rail, cream above), a rim of grime round it
  s.box('paint', S.x0, 0.02, z - 0.003, S.x1, Math.min(S.h, 0.95), z, { uv: 0.4, tint: 0x8aa088, skip: 'nz' });
  s.box('paint', S.x0, 0.95, z - 0.003, S.x1, S.h, z, { uv: 0.4, tint: 0xe2dcc4, skip: 'nz' });
  for (const [x0, y0, x1, y1] of [[S.x0 - 0.03, 0.02, S.x0, S.h + 0.03], [S.x1, 0.02, S.x1 + 0.03, S.h + 0.03], [S.x0, S.h, S.x1, S.h + 0.03]]) {
    s.box('paint', x0, y0, z - 0.003, x1, y1, z + 0.001, { uv: 0.3, tint: 0x3a3a30, skip: 'nz' });
  }
  // four brackets: angle iron, bent out from the wall and torn, the bolt holes beside them
  for (const y of [0.32, 1.32]) {
    for (const x of [S.x0 + 0.06, S.x1 - 0.06]) {
      s.box('metal', x - 0.025, y - 0.004, z, x + 0.025, y + 0.004, z + 0.05, { uv: 0.1, tint: 0x4a4c48 });
      s.box('metal', x - 0.025, y, z + 0.045, x + 0.025, y + 0.035, z + 0.05 + 0.025, { uv: 0.1, tint: 0x4a4c48 });
      s.quad('atlas', '+z', x + 0.05, y + 0.03, z + 0.002, 0.03, 0.03, { rect: R('hole'), tint: 0x1a1816 });
      s.quad('atlas', '+z', x - 0.05, y - 0.02, z + 0.002, 0.025, 0.025, { rect: R('hole'), tint: 0x1a1816 });
    }
  }
  // the conduit down the wall to where its gland was, torn open, the cut cables hanging out of it
  const cy = S.h + 0.06;
  s.cyl('paint', 0.02, [midX, 2.3, z + 0.03], [midX, cy, z + 0.03], { seg: 8, tint: 0x8a8e84 });
  s.box('metal', midX - 0.04, cy - 0.04, z, midX + 0.04, cy, z + 0.06, { uv: 0.1, tint: 0x5a5e5a });
  const cab = [
    [[-0.012, 0], [-0.05, -0.22], [-0.03, -0.42], 0.011, 0x1c1c1a],
    [[0.008, 0], [0.04, -0.18], [0.07, -0.31], 0.009, 0x3a2a1a],
    [[0, 0.004], [0.0, -0.26], [-0.01, -0.5], 0.008, 0x8a1a12],
  ];
  for (const [a, m, e, r, tint] of cab) {
    const p0 = [midX + a[0], cy - 0.04 + a[1], z + 0.03];
    const p1 = [midX + m[0], cy - 0.04 + m[1], z + 0.07];
    const p2 = [midX + e[0], cy - 0.04 + e[1], z + 0.06];
    s.geo('paint', tubeGeo([p0, p1, p2], r, 6), { tint });
    s.cyl('metal', r * 0.55, p2, [p2[0], p2[1] - 0.015, p2[2]], { seg: 5, tint: COPPER });
  }
  // scrapes on the floor where its foot was dragged from the wall
  for (const dx of [0.08, 0.3, 0.52]) {
    s.quad('atlas', '+y', S.x0 + dx, 0.002, PORT + 0.27, 0.04, 0.42, { rect: R('hole'), tint: 0x5a5048, spin: 0.12 });
  }
}

/** Where the conduit's cut cables end, room-local (they spark now and then). */
export const CABINET_WALL_ENDS = (() => {
  const S = CABINET.wall;
  const z = S.z + 0.003;
  const midX = (S.x0 + S.x1) / 2;
  const cy = S.h + 0.06;
  return [[-0.03, -0.42], [0.07, -0.31], [-0.01, -0.5]].map(([dx, dy]) => [midX + dx, cy - 0.04 + dy - 0.02, z + 0.06]);
})();

export class Cabinet {
  constructor(mats, parent, fx, collision, opts = {}) {
    this.fx = fx;
    this.mats = mats;
    this.onLand = opts.onLand || null;
    this.lift = 0;
    this.angle = CABINET.restDeg;
    this.off = false;
    this.throwing = false;
    this._floor = false; // nobody under it: it can come down to the floor
    this._w = 0; // angular velocity, deg / s (falling: negative)
    this._shift = 0;
    this._t = 0;
    this._dead = false;
    this._sparkIn = [0.6, 1.4, 2.3];
    this._rng = new RNG(6351);
    const C = CABINET;
    this.group = new THREE.Group();
    this.group.name = 'Cabinet';
    parent.add(this.group);
    this.pivot = new THREE.Group();
    this.pivot.name = 'Cabinet:pivot';
    this.pivot.position.set(C.pivot.x0, C.pivot.y, C.pivot.z);
    this.group.add(this.pivot);

    // ---- the cabinet itself
    const b = new GeoBatch();
    this._buildBody(b);
    this.meshes = b.build((k) => (k === 'glass' ? mats.glass : mats.set[k]), this.pivot, 'cabinet');
    for (const m of this.meshes) {
      m.castShadow = m.material !== mats.glass;
      m.receiveShadow = true;
    }
    // the cracked valve's filament (unlit, additive) and its light
    this.glowMat = mats.track(new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glowMat.name = 'cabinet:filament';
    const haze = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), this.glowMat);
    haze.scale.set(0.7, 0.7, 1.7);
    haze.position.set(this._valve.x, this._valve.y, this._valve.z);
    haze.name = 'cabinet:filament';
    this.pivot.add(haze);
    this.glows = [haze];
    this.power = 1;
    this.sparks = new ParticleSystem({ capacity: 90, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 13 });
    this.sparks.mesh.name = 'Cabinet:sparks';
    this.sparks.mesh.visible = false;
    this.group.add(this.sparks.mesh);
    this.valveLight = new THREE.PointLight(0xff8a3a, 0.5, 2.4, 1.6);
    this.valveLight.name = 'cabinet:valveLight';
    this.valveLight.castShadow = false;
    this.valveLight.position.set(this._valve.x - 0.12, this._valve.y, this._valve.z);
    this.pivot.add(this.valveLight);

    // (where it stood: the scar on the port wall is the room's static batch's, buildCabinetScar)
    this._wallEnds = CABINET_WALL_ENDS.map((p) => new THREE.Vector3(p[0], p[1], p[2]));

    // ---- handholds, the anchor
    this.holds = [0, 1].map((i) => {
      const o = new THREE.Object3D();
      o.name = `anchor:cabinetHold${i ? 'R' : 'L'}`;
      o.position.set(i ? C.dep - 0.035 : 0.035, 0.33, C.len + 0.012);
      this.pivot.add(o);
      return o;
    });
    this.anchor = new THREE.Object3D();
    this.anchor.name = 'anchor:cabinetEdge';
    this.anchor.position.set(C.dep / 2, 0.33, C.len + 0.012);
    this.pivot.add(this.anchor);

    // ---- its box, lying or raised (a man under it: the box covers what it overhangs)
    this.collider = collision
      ? collision.addBox({ min: [C.pivot.x0, 0, C.pivot.z], max: [C.pivot.x0 + C.dep, C.wid + 0.05, C.pivot.z + C.len + 0.02], tag: 'cabinet' })
      : null;
    this.landed = { x: C.pivot.x0 + C.dep / 2, z: C.pivot.z + C.len / 2 };
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 0.5, size: [0.03, 0.006], color: 0xfff0c0, colorEnd: 0xff6020, alpha: 1, fadeIn: 0, fadeOut: 0.4, gravity: -9.8, drag: 0.4, rotation: 0, spin: 0 };
    this._dust = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1.6, size: [0.1, 0.45], color: 0x9a948a, colorEnd: 0x5e5a54, alpha: 0.32, fadeIn: 0.08, fadeOut: 0.6, gravity: -0.15, drag: 1.5, rotation: 0, spin: 0 };
    this._pose();
  }

  // ------------------------------------------------------------------------------------------ building

  _buildBody(b) {
    const { len: L, wid: W, dep: D } = CABINET;
    const crackle = { uv: 0.35, tint: GREY };
    const t = 0.018; // the steel's thickness at the open front
    // the shell: underside, upper side, back, foot, top end (the front is built round its openings)
    b.box('crackle', 0, 0, 0, D, t, L, { ...crackle, sz: 3 });
    b.box('crackle', 0, W - t, 0, D, W, L, { ...crackle, sz: 3 });
    b.box('crackle', D - t, t, 0, D, W - t, L, { ...crackle, sz: 3 });
    b.box('crackle', 0, t, 0, D - t, W - t, 0.02, crackle);
    b.box('crackle', 0, t, L - 0.02, D - t, W - t, L, crackle);
    // a black plinth across its foot, louvres along the lower front
    b.box('paint', -0.006, -0.002, 0, 0.03, W + 0.002, 0.11, { uv: 0.3, tint: 0x1a1a18 });
    b.box('crackle', 0, t, 0.11, 0.012, W - t, 0.58, crackle);
    b.quad('atlas', '-x', -0.001, W / 2, 0.345, 0.42, 0.46, { rect: R('louvre'), tint: 0xb0b4b0, spin: Math.PI / 2 });
    // the window band (0.6 .. 1.08): the frame, the inside dark; the grille torn half open
    const w0 = 0.6;
    const w1 = 1.08;
    b.box('crackle', 0, t, 0.58, 0.012, 0.07, 1.1, crackle);
    b.box('crackle', 0, W - 0.07, 0.58, 0.012, W - t, 1.1, crackle);
    b.box('crackle', 0, 0.07, 0.58, 0.012, W - 0.07, w0, crackle);
    b.box('crackle', 0, 0.07, w1, 0.012, W - 0.07, 1.1, crackle);
    b.box('crackle', D - t - 0.004, t, w0, D - t, W - t, w1, { uv: 0.35, tint: DARK });
    b.box('crackle', 0.02, t, w0, D - t, t + 0.02, w1, { uv: 0.35, tint: DARK });
    b.box('metal', -0.006, 0.065, w0 - 0.012, 0.006, W - 0.065, w0, { uv: 0.1, tint: 0x9a9c98 });
    b.box('metal', -0.006, 0.065, w1, 0.006, W - 0.065, w1 + 0.012, { uv: 0.1, tint: 0x9a9c98 });
    // the grille: still on over the coil end, bent out and hanging over the valves
    b.quad('atlas', '-x', -0.004, W / 2, (w0 + 0.8) / 2 - 0.005, W - 0.14, 0.8 - w0, { rect: R('grille') });
    b.geo('atlas', new THREE.PlaneGeometry(W - 0.16, w1 - 0.82), {
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(-0.07, W / 2 + 0.02, (0.82 + w1) / 2 + 0.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, -Math.PI / 2 + 0.75, 0.1)), new THREE.Vector3(1, 1, 1)),
      rect: R('grille'),
    });
    // the coil: a copper helix on a bakelite former, along the cabinet's length
    {
      const cx = 0.2;
      const cy = 0.36;
      const pts = [];
      const r = 0.075;
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2 * 8;
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), w0 + 0.03 + (i / 90) * 0.17]);
      }
      b.geo('metal', tubeGeo(pts, 0.0045, 3), { tint: COPPER });
      b.cyl('metal', 0.066, [cx, cy, w0 + 0.01], [cx, cy, w0 + 0.22], { seg: 12, tint: 0x3a2214 });
      b.cyl('metal', 0.005, [cx, cy, w0 + 0.22], [cx + 0.05, cy + 0.15, w1 - 0.02], { seg: 4, tint: COPPER });
    }
    // two valves lying along it (one envelope cracked open: its filament still glows)
    this._valve = { x: 0.16, y: 0.19, z: 0.95 };
    for (const [i, vy] of [[0, 0.19], [1, 0.44]]) {
      const z0 = 0.84;
      b.cyl('metal', 0.045, [0.16, vy, z0], [0.16, vy, z0 + 0.04], { seg: 12, tint: 0x1a1210 });
      if (i === 1) b.lathe('glass', [[0.032, 0], [0.042, 0.03], [0.046, 0.1], [0.046, 0.17], [0.03, 0.21], [0.012, 0.23]], { at: [0.16, vy, z0 + 0.04], rot: [Math.PI / 2, 0, 0], seg: 14, tint: 0xe8d8c0 });
      else {
        // the cracked one: the near half of its envelope gone, jagged glass left round the base
        b.geo('glass', new THREE.LatheGeometry([[0.032, 0], [0.042, 0.03], [0.046, 0.1], [0.046, 0.17], [0.03, 0.21], [0.012, 0.23]].map(([r, y]) => new THREE.Vector2(r, y)), 14, Math.PI * 0.15, Math.PI * 1.2), { at: [0.16, vy, z0 + 0.04], rot: [Math.PI / 2, 0, 0], tint: 0xd8c8b0 });
      }
      for (const s of [-1, 1]) b.box('metal', 0.16 - 0.012, vy + s * 0.02, z0 + 0.06, 0.16 + 0.012, vy + s * 0.028, z0 + 0.18, { uv: 0.2, tint: 0x3c3a36 });
    }
    // the dial band (1.12 .. 1.5): two meters with cracked glasses, two knobs, a knife switch
    b.box('crackle', 0, t, 1.1, 0.012, W - t, L - 0.02, crackle);
    b.quad('atlas', '-x', -0.002, W / 2, 1.5, 0.3, 0.05, { rect: R('txPlate'), tint: 0xc0c4c0, spin: Math.PI / 2 });
    for (const [y, face] of [[0.17, 'meterA'], [0.45, 'meterF']]) {
      b.quad('atlas', '-x', -0.004, y, 1.27, 0.15, 0.15, { rect: R(face), spin: Math.PI / 2 });
      b.geo('metal', new THREE.TorusGeometry(0.075, 0.008, 5, 22), { at: [-0.005, y, 1.27], rot: [0, Math.PI / 2, 0], tint: 0x101010 });
      b.geo('glass', new THREE.CircleGeometry(0.072, 20, 0, Math.PI * 1.3), { at: [-0.008, y, 1.27], rot: [0, -Math.PI / 2, 0.5], tint: 0xffffff });
    }
    for (const y of [0.17, 0.45]) {
      b.cyl('metal', 0.03, [0, y, 1.42], [-0.012, y, 1.42], { seg: 12, tint: 0x9a9890 });
      b.cyl('metal', 0.024, [-0.012, y, 1.42], [-0.04, y, 1.42], { seg: 12, r1: 0.02, tint: 0x2a2724 });
    }
    b.box('metal', -0.02, 0.27, 1.17, -0.004, 0.35, 1.2, { uv: 0.1, tint: 0xb87040 });
    b.cyl('metal', 0.008, [-0.02, 0.31, 1.185], [-0.08, 0.31, 1.13], { seg: 6, tint: 0x111111 });
    // the top end: the cable gland torn out, its plate bent up
    b.box('metal', 0.12, 0.22, L, 0.3, 0.4, L + 0.012, { uv: 0.1, tint: 0x5a5e5a });
    b.geo('atlas', new THREE.PlaneGeometry(0.1, 0.06), { at: [0.21, 0.31, L + 0.014], rect: R('hole'), tint: 0x3a3430 });
    // dents and scrapes on its upper side (the side it rolled over), grime toward the edges
    b.quad('atlas', '+y', D * 0.45, W + 0.001, 0.75, 0.2, 0.5, { rect: R('hole'), tint: 0x8a8478, spin: 0.4 });
    b.shade((x, y, z) => {
      const e = Math.min(x, D - x, y, W - y, z, L - z);
      return 0.7 + 0.3 * Math.min(1, Math.max(0, e) / 0.06);
    });
    // its cut cables, out of the gland: stiff lead-sheathed, curling over and down
    this._ends = [];
    const cab = [
      [0.17, 0.26, [0.0, 0.03, 0.08], [0.02, -0.09, 0.2], 0.012, 0x1c1c1a],
      [0.24, 0.33, [0.04, 0.05, 0.1], [0.08, -0.15, 0.22], 0.01, 0x3a2a1a],
      [0.2, 0.36, [-0.03, 0.06, 0.07], [-0.06, -0.02, 0.17], 0.008, 0x8a1a12],
    ];
    for (const [x, y, d1, d2, r, tint] of cab) {
      const p0 = [x, y, L];
      const p1 = [x + d1[0], y + d1[1], L + d1[2]];
      const p2 = [x + d2[0], y + d2[1], L + d2[2]];
      b.geo('metal', tubeGeo([p0, p1, p2], r, 6), { tint });
      b.cyl('metal', r * 0.55, p2, [p2[0] + d2[0] * 0.08, p2[1] + d2[1] * 0.08, p2[2] + 0.015], { seg: 5, tint: COPPER });
      this._ends.push({ frame: 'pivot', p: new THREE.Vector3(p2[0], p2[1], p2[2] + 0.02) });
    }
  }

  // ------------------------------------------------------------------------------------------ state

  /** The angle (degrees) lift k asks for. */
  _angleFor(k) {
    return CABINET.restDeg + (CABINET.liftDeg - CABINET.restDeg) * k;
  }

  _pose() {
    this.pivot.rotation.set(-(this.angle - this._shift) * DEG, 0, 0);
  }

  setLift(k) {
    if (!finite(k) || this.throwing || this.off) return;
    this.lift = clamp(k);
    const a = this._angleFor(this.lift);
    if (a >= this.angle) {
      // the hands carry it up
      this.angle = a;
      this._w = 0;
      this._pose();
    }
  }

  shift() {
    this._shiftT = 0;
    this._groan = true;
    return 0.9;
  }

  clearBelow() {
    this._floor = true;
  }

  drop() {
    if (this.off && !this.throwing) return 0;
    if (this.throwing) return Math.max(0, (this._still ?? 1.2) - this._dropT);
    this.throwing = true;
    this._floor = true;
    this._dropT = 0;
    this._still = 1.2;
    return this._still;
  }

  throwOff() {
    return this.drop();
  }

  /** Where the end of a cut cable is now, room-local. */
  _endAt(e, out) {
    if (e.frame === 'pivot') {
      out.copy(e.p).applyEuler(this.pivot.rotation).add(this.pivot.position);
      return out;
    }
    return out.copy(e.p);
  }

  _sparks(p, n, speed) {
    const r = this._rng;
    const e = this._em;
    for (let i = 0; i < n; i++) {
      e.position[0] = p.x + r.range(-0.01, 0.01);
      e.position[1] = p.y;
      e.position[2] = p.z + r.range(-0.01, 0.01);
      e.velocity[0] = r.range(-1, 1) * speed;
      e.velocity[1] = r.range(-0.2, 1.2) * speed;
      e.velocity[2] = r.range(-1, 1) * speed;
      e.life = r.range(0.25, 0.7);
      e.size[0] = r.range(0.015, 0.035);
      e.rotation = r.range(0, 6.28);
      this.sparks.emit(e);
    }
  }

  _land() {
    // flat on the floor: dust squeezed out all round, grit, the cut ends flash, the cracked valve pops and dies
    const C = CABINET;
    const r = this._rng;
    const d = this._dust;
    for (let i = 0; i < 34; i++) {
      const along = r.range(0, 1);
      const side = r.chance(0.5) ? -0.02 : C.dep + 0.02;
      d.position[0] = C.pivot.x0 + side;
      d.position[1] = 0.04;
      d.position[2] = C.pivot.z + along * C.len;
      d.velocity[0] = (side < 0 ? -1 : 1) * r.range(0.3, 1.0);
      d.velocity[1] = r.range(0.05, 0.45);
      d.velocity[2] = r.range(-0.3, 0.3);
      d.life = r.range(1.2, 2.4);
      d.size[0] = r.range(0.08, 0.15);
      d.size[1] = r.range(0.35, 0.6);
      d.rotation = r.range(0, 6.28);
      this.fx.smoke.emit(d);
    }
    const p = new THREE.Vector3();
    for (const e of this._ends) this._sparks(this._endAt(e, p), 14, 1.6);
    this._sparks(p.set(this._valve.x, this._valve.y, this._valve.z).applyEuler(this.pivot.rotation).add(this.pivot.position), 22, 2.2);
    this._dead = true;
    if (this.onLand) this.onLand(this.landed.x, 0.05, this.landed.z);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = finite(time) ? time : this._t;
    const C = CABINET;
    // ---- the angle: falling toward what is asked (gravity about its foot), landing with a jolt
    const target = this.throwing || (this._floor && this.lift === 0) ? 0 : this._angleFor(this.lift);
    if (this.angle > target + 1e-4 || this._w !== 0) {
      // a rod about its end: angular acceleration 3 g cos(a) / (2 L)
      this._w -= ((3 * G * Math.cos(this.angle * DEG)) / (2 * C.len)) * h / DEG;
      this.angle += this._w * h;
      if (this.angle <= target) {
        const hit = -this._w;
        this.angle = target;
        if (hit > 40) {
          this._w = hit * 0.18; // a small bounce
          this.impact = Math.min(1, hit / 160);
        } else this._w = 0;
        if (target === 0 && !this.off) {
          this.off = true;
          this._land();
        }
      }
      this._pose();
    }
    // ---- the weight shifting on him: down a degree, a groan, back
    if (this._shiftT !== undefined) {
      this._shiftT += h;
      const s = this._shiftT;
      this._shift = s < 0.12 ? (s / 0.12) * 1.4 : s < 0.9 ? 1.4 * (1 - (s - 0.12) / 0.78) ** 2 : 0;
      if (s >= 0.9) this._shiftT = undefined;
      this._pose();
    }
    if (this.throwing) {
      this._dropT += h;
      if (this.off && this._w === 0 && this._dropT >= this._still) this.throwing = false;
    }
    // ---- the cracked valve: a failing filament, until the landing kills it
    const flick = this._dead ? 0 : 0.55 + 0.3 * Math.sin(t * 23) * Math.sin(t * 7.3) + (this._rng.chance(0.04) ? -0.5 : 0);
    const k = Math.max(0, flick) * clamp(this.power ?? 1);
    this.glowMat.color.setRGB(1.0 * k, 0.45 * k, 0.15 * k);
    for (const g of this.glows) g.visible = true; // (never hidden: black is off under additive blending)
    this.valveLight.intensity = 0.55 * k;
    this.sparks.update(h);
    this.sparks.mesh.visible = this.sparks.count > 0;
    // ---- the cut ends spit sparks now and then (the wall's and its own)
    if (!this._dead || this._t < 30) {
      for (let i = 0; i < this._sparkIn.length; i++) {
        this._sparkIn[i] -= h;
        if (this._sparkIn[i] <= 0 && (this.power ?? 1) > 0.15) {
          this._sparkIn[i] = this._rng.range(1.2, 3.4);
          const p = new THREE.Vector3();
          if (i === 2) this._sparks(p.copy(this._wallEnds[Math.min(this._wallEnds.length - 1, Math.floor(this._rng.range(0, this._wallEnds.length)))]), 9, 1.1);
          else if (!this._dead) this._sparks(this._endAt(this._ends[i], p), 7, 0.9);
        }
      }
    }
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    for (const g of this.glows) g.geometry.dispose();
    this.sparks.dispose();
    this.valveLight.dispose();
    this.group.removeFromParent();
  }
}
