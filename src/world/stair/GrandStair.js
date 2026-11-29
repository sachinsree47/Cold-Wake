// =====================================================================================================
// GrandStair - the Part 4 set, "The Waterfall": the grand staircase hall of the S.S. Meridian, from B deck up to
// A deck in two flights with a half landing (STAIRCASE in config.js). 1958, the ship sinking by the bow: the sea has
// come in on A deck and pours down the stairs; the hall at their foot is already waist-deep and rising.
//
// A hall two decks high (ceiling STAIRCASE.ceiling), panelled in dark mahogany with gilt detail to a gilt band at
// 6 m, a cream and gilt coffered frieze and ceiling, a leaded-glass dome over the half landing with two panes broken
// out (their glass on the landing). From aft to bow: the double doors from the lift lobby, burst open and thrown back
// into the hall (beyond them the lobby, flooded, black, one dim red lamp); the marble hall floor under the sea, with
// what floated off it adrift (two chairs, the palm knocked out of its pot, a trunk, a small table, a hat: `floaters`);
// the first flight (12 steps of 0.17 by 0.3, oak treads with brass nosings, a crimson runner held by brass rods); the
// half landing with a tall cracked mirror (starboard) and the carved clock stopped at 11:52 (port); the second flight,
// whose middle a sideboard riding a surge tears out (`flight2`: the cavity under it, stringers, snapped carriages, the
// torn carpet); the second chandelier hanging low over that hole on a slipped chain from a cracked rose (`chandeliers
// .swinger`); the top landing with an arch in each side wall (port: a flooded passage; starboard: the open promenade
// deck and the night beyond it, `vista`) and the bow wall with the doors to A deck (A DECK board; beyond, the passage
// runs downhill into black water where a broken cable spits sparks: `passage`). On the treads and landings two
// banisters (wrought iron and gilt panels under a heavy mahogany rail, newel posts at each turn, a bronze figure
// holding a lamp on the port newel at the foot) bound the 3.8 m wide way up. Potted palms in heavy jardinieres stand
// in the water. The walking surface is EXACTLY profile.js: every tread top is at stairHeightAt(x).
// Static geometry is merged per material with GeoBatch (materials.js, paint.js, build/). Files: layout.js,
// StairWater.js, StairPool.js (the water: another hand), Floaters.js, Flight2.js, Chandeliers.js, Vista.js,
// ExitDoors.js, debris.js.
//
// Everything is authored in the STAIR-LOCAL frame of config.js (origin on the hall floor at the foot of the first
// flight's centre line, +X = bow = up the stairs, +Y up, +Z starboard). The level parents `group` under a room root
// that it tilts a little: the chandeliers keep hanging plumb and the vista's sea stays level in the world.
//
// CONTRACT
//   new GrandStair(game, opts?)        opts.shadows (default game.quality.shadows ?? QUALITY.shadows)
//   group: THREE.Group                 stair-local frame
//   collision: CollisionWorld          every box spans y -1 .. 10 unless said otherwise (the hero's collision is 2D):
//                                      the hall walls and the end walls ('wall'), the open doorway to the lobby
//                                      ('lobbyDoors', 1.8 m wide, 2.7 m clear: the dark beyond is not walked into;
//                                      camera rays pass it, and a camera-only 'wall' fills the wall over its head), the two burst leaves and
//                                      the planted palm in the hall ('prop'), the two banisters from the foot newel to
//                                      the bow wall ('banister', z from +-1.84 out to the walls; camera rays pass
//                                      them), the newel posts ('newel', to rail height), the hole in the second flight
//                                      ('gap', wall to wall from gap.x0 - 0.1 to gap.x1 + 0.1, enabled while broken;
//                                      camera rays pass it),
//                                      the A deck doors ('exit', blocks until exit.open >= 0.85), the passage beyond
//                                      them ('wall'); camera-only boxes (blocksPlayer false) under every tread, landing
//                                      and the hall floor ('stairs': under the gap's treads while whole, low in the
//                                      cavity while broken) and over the ceiling ('ceiling'). collision.bounds is set.
//                                      The floaters are NOT colliders: the level pushes them (floaters.push).
//   anchors: { name: Object3D }        children of group, y = the floor there, rotation.y = heading (0 = +Z, PI/2 = +X):
//                                      start (-2.5, 1.5 m in from the open lobby doors, room for a chase camera
//                                      behind, facing the bow), foot (-0.4),
//                                      landing (4.6), swingStand (gap.x0 - 0.25, on the near lip, facing the bow),
//                                      swingLand (STAIRCASE.swing.landX, on the top landing), top (9.9), vistaStand
//                                      (10.7, z 1.45 by the starboard banister, facing the starboard arch: ry 0),
//                                      exitStand (11.2); catchRail (ON the starboard handrail two thirds of the way up
//                                      the first flight: y = railY there, z = +stairHalfZ, facing the bow);
//                                      plus lobbyDoors exitDoors clock mirror figureLamp dome domeHole chandelierLanding
//                                      chandelierTop swingPivot archPort archStbd rose (points of interest)
//   water: StairWater                  { setFlow(k), flow, surge(strength = 1) -> id, surges: [{ id, x, strength }],
//                                      surgeSpeed (m/s, 5), depthAt(x), splash(x, z, strength), setGap?(on) }
//                                      (StairWater.js, another hand: setGap is called as water.setGap?.(broken))
//   pool: StairPool                    { setLevel(y), level } (StairPool.js); set to STAIRCASE.pool.start (0.95)
//   floaters: Floaters                 { items: [{ object, x, z, radius, kind }], setLevel(y), push(x, z, radius, vx,
//                                      vz) -> count, current: { x, z }, update(dt, time) } (Floaters.js). update()
//                                      below keeps them on the pool's level and updates them
//   flight2: Flight2                   { break() -> seconds, setBroken(bool), broken, gap: { x0, x1, yNear, yFar } }
//                                      (Flight2.js); both call water.setGap?.(broken) and switch the 'gap' collider
//   makeDebris(kind) -> { object, radius, height, kind, doors? }   kind 'chair' | 'trunk' | 'trolley' | 'sideboard';
//                                      object is added to group at the origin, its origin at its base centre
//                                      (debris.js). The sideboard's object is a Group with its two cupboard doors on
//                                      hinges (`doors`), which update() swings while it lives
//   disposeDebris(item)                removes it (its geometry is shared and freed by dispose())
//   chandeliers: Chandeliers           { setPower(k), setFlicker(k), swing(strength), landing, swinger (= top):
//                                      { pivot, length, drive(on), setAngle(rad), angle, grip, slip(strength),
//                                      fall() -> seconds, fallen } } (Chandeliers.js)
//   vista: Vista                       { rocket() -> seconds, flash, ... } (Vista.js)
//   exit: ExitDoors                    { group, setOpen(k), open } (ExitDoors.js)
//   passage                            { setSparks(k 0..1), sparks, light } (= exit.passage)
//   dome                               { hole: { x, y, z } }  the middle of the larger hole in the dome
//   rails: [{ z, x0, x1 }]             the two banisters' handrail lines (port first); railY(x) gives their height.
//                                      While flight2 is broken they have no rail over gap.x0 .. gap.x1
//   update(dt, time)                   water, pool, floaters, flight2, chandeliers, vista, exit and passage, the
//                                      sideboards' doors; a no-op for dt <= 0 or NaN
//   dispose()                          releases every geometry, material and texture the set created
//
// ADDITIONS (beyond the contract)
//   railY(x)                           top of the handrail over x (stair-local y)
//   water.surfaceAt(x) / pool.shoreX   (the water's own)
//   debris: Set of the live debris items
//   atmosphere: { fog: { color, density }, background }    the warm haze the set is lit for
//   mats                               the set's materials (materials.js)
// =====================================================================================================

import * as THREE from 'three';
import { QUALITY, STAIRCASE } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { spriteTexture } from '../../core/textures.js';
import { disposeObject } from '../../core/dispose.js';
import { RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeStairMaterials } from './materials.js';
import { buildHall, ROSE_TOP, LOBBY, PROMENADE } from './build/hall.js';
import { buildFlights, buildBalustrades, buildCavity, FIGURE_LAMP } from './build/flights.js';
import { StairWater } from './StairWater.js';
import { StairPool } from './StairPool.js';
import { Chandeliers } from './Chandeliers.js';
import { ExitDoors } from './ExitDoors.js';
import { Floaters } from './Floaters.js';
import { Flight2 } from './Flight2.js';
import { Vista } from './Vista.js';
import { debrisGeometry, DEBRIS_KINDS, DEBRIS_SIZE, SIDEBOARD_DOORS } from './debris.js';
import {
  HZ, SZ, X0, X1, CEIL, WALL, TREADS, FLATS, STAIR, DOME, CHAND, EXIT, LOBBY_DOORS, ARCHES, NEWELS, NEWEL_W, GAP, SWING, DOME_HOLE,
  railY, stairHeightAt,
} from './layout.js';

export { StairWater, StairPool, Chandeliers, ExitDoors, Floaters, Flight2, Vista, DEBRIS_KINDS };

/** The haze the set is lit for: warm and dark, so the far end of the hall fades into gold-brown murk, not black. */
export const ATMOSPHERE = { fog: { color: 0x1e140c, density: 0.028 }, background: 0x0c0806 };

const HALF_PI = Math.PI / 2;
const DEFAULT_ANCHORS = {
  start: { x: -2.5, z: 0.1, ry: HALF_PI },
  foot: { x: -0.4, z: 0, ry: HALF_PI },
  landing: { x: 4.6, z: 0, ry: HALF_PI },
  swingStand: { x: GAP.x0 - 0.25, z: 0, ry: HALF_PI },
  swingLand: { x: SWING.landX, z: 0, ry: HALF_PI },
  top: { x: 9.9, z: 0, ry: HALF_PI },
  vistaStand: { x: (ARCHES.x0 + ARCHES.x1) / 2, z: 1.45, ry: 0 },
  exitStand: { x: 11.2, z: 0, ry: HALF_PI },
};

export class GrandStair {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'GrandStair';
    this.collision = new CollisionWorld();
    this.anchors = {};
    this.atmosphere = ATMOSPHERE;
    this.debris = new Set();
    this._debrisGeo = new Map();
    this._t = 0;
    this._rng = new RNG(2911);
    const shadows = opts.shadows ?? game?.quality?.shadows ?? QUALITY.shadows;

    const mats = (this.mats = makeStairMaterials());
    const setMat = (k) => mats.set[k];

    // ---- static set: one batch, one mesh per material; the gap's pieces and the broken rail ends apart
    const b = new GeoBatch();
    const pieces = [];
    const edges = new GeoBatch();
    buildHall(b);
    buildFlights(b, pieces);
    buildBalustrades(b, pieces, edges);
    buildCavity(b);
    this.staticMeshes = b.build(setMat, this.group, 'stair');
    for (const m of this.staticMeshes) {
      const key = m.name.split(':')[1];
      m.receiveShadow = key !== 'lobby';
      m.castShadow = key === 'iron' || key === 'wood' || key === 'atlas';
    }
    // the bronze figure's lamp glass (glow only: a real light here would cost every pixel of the set a fifth light)
    {
      const lb = new GeoBatch();
      lb.geo('lamp', new THREE.SphereGeometry(0.07, 12, 9), { at: [FIGURE_LAMP.x, FIGURE_LAMP.y, FIGURE_LAMP.z], scale: [1, 1.15, 1] });
      this._lampMat = mats.bulb();
      this._lampMat.emissive.setRGB(1.3, 0.92, 0.5);
      lb.build(() => this._lampMat, this.group, 'figureLamp');
    }

    // ---- colliders
    this._buildCollision();

    // ---- the water, the pool, the things afloat
    this.water = new StairWater(this.group);
    this.pool = new StairPool(this.group);
    this.pool.setLevel(STAIRCASE.pool?.start ?? 0.95);
    this.water.setPool(this.pool.level);
    this.floaters = new Floaters(this.group, mats);
    this.floaters.setLevel(this.pool.level);
    this._buildLobbyWater();

    // ---- the second flight's middle, the chandeliers, the doors to A deck and the passage, the night outside
    const splash = (x, z, k) => this.water.splash(x, z, k);
    this.flight2 = new Flight2(this.group, mats, this.collision, pieces, edges, {
      level: () => this.pool.level,
      splash,
      onChange: (broken) => this.water.setGap?.(broken),
    });
    this.chandeliers = new Chandeliers(this.group, mats, {
      shadows,
      env: {
        floorAt: (x) => (this.flight2.broken && x > GAP.x0 && x < GAP.x1 ? 0 : stairHeightAt(x)),
        waterY: () => this.pool.level,
        holeOpen: () => this.flight2.broken,
        splash,
        column: (x, z, k) => this.water.column(x, z, k),
      },
    });
    this.exit = new ExitDoors(this.group, mats, this.collision);
    this.passage = this.exit.passage;
    this.vista = new Vista(this.group, { origin: { x: (ARCHES.x0 + ARCHES.x1) / 2, y: STAIR.topY, z: PROMENADE.z1 } });
    this.dome = { hole: { x: DOME_HOLE.x, y: DOME_HOLE.y, z: DOME_HOLE.z } };

    this.rails = [-1, 1].map((s) => ({ z: s * SZ, x0: NEWELS[0], x1: NEWELS[NEWELS.length - 1] }));
    this._buildAnchors();
  }

  railY(x) {
    return railY(x);
  }

  // ------------------------------------------------------------------------------------------ debris
  makeDebris(kind) {
    if (!DEBRIS_KINDS.includes(kind)) throw new Error(`GrandStair.makeDebris: unknown kind "${kind}" (${DEBRIS_KINDS.join(', ')})`);
    const geo = (k) => {
      let g = this._debrisGeo.get(k);
      if (!g) this._debrisGeo.set(k, (g = debrisGeometry(k)));
      return g;
    };
    const mesh = new THREE.Mesh(geo(kind), this.mats.set.atlas);
    mesh.name = `debris:${kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    let object = mesh;
    let doors = null;
    if (kind === 'sideboard') {
      object = new THREE.Group();
      object.name = 'debris:sideboard';
      object.add(mesh);
      doors = SIDEBOARD_DOORS.map((d, i) => {
        const pivot = new THREE.Group();
        pivot.name = `debris:sideboard:door${i}`;
        pivot.position.set(d.x, 0, d.dir > 0 ? d.z - 0.025 : d.z - 0.003);
        pivot.userData.dir = d.dir;
        const leaf = new THREE.Mesh(geo('sideboardDoor'), this.mats.set.atlas);
        leaf.castShadow = true;
        leaf.rotation.y = d.dir > 0 ? 0 : Math.PI;
        pivot.add(leaf);
        object.add(pivot);
        return pivot;
      });
    }
    this.group.add(object);
    const item = { object, radius: DEBRIS_SIZE[kind].radius, height: DEBRIS_SIZE[kind].height, kind };
    if (doors) {
      item.doors = doors;
      item._phase = this._rng.range(0, 6.28);
      this._swingDoors(item, 0);
    }
    this.debris.add(item);
    return item;
  }

  disposeDebris(item) {
    if (!item || !item.object) return;
    item.object.removeFromParent();
    this.debris.delete(item);
  }

  /** The sideboard's cupboard doors bang open and shut as it tumbles. */
  _swingDoors(item, t) {
    item.doors.forEach((p, i) => {
      const ph = item._phase + i * 1.9;
      const a = 0.25 + 0.95 * (0.5 + 0.5 * Math.sin(t * (2.3 + i * 0.7) + ph)) * (0.6 + 0.4 * Math.sin(t * 0.9 + ph * 2));
      p.rotation.y = p.userData.dir > 0 ? -a : a;
    });
  }

  // ------------------------------------------------------------------------------------------ collision
  _buildCollision() {
    const col = this.collision;
    const Y0 = -1;
    const Y1 = 10;
    const box = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
    // walls
    box([X0 - WALL, Y0, HZ], [X1 + WALL, Y1, HZ + WALL], 'wall');
    box([X0 - WALL, Y0, -HZ - WALL], [X1 + WALL, Y1, -HZ], 'wall');
    const ld = LOBBY_DOORS;
    box([X0 - WALL, Y0, -HZ - WALL], [X0, Y1, ld.z - ld.w / 2], 'wall');
    box([X0 - WALL, Y0, ld.z + ld.w / 2], [X0, Y1, HZ + WALL], 'wall');
    // the open doorway: the dark lobby beyond is not walked into
    // (the camera may stand back in the doorway, under its 2.7 m head: from there the hero, just in from the doors,
    // is seen with the hall ahead of him; above the head of the doorway the wall stops it)
    box([X0 - 0.3, Y0, ld.z - ld.w / 2], [X0 - 0.02, Y1, ld.z + ld.w / 2], 'lobbyDoors', { blocksCamera: false });
    box([X0 - 0.3, ld.h, ld.z - ld.w / 2], [X0, Y1, ld.z + ld.w / 2], 'wall', { blocksPlayer: false });
    // the burst leaves, thrown back into the hall
    for (const [s, deg] of [[-1, ld.openPort], [1, ld.openStbd]]) {
      const a = (deg * Math.PI) / 180;
      const hz = ld.z + s * (ld.w / 2);
      const ex = X0 + Math.sin(a) * (ld.w / 2);
      const ez = hz - s * Math.cos(a) * (ld.w / 2);
      box([X0, Y0, Math.min(hz, ez) - 0.03], [Math.max(ex, X0 + 0.06) + 0.03, ld.h, Math.max(hz, ez) + 0.03], 'prop');
    }
    const ez0 = EXIT.z - EXIT.w / 2;
    const ez1 = EXIT.z + EXIT.w / 2;
    box([X1, Y0, -HZ - WALL], [X1 + WALL, Y1, ez0], 'wall');
    box([X1, Y0, ez1], [X1 + WALL, Y1, HZ + WALL], 'wall');
    // the passage beyond the A deck doors
    const PW = 1.05;
    box([X1, Y0, EXIT.z - PW - WALL], [X1 + EXIT.depth, Y1, EXIT.z - PW], 'wall');
    box([X1, Y0, EXIT.z + PW], [X1 + EXIT.depth, Y1, EXIT.z + PW + WALL], 'wall');
    box([X1 + EXIT.depth, Y0, EXIT.z - PW - WALL], [X1 + EXIT.depth + WALL, Y1, EXIT.z + PW + WALL], 'wall');
    // the banisters: from the foot newel to the bow wall, out to the walls (camera rays pass them)
    const bx0 = NEWELS[0] - NEWEL_W / 2;
    for (const s of [-1, 1]) {
      const zIn = s * (SZ - 0.06);
      box([bx0, Y0, Math.min(zIn, s * HZ)], [X1, Y1, Math.max(zIn, s * HZ)], 'banister', { blocksCamera: false });
      for (const nx of NEWELS) {
        const base = stairHeightAt(nx);
        const top = nx === NEWELS[0] ? base + 1.22 : railY(nx) + 0.2;
        box([nx - NEWEL_W / 2 - 0.03, Y0, s * SZ - NEWEL_W / 2 - 0.03], [nx + NEWEL_W / 2 + 0.03, top, s * SZ + NEWEL_W / 2 + 0.03], 'newel');
      }
    }
    // the planted palm in the starboard corner of the hall (its heavy jardiniere stands in the water)
    box([-3.95, Y0, 1.5], [-2.85, 1.5, HZ], 'prop');
    // camera-only: the stairs are solid under every tread (the gap's are Flight2's), landing and the hall floor; the
    // ceiling
    const cam = { blocksPlayer: false };
    for (const t of TREADS) if (!(t.flight === 2 && t.index >= GAP.from && t.index < GAP.to)) box([t.x0, Y0, -HZ], [t.x1, t.y, HZ], 'stairs', cam);
    for (const f of FLATS) box([f.x0, Y0, -HZ], [f.x1, f.y, HZ], 'stairs', cam);
    box([X1, Y0, -1.2], [X1 + EXIT.depth, STAIR.topY, 1.2], 'stairs', cam);
    const dx0 = DOME.x - DOME.r;
    const dx1 = DOME.x + DOME.r;
    box([X0, CEIL, -HZ], [dx0, CEIL + 1, HZ], 'ceiling', cam);
    box([dx1, CEIL, -HZ], [X1, CEIL + 1, HZ], 'ceiling', cam);
    box([dx0, CEIL + DOME.rise, -HZ], [dx1, CEIL + DOME.rise + 1, HZ], 'ceiling', cam);
    col.bounds = { minX: X0 + 0.05, maxX: X1 + EXIT.depth - 0.1, minZ: -HZ, maxZ: HZ };
  }

  /** The black water standing in the lobby beyond the doors (at the pool's level), red under the lamp. */
  _buildLobbyWater() {
    const L = LOBBY;
    // near black, with the lamp's red lying on it below the lamp (vertex colour: it looks the same from anywhere)
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    mat.name = 'stair:lobbyWater';
    this.mats.track(mat);
    const len = L.x1 - L.x0;
    const g = new THREE.PlaneGeometry(len, L.halfZ * 2, 16, 10).rotateX(-Math.PI / 2);
    const P = g.attributes.position;
    const col = new Float32Array(P.count * 3);
    const cx = (L.x0 + L.x1) / 2;
    for (let i = 0; i < P.count; i++) {
      const d2 = (P.getX(i) + cx - L.lamp.x) ** 2 + (P.getZ(i) - L.lamp.z) ** 2;
      const k = 0.06 * Math.exp(-d2 / 1.2) + 0.008 * Math.exp(-d2 / 7);
      col.set([0.0012 + k, 0.0012 + k * 0.05, 0.0018 + k * 0.03], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.lobbyWater = new THREE.Mesh(g, mat);
    this.lobbyWater.name = 'stair:lobbyWater';
    this.lobbyWater.position.set(cx, this.pool.level, 0);
    this.group.add(this.lobbyWater);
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
    const defs = { ...DEFAULT_ANCHORS, ...(STAIRCASE.anchors || {}) };
    for (const [name, a] of Object.entries(defs)) anchor(name, a.x, a.y ?? stairHeightAt(a.x), a.z ?? 0, a.ry ?? 0);
    const cx = STAIR.f1x0 + ((STAIR.f1x1 - STAIR.f1x0) * 2) / 3;
    anchor('catchRail', cx, railY(cx), SZ, HALF_PI);
    anchor('lobbyDoors', X0, 0, LOBBY_DOORS.z, HALF_PI);
    anchor('exitDoors', X1, STAIR.topY, EXIT.z, -HALF_PI);
    anchor('clock', DOME.x, STAIR.landY + 2.03, -HZ + 0.15, 0);
    anchor('mirror', DOME.x, STAIR.landY + 1.55, HZ - 0.04, Math.PI);
    anchor('figureLamp', FIGURE_LAMP.x, FIGURE_LAMP.y, FIGURE_LAMP.z);
    anchor('dome', DOME.x, CEIL + DOME.rise, 0);
    anchor('domeHole', DOME_HOLE.x, DOME_HOLE.y, DOME_HOLE.z);
    anchor('chandelierLanding', CHAND.landing.x, CHAND.landing.y, CHAND.landing.z);
    anchor('chandelierTop', CHAND.top.x, CHAND.top.y, CHAND.top.z);
    anchor('swingPivot', SWING.pivot.x, SWING.pivot.y, SWING.pivot.z);
    anchor('rose', ROSE_TOP.x, ROSE_TOP.y, ROSE_TOP.z);
    anchor('archPort', (ARCHES.x0 + ARCHES.x1) / 2, STAIR.topY, -HZ, 0);
    anchor('archStbd', (ARCHES.x0 + ARCHES.x1) / 2, STAIR.topY, HZ, Math.PI);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = typeof time === 'number' && Number.isFinite(time) ? time : this._t;
    this.group.updateWorldMatrix(true, false);
    const lv = this.pool.level;
    this.water.setPool(lv);
    this.pool.setFlow(this.water.flow);
    this.water.update(h, t);
    this.pool.update(h, t);
    this.floaters.setLevel(lv);
    this.floaters.update(h, t);
    this.lobbyWater.position.y = lv;
    this.flight2.update(h, t);
    this.chandeliers.update(h, t, this.group.matrixWorld);
    this.vista.update(h, t, this.group.matrixWorld);
    this.mats.set.glass.emissiveIntensity = 0.55 + 1.1 * this.vista.flash;
    this.exit.update(h, t);
    for (const item of this.debris) if (item.doors) this._swingDoors(item, t);
  }

  dispose() {
    this.water.dispose();
    this.pool.dispose();
    this.floaters.dispose();
    this.flight2.dispose();
    this.chandeliers.dispose();
    this.exit.dispose();
    this.vista.dispose();
    for (const item of [...this.debris]) this.disposeDebris(item);
    for (const g of this._debrisGeo.values()) g.dispose();
    this._debrisGeo.clear();
    const tex = new Set(Object.values(this.mats.tex));
    for (const t of Object.values(this.water.tex || {})) tex.add(t);
    for (const k of ['soft', 'smoke', 'spark']) tex.add(spriteTexture(k));
    disposeObject(this.group);
    this.mats.dispose();
    for (const t of tex) t.dispose();
  }
}
