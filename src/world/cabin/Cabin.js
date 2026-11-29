// =====================================================================================================
// Cabin - the hero's stateroom C-47 (the whole Level 1 set) plus the stretch of corridor outside its door.
//
// A comfortable second-class stateroom, winter 1913: red patterned carpet and a worn rug, mahogany wainscot,
// cream wallpaper, a white tongue-and-groove ceiling with beams and pipes, the riveted white hull wall with a
// brass porthole (hinged deadlight, radiator), brass bed, wardrobe with mirror and LIFE BELTS box, nightstand
// with lamp / alarm clock at 11:55 / tumbler, writing desk with blotter, letters, inkwell and photograph, desk
// chair, armchair, labelled steamer trunk, washstand with basin, jug and mirror, overcoat on the hooks, a framed
// sea painting, the printed notice on the back of the door and a light switch. Outside: the C-deck corridor
// (panelled walls, handrail, lino and runner, pipes and cable tray, two caged lamps - one unreliable - the
// neighbours' doors C-45 / C-46 / C-48 / C-49 and the BOAT DECK sign pointing forward), fading into darkness.
// Static geometry is merged per material with build/GeoBatch.js (about 65 meshes / 31k triangles for the whole
// set); textures are painted on canvases in paint.js. Soft occlusion is painted (vertex colours); on top of it the
// ceiling lamp (CabinLights.main) casts one real shadow map: the room shell and furniture, the chair, the door leaf
// and the loose props throw and receive shadows, as do the figures standing in the room.
// Files: materials.js (materials + shader injections), paint.js (canvas painters, door sheet, prop atlas),
// CabinDoor.js, CabinLights.js, build/ (GeoBatch, room shell, furniture, corridor, porthole view, loose props).
//
// Everything is authored in the CABIN-LOCAL frame described in config.js (origin = centre of the floor,
// +X bow, +Y up, +Z starboard/hull wall with the porthole, door in the -Z wall). The level parents `group`
// under a "room root" that it tilts as the ship lists, so never assume the room is world-aligned.
//
// CONTRACT
//   new Cabin(game, opts?)
//   group: THREE.Group
//   collision: CollisionWorld         Static colliders in cabin-local coords: walls, furniture, the door leaf
//                                     (tag 'door', enabled while shut) and the corridor's walls (tag 'corridor').
//                                     ADDED tag 'doorOpen': the leaf swung open against the corridor's aft side of the
//                                     doorway (blocks player and camera; enabled while the leaf stands >= 85% open).
//   door: CabinDoor                   see below
//   anchors: { bedStand, doorStand, corridorExit, ceilingLamp, porthole, doorHandle, bedPillow }
//                                     Object3D children of `group`. bedStand/doorStand/corridorExit are placed AND rotated
//                                     per CABIN.anchors (rotation.y = ry), so a Humanoid can copy position + rotation.
//   lights: CabinLights               { setPower(0..1), setFlicker(0..1), setEmergency(bool), update(dt) }
//                                       setPower: main electric lighting level (1 = normal, 0 = dead)
//                                       setFlicker: 0 steady .. 1 violently failing
//                                       setEmergency: red emergency lamp above the door
//   floatables: Array<{ object: THREE.Object3D, restY: number, floatHeight: number, radius: number }>
//                                     Loose props that drift once the water reaches them (shoes, suitcase, hat, bottle,
//                                     book, chair...). `object` is a direct child of `group`; restY = its resting local y;
//                                     floatHeight = how far its origin rides above the surface when afloat (may be < 0).
//                                     FloodWater moves them; the cabin must not animate them itself.
//   setState('calm' | 'flooding')     'calm': tidy cabin before the collision. 'flooding': the gameplay look.
//   setOutsideSea(localY | null)      sea level visible through the porthole (cabin-local y); above the porthole = underwater
//   jolt(strength = 1)                the ship lurches: swing the hanging lamp, rattle loose things (visual only)
//   update(dt, time)
//   dispose()
//
//   CabinDoor
//     group: THREE.Object3D           the hinge pivot (child of cabin.group)
//     openAmount: number              0 shut .. 1 fully open (CABIN.door.maxOpenDeg, swung out into the corridor)
//     setOpen(amount)                 set the opening directly; also disables the 'door' collider once amount > 0.5
//     rattle(strength = 1)            handle jiggle + leaf judder (someone tries a jammed door)
//     shove(strength = 1)             a shoulder hits it: the leaf bows outward and springs back
//     setJamStage(stage)              0 intact & shut · 1 frame cracked, leaf ajar a few degrees · 2 splintered, ajar more
//     burstOpen()                     gives way: swings fast to fully open with a bounce; openAmount ends at 1
//     isOpen: boolean (getter)        true once fully burst open
//     getHandlePosition(target) -> THREE.Vector3   WORLD position of the handle
//     update(dt)                      (Cabin.update calls this)
//
// ADDITIONS (beyond the contract)
//   state: 'calm' | 'flooding'        the last setState (the cabin starts 'calm')
//   setCeilingVisible(bool)           hide the cabin + corridor ceilings and the pendant lamp (plan views, debug)
//   outsideSea: number                current outside sea level (cabin-local y) seen through the porthole
//   corridor: THREE.Group             the corridor set (child of group)
//   floatables[i].poses               { calm, flooding } pose of each prop; setState moves the props into the
//                                     state's pose and updates restY, so call setState BEFORE the water reaches them
//   lights.setCorridorPower(0..1)     the corridor lamps (own circuit; lamp B always misbehaves a little)
//   lights.power / flicker / emergency / corridorPower   current settings (read-only)
//   lights.setMood(state), lights.kick(strength)         used by setState / jolt
//   lights.main / bedside / emergencyLight / ambient / hallLights, lights.pendant (the swinging lamp group)
//   door.jamStage                     0..2, 3 once burst      door.angleDeg   leaf angle in degrees
//   door.leak / door.spill            additive strips of corridor light through the crack (follow the opening)
//   chair, painting, ceiling          movable dressing groups (chair moves between states, painting tilts on jolts)
//   CHAPTER 1 (version 0.2)
//   wardrobe: Wardrobe                the wardrobe's aft door (swollen shut) and the lifebelt behind it; see Wardrobe.js:
//                                     handle, stand, tug(), open(), setOpen(k), takeLifebelt(), hasLifebelt, isOpen
//   The desk chair is one of the floatables: it stands at the desk (collider tag 'deskChair', enabled only in the
//   'calm' state) and floats off once the water is deep enough.
//   porthole.setCrack(0..1)           cracks spreading over the pane      porthole.setBroken(bool)   the pane has blown in
//   wedge: THREE.Group                the wedge that held the door, split in two (children 'wedge:half0/1', each with
//                                     userData.home = { x, z, ry }); hidden until the level shows it floating in the
//                                     corridor after the door has burst
//   photo: THREE.Group                the framed photograph on the desk (hide it when the hero takes it)
//   Chalk: every cabin door carries the steward's mark on its corridor side ("C-47 CLEAR / A.P." on the hero's own).
//   fx: { dust, chips }               the cabin's ParticleSystems (dust puffs / ceiling dust; flakes and splinters)
//   opts.state                        initial state ('calm' by default)
// =====================================================================================================

import * as THREE from 'three';
import { CABIN } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { clamp, mulberry32 } from '../../core/mathx.js';
import { makeMaterials } from './materials.js';
import { atlasRect } from './paint.js';
import { GeoBatch } from './build/GeoBatch.js';
import { buildShell, bakeOcclusion } from './build/room.js';
import { buildFurniture, buildChair, buildPainting, buildDeskPhoto, DESK_PHOTO, PAINTING_NAIL } from './build/furniture.js';
import { buildCorridor, bakeCorridor } from './build/corridor.js';
import { makePorthole } from './build/porthole.js';
import { buildFloatables, poseFloatables } from './build/props.js';
import { CabinDoor } from './CabinDoor.js';
import { CabinLights } from './CabinLights.js';
import { Wardrobe } from './Wardrobe.js';

export { CabinDoor, CabinLights, Wardrobe };

const { halfX: HX, halfZ: HZ, height: H, wall: WT, door: D, corridor: C, furniture: F, bed: BED } = CABIN;

/**
 * These meshes receive the ceiling lamp's shadows (CabinLights.main, when QUALITY.shadows is on) and, unless
 * `cast` is false, throw them. Flat floor coverings and small loose props only receive: they would add draw calls
 * to the shadow pass for shadows nobody could see.
 */
const FLAT = /:(carpet|runner|rug|lino)$/;
function shadowed(meshes, cast = true) {
  for (const m of meshes) {
    m.castShadow = cast && !FLAT.test(m.name);
    m.receiveShadow = true;
  }
  return meshes;
}

// The desk chair, one of the floatables: at the desk, knocked askew by the collision; it floats off (upright, low
// in the water) once the flood is deep enough.
const CHAIR = {
  object: null,
  restY: 0,
  floatHeight: -0.34,
  radius: 0.34,
  poses: {
    calm: { pos: [(F.deskChair.minX + F.deskChair.maxX) / 2, 0, (F.deskChair.minZ + F.deskChair.maxZ) / 2], rot: [0, 0, 0], floatHeight: -0.34 },
    flooding: { pos: [(F.deskChair.minX + F.deskChair.maxX) / 2 + 0.05, 0, (F.deskChair.minZ + F.deskChair.maxZ) / 2 + 0.04], rot: [0, 0.38, 0], floatHeight: -0.34 },
  },
};
const PAINTING_REST = { calm: 0, flooding: 0.075 };

// The wedge that jammed the door, split in two when the door burst: the halves float outside the doorway, on the
// latch side (cabin-local x, z and heading of each).
const WEDGE_HALVES = [
  { x: -0.98, z: -2.68, ry: 0.7 },
  { x: -0.72, z: -2.98, ry: -1.9 },
];

/** Half of a wooden wedge split along its length: a thin ramp `len` long, `high` at the thick end, `wide` across. */
function wedgeHalfGeometry(len, high, wide, rng) {
  // the split face is ragged: the thick end and the middle are a little off the straight line
  const j = () => (rng() - 0.5) * wide * 0.5;
  const z0 = -wide / 2;
  const s0 = wide / 2 + j();
  const s1 = wide / 2 + j();
  const s2 = wide / 2 + j();
  const mid = len * 0.5;
  const hm = high * 0.5;
  // corners: thick end (x = 0), middle, thin end (x = len)
  const A0 = [0, 0, z0], A1 = [0, high, z0], B0 = [0, 0, s0], B1 = [0, high, s0]; // prettier-ignore
  const M0 = [mid, 0, z0], M1 = [mid, hm, z0], N0 = [mid, 0, s1], N1 = [mid, hm, s1]; // prettier-ignore
  const T0 = [len, 0, z0], T1 = [len, 0.004, z0], U0 = [len, 0, s2], U1 = [len, 0.004, s2]; // prettier-ignore
  const tris = [];
  const quad = (a, b, c, d) => tris.push(a, b, c, a, c, d);
  quad(A0, B0, B1, A1); // thick end
  for (const [p0, p1, q0, q1, r0, r1, t0, t1] of [
    [A0, A1, B0, B1, M0, M1, N0, N1],
    [M0, M1, N0, N1, T0, T1, U0, U1],
  ]) {
    quad(p1, q1, t1, r1); // top (the slope)
    quad(p0, r0, t0, q0); // bottom
    quad(p0, p1, r1, r0); // sawn side
    quad(q0, t0, t1, q1); // split side
  }
  const pos = new Float32Array(tris.length * 3);
  const uv = new Float32Array(tris.length * 2);
  tris.forEach((p, i) => {
    pos.set(p, i * 3);
    uv[i * 2] = p[0] / len;
    uv[i * 2 + 1] = (p[2] - z0) / wide + p[1] / high * 0.3;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export class Cabin {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'Cabin';
    this.collision = new CollisionWorld();
    this.anchors = {};
    this.floatables = [];
    this.state = 'calm';
    this._t = 0;
    this._tilt = { a: 0, v: 0, rest: 0 };

    const mats = (this.mats = makeMaterials({ width: D.width, height: D.height }));
    const roomMat = (k) => mats.room[k === 'rug' ? 'atlas' : k];

    // ---- static set: room shell + furniture, ceiling, corridor
    const b = new GeoBatch();
    const c = new GeoBatch();
    const rug = buildShell(b, c).rug;
    b.quad('rug', '+y', rug.x, 0.004, rug.z, rug.w, rug.h, { rect: atlasRect('rug'), seg: [12, 8] });
    const shadows = buildFurniture(b);
    bakeOcclusion(b, null, shadows);
    bakeOcclusion(c, null, []);
    shadowed(b.build(roomMat, this.group, 'room'));
    this.ceiling = new THREE.Group();
    this.ceiling.name = 'Cabin:ceiling';
    this.group.add(this.ceiling);
    c.build((k) => mats.ceil[k], this.ceiling, 'ceiling');

    this.corridor = new THREE.Group();
    this.corridor.name = 'Cabin:corridor';
    this.group.add(this.corridor);
    const h = new GeoBatch();
    const hc = new GeoBatch();
    buildCorridor(h, hc);
    bakeCorridor(h);
    bakeCorridor(hc);
    h.build((k) => mats.hall[k], this.corridor, 'corridor');
    this.corridorCeiling = new THREE.Group();
    this.corridor.add(this.corridorCeiling);
    hc.build((k) => mats.hall[k], this.corridorCeiling, 'corridorCeiling');

    // ---- movable dressing: desk chair, sea painting
    this.chair = new THREE.Group();
    this.chair.name = 'Cabin:chair';
    const cb = new GeoBatch();
    buildChair(cb);
    shadowed(cb.build(roomMat, this.chair, 'chair'));
    this.group.add(this.chair);
    this.painting = new THREE.Group();
    this.painting.name = 'Cabin:painting';
    const pb = new GeoBatch();
    buildPainting(pb);
    pb.build(roomMat, this.painting, 'painting');
    this.painting.position.set(PAINTING_NAIL.x, PAINTING_NAIL.y, PAINTING_NAIL.z);
    this.group.add(this.painting);

    // ---- porthole view, particles, door, lights
    this.porthole = makePorthole(mats.room.glass);
    for (const m of this.porthole.meshes) this.group.add(m);
    this.fx = {
      dust: new ParticleSystem({ capacity: 260, texture: spriteTexture('soft'), blending: 'normal' }),
      chips: new ParticleSystem({ capacity: 240, texture: spriteTexture('drop'), blending: 'normal' }),
    };
    this.group.add(this.fx.dust.mesh, this.fx.chips.mesh);
    this._buildCollision();
    this.door = new CabinDoor(this, mats, this.fx);
    this.group.add(this.door.group);
    shadowed(this.door.leaf);
    this.lights = new CabinLights(this.group, mats);

    // ---- the wardrobe's opening door and the lifebelt inside; the photograph; the split wedge outside the door
    this.wardrobe = new Wardrobe(roomMat, this.group);
    shadowed(this.wardrobe.leaf);
    this.photo = new THREE.Group();
    this.photo.name = 'Cabin:photo';
    this.photo.position.set(DESK_PHOTO.x, DESK_PHOTO.y, DESK_PHOTO.z);
    {
      const pb2 = new GeoBatch();
      buildDeskPhoto(pb2);
      pb2.build(roomMat, this.photo, 'photo');
    }
    this.group.add(this.photo);
    this.wedge = new THREE.Group();
    this.wedge.name = 'Cabin:wedge';
    this.wedge.visible = false;
    {
      const rnd = mulberry32(4747);
      for (const [i, h] of WEDGE_HALVES.entries()) {
        const half = new THREE.Group();
        half.name = `wedge:half${i}`;
        const wb = new GeoBatch();
        // a stout door wedge, 30 cm long and 7 cm at the thick end, split down its length by the bursting door
        const g = wedgeHalfGeometry(0.3, 0.07, 0.05, rnd);
        g.translate(-0.15, -0.022, 0);
        wb.geo('atlas', g, { rect: atlasRect('rawWood'), tint: i ? 0xf0e4c8 : 0xffffff });
        wb.build(roomMat, half, 'wedge');
        half.position.set(h.x, 0.02, h.z);
        half.rotation.y = h.ry;
        half.userData.home = h;
        this.wedge.add(half);
      }
    }
    this.group.add(this.wedge);

    this._buildAnchors();
    this.floatables = buildFloatables(roomMat, this.group);
    this.floatables.push({ ...CHAIR, object: this.chair });
    for (const f of this.floatables) f.object.traverse((o) => o.isMesh && shadowed([o], f.object === this.chair));
    this.setState(opts.state || 'calm');
    this.setOutsideSea(null);
  }

  _buildCollision() {
    const col = this.collision;
    const box = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
    const x0 = D.hingeX;
    const x1 = D.hingeX + D.width;
    // cabin walls (real thickness)
    box([-HX - WT, 0, -HZ - WT], [-HX, H, HZ + WT], 'wall');
    box([HX, 0, -HZ - WT], [HX + WT, H, HZ + WT], 'wall');
    box([-HX, 0, HZ], [HX, H, HZ + WT], 'wall');
    box([-HX, 0, -HZ - WT], [x0, H, -HZ], 'wall');
    box([x1, 0, -HZ - WT], [HX, H, -HZ], 'wall');
    box([x0, D.height, -HZ - WT], [x1, H, -HZ], 'wall');
    // the door leaf, while shut
    box([x0, 0, -HZ - WT], [x1, D.height, -HZ], 'door');
    // ...and swung open against the corridor (CABIN.door.maxOpenDeg): enabled by CabinDoor once it stands open.
    // The leaf lies along -Z just aft of the hinge, so the doorway and the line doorStand -> corridorExit stay clear.
    {
      const a = (D.maxOpenDeg * Math.PI) / 180;
      const pz = D.wallZ - 0.06; // hinge pivot (CabinDoor PIVOT_Z)
      const ex = D.hingeX + Math.cos(a) * D.width; // free edge of the open leaf
      const ez = pz - Math.sin(a) * D.width;
      const tx = Math.sin(a) * D.thickness; // leaf thickness, rotated
      box([Math.min(D.hingeX, ex) - 0.02, 0, ez - 0.03], [Math.max(D.hingeX, ex) + tx + 0.02, D.height, pz], 'doorOpen', { enabled: false });
    }
    // corridor shell
    box([C.minX - WT, 0, C.minZ - WT], [C.maxX + WT, C.height, C.minZ], 'corridor');
    box([C.minX - WT, 0, C.maxZ], [-HX - WT, C.height, C.maxZ + WT], 'corridor');
    box([HX + WT, 0, C.maxZ], [C.maxX + WT, C.height, C.maxZ + WT], 'corridor');
    box([C.minX - WT, 0, C.minZ], [C.minX, C.height, C.maxZ], 'corridor');
    box([C.maxX, 0, C.minZ], [C.maxX + WT, C.height, C.maxZ], 'corridor');
    // floor and ceilings stop the camera only
    const cam = { blocksPlayer: false };
    box([C.minX - WT, -0.5, C.minZ - WT], [C.maxX + WT, 0, HZ + WT], 'floor', cam);
    box([-HX - WT, H, -HZ - WT], [HX + WT, H + 0.5, HZ + WT], 'ceiling', cam);
    box([C.minX - WT, C.height, C.minZ - WT], [C.maxX + WT, C.height + 0.5, C.maxZ], 'ceiling', cam);
    // furniture, with heights that match the pieces
    const fp = (f, y1, tag, inset = 0) => box([f.minX + inset, 0, f.minZ + inset], [f.maxX - inset, y1, f.maxZ - inset], tag);
    fp(BED, BED.mattressTopY, 'bed');
    box([BED.maxX - 0.08, 0, BED.minZ], [BED.maxX, 1.2, BED.maxZ], 'bed');
    box([BED.minX, 0, BED.minZ], [BED.minX + 0.07, 0.88, BED.maxZ], 'bed');
    fp(F.wardrobe, F.wardrobe.height, 'wardrobe');
    box([F.wardrobe.minX + 0.07, F.wardrobe.height, F.wardrobe.minZ + 0.2], [F.wardrobe.maxX - 0.03, F.wardrobe.height + 0.26, F.wardrobe.maxZ - 0.22], 'wardrobe');
    fp(F.nightstand, F.nightstand.height, 'nightstand');
    fp(F.desk, F.desk.height, 'desk');
    box([F.desk.minX, F.desk.height, F.desk.minZ], [F.desk.minX + 0.12, F.desk.height + 0.24, F.desk.maxZ], 'desk');
    fp(F.deskChair, 0.48, 'deskChair');
    box([F.deskChair.maxX - 0.08, 0.48, F.deskChair.minZ + 0.05], [F.deskChair.maxX, F.deskChair.height, F.deskChair.maxZ - 0.05], 'deskChair');
    fp(F.armchair, 0.64, 'armchair');
    box([F.armchair.minX, 0.64, F.armchair.minZ + 0.1], [F.armchair.minX + 0.3, F.armchair.height, F.armchair.maxZ], 'armchair');
    fp(F.trunk, F.trunk.height, 'trunk');
    fp(F.washstand, F.washstand.height, 'washstand');
    box([F.washstand.minX, F.washstand.height, F.washstand.minZ], [F.washstand.maxX, 1.08, F.washstand.minZ + 0.05], 'washstand');
    // the overcoat hanging by the door
    box([-HX, 0.65, -HZ], [-HX + 0.48, 1.72, -HZ + 0.15], 'coat');
  }

  _buildAnchors() {
    const anchor = (name, x, y, z, ry = 0) => {
      const o = new THREE.Object3D();
      o.name = `anchor:${name}`;
      o.position.set(x, y, z);
      o.rotation.y = ry;
      this.group.add(o);
      this.anchors[name] = o;
      return o;
    };
    const A = CABIN.anchors;
    anchor('bedStand', A.bedStand.x, 0, A.bedStand.z, A.bedStand.ry);
    anchor('doorStand', A.doorStand.x, 0, A.doorStand.z, A.doorStand.ry);
    anchor('corridorExit', A.corridorExit.x, 0, A.corridorExit.z, A.corridorExit.ry);
    anchor('ceilingLamp', A.ceilingLamp.x, A.ceilingLamp.y, A.ceilingLamp.z);
    anchor('porthole', CABIN.porthole.x, CABIN.porthole.y, CABIN.porthole.z);
    anchor('doorHandle', D.handleX, D.handleY, D.wallZ);
    anchor('bedPillow', BED.pillowX, BED.mattressTopY, (BED.minZ + BED.maxZ) / 2);
  }

  /** 'calm' (before the collision) or 'flooding' (the gameplay look). */
  setState(state) {
    const s = state === 'flooding' ? 'flooding' : 'calm';
    this.state = s;
    this.lights.setMood(s);
    poseFloatables(this.floatables, s); // (the desk chair is one of them)
    // flooding: the chair is free to float, so it no longer stops anyone
    this.collision.setEnabled('deskChair', s !== 'flooding');
    this._tilt.rest = PAINTING_REST[s];
    this._tilt.a = this._tilt.rest;
    this._tilt.v = 0;
    this.painting.rotation.x = this._tilt.a;
  }

  setOutsideSea(localY) {
    this.porthole.setSea(localY);
  }

  get outsideSea() {
    return this.porthole.sea;
  }

  setCeilingVisible(visible) {
    this.ceiling.visible = visible;
    this.corridorCeiling.visible = visible;
    this.lights.pendant.visible = visible;
  }

  /** The ship lurches: the pendant swings, the painting knocks askew, dust sifts down from the ceiling. */
  jolt(strength = 1) {
    const s = clamp(strength, 0, 3);
    this.lights.kick(s);
    const t = this._tilt;
    t.v += (Math.random() < 0.5 ? -1 : 1) * 1.6 * s;
    t.rest = clamp(t.rest + (Math.random() - 0.35) * 0.04 * s, -0.16, 0.16);
    const ps = this.fx.dust;
    const n = Math.round(26 * s);
    for (let i = 0; i < n; i++) {
      const grain = i % 3 !== 0;
      ps.emit({
        position: [(Math.random() * 2 - 1) * (HX - 0.2), H - 0.03, (Math.random() * 2 - 1) * (HZ - 0.2)],
        velocity: [(Math.random() - 0.5) * 0.1, -0.05 - Math.random() * 0.2, (Math.random() - 0.5) * 0.1],
        life: 1.8 + Math.random() * 1.6,
        size: grain ? 0.012 + Math.random() * 0.02 : [0.06, 0.3],
        color: grain ? 0xd8d0c0 : 0xa8a090,
        alpha: grain ? 0.8 : 0.1,
        fadeIn: 0.05,
        fadeOut: 0.5,
        gravity: grain ? -0.9 : -0.08,
        drag: grain ? 0.5 : 1.2,
        spin: (Math.random() - 0.5) * 2,
      });
    }
  }

  update(dt, time) {
    this._t += dt;
    this.door.update(dt);
    this.lights.update(dt, time ?? this._t);
    // painting swings on its nail back toward its (possibly knocked) rest angle
    const t = this._tilt;
    if (dt > 0) {
      t.v += (-28 * (t.a - t.rest) - 2.2 * t.v) * dt;
      t.a += t.v * dt;
    }
    this.painting.rotation.x = t.a;
    this.porthole.update(this._t);
    this.wardrobe.update(dt);
    this.fx.dust.update(dt);
    this.fx.chips.update(dt);
  }

  dispose() {
    this.door.dispose();
    this.wardrobe.dispose();
    this.lights.dispose();
    this.fx.dust.dispose();
    this.fx.chips.dispose();
    this.porthole.dispose();
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.mats.dispose();
    this.group.removeFromParent();
  }
}
