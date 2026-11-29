// Upper - the deck above round the lay-light (Part 5, WP30): where the two climb out. A small first-class lobby
// (x 22.4 .. 27.6, z -1.3 .. 1.3, floor 2.6, deck head 5.0): linoleum, mahogany dado and cream panels like the
// passage's, a lamp alight overhead. The lay-light stands in its floor as a raised glazed box (a teak coaming to 2.93, a low lip of 2.87 on the forward side,
// round the glass, Laylight.js has the glass) with a low brass rail round three sides, open on the forward side; a
// bench against the aft wall, a notice board on the starboard wall, and in the forward wall the door marked WIRELESS,
// shut, warm light under it (the door leaf and its light: DrownedDeck / Lamps; the room beyond is the next part's set).
//
//   buildUpper(b)                    the lobby's static geometry, into the set's batch (passage-local frame)
//   new Upper(parent, opts)          opts: { door: { box } } (the WIRELESS door's collider is made here)
//   collision: CollisionWorld        SEPARATE from the passage's: walls ('wall'), the lay-light's coaming and rail
//                                    ('laylight': the opening cannot be walked into), the bench ('bench'), the WIRELESS
//                                    door ('wirelessDoor', while it is shut); bounds set. Boxes span y -1 .. 9 like the
//                                    passage's (the level walks this deck with its own floor, floorY).
//   floorY                           2.6
//   anchors: { out, tom, doorStand } on the floor (y 2.6), rotation.y = heading:
//                                    out (25.78, 0.18) facing forward: an adult who has just climbed out over the rim;
//                                    tom (25.86, -0.82) facing aft, to port of the opening and clear of it;
//                                    doorStand (27.12, 0) facing the door (forward)
//   setLamp(k), lamp                 the lamp overhead (0..1: its light and its bowl)
//   lampLight (PointLight), doorBox (the door's collider), update(dt, time), dispose()

import * as THREE from 'three';
import { clamp, valueNoise2 } from '../../core/mathx.js';
import { CollisionWorld } from '../../core/collision.js';
import { UPPER, LAYLIGHT, WIRELESS_DOOR, H } from './layout.js';
import { datlasRect } from './paint.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const U = UPPER;
const LL = LAYLIGHT;
const Y = U.floor; // 2.6
const DADO = 0.95;
const CORNICE = 2.32;
const LAMP = { x: 24.5, y: U.ceil - 0.42, z: 0 };
const LAMP_I = 2.6;
// the coaming's outside and the rail round three sides
const CO = { x0: LL.x0 - LL.cw, x1: LL.x1 + LL.cw, z0: LL.z0 - LL.cw, z1: LL.z1 + LL.cw };
const RAIL = { x0: CO.x0 - LL.rail, z0: CO.z0 - LL.rail, z1: CO.z1 + LL.rail, x1: CO.x1 - 0.02 };

function wallFace(b, facing, cx, cz, w) {
  const band = (key, a, c, o = {}) => b.quad(key, facing, cx, Y + (a + c) / 2, cz, w, c - a, { seg: [Math.max(1, Math.round(w / 0.6)), 1], ...o });
  band('wainscot', 0, DADO, { uv: [0.6, 1.0], off: [0, -Y] });
  band('wall', DADO, CORNICE, { uv: [0.9, 1.34], off: [0, -(Y + DADO) / 1.34] });
  band('paint', CORNICE, H, { uv: 0.5, tint: 0xd8d0bc });
}

export function buildUpper(b) {
  const d = WIRELESS_DOOR;
  const xc = (U.x0 + U.x1) / 2;
  // ---- the floor round the lay-light's coaming (not over the opening)
  const floorQ = (x0, x1, z0, z1) => b.quad('lino', '+y', (x0 + x1) / 2, Y, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 0.6, seg: [Math.max(1, Math.round((x1 - x0) / 0.5)), Math.max(1, Math.round((z1 - z0) / 0.5))] });
  floorQ(U.x0, CO.x0, U.z0, U.z1);
  floorQ(CO.x1, U.x1, U.z0, U.z1);
  floorQ(CO.x0, CO.x1, U.z0, CO.z0);
  floorQ(CO.x0, CO.x1, CO.z1, U.z1);
  // a coir mat before the door
  b.box('cloth', d.x - 0.62, Y, -0.42, d.x - 0.04, Y + 0.012, 0.42, { uv: 0.25, tint: 0x6a5232, skip: 'ny' });
  // ---- the walls
  wallFace(b, '-z', xc, U.z1, U.x1 - U.x0);
  wallFace(b, '+z', xc, U.z0, U.x1 - U.x0);
  wallFace(b, '+x', U.x0, 0, U.z1 - U.z0);
  // the forward wall round the door
  const dz0 = d.z - d.w / 2;
  const dz1 = d.z + d.w / 2;
  wallFace(b, '-x', d.x, (U.z0 + dz0) / 2, dz0 - U.z0);
  wallFace(b, '-x', d.x, (dz1 + U.z1) / 2, U.z1 - dz1);
  b.quad('wall', '-x', d.x, Y + d.h + (H - d.h) / 2, d.z, d.w, H - d.h, { uv: [0.9, 1.34] });
  // skirting, dado rail, cornice round the room
  for (const [x0, z0, x1, z1] of [
    [U.x0, U.z1 - 0.02, U.x1, U.z1],
    [U.x0, U.z0, U.x1, U.z0 + 0.02],
    [U.x0, U.z0, U.x0 + 0.02, U.z1],
    [U.x1 - 0.02, U.z0, U.x1, dz0 - 0.07],
    [U.x1 - 0.02, dz1 + 0.07, U.x1, U.z1],
  ]) {
    b.box('wood', x0, Y, z0, x1, Y + 0.13, z1, { uv: [0.5, 0.25], tint: 0x5a3020, skip: 'ny' });
    b.box('wood', x0, Y + DADO - 0.02, z0, x1, Y + DADO + 0.03, z1, { uv: [0.5, 0.25], tint: 0x8a5034 });
  }
  for (const [x0, z0, x1, z1] of [
    [U.x0, U.z1 - 0.045, U.x1, U.z1],
    [U.x0, U.z0, U.x1, U.z0 + 0.045],
    [U.x0, U.z0, U.x0 + 0.045, U.z1],
    [U.x1 - 0.045, U.z0, U.x1, U.z1],
  ]) b.box('paint', x0, Y + CORNICE - 0.03, z0, x1, Y + CORNICE + 0.02, z1, { uv: 0.5, tint: 0xe0d6c0 });
  // ---- the deck head, beams
  b.quad('ceiling', '-y', xc, U.ceil, 0, U.x1 - U.x0, U.z1 - U.z0, { uv: 1, seg: [6, 3] });
  for (const x of [23.0, 26.2]) b.box('paint', x - 0.05, U.ceil - 0.09, U.z0, x + 0.05, U.ceil, U.z1, { uv: 0.5, tint: 0xe8e2d2, skip: 'py' });
  // the lamp's fitting (the bowl is Upper's own mesh, it dims)
  b.cyl('brass', 0.012, [LAMP.x, U.ceil, LAMP.z], [LAMP.x, LAMP.y + 0.08, LAMP.z], { seg: 6, tint: 0xc8a050 });
  b.geo('brass', new THREE.TorusGeometry(0.2, 0.014, 6, 22).rotateX(Math.PI / 2), { at: [LAMP.x, LAMP.y + 0.02, LAMP.z], tint: 0xd0a850 });
  b.geo('brass', new THREE.CylinderGeometry(0.06, 0.08, 0.04, 12), { at: [LAMP.x, U.ceil - 0.02, LAMP.z], tint: 0xc8a050 });
  // ---- the lay-light's coaming (teak) round the opening, from the floor to its top; the inside faces above the glass
  const top = U.coaming;
  const teak = 0x8a5228;
  b.box('wood', CO.x0, Y, CO.z0, CO.x1, top, LL.z0, { uv: [0.5, 0.25], tint: teak, skip: 'ny' });
  b.box('wood', CO.x0, Y, LL.z1, CO.x1, top, CO.z1, { uv: [0.5, 0.25], tint: teak, skip: 'ny' });
  b.box('wood', CO.x0, Y, LL.z0, LL.x0, top, LL.z1, { uv: [0.5, 0.25], tint: teak, skip: 'ny' });
  // the forward side is a low lip, flush with the glass's frame: the side you climb out over
  b.box('wood', LL.x1, Y, LL.z0, CO.x1, LL.lip, LL.z1, { uv: [0.5, 0.25], tint: teak, skip: 'ny' });
  // a brass capping on the coaming
  for (const [x0, z0, x1, z1, y] of [
    [CO.x0 - 0.008, CO.z0 - 0.008, CO.x1 + 0.008, LL.z0, top],
    [CO.x0 - 0.008, LL.z1, CO.x1 + 0.008, CO.z1 + 0.008, top],
    [CO.x0 - 0.008, LL.z0, LL.x0, LL.z1, top],
    [LL.x1, LL.z0, CO.x1 + 0.008, LL.z1, LL.lip],
  ]) b.box('brass', x0, y, z0, x1, y + 0.012, z1, { uv: 0.3, tint: 0xc8a050 });
  // the well's walls between the deck head and the glass are the shell's; above the glass up to the cap, the coaming's
  // inside (the passage's well walls stop at the glass)
  // ---- the rail: brass posts and a top rail round the aft, port and starboard sides
  const ry = Y + LL.railH;
  const post = (x, z) => {
    b.cyl('brass', 0.016, [x, Y, z], [x, ry, z], { seg: 8, tint: 0xc8a050 });
    b.geo('brass', new THREE.SphereGeometry(0.024, 8, 6), { at: [x, ry, z], tint: 0xd8b060 });
    b.geo('brass', new THREE.CylinderGeometry(0.035, 0.04, 0.02, 10), { at: [x, Y + 0.01, z], tint: 0xb89040 });
  };
  const xs = [RAIL.x0, (RAIL.x0 + RAIL.x1) / 2, RAIL.x1];
  for (const x of xs) {
    post(x, RAIL.z0);
    post(x, RAIL.z1);
  }
  post(RAIL.x0, 0);
  b.cyl('brass', 0.017, [RAIL.x0, ry, RAIL.z0], [RAIL.x1, ry, RAIL.z0], { seg: 8, tint: 0xd8b060 });
  b.cyl('brass', 0.017, [RAIL.x0, ry, RAIL.z1], [RAIL.x1, ry, RAIL.z1], { seg: 8, tint: 0xd8b060 });
  b.cyl('brass', 0.017, [RAIL.x0, ry, RAIL.z0], [RAIL.x0, ry, RAIL.z1], { seg: 8, tint: 0xd8b060 });
  b.cyl('brass', 0.011, [RAIL.x0, Y + 0.32, RAIL.z0], [RAIL.x1, Y + 0.32, RAIL.z0], { seg: 6, tint: 0xc8a050 });
  b.cyl('brass', 0.011, [RAIL.x0, Y + 0.32, RAIL.z1], [RAIL.x1, Y + 0.32, RAIL.z1], { seg: 6, tint: 0xc8a050 });
  b.cyl('brass', 0.011, [RAIL.x0, Y + 0.32, RAIL.z0], [RAIL.x0, Y + 0.32, RAIL.z1], { seg: 6, tint: 0xc8a050 });
  // ---- the bench against the aft wall: teak slats on cast-iron ends
  {
    const x0 = U.x0 + 0.02;
    const x1 = U.x0 + 0.44;
    const z0 = -0.8;
    const z1 = 0.8;
    for (let i = 0; i < 4; i++) {
      const xa = x0 + 0.04 + i * 0.1;
      b.box('wood', xa, Y + 0.42, z0, xa + 0.075, Y + 0.45, z1, { uv: [0.5, 0.25], tint: 0x9a6232, rot: true });
    }
    for (let i = 0; i < 3; i++) b.box('wood', x0 + 0.005, Y + 0.55 + i * 0.12, z0, x0 + 0.03, Y + 0.63 + i * 0.12, z1, { uv: [0.5, 0.25], tint: 0x9a6232, rot: true });
    for (const z of [z0 + 0.06, 0, z1 - 0.06]) {
      b.box('paint', x0 + 0.02, Y, z - 0.02, x0 + 0.04, Y + 0.42, z + 0.02, { uv: 0.3, tint: 0x2a2a28 });
      b.box('paint', x1 - 0.06, Y, z - 0.02, x1 - 0.04, Y + 0.42, z + 0.02, { uv: 0.3, tint: 0x2a2a28 });
      b.box('paint', x0 + 0.02, Y + 0.4, z - 0.02, x1 - 0.04, Y + 0.42, z + 0.02, { uv: 0.3, tint: 0x2a2a28 });
    }
  }
  // ---- the notice board on the starboard wall: a framed board with the boat-station notice and a poster
  {
    const z = U.z1 - 0.012;
    b.box('wood', 23.85, Y + 1.05, z - 0.02, 25.25, Y + 1.75, z + 0.012, { uv: 0.3, tint: 0x4a2414, skip: 'pz' });
    b.quad('cloth', '-z', 24.55, Y + 1.4, z - 0.021, 1.3, 0.6, { uv: 0.3, tint: 0x5a4a30 });
    b.quad('atlas', '-z', 24.2, Y + 1.4, z - 0.024, 0.36, 0.5, { rect: datlasRect('rules') });
    b.quad('atlas', '-z', 24.85, Y + 1.42, z - 0.024, 0.34, 0.44, { rect: datlasRect('poster') });
    b.quad('atlas', '-z', 25.12, Y + 1.2, z - 0.025, 0.14, 0.06, { rect: datlasRect('label'), spin: 0.2 });
  }
  // ---- a lifebuoy rack on the port wall, empty, and a fire bucket
  b.box('paint', 25.95, Y + 1.4, U.z0, 26.05, Y + 1.5, U.z0 + 0.06, { uv: 0.3, tint: 0x6a1a14 });
  b.geo('paint', new THREE.CylinderGeometry(0.12, 0.09, 0.26, 12, 1, true), { at: [22.75, Y + 0.13, U.z1 - 0.2], tint: 0xa82a1a });
  // ---- the WIRELESS door's frame (the leaf: DrownedDeck's door), its sign, the light under it, the room behind
  b.box('wood', d.x - 0.04, Y, dz0 - 0.07, d.x, Y + d.h + 0.07, dz0, { uv: 0.5, tint: 0x6a3420 });
  b.box('wood', d.x - 0.04, Y, dz1, d.x, Y + d.h + 0.07, dz1 + 0.07, { uv: 0.5, tint: 0x6a3420 });
  b.box('wood', d.x - 0.04, Y + d.h, dz0 - 0.07, d.x, Y + d.h + 0.07, dz1 + 0.07, { uv: 0.5, tint: 0x6a3420 });
  b.box('wood', d.x - 0.02, Y + d.h + 0.1, d.z - 0.26, d.x, Y + d.h + 0.32, d.z + 0.26, { uv: 0.3, tint: 0x2a1a10 });
  b.quad('atlas', '-x', d.x - 0.021, Y + d.h + 0.21, d.z, 0.46, 0.2, { rect: datlasRect('wdoor') });
  b.quad('glow', '+y', d.x - 0.3, Y + 0.004, d.z, 0.6, d.w + 0.3, { rect: datlasRect('spill'), tint: 0xb07a40, spin: Math.PI / 2 });
  b.quad('glow', '-x', d.x - 0.012, Y + 0.012, d.z, d.w - 0.04, 0.02, { rect: datlasRect('white'), tint: 0xffc070 });
  b.quad('glow', '-x', d.x + 0.6, Y + d.h / 2, d.z, d.w + 0.2, d.h, { rect: datlasRect('room'), tint: 0x8a6a40 });
  b.box('paint', d.x, Y, dz0 - 0.1, d.x + 0.62, Y + 0.004, dz1 + 0.1, { uv: 0.5, tint: 0x3a2412, skip: 'ny' });
  for (const s of [-1, 1]) b.quad('paint', s < 0 ? '+z' : '-z', d.x + 0.31, Y + d.h / 2, s < 0 ? dz0 - 0.1 : dz1 + 0.1, 0.62, d.h, { uv: 0.5, tint: 0x4a3018 });
}

export class Upper {
  constructor(parent) {
    this.floorY = Y;
    this.lamp = 1;
    this._t = 0;
    this.group = new THREE.Group();
    this.group.name = 'Upper';
    parent.add(this.group);
    // ---- collision
    const col = (this.collision = new CollisionWorld());
    const box = (x0, z0, x1, z1, tag, extra = {}) => col.addBox({ min: [x0, -1, z0], max: [x1, 9, z1], tag, ...extra });
    const T = 0.15;
    const d = WIRELESS_DOOR;
    box(U.x0 - T, U.z0 - T, U.x0, U.z1 + T, 'wall');
    box(U.x0, U.z0 - T, U.x1, U.z0, 'wall');
    box(U.x0, U.z1, U.x1, U.z1 + T, 'wall');
    box(U.x1, U.z0 - T, U.x1 + T, d.z - d.w / 2, 'wall');
    box(U.x1, d.z + d.w / 2, U.x1 + T, U.z1 + T, 'wall');
    this.doorBox = box(d.x - 0.06, d.z - d.w / 2, d.x + 0.04, d.z + d.w / 2, 'wirelessDoor');
    box(RAIL.x0 - 0.02, RAIL.z0 - 0.02, CO.x1, RAIL.z1 + 0.02, 'laylight');
    box(U.x0, -0.82, U.x0 + 0.46, 0.82, 'bench');
    col.bounds = { minX: U.x0 + 0.1, maxX: U.x1 - 0.1, minZ: U.z0 + 0.1, maxZ: U.z1 - 0.1 };
    // ---- anchors
    const anchor = (name, x, z, ry) => {
      const o = new THREE.Object3D();
      o.name = `upper:${name}`;
      o.position.set(x, Y, z);
      o.rotation.y = ry;
      this.group.add(o);
      return o;
    };
    this.anchors = {
      out: anchor('out', CO.x1 + 0.5, 0.18, Math.PI / 2),
      tom: anchor('tom', CO.x1 + 0.58, -0.82, -Math.PI / 2),
      doorStand: anchor('doorStand', d.x - 0.48, d.z, Math.PI / 2),
    };
    // ---- the lamp: a frosted bowl that dims, a warm light over the lay-light
    this.bowlMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.bowlMaterial.name = 'drowned:upperBowl';
    const bg = new THREE.SphereGeometry(0.19, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.55, 1);
    this.bowl = new THREE.Mesh(bg, this.bowlMaterial);
    this.bowl.name = 'Upper:bowl';
    this.bowl.position.set(LAMP.x, LAMP.y + 0.02, LAMP.z);
    this.group.add(this.bowl);
    this.lampLight = new THREE.PointLight(0xffd6a0, LAMP_I, 3.5, 2);
    this.lampLight.name = 'Drowned:upperLamp';
    this.lampLight.position.set(LAMP.x, LAMP.y - 0.06, LAMP.z);
    this.group.add(this.lampLight);
    this.setLamp(1);
  }

  setLamp(k) {
    if (!finite(k)) return;
    this.lamp = clamp(k);
    this._apply();
  }

  _apply() {
    const f = this.lamp * (0.97 + 0.03 * valueNoise2(this._t * 6.0, 7.7, 29));
    this.lampLight.intensity = LAMP_I * f;
    this.bowlMaterial.color.setRGB(0.05 + 1.1 * f, 0.045 + 0.95 * f, 0.04 + 0.72 * f);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    this._t = finite(time) ? time : this._t + Math.min(dt, 0.1);
    this._apply();
  }

  dispose() {
    this.group.removeFromParent();
    this.bowl.geometry.dispose();
    this.bowlMaterial.dispose();
  }
}
