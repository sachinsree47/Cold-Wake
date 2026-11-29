// =====================================================================================================
// Corridor - the chapter 2 set, "The Flooded Corridor": the C deck passenger corridor of the S.S. Meridian,
// 40 m fore and aft by 1.6 m wide (CORRIDOR in config.js), lit only by its emergency lamps.
//
// The same corridor as chapter 1's stretch outside C-47 (white panelled walls, mahogany handrail, ochre and oxblood
// lino with a red runner, cream and red pipes and a cable tray under a white boarded ceiling), now dark: the main
// fittings are dead, and dim, warm-red caged emergency lamps on the ceiling light it in pools that recede into the fog.
// From bow to stern: the riveted watertight door across the passage, shut and chalked FLOODED. DO NOT OPEN. A.P.;
// the cabin doors C-38 .. C-51 with brass plates and the steward's chalk (C-49 wedged shut, C-47 burst open back
// against the wall, the BOAT DECK sign opposite it); three pieces of floating luggage; a linen cart jammed across;
// a burst steam riser; double fire doors with a hose tangled through their handles; the foot of the aft stairs
// with thirty-one chalk tally marks and C DECK CLEAR, A.P. beside them, and the stair shaft lit from the landing
// above (both ends of the corridor are lit surfaces, never a black void).
// Static geometry is merged per material with GeoBatch; textures are the cabin's painters (shared cache keys) plus
// paint.js. Light is painted per pixel from every lamp (materials.js) with one real shadow light (CorridorLights.js).
// Files: layout.js (derived numbers), materials.js, paint.js, build/ (shell, sealed door, door leaf),
// KnockDoor.js, Luggage.js, LinenCart.js, SteamJet.js, FireDoors.js, CorridorLights.js.
//
// Everything is authored in the CORRIDOR-LOCAL frame of config.js (origin = centre of the floor at mid-length,
// +X bow, +Y up, +Z starboard). The floor is flat at y = 0 and nothing the hero walks on has height. The level
// parents `group` under a room root that it tilts, so never assume the corridor is world-aligned.
//
// CONTRACT
//   new Corridor(game, opts?)          opts.shadows (default game.quality.shadows ?? QUALITY.shadows)
//   group: THREE.Group                 corridor-local frame
//   collision: CollisionWorld          walls ('wall'), the stern landing and the stairs ('stairs', a wall at the foot:
//                                      the climb is a cutscene), the bulkhead ('sealedDoor'), every shut cabin door
//                                      ('door', set in the wall), the doorways of C-47 / C-49 behind their leaves
//                                      ('doorway'), C-49's shut leaf ('knockDoor') and its leaf flung open
//                                      ('knockDoorOpen', enabled once it stands open), C-47's open leaf ('heroDoor'),
//                                      the luggage ('luggage', jumpable), the cart ('cart'), the fire doors ('fireDoor'
//                                      while shut, 'fireDoorOpen' the leaves against the walls once open), the steam
//                                      riser ('pipe'), the hose reel ('hoseReel'), the fire bucket ('bucket'); floor and
//                                      ceilings as camera-only boxes ('floor', 'ceiling'). collision.bounds is set.
//   anchors: { name: Object3D }        children of group; one per CORRIDOR.anchors entry (position, rotation.y = ry;
//                                      pellTop at its y) plus: sealedDoor sealedChalk knockDoor knockHandle wedgeSpot
//                                      heroDoor sign steam fireDoorHandles banister tally stairsTop landingLamp
//   doors: [{ n, x, side, group }]     every cabin door, CORRIDOR.doors order; x as BUILT (see layout.js: C-38 moves
//                                      aft of the fire doors), configX as in config. group: the working doors' hinge
//                                      pivots (C-47, C-49); for the shut ones an Object3D on the wall face at the door's
//                                      centre, facing the corridor (+Z of the Object3D points into the corridor).
//   door(n) -> that entry (or null)
//   knockDoor: KnockDoor               C-49 (KnockDoor.js)
//     group                            the hinge pivot of the leaf (it swings out into the corridor, +rotation.y)
//     wedge: Object3D                  its own object, child of group's parent
//     rattle(strength = 1)             someone tries the handle: the leaf judders
//     thud(strength = 1)               something heavy bumps it from inside: the leaf bows and shudders, dust
//     setWedge(k)                      0 driven home .. 1 worked loose: it rocks and backs out as k rises
//     pullWedge()                      it comes out (lies on the floor in front of the door); wedgeFree is then true
//                                      and the set never moves the wedge again: hide or reparent it freely
//     burstOpen()                      the leaf slams open outward and stays back against the wall
//     isOpen: boolean                  burst and (nearly) fully open
//     handle: {x, y, z}                the knob on the corridor side      wedgeSpot: {x, y, z}  the wedge's thick end
//   heroDoor                           C-47: { n, x, side, group (its leaf, open), angleDeg, isOpen: true }
//   sealedDoor: { group, leaks: [{ position: [x,y,z], direction: [x,y,z] }], chalk: {x, y, z} }
//                                      group: an Object3D at the bulkhead face, facing the corridor (-X); the door
//                                      itself is static set geometry. leaks: where water jets round the shut leaf.
//   luggage: [{ object, box }]         object: an Object3D with its origin on the floor under the piece (bob it by
//                                      setting object.position.y); box: its jumpable collider (tag 'luggage')
//   cart: { group, setPush(k), push }  LinenCart.js: 0 jammed .. 1 shouldered aside against the starboard wall;
//                                      setPush poses it at once and moves its colliders (at 1 they leave the way open)
//   steam: { setOn(bool), on, zone: { min, max }, origin: {x, y, z} }   SteamJet.js; zone is corridor-local
//   fireDoor: { group, setHose(k), setOpen(k), open, handles: {x, y, z} }   FireDoors.js: hose 1 tangled .. 0 off;
//                                      open 0 shut .. 1 both leaves swung aft; 'fireDoor' blocks until open >= 0.85
//   stairs: { group, banister: {x, y, z}, foot: {x, z} }   group: an Object3D at the foot facing up the stairs (aft)
//   tally: {x, y, z}                   centre of the chalk tally on the starboard wall
//   lights: CorridorLights             setLit(count), setFlicker(k), setShadowNear(x), lit, lamps: [{x, y, z}]
//                                      setLit(count): `count` lamps stay lit and the rest are dead, counted from the
//                                      BOW (setLit(8) all lit, setLit(5) the first three from the bow are dead);
//                                      setDead(count) says it the other way round. One real shadow light, at the lit
//                                      lamp nearest setShadowNear(x) (QUALITY.shadows honoured).
//   floodBounds                        = CORRIDOR.floodBounds
//   update(dt, time)                   springs, particles, lamp flicker; a no-op for dt <= 0 or NaN
//   dispose()                          releases every geometry, material and texture the set created
//
// ADDITIONS (beyond the contract)
//   atmosphere: { fog: { color, density }, background }   the FogExp2 the set is lit for (warm dark red, not black)
//   setCeilingVisible(bool)            hide the ceiling batch and the lamp globes (plan views, debug)
//   knockDoor.rockWedge(dir)           one kick of the wedge's rock spring (A / D) without moving it out
//   knockDoor.wedgeK, wedgePulled, wedgeFree, angleDeg, burst
//   lights.setFillNear(x)              send the second fill light to the lamp nearest x (the steward and his lantern)
//   lights.setDead(count), lights.levels, lights.spot / fills / ambient / globes / halos
//   cart.boxes, fireDoor.hose, fireDoor.leaves, steam.intensity, luggage[i].name / height / home
//   fx: ParticleSystem                 dust, paint flakes and splinters (the doors use it)
//   mats                               the set's materials (materials.js)
// =====================================================================================================

import * as THREE from 'three';
import { CORRIDOR, QUALITY } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { disposeObject } from '../../core/dispose.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { atlasRect } from '../cabin/paint.js';
import { makeCorridorMaterials } from './materials.js';
import { buildShell, bakeShell } from './build/shell.js';
import { buildSealedDoor, sealedLeaks, SEALED_CHALK } from './build/sealed.js';
import { buildLeaf, leafMatrix } from './build/leaf.js';
import { KnockDoor } from './KnockDoor.js';
import { buildLuggage } from './Luggage.js';
import { LinenCart } from './LinenCart.js';
import { SteamJet } from './SteamJet.js';
import { FireDoors } from './FireDoors.js';
import { CorridorLights } from './CorridorLights.js';
import { C, HZ, H, WT, D, PORT, STBD, SEALED, STAIRS, RUN, DOORS, LEAF, LAMPS, LANDING_LAMP, STEAM, FIRE, TALLY, SIGN, leafPivot } from './layout.js';

export { KnockDoor, LinenCart, SteamJet, FireDoors, CorridorLights };

/** The fog the set is lit for: warm dark red, so the far corridor fades into murk rather than black. */
export const ATMOSPHERE = { fog: { color: 0x1d0c09, density: 0.075 }, background: 0x120806 };

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Axis-aligned bounds (x, z) of a starboard leaf opened `deg` about its pivot. */
function leafBounds(pv, deg) {
  const m = leafMatrix(pv, deg);
  const min = { x: Infinity, z: Infinity };
  const max = { x: -Infinity, z: -Infinity };
  const v = new THREE.Vector3();
  for (const x of [0, D.width]) {
    for (const z of [-0.06, LEAF.thickness]) {
      v.set(x, 0, z).applyMatrix4(m);
      min.x = Math.min(min.x, v.x);
      min.z = Math.min(min.z, v.z);
      max.x = Math.max(max.x, v.x);
      max.z = Math.max(max.z, v.z);
    }
  }
  return { min, max };
}

export class Corridor {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'Corridor';
    this.collision = new CollisionWorld();
    this.anchors = {};
    this.floodBounds = CORRIDOR.floodBounds;
    this.atmosphere = ATMOSPHERE;
    this._t = 0;
    const shadows = opts.shadows ?? game?.quality?.shadows ?? QUALITY.shadows;

    const mats = (this.mats = makeCorridorMaterials({ width: D.width, height: D.height }));
    const setMat = (k) => mats.set[k];

    // ---- static set: shell and bulkhead (one batch), ceiling (its own, so plan views can hide it)
    const b = new GeoBatch();
    const c = new GeoBatch();
    buildShell(b, c);
    buildSealedDoor(b);
    bakeShell(b);
    bakeShell(c);
    this.staticMeshes = b.build(setMat, this.group, 'corridor');
    for (const m of this.staticMeshes) m.receiveShadow = true;
    this.ceiling = new THREE.Group();
    this.ceiling.name = 'Corridor:ceiling';
    this.group.add(this.ceiling);
    for (const m of c.build(setMat, this.ceiling, 'corridorCeiling')) m.receiveShadow = true;

    // ---- particles shared by the doors
    this.fx = new ParticleSystem({ capacity: 320, texture: spriteTexture('soft'), blending: 'normal' });
    this.fx.mesh.name = 'Corridor:fx';
    this.group.add(this.fx.mesh);

    // ---- colliders first (the moving pieces keep references to theirs)
    const boxes = this._buildCollision();

    // ---- C-47, burst open and flung back against the wall
    const hero = DOORS.find((d) => d.n === C.heroCabin);
    {
      const pv = leafPivot(hero.x);
      const g = new THREE.Group();
      g.name = `HeroDoor:C-${hero.n}`;
      g.position.set(pv.x, 0, pv.z);
      g.rotation.y = (LEAF.openDeg * Math.PI) / 180;
      const lb = new GeoBatch();
      buildLeaf(lb, hero.n);
      // the panel split and the torn latch edge (chapter 1's stage 3), on the cabin face that now faces the corridor
      lb.quad('atlas', '+z', 0.45, 1.05, LEAF.thickness + 0.0018, 0.3, 0.7, { rect: atlasRect('crackPanel'), spin: -0.4 });
      lb.quad('atlas', '+z', 0.66, 1.5, LEAF.thickness + 0.0015, 0.26, 0.62, { rect: atlasRect('crackPanel') });
      for (const m of lb.build(setMat, g, 'heroLeaf')) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      this.group.add(g);
      this.heroDoor = { n: hero.n, x: hero.x, side: hero.side, group: g, angleDeg: LEAF.openDeg, isOpen: true };
    }

    // ---- C-49, the knocking
    const knock = DOORS.find((d) => d.n === C.knockCabin);
    this.knockDoor = new KnockDoor(this, mats, this.fx, knock, { shut: boxes.knockShut, open: boxes.knockOpen });

    // ---- doors list
    this.doors = DOORS.map((d) => {
      let group;
      if (d.n === hero.n) group = this.heroDoor.group;
      else if (d.n === knock.n) group = this.knockDoor.group;
      else {
        group = new THREE.Object3D();
        group.name = `door:C-${d.n}`;
        group.position.set(d.x, 0, d.side * HZ);
        group.rotation.y = d.side > 0 ? Math.PI : 0;
        this.group.add(group);
      }
      return { n: d.n, x: d.x, configX: d.configX, side: d.side, group };
    });

    // ---- the bulkhead
    {
      const g = new THREE.Object3D();
      g.name = 'SealedDoor';
      g.position.set(SEALED.x, 0, 0);
      g.rotation.y = -Math.PI / 2;
      this.group.add(g);
      this.sealedDoor = { group: g, leaks: sealedLeaks(), chalk: { ...SEALED_CHALK } };
    }

    // ---- obstacles of the run aft
    this.luggage = buildLuggage(setMat, this.group, this.collision);
    this.cart = new LinenCart(setMat, this.group, this.collision);
    this.steam = new SteamJet(this.group);
    this.fireDoor = new FireDoors(mats, this.group, { shut: boxes.fireShut, open: boxes.fireOpen });

    // ---- the stairs
    {
      const g = new THREE.Object3D();
      g.name = 'Stairs';
      g.position.set(STAIRS.footX, 0, 0);
      g.rotation.y = -Math.PI / 2;
      this.group.add(g);
      this.stairs = {
        group: g,
        banister: { x: STAIRS.footX + 0.02, y: 1.05, z: HZ - 0.07 },
        foot: { x: STAIRS.footX, z: 0 },
        top: { x: STAIRS.topX, y: STAIRS.rise, z: 0 },
        rise: STAIRS.rise,
        run: STAIRS.footX - STAIRS.topX,
      };
    }
    this.tally = { x: TALLY.x, y: TALLY.y, z: TALLY.side * (HZ - 0.003) };

    // ---- lights
    this.lights = new CorridorLights(this.group, mats, { shadows });
    this.lights.setShadowNear(CORRIDOR.anchors.start.x);

    this._buildAnchors();
  }

  door(n) {
    return this.doors.find((d) => d.n === n) || null;
  }

  _buildCollision() {
    const col = this.collision;
    const box = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
    const L = STAIRS.landingX;
    const top = STAIRS.topY;
    const xEnd = SEALED.x;
    // side walls (the starboard one has the two working doorways)
    box([L - WT, 0, -HZ - WT], [xEnd + WT, top, -HZ], 'wall');
    const gaps = DOORS.filter((d) => d.n === C.heroCabin || d.n === C.knockCabin).map((d) => [d.x - D.width / 2, d.x + D.width / 2]).sort((a, z) => a[0] - z[0]);
    let s = L - WT;
    for (const [g0, g1] of gaps) {
      box([s, 0, HZ], [g0, top, HZ + WT], 'wall');
      box([g0, D.height, HZ], [g1, top, HZ + WT], 'wall');
      box([g0, 0, HZ + 0.06], [g1, D.height, HZ + WT], 'doorway');
      s = g1;
    }
    box([s, 0, HZ], [xEnd + WT, top, HZ + WT], 'wall');
    // the ends: the bulkhead at the bow, the landing's back wall and the stairs at the stern
    box([xEnd - SEALED.leafProud - 0.09, 0, -HZ], [xEnd + WT, H, HZ], 'sealedDoor');
    box([xEnd, 0, -HZ - WT], [xEnd + WT, top, HZ + WT], 'wall');
    box([L - WT, 0, -HZ - WT], [L, top, HZ + WT], 'wall');
    box([L, 0, -HZ], [STAIRS.footX, top, HZ], 'stairs');
    // camera-only floor and ceilings
    const cam = { blocksPlayer: false };
    box([L - WT, -0.5, -HZ - WT], [xEnd + WT, 0, HZ + WT], 'floor', cam);
    box([RUN.x0, H, -HZ - WT], [xEnd + WT, H + 0.5, HZ + WT], 'ceiling', cam);
    box([L - WT, top, -HZ - WT], [RUN.x0, top + 0.5, HZ + WT], 'ceiling', cam);
    // shut cabin doors, set in the walls
    for (const d of DOORS) {
      if (d.n === C.heroCabin || d.n === C.knockCabin) continue;
      const z0 = d.side > 0 ? HZ : -HZ - 0.02;
      box([d.x - D.width / 2, 0, z0], [d.x + D.width / 2, D.height, z0 + 0.02], 'door');
    }
    // C-49's leaf, shut, and flung open; C-47's leaf, open
    const kd = DOORS.find((d) => d.n === C.knockCabin);
    const kp = leafPivot(kd.x);
    const knockShut = box([kp.x, 0, kp.z - 0.006], [kp.x + D.width, D.height, kp.z + LEAF.thickness], 'knockDoor');
    const kb = leafBounds(kp, LEAF.openDeg);
    const knockOpen = box([kb.min.x - 0.02, 0, kb.min.z - 0.02], [kb.max.x + 0.02, D.height, STBD], 'knockDoorOpen', { enabled: false });
    const hp = leafPivot(DOORS.find((d) => d.n === C.heroCabin).x);
    const hb = leafBounds(hp, LEAF.openDeg);
    box([hb.min.x - 0.02, 0, hb.min.z - 0.02], [hb.max.x + 0.02, D.height, STBD], 'heroDoor');
    // fire doors: across the corridor while shut, along the walls once open
    const fireShut = box([FIRE.x - 0.07, 0, -HZ], [FIRE.x + 0.135, H, HZ], 'fireDoor');
    const depth = FIRE.post + FIRE.thick + 0.025;
    const fireOpen = [
      box([FIRE.x - FIRE.leafW - 0.03, 0, -HZ], [FIRE.x + 0.06, FIRE.leafH, -HZ + depth], 'fireDoorOpen', { enabled: false }),
      box([FIRE.x - FIRE.leafW - 0.03, 0, HZ - depth], [FIRE.x + 0.06, FIRE.leafH, HZ], 'fireDoorOpen', { enabled: false }),
    ];
    // fittings that stand out from the walls at body height
    box([STEAM.x - 0.07, 0, PORT], [STEAM.x + 0.07, H, PORT + 0.14], 'pipe');
    box([FIRE.reelX - 0.26, 0.9, PORT], [FIRE.reelX + 0.26, 1.62, PORT + 0.2], 'hoseReel');
    box([8.3 - 0.14, 0.85, STBD - 0.3], [8.3 + 0.14, 1.2, STBD], 'bucket');
    col.bounds = { minX: STAIRS.footX, maxX: xEnd - 0.05, minZ: -HZ, maxZ: HZ };
    return { knockShut, knockOpen, fireShut, fireOpen };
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
    for (const [name, a] of Object.entries(CORRIDOR.anchors)) anchor(name, a.x, a.y ?? 0, a.z ?? 0, a.ry ?? 0);
    const P = (p) => [p.x, p.y, p.z];
    anchor('sealedDoor', SEALED.x - SEALED.leafProud, 1.0, 0, -Math.PI / 2);
    anchor('sealedChalk', ...P(SEALED_CHALK), -Math.PI / 2);
    const kd = this.door(C.knockCabin);
    anchor('knockDoor', kd.x, 0, STBD, Math.PI);
    anchor('knockHandle', ...P(this.knockDoor.handle), Math.PI);
    anchor('wedgeSpot', ...P(this.knockDoor.wedgeSpot), Math.PI);
    anchor('heroDoor', this.heroDoor.x, 0, STBD, Math.PI);
    anchor('sign', SIGN.x, SIGN.y, SIGN.side * HZ, SIGN.side > 0 ? Math.PI : 0);
    anchor('steam', ...P(this.steam.origin), STEAM.side > 0 ? Math.PI : 0);
    anchor('fireDoorHandles', ...P(this.fireDoor.handles), Math.PI / 2);
    anchor('banister', ...P(this.stairs.banister), -Math.PI / 2);
    anchor('tally', ...P(this.tally), TALLY.side > 0 ? Math.PI : 0);
    anchor('stairsTop', STAIRS.topX, STAIRS.rise, 0, -Math.PI / 2);
    anchor('landingLamp', LANDING_LAMP.x, LANDING_LAMP.y, LANDING_LAMP.z);
  }

  setCeilingVisible(visible) {
    this.ceiling.visible = !!visible;
    this.lights.globes.visible = !!visible;
    this.lights.halos.visible = !!visible;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    this.group.updateWorldMatrix(true, false);
    this.knockDoor.update(h);
    this.cart.update(h);
    this.fireDoor.update(h);
    this.steam.update(h);
    this.fx.update(h);
    this.fx.mesh.visible = this.fx.count > 0;
    this.lights.update(h, finite(time) ? time : this._t, this.group.matrixWorld);
  }

  dispose() {
    this.knockDoor.dispose();
    this.cart.dispose();
    this.fireDoor.dispose();
    this.steam.dispose();
    this.fx.dispose();
    this.lights.dispose();
    // everything still under the group (static batches, the hero's leaf, the luggage), then the shared materials
    // and textures (the cabin's painters' textures included: three re-uploads them if the cabin is still in use)
    const tex = new Set(Object.values(this.mats.tex));
    tex.add(spriteTexture('soft'));
    tex.add(spriteTexture('smoke'));
    disposeObject(this.group);
    this.mats.dispose();
    for (const t of tex) t.dispose();
  }
}
