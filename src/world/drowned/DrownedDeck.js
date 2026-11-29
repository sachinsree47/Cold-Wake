// =====================================================================================================
// DrownedDeck - the Part 5 set, "The Drowned Deck" (DROWNED in config.js; docs/story.md).
// 1958, the S.S. Meridian sinking by the bow at night. The first-class A deck passage from the grand staircase's doors
// forward; forward is DOWNHILL and the sea stands in it. Since WP30 (28 Nov 2026) the way on is a BOAT: the boy cannot
// swim, so the wardrobe that lies awash at the water's edge is heaved over on to its back and paddled down the flooded
// passage, through two bulkhead doorways, among the wreckage of A deck afloat in the dark, under a deck head that
// comes down to meet the water, to the lay-light well, whose glass is broken to climb out on to the deck above, beside
// the door marked WIRELESS. All of it is seen from ABOVE the water.
//
// THE PASSAGE (34 m, three compartments and a bit, 2.6 wide, 2.4 high). Mahogany dado, cream panels, a brass
// handrail both sides, ochre and oxblood linoleum with a red runner, lamps in frosted bowls under a white boarded deck
// head with beams and pipes, shut cabin doors with brass numbers. At the aft end the staircase doors stand open on a
// gold glimmer. On the port wall the WIRELESS sign (arrow forward), the fuse board (FuseBoard.js), a notice. A few
// metres on, the sea: its edge across the linoleum at x 7.6 (wet and dark behind it), deeper with every step; light
// things afloat at its edge (Props.js); the broken cable hanging into it, spitting (Cable.js); the wardrobe lying face
// down and aground at (10.4, -0.28), a door hanging off it, clothes trailing out of it (Boat.js). Three steel bulkheads
// (12, 19, 26) with flanged doorways (1.0 wide, top 1.95), their doors gone. In the second compartment two chairs, a
// suitcase, a cushion afloat, and a pipe torn from its hangers hanging low across it at x 17 (LOW_THINGS). In the third
// the ship's shop (port: its plate window gone, shelves, counter, hats on their stands, gowns on a rail), what has
// floated out of the cabins and the shop (a café table on its side, a cabin trunk, a deck chair, a chair, a lifebelt,
// bottles, hatboxes: Floaters.js), and the lay-light well over the passage (Laylight.js). NO human figures anywhere in
// the set (the owner, 29 Nov 2026: the shop's dummies were removed).
// Forward of the third bulkhead (under water, no longer visited or seen): the collapse, the galley, the stair in its
// own well, the landing.
// THE DECK ABOVE round the lay-light (Upper.js): a small panelled lobby (x 22.4 .. 27.6, floor 2.6, deck head 5.0), the
// lay-light standing in its floor as a raised glazed box with a brass rail round three sides, a lamp alight, a bench,
// a notice board, and in its forward wall the door marked WIRELESS (shut, warm light under it).
//
// THE WATER IS THE SET: Water.js (one surface, exactly waterModel.js; a real planar mirror from above), Spray.js
// (droplets and grit in the air), Bubbles.js. Green emergency lamps low on the walls (Lamps.js): in the second and third
// compartments one each side, under the water, glowing up through it and lighting what stands in it from below.
//
// LIGHT: stock Lambert / Phong materials that answer to scene lights. The set brings a very low hemisphere fill,
// three passage lamps (setMain), five green emergency lamps (setEmergency: wide spots thrown across the passage from
// low on the wall, so they light what stands in the water and not the whole deck head), the cable's spark light, a warm light
// under the WIRELESS door and the lobby's lamp (upper.setLamp): no shadows, eleven point / spot lights. The level
// brings the torch. Nothing toggles a light's `visible`.
//
// PASSAGE-LOCAL frame: origin on the floor at the middle of the aft end, +X bow, +Y up, +Z starboard; floor y = 0,
// deck head 2.4. The level tilts the root (trim 7 bow down, list 3); in this frame the sea is the tilted plane
// levelAt(x) = (x - line) * tan(7 deg). Things afloat (the boat, the floaters) sit level in the WORLD: the trim is
// taken out of their pose. Derived numbers: layout.js.
//
// CONTRACT
//   new DrownedDeck(game, opts?)       opts.shadows (default game.quality.shadows ?? QUALITY.shadows),
//                                      opts.reflect (default true in a browser: the water's planar mirror)
//   group                              passage-local frame
//   collision: CollisionWorld          2D colliders for someone walking or wading in the PASSAGE: walls ('wall'),
//                                      bulkheads round their open doorways ('bulkhead'), the shop front ('shop'), the
//                                      collapse ('collapse'), the galley ('galley'), the fuse cabinet ('fuse'), the stair
//                                      well ('stair'), the upper landing's walls ('landing'); camera-only floor and deck
//                                      heads. bounds set. (No wardrobe: it is the boat. The WIRELESS door is upper's.)
//   anchors: { name: Object3D }        start fuseStand edge (DROWNED.anchors, on the floor) and sign fuseBoard cable well
//                                      galleyHood stairFoot stairTop wirelessDoor (rotation.y = heading; wirelessDoor =
//                                      upper.anchors.doorStand, before the door on the deck above, facing it)
//   atmosphere: { fog: { color, density }, background, underwater: { fog: { color, density } } }
//   water: { setLine(x), line, levelAt(x), airAt(x, z) -> y | null, ripple(x, z, strength), isUnder(p), wellOpen }
//   cable: { setLive(k), live, anchor }
//   fuses: { switches: [{ id, label, anchor, pulled }], pull(id), reset(id), card: { text }, need: [3, 7, 11] }
//   lamps: { setMain(k), main, setEmergency(k), emergency }
//   pockets: [{ id, x0, x1, z0, z1, top, lip, open }]    well (open once the lay-light is broken), hood, stairwell, landing
//   solids: [{ id, min, max, enabled }]                    axis-aligned boxes (the door's is off while open >= 0.85)
//   resolveSphere(p, radius) -> p
//   bubbles(x, y, z, count = 6)
//   floorAt(x, z) -> y                 0 in the passage; a continuous line up the stair; RISE on the landing. (The deck
//                                      above round the lay-light is upper.floorY: the level's business.)
//   door: { setOpen(k), open }         the WIRELESS door, in the lobby's forward wall (it opens forward, into the room)
//   boat: {                            Boat.js: the wardrobe
//     object, setRighted(k), righted   0 as found: face down, awash and aground at (10.4, -0.32), heading 1.35 (askew),
//                                      the mirror door hanging off its starboard side, a gown and dinner jackets
//                                      trailing in the water; 1 on its back, open side up, afloat at boat.RIGHTED
//                                      (10.21, 0.52, same heading), empty, one door gone, the other folded flat against
//                                      its port side with its mirror out. Between, it rolls up on its side about its
//                                      starboard bottom edge (0..0.55) and over on to its back (water pours out). Poses
//                                      at once; resets place to RIGHTED.
//     place(x, z, yaw, opts = {})      afloat at (x, z) heading yaw (PI / 2 = bow forward): on the surface (levelAt) with
//                                      its freeboard and a slow bob. opts: roll (+ lowers port), pitch (+ lowers the
//                                      bow) radians added (clamped +-0.6), load 0..2 (freeboard 0.42 empty, 0.30 at 1 =
//                                      two aboard, 0.16 at 2 = swamped: pass 1 + bilge). Call every frame while it moves.
//     setBilge(k), bilge               0..1 water lying in it (a black glossy sheet at floor + 0.02 + 0.2 k, level in the
//                                      world; hidden at 0; setRighted resets it)
//     hat, setHat(where), hatMode      a silk top hat (brim 0.30, crown 0.19 x 0.16, `grip` child at the brim): 'boat'
//                                      on its side in the starboard stern corner, 'hand' (detached at the origin for the
//                                      level to parent), 'away'
//     bail(strength = 1)               a hatful over the starboard side from the stern: an arc breaking into drops, a
//                                      splash and ring about 0.6 m off the side
//     x, z, yaw, floorY, freeboard     floorY = passage y of its inside floor at its middle now
//     half: { length: 0.95, width: 0.43 }
//     anchors: { bow, stern, edge, sternEdge, paddleRest }  Object3Ds that move with it (children of the hull; read
//                                      them with getWorldPosition / getWorldQuaternion): bow on its floor 0.55 from
//                                      the bow end facing forward (a child sits there); stern on its floor 0.5 from the
//                                      stern end facing forward (an adult kneels there); edge the middle of the long
//                                      edge the hero heaves (as found: the top port edge, facing into it; it follows
//                                      setRighted); sternEdge the middle of the stern's top edge, facing forward;
//                                      paddleRest where the paddle lies on its floor (starboard of the middle)
//     paddle, setPaddle(where)         the torn-off door (0.88 x 0.36 x 0.02, brass knob; long axis +Y, a `grip` child at
//                                      the two-handed hold 0.3 up it): 'boat' lying at paddleRest, 'hand' (the level
//                                      parents / places it), 'away' (hidden)
//     wash(speed), splash(strength)    ripples off the bow and a wake by speed (m/s, call every frame); a splash beside it
//   }
//   floaters: {                        Floaters.js: afloat at the surface in compartments 2 and 3
//     items: [{ id, kind, x, z, radius, object }]   kind chair | suitcase | cushion | hatbox | table | trunk |
//                                      deckchair | lifebelt | bottles (never a figure): chair2 (13.4), chair, suitcase,
//                                      cushion (14.9 .. 17.9), hatbox (19.75), table (20.3, dead ahead of the second
//                                      doorway), bottles, trunk, deckchair, chair3, lifebelt (20.85 .. 23.2), hatbox2 (24.35)
//     shove(index, dx, dz, spin = 0), nearest(x, z, out?) -> { index, distance (to its edge) } | null,
//     update(dt, time) (set.update runs it), reset()
//   }
//   laylight: { anchor, hit() -> cracks, cracks, break() -> seconds, broken, rim }   Laylight.js (rim on the low forward lip, y 2.88)
//   upper: { collision, floorY: 2.6, anchors: { out, tom, doorStand }, setLamp(k), lamp }   Upper.js
//   lowThings: [{ x, z0, z1, y }]      things to duck under (y = underside): the pipe across compartment 2
//   THE CIRCUITS (Machinery.js; the fuse board's labels: 3 LIGHTING MAIN, 7 BILGE PUMP MOTOR, 11 W.T. DOOR MAGNET; the
//   conduits from the board to each are on the walls and the deck head):
//   wtDoor: {                          the second bulkhead's watertight door: a steel leaf 1.18 x 2.01 hinged on the
//                                      starboard jamb on the aft side (hinge x 18.885, z 0.59, foot y 0.03); open it is
//                                      swung back 120 degrees, its free edge against the starboard wall on the magnet
//                                      catch (brass box at x 17.86, y 1.62, z 1.24), the doorway wholly clear
//     setShut(k), shut                 0 open .. 1 shut in its frame (poses at once; NaN ignored, clamped)
//     release(), released              the magnet lets go: its keeper drops with sparks at the coil (visual only)
//     setLeak(k), leak                 0..1 sheets of water forced out of its upright seams, arcing aft into the sea,
//                                      strongest low down (shown only when shut)
//     surge(strength)                  forced open: a wave through the doorway (rings, spray)
//     anchor                           Object3D on the leaf's free edge about 0.5 m over the water (follows the water)
//     x                                its hinge's x
//   }                                  (no collider: the level stops the boat; the floaters keep off the leaf)
//   pump: { setRunning(on), running, x: 5.6, grating: { x: 7.45, z: -0.88 } }   the bilge pump on the port wall (x 5.6):
//                                      running = pilot lamp lit, gauge up, the motor shivering, the water drawn toward the
//                                      grating (once the sea is over it); stopped = all of it runs down, the grating
//                                      bubbles once. Walk collider 'pump'.
//   junction: { x: 7.15, y: 0.32, z: 1.3, floodLine, setFlooded(on), flooded }   the emergency lamps' junction box, low
//                                      on the starboard wall just aft of the water's edge (floodLine: the waterline at
//                                      which the sea reaches its foot, 5.6); flooded = a burst of sparks, its neon dies.
//                                      The green lamps themselves go out with lamps.setEmergency(0) (the level's call).
//   update(dt, time), dispose()        update is a no-op for dt <= 0 / NaN; dispose frees everything it made
// Every setter ignores NaN and clamps.
// ADDITIONS: water.airAt / isUnder, staticMeshes, mats, lampsObj (Lamps), cableObj (Cable), props, spray (Spray),
//   boatObj (Boat), floatersObj, laylightObj, upperObj
// =====================================================================================================

import * as THREE from 'three';
import { QUALITY, DROWNED } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { clamp } from '../../core/mathx.js';
import { spriteTexture } from '../../core/textures.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeDrownedMaterials } from './materials.js';
import { buildShell } from './build/shell.js';
import { buildShop, buildGalley, buildCollapse, buildStair } from './build/rooms.js';
import { buildSolids, resolveSphere, buildWalkColliders } from './solids.js';
import { Water } from './Water.js';
import { Bubbles } from './Bubbles.js';
import { Cable } from './Cable.js';
import { FuseBoard } from './FuseBoard.js';
import { Lamps } from './Lamps.js';
import { Boat, RIGHTED } from './Boat.js';
import { Floaters } from './Floaters.js';
import { Laylight, buildLaylightFrame } from './Laylight.js';
import { Upper, buildUpper } from './Upper.js';
import { Spray } from './Spray.js';
import { buildMachinery, WTDoor, Pump, Junction, WT, PUMP, JUNCTION } from './Machinery.js';
import { Props } from './Props.js';
import { POCKETS } from './waterModel.js';
import { RNG } from '../../core/mathx.js';
import { HZ, H, RISE, SIGN, FUSE, WELL, GALLEY, STAIR, WIRELESS_DOOR, LOW_THINGS, inStairBand, stairWalkAt } from './layout.js';

export const ATMOSPHERE = {
  fog: { color: 0x0b0907, density: 0.05 },
  background: 0x050403,
  underwater: { fog: { color: 0x041c16, density: 0.3 } },
};

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export class DrownedDeck {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'DrownedDeck';
    this.anchors = {};
    this.atmosphere = ATMOSPHERE;
    this._t = 0;
    const shadows = !!(opts.shadows ?? game?.quality?.shadows ?? QUALITY.shadows);
    const mats = (this.mats = makeDrownedMaterials());
    const rng = new RNG(2405);

    // ---- static set (one batch: one draw per material)
    const b = new GeoBatch();
    buildShell(b, rng);
    buildShop(b, rng);
    buildGalley(b, rng);
    buildCollapse(b, rng);
    buildStair(b);
    buildUpper(b);
    buildLaylightFrame(b);
    buildMachinery(b);
    this.cableObj = null;
    const fuses = new FuseBoard(this.group, b, { spark: (x, y, z, n) => this.cableObj?.spark(x, y, z, n) });
    // baked occlusion: darker toward the floor and in the corners of the deck head
    b.shade((x, y) => {
      const yy = y > RISE + 0.01 ? y - RISE : y;
      return 0.78 + 0.22 * Math.min(1, yy / 0.7) - (yy > 2.2 && yy < 2.42 ? 0.06 : 0);
    }, ['wainscot', 'wall', 'steel', 'tiles', 'paint', 'lino', 'wood']);
    this.staticMeshes = b.build((k) => mats.set[k], this.group, 'drowned');
    for (const m of this.staticMeshes) {
      m.receiveShadow = true;
      m.castShadow = shadows && !/:(glow|glass|atlas)$/.test(m.name);
      if (/:glow$/.test(m.name)) m.renderOrder = 6;
      if (/:glass$/.test(m.name)) m.renderOrder = 3;
    }

    // ---- collision (walking) and solids
    const col = (this.collision = new CollisionWorld());
    buildWalkColliders(col);
    col.addBox({ min: [FUSE.x - FUSE.w / 2 - FUSE.w - 0.05, -1, -HZ], max: [FUSE.x + FUSE.w / 2, 9, -HZ + 0.2], tag: 'fuse' });
    this.solids = buildSolids();
    const d = WIRELESS_DOOR;
    const doorSolid = { id: 'wirelessDoor', min: { x: d.x - 0.06, y: RISE, z: d.z - d.w / 2 }, max: { x: d.x + 0.04, y: RISE + d.h, z: d.z + d.w / 2 }, enabled: true };
    this.solids.push(doorSolid);

    // ---- the water and what is on it
    const water = (this._water = new Water(this.group, { reflect: opts.reflect }));
    this.spray = new Spray(this.group, water);
    this._bubbles = new Bubbles(this.group, water);
    const cable = (this.cableObj = new Cable(this.group, water, { bubbles: this._bubbles }));
    const lamps = (this.lampsObj = new Lamps(this.group, mats.tex.atlas, mats.world));
    this.props = new Props(this.group, water, { metal: mats.tex.metal });
    const boat = (this.boatObj = new Boat(this.group, { wood: mats.tex.wood, metal: mats.tex.metal }, water, this.spray));
    const fl = (this.floatersObj = new Floaters(this.group, water));
    const upper = (this.upperObj = new Upper(this.group));
    // the circuits' machinery: the W.T. door (11), the bilge pump (7), the emergency lamps' junction box
    col.addBox({ min: [PUMP.x - 0.4, -1, -HZ], max: [PUMP.x + 0.4, 9, -HZ + 0.36], tag: 'pump' });
    this._jetTex = boat.foamTex.clone();
    this._drawTex = boat.foamTex.clone();
    const sparks = (x, y, z, n) => this.cableObj.spark(x, y, z, n);
    const doorSeg = { ax: 0, az: 0, bx: 0, bz: 0, half: 0.05 };
    fl.segments.push(doorSeg);
    const wtd = (this.wtDoorObj = new WTDoor(this.group, { paint: mats.set.paint, brass: mats.set.brass, atlas: mats.set.atlas, water, spray: this.spray, sparks, segment: doorSeg, foamTex: this._jetTex }));
    const pump = (this.pumpObj = new Pump(this.group, { paint: mats.set.paint, brass: mats.set.brass, atlas: mats.set.atlas, water, bubbles: (x, y, z, n) => this._bubbles.emit(x, y, z, n), foamTex2: this._drawTex }));
    const jb = (this.junctionObj = new Junction(this.group, { water, sparks }));
    const lay = (this.laylightObj = new Laylight(this.group, { paint: mats.set.paint, water, spray: this.spray, boat, onBreak: () => this._openWell() }));
    this.fuses = fuses;

    // ---- the WIRELESS door: a mahogany leaf hinged on its port jamb in the lobby's forward wall, opening forward
    {
      const leafG = new THREE.BoxGeometry(0.045, d.h - 0.02, d.w - 0.02).translate(0.0225, (d.h - 0.02) / 2, (d.w - 0.02) / 2);
      this._doorMat = new THREE.MeshPhongMaterial({ map: mats.tex.wood, color: 0x7a3a22, specular: 0x3a2414, shininess: 40 });
      this._doorMat.name = 'drowned:wirelessDoor';
      this._doorLeaf = new THREE.Mesh(leafG, this._doorMat);
      this._doorLeaf.name = 'WirelessDoor';
      this._doorLeaf.position.set(d.x - 0.04, RISE + 0.01, d.z - d.w / 2 + 0.01);
      this.group.add(this._doorLeaf);
    }

    const self = this;
    this.water = {
      get line() {
        return water.line;
      },
      get wellOpen() {
        return water.wellOpen;
      },
      setLine(x) {
        if (!finite(x)) return;
        water.setLine(x);
        mats.world.uLine.value = water.line;
      },
      levelAt: (x) => water.levelAt(x),
      airAt: (x, z) => water.airAt(x, z),
      ripple: (x, z, s = 1) => water.ripple(x, z, s),
      isUnder: (p) => water.isUnder(p),
    };
    this.cable = {
      anchor: cable.anchor,
      get live() {
        return cable.live;
      },
      setLive: (k) => cable.setLive(k),
    };
    this.lamps = {
      get main() {
        return lamps.main;
      },
      get emergency() {
        return lamps.emergency;
      },
      setMain: (k) => lamps.setMain(k),
      setEmergency: (k) => lamps.setEmergency(k),
    };
    this.pockets = POCKETS.map((p) => ({ ...p }));
    this.boat = {
      object: boat.object,
      RIGHTED: { x: RIGHTED.x, z: RIGHTED.z, ry: RIGHTED.ry },
      get righted() {
        return boat.righted;
      },
      setRighted: (k) => boat.setRighted(k),
      place: (x, z, yaw, o) => boat.place(x, z, yaw, o),
      get x() {
        return boat.x;
      },
      get z() {
        return boat.z;
      },
      get yaw() {
        return boat.yaw;
      },
      get floorY() {
        return boat.floorY;
      },
      get freeboard() {
        return boat.freeboard;
      },
      half: boat.half,
      anchors: boat.anchors,
      paddle: boat.paddle,
      get paddleMode() {
        return boat.paddleMode;
      },
      setPaddle: (w) => boat.setPaddle(w),
      get bilge() {
        return boat.bilge;
      },
      setBilge: (k) => boat.setBilge(k),
      hat: boat.hat,
      get hatMode() {
        return boat.hatMode;
      },
      setHat: (w) => boat.setHat(w),
      bail: (s) => boat.bail(s),
      wash: (s) => boat.wash(s),
      splash: (s) => boat.splash(s),
    };
    this.floaters = {
      items: fl.items,
      shove: (i, dx, dz, spin) => fl.shove(i, dx, dz, spin),
      nearest: (x, z, out) => fl.nearest(x, z, out),
      update: (dt, t) => fl.update(dt, t),
      reset: () => fl.reset(),
    };
    this.laylight = {
      anchor: lay.anchor,
      rim: lay.rim,
      get cracks() {
        return lay.cracks;
      },
      get broken() {
        return lay.broken;
      },
      hit: () => lay.hit(),
      break: () => lay.break(),
    };
    this.upper = {
      collision: upper.collision,
      floorY: upper.floorY,
      anchors: upper.anchors,
      get lamp() {
        return upper.lamp;
      },
      setLamp: (k) => upper.setLamp(k),
    };
    this.lowThings = LOW_THINGS.map((t) => ({ ...t }));
    this.wtDoor = {
      get shut() {
        return wtd.shut;
      },
      get leak() {
        return wtd.leak;
      },
      get released() {
        return wtd.released;
      },
      setShut: (k) => wtd.setShut(k),
      release: () => wtd.release(),
      setLeak: (k) => wtd.setLeak(k),
      surge: (s) => wtd.surge(s),
      anchor: wtd.anchor,
      x: WT.hinge.x,
    };
    this.pump = {
      get running() {
        return pump.running;
      },
      setRunning: (on) => pump.setRunning(on),
      x: PUMP.x,
      grating: { ...PUMP.grating },
    };
    this.junction = {
      x: JUNCTION.x,
      y: JUNCTION.y,
      z: JUNCTION.z,
      floodLine: jb.floodLine,
      get flooded() {
        return jb.flooded;
      },
      setFlooded: (on) => jb.setFlooded(on),
    };
    this.door = {
      open: 0,
      setOpen(k) {
        if (!finite(k)) return;
        this.open = clamp(k);
        self._doorLeaf.rotation.y = this.open * 1.75; // swings forward, into the room
        const shut = this.open < 0.85;
        upper.doorBox.enabled = shut;
        doorSolid.enabled = shut;
      },
    };
    this.door.setOpen(0);
    this.water.setLine(DROWNED.waterline);

    this._buildAnchors();
    if (!shadows) this.group.traverse((o) => o.isMesh && (o.castShadow = false));
  }

  _openWell() {
    this._water.setWellOpen(true);
    const p = this.pockets.find((q) => q.id === 'well');
    if (p) p.open = true;
  }

  bubbles(x, y, z, count = 6) {
    return this._bubbles.emit(x, y, z, count);
  }

  resolveSphere(p, radius) {
    return resolveSphere(this.solids, p, radius);
  }

  floorAt(x, z) {
    if (!finite(x) || !finite(z)) return 0;
    if (inStairBand(x, z)) return stairWalkAt(x); // (RISE on the landing, 0 at the foot: it clamps)
    return 0;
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
    for (const [name, a] of Object.entries(DROWNED.anchors)) anchor(name, a.x, 0, a.z ?? 0, a.ry ?? 0);
    anchor('sign', SIGN.x, SIGN.y, SIGN.z + 0.02, 0);
    anchor('fuseBoard', FUSE.x, FUSE.y, FUSE.z + 0.06, 0);
    this.anchors.cable = this.cable.anchor;
    anchor('well', (WELL.x0 + WELL.x1) / 2, H, 0, 0);
    anchor('galleyHood', (GALLEY.hood.x0 + GALLEY.hood.x1) / 2, GALLEY.hood.lip, (GALLEY.hood.z0 + GALLEY.hood.z1) / 2, 0);
    anchor('stairFoot', STAIR.foot + 0.45, 0, STAIR.zc, -Math.PI / 2);
    anchor('stairTop', STAIR.top - 0.3, RISE, STAIR.zc, -Math.PI / 2);
    this.anchors.wirelessDoor = this.upper.anchors.doorStand;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = finite(time) ? time : this._t;
    this.mats.world.uTime.value = t;
    const c = this.cableObj;
    c.update(h, t);
    this.fuses.update(h);
    this.lampsObj.update(h, t);
    this.upperObj.update(h, t);
    this.laylightObj.setLamp(this.upperObj.lamp);
    this._water.setLights({ main: this.lampsObj.main, emergency: this.lampsObj.emergency, door: 1, spark: [c.light.position.x, c.light.position.y, c.light.position.z, c.flash] });
    this._water.update(h, t);
    this.wtDoorObj.update(h, t);
    this.pumpObj.update(h, t);
    this.junctionObj.update(h, t);
    this.floatersObj.update(h, t);
    this.boatObj.update(h, t);
    this.laylightObj.update(h, t);
    this.spray.update(h);
    this._bubbles.update(h, t);
    this.props.update(h, t);
  }

  dispose() {
    this.cableObj.dispose();
    this.fuses.dispose();
    this.lampsObj.dispose();
    this._water.dispose();
    this.spray.dispose();
    this._bubbles.dispose();
    this.boatObj.dispose();
    this.floatersObj.dispose();
    this.wtDoorObj.dispose();
    this.pumpObj.dispose();
    this.junctionObj.dispose();
    this._jetTex.dispose();
    this._drawTex.dispose();
    this.laylightObj.dispose();
    this.upperObj.dispose();
    this.props.dispose();
    this._doorLeaf.geometry.dispose();
    this._doorMat.dispose();
    for (const m of this.staticMeshes) m.geometry.dispose();
    this.mats.dispose();
    spriteTexture('spark').dispose();
    spriteTexture('soft').dispose();
    this.group.removeFromParent();
  }
}
