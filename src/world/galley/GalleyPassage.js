// =====================================================================================================
// GalleyPassage - the Part 5 set, "The Fire": the A deck passage of the S.S. Meridian from the grand staircase forward
// to the wireless room (GALLEY in config.js), 18 m long, 2.6 m wide, 2.4 m high. Winter 1958; the ship is down by
// the bow; the galley on the starboard side is burning.
//
// A first-class passage: mahogany dado under cream panelling, a brass handrail on both walls, a carpet runner on
// linoleum, a white boarded ceiling with deck beams, pipes and a cable tray, its lamp fittings dead but two. From aft
// to bow: the glazed double doors to the grand staircase (shut; its gold light and the water behind the glass); on
// the port wall the pantry door, the notice board askew, the FIRE HOSE recess (a red reel wound with flat canvas hose,
// the brass nozzle on its hook, FIRE stencilled above), the red fire main with the hand-wheel valve, a fire bucket;
// on the starboard wall THE GALLEY: its serving hatch with the shutter jammed half up and a counter of fallen
// crockery, through which the galley is seen on fire (the range under its hood, a rail of copper pans, tiled walls,
// shelves burning, a stockpot on its side), its door hanging off one hinge with flames rolling out of the head of the
// doorway and along the ceiling; the GALLEY board; an overturned tea trolley and broken china on the floor. At
// x = 11.5 the riveted steel BULKHEAD (FIRE DOOR - KEEP SHUT), its doorway full of fire and burning wreckage, blistered
// and sooted round it; its steel door open flat against the port wall beyond. Beyond: a darker, quieter stretch with a
// bench, a lifebelt, a WIRELESS ROOM sign, and at the bow end the wireless room's door, brass plate, lamplight in its
// transom and under it. Soot and scorching grow toward the fire (baked into the vertex colours, decals round the
// openings).
//
// LIGHT: every solid uses a stock Lambert / Phong material that answers to ordinary scene lights (the level's torch
// included); each also carries the smoke field (smokeField.js: the smoke between the eye and the surface). The fire is
// the light of the scene: two real flickering PointLights (Fire.js), no shadow maps; the two lamps (PassageLights.js)
// and a low hemisphere fill. Flames, smoke, steam, sparks and the jet are ShaderMaterials / particles. No light's
// `visible` is ever touched: off = intensity 0.
// Files: layout.js, paint.js, materials.js, smokeField.js, fxMaterial.js, build/ (geo, shell, props, galley, bulkhead),
// Smoke.js, Fire.js, Hose.js, Valve.js, Doors.js, PassageLights.js.
//
// PASSAGE-LOCAL frame: origin on the floor at the middle of the AFT end, +X = bow = the way on, +Y up, +Z starboard;
// the floor flat at y = 0; walls at z = +-GALLEY.halfZ. The level parents `group` under a room root that it tilts.
//
// CONTRACT
//   new GalleyPassage(game, opts?)      opts.shadows (default game.quality.shadows ?? QUALITY.shadows): whether the
//                                       set's meshes cast shadows (the set has no shadow light of its own)
//   group: THREE.Group                  passage-local frame
//   collision: CollisionWorld           2D for the hero: every box spans the full height. Tags: 'wall' (side and end
//                                       walls, the bulkhead either side of its doorway), 'fire' (across the doorway,
//                                       enabled while fire.level > 0.3), 'fireDoor' (the shut door, enabled while
//                                       fireDoor.open < 0.15), 'fireDoorLeaf' (the open leaf against the port wall,
//                                       while open > 0.85), 'wireless' (the bow door, until wirelessDoor.open >= 0.85),
//                                       'prop' (trolley, counter, galley door, valve, bucket, wreckage, bench);
//                                       'floor' / 'ceiling' camera-only. A way >= 1.2 m wide stays clear from the start
//                                       to the bulkhead and from it to the bow door. collision.bounds is set.
//   anchors: { name: Object3D }         children of group: one per GALLEY.anchors entry (position, rotation.y = ry),
//                                       plus reel nozzleHook valve hatch galleyDoor doorway fireDoor wirelessDoor
//                                       stairDoors (points of interest)
//   atmosphere: { fog: { color, density }, background }    the hot orange-brown haze the set is lit for
//   smoke: { setFloor(y), floor, setDensity(k), density, setBeyond(k), beyond }        Smoke.js
//                                       floor: the clear air's height (clamped 0.4 .. GALLEY.height); the smoke's soft
//                                       edge lies there (a little lower toward the fire: floorAt(x)); setDensity
//                                       0..1 overall; setBeyond 0..1 the smoke beyond the bulkhead
//   fire: { setLevel(k), level, flare(strength = 1), douse(x, y, z, strength = 1), light, galleyLight, plane }
//                                       Fire.js. setLevel: the DOORWAY fire (1 = nobody passes, 0 = knocked down:
//                                       charred, steaming, embers, small flames at the jambs; the middle and the top go
//                                       first). The galley burns unchanged. plane = the bulkhead's x.
//   hose: { setTaken(bool), taken, setNozzle(position, direction), setFlow(k), flow, jetEnd: Vector3,
//           hook: {x, y, z}, reel: {x, y, z} }                                      Hose.js
//                                       taken: setNozzle every frame with the hand's passage-local position and the
//                                       unit direction; the hose lies off the reel, down, along the floor, up into the
//                                       nozzle, never longer than GALLEY.hoseLength (beyond that the nozzle end is
//                                       drawn where the hose runs out: `clamped`, `end`; `reach` and limit() for the
//                                       level). jetEnd: where the jet first meets floor / wall / bulkhead plane /
//                                       ceiling (kept by update()).
//   valve: { setOpen(k), open, turn(angle), wheel: {x, y, z} }                     Valve.js (turn: absolute radians)
//   fireDoor: { setOpen(k), open }      Doors.js: 1 open flat against the port wall (bow side) .. 0 shut; poses at once
//   wirelessDoor: { setOpen(k), open }  Doors.js: the bow door; poses at once
//   lights: { setPower(k), setFlicker(k) }                                         PassageLights.js
//   update(dt, time)                    flames, smoke, sparks, jet, hose, lights; a no-op for dt <= 0 or NaN
//   dispose()                           releases every geometry, material and texture the set created
// Every setter ignores NaN and clamps out-of-range input.
//
// ADDITIONS (beyond the contract)
//   smoke.floorAt(x), smoke.densityAt(x, y), smoke.puffs, smoke.mesh
//   fire.flames, fire.particles { flames, sparks, steam, spray }, fire.wetness, fire.flaring, fire.setShut(k)
//   hose.reach, hose.limit(pos, out), hose.clamped, hose.end, hose.length, hose.points, hose.jetHit, hose.nozzle
//   valve.angle; fireDoor.box / openBox / pivot; wirelessDoor.box / pivot; lights.lamps, lights.ambient
//   injectSmoke(material)   put the smoke between the eye and any other material (the hero, the boy)
//   mats, staticMeshes
// =====================================================================================================

import * as THREE from 'three';
import { QUALITY, GALLEY } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { makeCanvasTexture, spriteTexture } from '../../core/textures.js';
import { disposeObject } from '../../core/dispose.js';
import { RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeGalleyMaterials } from './materials.js';
import { paintNoise3, paintFlame } from './paint.js';
import { makeSmokeUniforms, injectSmoke } from './smokeField.js';
import { buildShell, bakePassage } from './build/shell.js';
import { buildProps, GDOOR_LEAF } from './build/props.js';
import { buildGalley, bakeGalley } from './build/galley.js';
import { buildBulkhead, WRECK, HINGE } from './build/bulkhead.js';
import { Smoke } from './Smoke.js';
import { Fire } from './Fire.js';
import { Hose } from './Hose.js';
import { Valve } from './Valve.js';
import { FireDoor, WirelessDoor } from './Doors.js';
import { PassageLights } from './PassageLights.js';
import { L, HZ, H, WT, PORT, STBD, AFT, BOW, BH, HATCH, GDOOR, COUNTER, VALVE, RISER, BUCKET, TROLLEY, BENCH, WDOOR, REEL, HOOK, STAIR_DOORS } from './layout.js';

export { Smoke, Fire, Hose, Valve, FireDoor, WirelessDoor, PassageLights };

/** The haze the set is lit for: hot, orange-brown and close. */
export const ATMOSPHERE = { fog: { color: 0x2a160c, density: 0.055 }, background: 0x0c0604 };

const Y0 = -1;
const Y1 = 4;

export class GalleyPassage {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'GalleyPassage';
    this.collision = new CollisionWorld();
    this.anchors = {};
    this.atmosphere = ATMOSPHERE;
    this._t = 0;
    const shadows = opts.shadows ?? game?.quality?.shadows ?? QUALITY.shadows;
    this._noise = makeCanvasTexture('galley:noise', 256, 256, paintNoise3, { srgb: false });
    this._flameTex = makeCanvasTexture('galley:flame', 64, 128, paintFlame, { wrap: 'clamp', anisotropy: 1 });
    this._smokeU = makeSmokeUniforms(this._noise);
    const mats = (this.mats = makeGalleyMaterials(this._smokeU));
    const rng = new RNG(5005);

    // ---- static set: one batch (one mesh per material) and the glows
    const b = new GeoBatch();
    const g = new GeoBatch();
    buildShell(b);
    buildProps(b, g, rng);
    buildGalley(b, rng);
    buildBulkhead(b, rng);
    bakePassage(b);
    bakeGalley(b);
    this.staticMeshes = b.build((k) => mats.set[k], this.group, 'galley');
    for (const m of this.staticMeshes) {
      m.receiveShadow = true;
      m.castShadow = shadows && !/:(decal|glass|lino|ceiling)$/.test(m.name);
    }
    for (const m of g.build((k) => mats.set[k], this.group, 'galleyGlow')) m.renderOrder = 6;

    // ---- the living parts
    this.smoke = new Smoke(this.group, this._smokeU, { noise: this._noise });
    this.fire = new Fire(this.group, mats, this._smokeU, { noise: this._noise, flameTex: this._flameTex });
    this.hose = new Hose(this.group, mats, this._smokeU, { noise: this._noise });
    this.valve = new Valve(this.group, mats, { drops: this.fire.particles.spray });
    this._buildCollision();
    this.fireDoor = new FireDoor(this.group, mats, this.collision);
    this.wirelessDoor = new WirelessDoor(this.group, mats, this.collision);
    this.lights = new PassageLights(this.group, mats);
    this.fire.onLevel = () => this._sync();
    if (!shadows) this.group.traverse((o) => o.isMesh && (o.castShadow = false));
    this._buildAnchors();
    this._sync();
  }

  /** Put the smoke between the eye and another material (the hero's, the boy's). */
  injectSmoke(material) {
    return injectSmoke(material, this._smokeU, 'mix');
  }

  _sync() {
    this._fireBox.enabled = this.fire.level > 0.3;
  }

  _buildCollision() {
    const col = this.collision;
    const box = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
    // walls
    box([AFT - WT, Y0, PORT - WT], [BOW + WT, Y1, PORT], 'wall');
    box([AFT - WT, Y0, STBD], [BOW + WT, Y1, STBD + WT], 'wall');
    box([AFT - WT, Y0, PORT - WT], [AFT, Y1, STBD + WT], 'wall');
    box([BOW, Y0, PORT - WT], [BOW + WT, Y1, WDOOR.z - WDOOR.w / 2], 'wall');
    box([BOW, Y0, WDOOR.z + WDOOR.w / 2], [BOW + WT, Y1, STBD + WT], 'wall');
    box([BOW + 0.12, Y0, PORT], [BOW + 0.3, Y1, STBD], 'wall'); // the room beyond the door is not walked into
    // the bulkhead either side of its doorway; the fire across it
    box([BH.x0, Y0, PORT], [BH.x1, Y1, -BH.hz], 'wall');
    box([BH.x0, Y0, BH.hz], [BH.x1, Y1, STBD], 'wall');
    this._fireBox = box([BH.x0 - 0.25, Y0, -BH.hz], [BH.x1 + 0.12, Y1, BH.hz], 'fire');
    // props
    const T = TROLLEY;
    box([T.x - 0.55, Y0, T.z - 0.36], [T.x + 0.5, Y1, STBD], 'prop');
    box([COUNTER.x0, Y0, STBD - COUNTER.depth - 0.02], [COUNTER.x1, Y1, STBD], 'prop');
    box([GDOOR_LEAF.x0, Y0, GDOOR_LEAF.z0], [GDOOR_LEAF.x1, Y1, GDOOR_LEAF.z1], 'prop');
    box([VALVE.x - 0.14, Y0, PORT], [VALVE.x + 0.14, Y1, VALVE.z + 0.04], 'prop');
    box([BUCKET.x - BUCKET.r, Y0, PORT], [BUCKET.x + BUCKET.r, Y1, BUCKET.z + BUCKET.r], 'prop');
    for (const w of [WRECK.leaf, WRECK.heap, WRECK.dresser]) box([w.x0, Y0, w.z0], [w.x1, Y1, w.z1], 'prop');
    box([BENCH.x0, Y0, STBD - BENCH.depth], [BENCH.x1, Y1, STBD], 'prop');
    // camera-only floor and ceiling
    const cam = { blocksPlayer: false };
    box([AFT - WT, -0.5, PORT - WT], [BOW + WT, 0, STBD + WT], 'floor', cam);
    box([AFT - WT, H, PORT - WT], [BOW + WT, H + 0.5, STBD + WT], 'ceiling', cam);
    col.bounds = { minX: AFT + 0.05, maxX: BOW - 0.05, minZ: PORT + 0.02, maxZ: STBD - 0.02 };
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
    for (const [name, a] of Object.entries(GALLEY.anchors)) anchor(name, a.x, a.y ?? 0, a.z ?? 0, a.ry ?? 0);
    anchor('reel', REEL.x, REEL.y, PORT, 0);
    anchor('nozzleHook', HOOK.x, HOOK.y, HOOK.z, 0);
    anchor('valve', VALVE.x, VALVE.y, VALVE.z, 0);
    anchor('hatch', (HATCH.x0 + HATCH.x1) / 2, (HATCH.y0 + HATCH.y1) / 2, STBD, Math.PI);
    anchor('galleyDoor', (GDOOR.x0 + GDOOR.x1) / 2, 0, STBD, Math.PI);
    anchor('doorway', BH.x, 0, 0, -Math.PI / 2);
    anchor('fireDoor', HINGE.x, 0, HINGE.z, -Math.PI / 2);
    anchor('wirelessDoor', WDOOR.x, 0, WDOOR.z, -Math.PI / 2);
    anchor('stairDoors', AFT, 0, STAIR_DOORS.z, Math.PI / 2);
    void RISER;
    void HZ;
    void L;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = typeof time === 'number' && Number.isFinite(time) ? time : this._t;
    this.group.updateWorldMatrix(true, false);
    const fire = this.fire;
    const shut = 1 - Math.min(1, this.fireDoor.open / 0.15);
    fire.setShut(shut);
    fire.update(h, t);
    this._sync();
    // the smoke is lit by the fires (the doorway one with its level, and its flare)
    this.smoke.setGlow((0.25 + 0.75 * fire.level + fire.flaring) * (1 - 0.7 * shut), 1, this.lights.power * 0.8);
    this.smoke.update(h, t, this.group.matrixWorld);
    this.hose.update(h, t);
    this.valve.update(h, t);
    this.fireDoor.setGlow(0.6 + 0.6 * fire.level);
    this.lights.update(h, t);
  }

  dispose() {
    this.smoke.dispose();
    this.fire.dispose();
    this.hose.dispose();
    this.valve.dispose();
    this.fireDoor.dispose();
    this.wirelessDoor.dispose();
    this.lights.dispose();
    const tex = new Set(Object.values(this.mats.tex));
    tex.add(this._noise);
    tex.add(this._flameTex);
    for (const k of ['soft', 'smoke', 'spark']) tex.add(spriteTexture(k));
    disposeObject(this.group);
    this.mats.dispose();
    for (const tx of tex) tx.dispose();
  }
}
