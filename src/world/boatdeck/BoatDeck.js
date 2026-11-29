// =====================================================================================================
// BoatDeck - the Part 7 set, "The Last Boat": the starboard side of the S.S. Meridian's boat deck at night (BOATDECK
// in config.js), 47 m from the stern rail (x = -30) forward to the drop to the well deck (x = +17), 5.2 m wide.
// Winter 1958; she is down by the bow and leaning to starboard; every boat but one has gone.
// (Rebuilt for WP36: the hero comes out FORWARD and goes up the deck; the chairs slide; the davits have long arms a man
// can go out along; the funnel and a collapsible on the roof come down at the end.)
//
// What is on it, aft to forward. The STERN RAIL (taffrail) across the deck with the ensign hanging off its staff, a
// lifebuoy, mooring bitts and a coiled hawser. Along the outboard side an open rail (white stanchions, three wires,
// a teak top rail) over a steel waterway with scuppers; five pairs of EMPTY DAVITS (three aft of the last boat, two
// forward of the stair door), each a short post and a long straight arm out over the side, their falls run out and
// hanging down the ship's side, swinging; the keel chocks the boats sat in; the rocket socket at x -13.2 with the spent
// box of signals; between x -9.2 and -0.6 the LAST BOAT swung out on her pair (the rail unshipped there), hanging
// crooked: her forward fall is jammed in its head block. Under the deck edge the ship's side goes down 19 m: white
// plating, the promenade deck's long openings, B deck's windows, the gold line, then the dark hull with its rows of
// portholes, some lit. Along the inboard side the white riveted deckhouse wall with its row of square windows (some
// lit), nine deck lamps (three still burning), ventilator cowls, a skylight, the LIFEBELTS locker standing open and
// empty, the fire buckets, benches, a lashed stack of folded deck chairs (x -2.4) and loose ones about the deck; at
// x 2.6 the steel STAIR DOOR with its slide bolts, the stairwell behind it; at x 14.2 the START DOOR (the passage from
// the wireless room). On the roof over the after deck a COLLAPSIBLE boat lashed by the edge. Over the wall the roof
// edge with its handrail and, behind, the FUNNEL with its stays and a steam pipe roaring. At x 17 the forward rail and
// the drop to the well deck (its hatch, its bulwark, the foremast). Caulked teak planking, wet.
//
// LIGHT: every solid uses a stock Lambert / Phong material that answers to the scene's lights: the Seascape's moon and
// fill (the level's), three warm deck lamps (DeckLights), the rocket's burst light (DeckRocket) and the lantern. The
// windows / portholes are emissive. Water films, foam, spray, steam, the rocket and the glows are shader / additive.
// No light's `visible` is ever touched (off = intensity 0); no light casts a shadow map. Static geometry is one
// GeoBatch (one mesh per material). Seeded RNG only.
// Files: layout.js, paint.js, materials.js, build/ (geo, deck, side, house, davits, lifeboat), Boat.js, Falls.js,
// StairDoor.js, StartDoor.js, Chairs.js, DeckRocket.js, DeckLights.js, Lantern.js, Water.js, Funnel.js, Loose.js.
//
// DECK-LOCAL frame: origin on the planking, +X = bow (downhill), +Y up, +Z starboard = outboard. The deck is flat at
// y = 0; the deckhouse wall is at z = -halfZ, the ship's rail at z = +halfZ. The level tilts and sinks the room.
//
// CONTRACT
//   new BoatDeck(game, opts?)           opts.shadows (default game.quality.shadows ?? QUALITY.shadows): whether the
//                                       set's meshes cast shadows (the set has no shadow light of its own)
//   group: THREE.Group                  deck-local frame
//   collision: CollisionWorld           2D for the hero (a circle, radius 0.28, boxes in the band 0.05 .. 1.7): every
//                                       box has the full height. Tags 'wall' (the deckhouse, and the stairwell behind
//                                       the stair door), 'rail' (outboard, stern, forward), 'gap' (the deck edge where
//                                       the rail is unshipped for the boat: the same line as the rail), 'startDoor'
//                                       (always: nobody goes back in), 'stairDoor' (blocks while open < 0.85 and it
//                                       has not burst), 'davit', 'prop'; 'deck' camera-only (blocksPlayer false).
//                                       A way >= 1.8 m wide stays clear the whole length. collision.bounds is set.
//   anchors: { name: Object3D }         children of group: one per BOATDECK.anchors entry (position, rotation.y = ry);
//                                       plus boatSeat (kept on boat.seat's pose every frame), rocket (the socket, at
//                                       deck level), stairDoor (its middle, at deck level, facing out), sternRail
//                                       (facing aft), funnel (the middle of its top, as it stands at first)
//   lights: { setPower(k), setFlicker(k) }   DeckLights: the three live deck lamps, the lit windows and portholes
//   chairs                              Chairs (see Chairs.js): the loose deck chairs, live (launch, update, items)
//   rocket: { fire() -> seconds, fired, burstLight }      DeckRocket
//   boat: { group, setTilt(k), tilt, setLower(k), lower, setSwing(m), swing, drop, jolt(strength = 1), seat: Object3D,
//           away(), isAway }       Boat (see Boat.js). seat: origin where the boy SITS, +Z the way he faces
//   stairDoor: { setOpen(k), open, buck(strength = 1), leak(k), setBolt(which, k), bolts: { top, bottom }, burst(),
//                burstOpen }        StairDoor: hinged on its aft jamb, opens outward onto the deck; the bolts are on
//                                   the outside. setOpen is ignored once it has burst (it stays thrown wide)
//   lantern: { object: Object3D, light, setLit(k) }       Lantern: origin at its bail handle
//   wash: { setLine(x), line }          Water: everything forward of deck-local x is awash; x >= bowX hides it
//   funnel                              Funnel (see Funnel.js): fall(), angle, down, stays, top(), steamTop()
//   loose                               Loose (see Loose.js): the collapsible on the roof; release(), x, z, state
//   jam: { set(k), freed }              the riding turn of rope jammed in the forward head block of the last boat:
//                                       k 0 jammed .. 1 knocked out (it falls away); freed once k reaches 1
//   update(dt, time)                    a no-op for dt <= 0 or NaN
//   setSlope(ax, az)                    the slope's pull along the deck (m/s^2), for the chairs (the level's)
//   dispose()                           releases every geometry, material and texture the set created
// Every setter ignores NaN and clamps out-of-range input.
//
// ADDITIONS (beyond the contract)
//   startDoor: { setOpen(k), open }     the door the hero and the boy come out of (StartDoor.js)
//   boat.sternEnd / bowEnd / hooks / lanternPos / swingOut / hull     (Boat.js)
//   stairDoor.leakLevel, angle, bucking, pivot;  rocket.flash, burstAt, muzzle
//   lights.lamps, glows;  lantern.lit, flameY;  falls (Falls.js);  water (Water.js: spray, door, setLight)
//   fx { sparks, smoke }: the set's two other particle systems (launch sparks; steam and rocket smoke)
//   mats, staticMeshes, down (the world's down in deck-local terms, refreshed by update)
//   davitHead(which = 'fwd', out), davitRoot(which, out)   deck-local points: the top of the arm's head / root
// =====================================================================================================

import * as THREE from 'three';
import { QUALITY, BOATDECK } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { disposeObject } from '../../core/dispose.js';
import { RNG } from '../../core/mathx.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeDeckMaterials } from './materials.js';
import { noiseTexture, foamTexture } from './paint.js';
import * as LY from './layout.js';
import { buildDeck } from './build/deck.js';
import { buildSide } from './build/side.js';
import { buildHouse } from './build/house.js';
import { buildDavits, headBlock } from './build/davits.js';
import { Boat } from './Boat.js';
import { Falls } from './Falls.js';
import { StairDoor } from './StairDoor.js';
import { StartDoor } from './StartDoor.js';
import { Chairs } from './Chairs.js';
import { DeckRocket } from './DeckRocket.js';
import { DeckLights } from './DeckLights.js';
import { Lantern } from './Lantern.js';
import { Water } from './Water.js';
import { Funnel } from './Funnel.js';
import { Loose } from './Loose.js';

export { Boat, Falls, StairDoor, StartDoor, Chairs, DeckRocket, DeckLights, Lantern, Water, Funnel, Loose };

const { AFT, BOW, HZ, WALL } = LY;
const Y0 = -1;
const Y1 = 4;

const _v = new THREE.Vector3();
const _inv = new THREE.Matrix4();

export class BoatDeck {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'BoatDeck';
    this.collision = new CollisionWorld();
    this.anchors = {};
    this._t = 0;
    const shadows = (this.shadows = opts.shadows ?? game?.quality?.shadows ?? QUALITY.shadows);
    const mats = (this.mats = makeDeckMaterials());
    mats.tex.noise = noiseTexture();
    mats.tex.foam = foamTexture();
    const rng = (this.rng = new RNG(7007));
    this.down = new THREE.Vector3(0, -1, 0);
    this._ax = 0;
    this._az = 0;

    // ---- the static set: one batch, one mesh per material
    const b = new GeoBatch();
    buildDeck(b, rng);
    buildSide(b, rng);
    const house = (this._house = buildHouse(b, rng));
    buildDavits(b, rng);
    this._bake(b);
    this.staticMeshes = b.build((k) => mats.set[k], this.group, 'boatdeck');
    for (const m of this.staticMeshes) {
      m.receiveShadow = true;
      m.castShadow = shadows && !/:(deck|hull|plate|lit|glass|atlas)$/.test(m.name);
    }
    this._buildCollision();

    // ---- particles: spray (Water), sparks, smoke and steam
    this.fx = {
      rng,
      sparks: new ParticleSystem({ capacity: 220, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 13 }),
      smoke: new ParticleSystem({ capacity: 320, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 11 }),
    };
    this.fx.sparks.mesh.name = 'fx:sparks';
    this.fx.smoke.mesh.name = 'fx:smoke';
    this.fx.smoke.wind.set(-0.5, 0.15, -0.35);
    this.group.add(this.fx.sparks.mesh, this.fx.smoke.mesh);
    this._steamAcc = 0;
    this._steamTop = new THREE.Vector3();

    // ---- the living parts
    this.water = new Water(this.group, mats, mats.tex.noise, mats.tex.foam, rng);
    this.wash = this.water.wash;
    this.falls = new Falls(this.group, mats, LY.EMPTY_PAIRS.flat(), [LY.BOAT.aft, LY.BOAT.fwd], rng);
    this.boat = new Boat(this.group, mats, { shadows });
    this.stairDoor = new StairDoor(this.group, mats, this.collision, this.water);
    this.startDoor = new StartDoor(this.group, mats);
    this.chairs = new Chairs(this.group, mats, this.collision, rng);
    this.rocket = new DeckRocket(this.group, house.rocketMuzzle, this.fx);
    this.lights = new DeckLights(this.group, mats, house.lamps, rng);
    this.lantern = new Lantern(this.group, mats, rng);
    this.funnel = new Funnel(this.group, mats);
    this.loose = new Loose(this.group, mats);
    // where the collapsible fetches up once it is off the roof: the first thing in its lane forward of it
    const lane = this.loose.lane;
    const hb = this.loose.halfBeam;
    const inLane = LY.PROPS.vents.filter((v) => v.x > LY.LOOSE.x1 && WALL + 2 * v.r + 0.12 > lane - hb).map((v) => v.x - v.r - 0.06);
    if (LY.PROPS.locker.x0 > LY.LOOSE.x1) inLane.push(LY.PROPS.locker.x0);
    this._looseStop = Math.min(...inLane, LY.STAIR_DOOR.x - 1);
    this._buildJam(mats);
    // the lantern stands on the deck by the stair door until somebody takes it up
    this.lantern.object.position.set(LY.STAIR_DOOR.x - 0.8, 0.37, WALL + 0.35);
    this._lanternGlow = this.lights.addGlow([0, 0, 0], 0xffa850, 0.8);
    this._boatGlow = this.lights.addGlow([0, 0, 0], 0xffa850, 0.6);
    if (!shadows) this.group.traverse((o) => o.isMesh && (o.castShadow = false));
    this._buildAnchors();
    this.update(1e-6, 0);
  }

  /** Baked shading: occlusion along the wall's foot and under the rail, the wet darkening the deck aft-to-forward. */
  _bake(b) {
    b.shade((x, y, z) => {
      const nearWall = Math.max(0, 1 - (z - WALL) / 0.9);
      const nearRail = Math.max(0, 1 - (LY.WATERWAY.z0 - z) / 0.5);
      return 1 - 0.35 * nearWall * nearWall - 0.18 * nearRail;
    }, ['deck']);
    b.shade((x, y, z) => (z < WALL + 0.01 && y < 2.6 ? 0.72 + 0.28 * Math.min(1, y / 1.2) : 1), ['plate']);
  }

  /** The riding turn of the forward fall, jammed in its head block: a snarl of rope, knocked out at the end. */
  _buildJam(mats) {
    const x = LY.BOAT.fwd;
    const hb = headBlock(x);
    const g = new THREE.Group();
    g.name = 'jam';
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const a = i * 0.95;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.075, 0.2 - i * 0.022, Math.sin(a) * 0.1));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.019, 5), mats.track(new THREE.MeshLambertMaterial({ map: mats.tex.rope, color: 0xb0a080 })));
    mesh.name = 'jam:turn';
    g.add(mesh);
    g.position.set(hb[0], hb[1], hb[2] - 0.04);
    this.group.add(g);
    this._jam = { g, k: 0, base: g.position.clone() };
    const self = this;
    this.jam = {
      freed: false,
      k: 0,
      object: g,
      set(k) {
        if (typeof k !== 'number' || Number.isNaN(k)) return;
        this.k = Math.min(1, Math.max(0, k));
        self._jam.k = this.k;
        if (this.k >= 1) this.freed = true;
      },
    };
  }

  _buildCollision() {
    const col = this.collision;
    const box = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
    const SD = LY.STAIR_DOOR;
    const ST = LY.START_DOOR;
    // the deckhouse wall either side of its two doorways (aft to forward)
    const doors = [
      { x0: ST.x - ST.w / 2, x1: ST.x + ST.w / 2 },
      { x0: SD.x - SD.w / 2, x1: SD.x + SD.w / 2 },
    ].sort((p, q) => p.x0 - q.x0);
    let x = AFT - 0.3;
    for (const d of doors) {
      box([x, Y0, WALL - 0.3], [d.x0, Y1, WALL], 'wall');
      x = d.x1;
    }
    box([x, Y0, WALL - 0.3], [BOW + 0.3, Y1, WALL], 'wall');
    box([ST.x - ST.w / 2, Y0, WALL - 0.3], [ST.x + ST.w / 2, Y1, WALL + 0.06], 'startDoor');
    box([SD.x - SD.w / 2, Y0, WALL - 0.16], [SD.x + SD.w / 2, Y1, WALL + 0.06], 'stairDoor');
    // the stairwell beyond the threshold is not walked into
    box([SD.x - SD.w / 2 - 0.1, Y0, WALL - 1.6], [SD.x + SD.w / 2 + 0.1, Y1, WALL - 0.16], 'wall');
    // the passage behind the start door (the part begins in it): its two sides and its end
    box([ST.x - ST.w / 2 - 0.3, Y0, WALL - 2.3], [ST.x - ST.w / 2, Y1, WALL - 0.3], 'wall');
    box([ST.x + ST.w / 2, Y0, WALL - 2.3], [ST.x + ST.w / 2 + 0.3, Y1, WALL - 0.3], 'wall');
    box([ST.x - ST.w / 2 - 0.3, Y0, WALL - 2.6], [ST.x + ST.w / 2 + 0.3, Y1, WALL - 2.3], 'wall');
    // the rails: outboard (with the gap where the boat is loaded: the deck's edge, its own tag), the stern rail, forward
    const G = LY.GAP;
    box([AFT - 0.3, Y0, HZ], [G.x0 - 0.7, Y1, HZ + 0.3], 'rail');
    box([G.x1 + 0.7, Y0, HZ], [BOW + 0.3, Y1, HZ + 0.3], 'rail');
    box([G.x0 - 0.75, Y0, HZ], [G.x1 + 0.75, Y1, HZ + 0.3], 'gap');
    box([AFT - 0.3, Y0, -HZ - 0.3], [AFT, Y1, HZ + 0.3], 'rail');
    box([BOW, Y0, -HZ - 0.3], [BOW + 0.3, Y1, HZ + 0.3], 'rail');
    // davits
    for (const dx of [...LY.EMPTY_PAIRS.flat(), LY.BOAT.aft, LY.BOAT.fwd]) box([dx - 0.2, Y0, LY.DAVIT.z - 0.2], [dx + 0.2, Y1, HZ], 'davit');
    // props
    const C = LY.CHOCK;
    for (const cx of LY.chockXs()) box([cx - C.len / 2, Y0, C.z0], [cx + C.len / 2, Y1, C.z1], 'prop');
    const P = LY.PROPS;
    for (const v of P.vents) box([v.x - v.r - 0.06, Y0, WALL], [v.x + v.r + 0.06, Y1, WALL + 2 * v.r + 0.12], 'prop');
    box([P.skylight.x0, Y0, WALL], [P.skylight.x1, Y1, WALL + P.skylight.depth], 'prop');
    box([P.locker.x0, Y0, WALL], [P.locker.x1, Y1, WALL + P.locker.depth], 'prop');
    box([P.buckets.x - 0.25, Y0, WALL], [P.buckets.x + P.buckets.pitch * P.buckets.n + 0.05, Y1, WALL + 0.34], 'prop');
    box([P.buckets.x + 2.1 - 0.22, Y0, WALL + 1.1 - 0.16], [P.buckets.x + 2.1 + 0.22, Y1, WALL + 1.1 + 0.16], 'prop');
    for (const be of P.benches) box([be.x0, Y0, WALL], [be.x1, Y1, WALL + be.depth + 0.02], 'prop');
    box([P.rocketSocket.x - 0.12, Y0, P.rocketSocket.z - 0.12], [P.rocketSocket.x + 0.12, Y1, P.rocketSocket.z + 0.12], 'prop');
    const R = P.rocketBox;
    box([R.x - R.w / 2, Y0, R.z - R.d / 2], [R.x + R.w / 2, Y1, R.z + R.d / 2], 'prop');
    for (const bt of LY.STERN.bitts) box([bt.x - 0.55, Y0, bt.z - 0.2], [bt.x + 0.55, Y1, bt.z + 0.2], 'prop');
    const c = LY.STERN.coil;
    box([c.x - c.r, Y0, c.z - c.r], [c.x + c.r, Y1, c.z + c.r], 'prop');
    // the deck, for the camera only
    box([AFT, -0.5, -HZ], [BOW, 0, HZ], 'deck', { blocksPlayer: false });
    // (the passage behind the start door reaches 2.3 m in behind the wall: the walls and boxes keep anyone off the rest)
    col.bounds = { minX: AFT + 0.05, maxX: BOW - 0.05, minZ: -HZ - 2.3, maxZ: HZ - 0.02 };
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
    for (const [name, a] of Object.entries(BOATDECK.anchors)) anchor(name, a.x, a.y ?? 0, a.z ?? 0, a.ry ?? 0);
    anchor('boatSeat', 0, 0, 0, 0);
    anchor('rocket', LY.PROPS.rocketSocket.x, 0, LY.PROPS.rocketSocket.z, 0);
    anchor('stairDoor', LY.STAIR_DOOR.x, 0, WALL, 0);
    anchor('sternRail', AFT, 0, 0, -Math.PI / 2);
    const ft = this._house.funnelTop;
    anchor('funnel', ft[0], ft[1], ft[2], 0);
    this._syncSeat();
  }

  /** The top of the forward (or after) davit arm's head / root, deck-local. */
  davitHead(which = 'fwd', out = new THREE.Vector3()) {
    const D = LY.DAVIT;
    return out.set(which === 'fwd' ? LY.BOAT.fwd : LY.BOAT.aft, D.headY + D.arm, D.headZ);
  }

  davitRoot(which = 'fwd', out = new THREE.Vector3()) {
    const D = LY.DAVIT;
    return out.set(which === 'fwd' ? LY.BOAT.fwd : LY.BOAT.aft, D.rootY + D.arm, D.rootZ);
  }

  setSlope(ax, az) {
    if (Number.isFinite(ax)) this._ax = ax;
    if (Number.isFinite(az)) this._az = az;
  }

  _syncSeat() {
    const a = this.anchors.boatSeat;
    if (!a) return;
    this.group.updateMatrixWorld(true);
    _inv.copy(this.group.matrixWorld).invert();
    const m = new THREE.Matrix4().multiplyMatrices(_inv, this.boat.seat.matrixWorld);
    m.decompose(a.position, a.quaternion, _v);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = typeof time === 'number' && Number.isFinite(time) ? time : this._t;
    this.group.updateMatrixWorld(true);
    // the world's down, seen from the deck: the falls and the boat hang along it
    _inv.copy(this.group.matrixWorld).invert();
    this.down.set(0, -1, 0).transformDirection(_inv);
    this.falls.down.copy(this.down);

    this.boat.update(h);
    this.group.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      this.boat.hooks[i].getWorldPosition(_v);
      this.falls.setHook(i, this.group.worldToLocal(_v));
    }
    if (this.boat.isAway && !this.falls.boat[0].free) this.falls.castOff();
    this.falls.update(h);
    this._syncSeat();

    // the jammed turn: knocked out, it drops away turning down the ship's side
    const J = this._jam;
    if (J.k > 0) {
      const k = J.k;
      J.g.position.set(J.base.x + 0.1 * k, J.base.y - 4 * k * k, J.base.z + 0.4 * k);
      J.g.rotation.set(3 * k, 0, 2 * k);
      J.g.visible = k < 1;
    }

    this.stairDoor.update(h);
    this.chairs.update(h, this._ax, this._az);
    this.funnel.update(h);
    this.loose.update(h, this._ax, this._looseStop);
    this.rocket.update(h);
    this.lights.update(h);
    this.lantern.update(h);
    // glows that follow the lanterns (wherever the level has put the carried one)
    this.lantern.light.getWorldPosition(_v);
    this.lights.setGlowPosition(this._lanternGlow, this.group.worldToLocal(_v));
    this.lights.setGlow(this._lanternGlow, 0.7 * this.lantern.lit);
    this.boat.lanternGlow.getWorldPosition(_v);
    this.lights.setGlowPosition(this._boatGlow, this.group.worldToLocal(_v));
    this.lights.setGlow(this._boatGlow, this.boat.isAway ? 0 : 0.55 * (0.92 + 0.08 * Math.sin(t * 9.3)));

    // the light on the water: the moon, the lamps' warmth, the rocket's white flash
    const flash = this.rocket.flash;
    const lamp = this.lights.lamps.reduce((s, L) => s + L.level, 0) / Math.max(1, this.lights.lamps.length);
    _c.setRGB(0.36 + 0.12 * lamp + 1.1 * flash, 0.42 + 0.08 * lamp + 1.1 * flash, 0.55 + 0.03 * lamp + 1.15 * flash);
    this.water.setLight(_c);
    this.water.update(h, t);

    // steam roaring from the pipe on the funnel (from its broken foot once it is down)
    if (this.funnel.down) this._steamTop.set(LY.FUNNEL.x + LY.FUNNEL.rx * 0.6, LY.WALL_H + 1.3, LY.FUNNEL.z + 0.7);
    else this.funnel.steamTop(this._steamTop);
    this._steamAcc += h * 26;
    const rng = this.rng;
    while (this._steamAcc >= 1) {
      this._steamAcc -= 1;
      this.fx.smoke.emit({
        position: [this._steamTop.x + rng.range(-0.1, 0.1), this._steamTop.y, this._steamTop.z + rng.range(-0.1, 0.1)],
        velocity: [rng.range(-0.6, 0.6), rng.range(5, 8), rng.range(-0.6, 0.6)],
        life: rng.range(2.2, 3.4),
        size: [rng.range(0.4, 0.7), rng.range(4, 7)],
        color: 0xc8ccd0,
        colorEnd: 0x7a7e86,
        alpha: rng.range(0.18, 0.3),
        drag: 0.9,
        windFactor: 1.2,
        rotation: rng.range(0, Math.PI * 2),
        spin: rng.range(-0.4, 0.4),
      });
    }
    this.fx.smoke.update(h);
    this.fx.sparks.update(h);
  }

  /** A burst of sparks and smoke at a deck-local point (the funnel striking the roof, the boat hitting the deck). */
  crash(x, y, z, strength = 1) {
    const r = this.rng;
    for (let i = 0; i < Math.round(60 * strength); i++) {
      this.fx.sparks.emit({
        position: [x + r.range(-0.6, 0.6), y + r.range(0, 0.4), z + r.range(-0.6, 0.6)],
        velocity: [r.range(-4, 4), r.range(1, 6), r.range(-4, 4)],
        life: r.range(0.3, 0.9),
        size: [r.range(0.03, 0.07), 0.01],
        color: 0xffc070,
        alpha: 1,
        gravity: -9,
        drag: 0.3,
      });
    }
    for (let i = 0; i < Math.round(24 * strength); i++) {
      this.fx.smoke.emit({
        position: [x + r.range(-1, 1), y + r.range(0, 0.6), z + r.range(-1, 1)],
        velocity: [r.range(-1, 1), r.range(0.5, 2.5), r.range(-1, 1)],
        life: r.range(1.4, 2.6),
        size: [r.range(0.6, 1.2), r.range(2.5, 4)],
        color: 0x8a8a8a,
        colorEnd: 0x3a3a3a,
        alpha: r.range(0.2, 0.35),
        drag: 0.8,
        windFactor: 0.6,
        rotation: r.range(0, Math.PI * 2),
        spin: r.range(-0.4, 0.4),
      });
    }
  }

  dispose() {
    this.water.dispose();
    this.falls.dispose();
    this.boat.dispose();
    this.stairDoor.dispose();
    this.startDoor.dispose();
    this.chairs.dispose();
    this.rocket.dispose();
    this.lights.dispose();
    this.lantern.dispose();
    this.funnel.dispose();
    this.loose.dispose();
    this.fx.sparks.dispose();
    this.fx.smoke.dispose();
    // the moving parts' meshes were detached above: release their geometry too
    for (const g of [this.boat.group, this.stairDoor.pivot, this.startDoor.pivot, this.chairs.group, this.funnel.group, this.loose.group, this._jam.g]) g.traverse((o) => o.geometry && o.geometry.dispose());
    disposeObject(this.group);
    this.mats.dispose();
    for (const k of ['soft', 'smoke', 'spark', 'flare']) spriteTexture(k).dispose();
  }
}

const _c = new THREE.Color();
