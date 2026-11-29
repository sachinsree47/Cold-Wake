// =====================================================================================================
// WirelessRoom - the Part 6 set, "The Wireless Room": the wireless room of the S.S. Meridian on A deck (WIRELESS in
// config.js), 4.4 m by 3.4 m by 2.3 m, at about 23:55 on the night she sinks: the batteries have a few minutes left.
//
// A 1958 liner's wireless room that still carries older gear, lived in and thrown about by a ship down by the bow.
// Painted steel panelling (sage green to the chair rail, cream above), linoleum, a painted deck head with two beams and
// a dead bulkhead fitting. BOW wall: the operating desk with the Morse key (brass on mahogany), the receiver (black
// crackle, an amber tuning scale, a signal lamp, a tuning meter), headphones on their hook, the open logbook, a
// radiogram pad with the position pencilled on it, a mug on its side and its spill, the brass desk lamp; above it the
// ship's clock stopped at 11:52 with its red silence sectors, the North Atlantic chart with the position ringed in
// pencil, the call-sign plate, the silence notice. STARBOARD wall: the transmitter, a grey crackle cabinet: a tall
// section with three meters, big knobs and the main switch; over its leaning ledge the upper body is set back, with an
// expanded-metal window onto four big valves and the spark gap (two brass balls under a glass cover) above it; the
// aerial's lead-in comes down through the deck head in a ribbed porcelain bushing to the stand-off on its top. PORT
// wall: the accumulators (three shelves of glass jars, lead plates, heavy cables), the switchboard with the big
// voltmeter, a dark porthole above. AFT wall: the door (out into a short dark passage), the coat and cap on their
// hooks, the extinguisher, and to starboard of the door a low cupboard with the boxed EMERGENCY set on it. In the
// pocket between desk and transmitter a spare-parts locker; on the floor papers, a fallen book, and the swivel chair
// on its side by the desk's port end.
//
// LIGHT: every solid surface is a stock Lambert / Phong material that answers to ordinary scene lights; the level
// owns the real key light (the boy's shadow-casting torch). The set's own lights (WirelessSet): a low hemisphere fill,
// the desk lamp (warm PointLight), the valves' glow (orange PointLight), the arc's flash (blue-white PointLight, at 0
// except while it arcs or the gap buzzes under the key). None casts shadows; none is ever hidden (off = intensity 0).
// Emissive: the filaments, the lamp's bulb, the lit scale and pilots, the signal lamp, the violet flicker in the valve
// window, the arc; sparks, smoke and plaster dust are particles. Static geometry is merged per material with GeoBatch.
// Files: layout.js (derived numbers), paint.js (the wireless atlas, the crackle finish), materials.js, build/ (shell,
// props), Key.js, WirelessSet.js, Aerial.js, Door.js; Cabinet.js, Skylight.js, Draught.js, Flood.js, WirelessRoof.js and
// roof/ (layout, build, Night, Wire, Mast).
//
// Everything is authored in the ROOM-LOCAL frame of config.js (origin = centre of the floor, +X bow, +Y up, +Z
// starboard). The floor is flat at y = 0. The level parents `group` under a room root that it tilts.
//
// CONTRACT
//   new WirelessRoom(game, opts?)      opts.shadows (default game.quality.shadows ?? QUALITY.shadows): whether the set's
//                                      meshes cast shadows (the set has no shadow light of its own)
//   group: THREE.Group                 room-local frame
//   collision: CollisionWorld          walls ('wall'; the aft cupboard, coat, extinguisher and corner locker are 'wall'
//                                      too), the desk ('desk'), the transmitter ('transmitter'; over its ledge a
//                                      player-only column, so the camera is not pushed off the ledge), the rack
//                                      ('batteries'), the chair on its side ('chair'), the door ('door', blocks while
//                                      door.open < 0.85), the passage beyond the door ('outside'); floor and ceiling as
//                                      camera-only boxes ('floor', 'ceiling'). Furniture lower than 1.75 m gets a
//                                      player-only box above it to 1.75 m (the hero's band is 0.05 .. 1.7).
//                                      collision.bounds is set (it includes the passage).
//   anchors: { name: Object3D }        children of group: one per WIRELESS.anchors entry (position, rotation.y = ry) plus
//                                      key clock chart voltmeter sparkGap valves receiver leadIn lamp door emergencySet
//                                      (each faces out of its wall / toward where it is seen from)
//   atmosphere: { fog: { color, density }, background }
//   key: { setDown(k), down, spot: {x, y, z} }      Key.js
//                                      setDown 0..1 moves the lever (8 mm at the knob, poses at once); while down > 0.5
//                                      and set.power > 0.1 sparks jump at its contacts and the transmitter's gap buzzes
//                                      (a small arc, a little blue light). spot = the knob at rest, room-local.
//   set: { setPower(k), power, arcWarn(k), arc(strength = 1), arcing, receive(k), die(), dead }   WirelessSet.js
//                                      setPower 0..1: valves (glow and light, with a filament's lag), desk lamp, the lit
//                                      scale, pilots, meters together; the fill light scales with it too, so setPower(0)
//                                      takes every light to 0. arcWarn 0..1 (persists): sparks crawl round the gap, a
//                                      violet flicker in the valve window, the lamp flickers harder. arc(strength 0..2):
//                                      about a second (0.8 + 0.25 s) of violent blue-white arc, the room flashes blue,
//                                      sparks shower to the floor, a wisp of smoke; arcing while it lasts. receive 0..1:
//                                      the signal lamp and the tuning meter follow k. die(): a last flash, the valves
//                                      fade to black over 1.5 s, smoke pours from the cabinet for about 12 s; dead;
//                                      idempotent; setPower / arcWarn / arc / receive do nothing afterwards. The desk lamp
//                                      keeps a dim, failing glow afterwards (set.lampAfterDeath, 0.1 of full; set it to 0
//                                      for none) and so does the fill (LIGHT.ambientDead).
//   battery: { setLevel(k), level }    the voltmeter's needle (1 = full, 26 V .. 0 = flat, 14 V, in the red); it trembles,
//                                      more as it falls. It does not change the lights.
//   aerial: { fall(), fallen }         Aerial.js: the lead-in tears out of the deck head (sparks, plaster dust, a torn
//                                      hole), whips down across the front of the transmitter's bow end (sparks where it
//                                      strikes) and hangs. Idempotent. fallen from the moment it strikes (about 0.3 s).
//   door: { setOpen(k), open }         Door.js: 0 shut .. 1 swung out into the passage (100 degrees), poses at once
//   update(dt, time)                   key sparks, the set, the aerial, the voltmeter, particles, and everything below (the
//                                      roof included); a no-op for dt <= 0 or NaN
//   dispose()                          releases every geometry, material and texture the set created (the roof's too)
// Every setter ignores NaN and clamps out-of-range input.
//
// THE SECOND PART 6 (28 Nov 2026): the skylight's hatch came down on the desk, the skylight is open, the roof above.
//   new WirelessRoom(game, { trimDeg = 7, listDeg = 4 })   the tilt the level gives the room root (bow down, starboard
//                                      down): the roof's sea and the water under the door are placed level in the world
//                                      for it (config WIRELESS.trimDeg 3.5 is NOT used for this)
//   cabinet (also `hatch`, its old name): Cabinet.js, whose header is the contract (WP35, 29 Nov 2026: the steel
//                                      aerial-tuning cabinet torn off the port wall, lying on Hale; it replaces the
//                                      hatch described next, kept for the record):
//   (old) hatch: { setLift(k), lift, anchor, throwOff() -> seconds, off }    Hatch.js. A framed steel plate (0.84 m) lying
//                                      across the desk's starboard end, its far edge on the desk against the bow wall,
//                                      propped on the operator's forearm. setLift 0..1 turns it up about that far edge
//                                      (poses at once): anchor (the handhold on the near edge, starboard half) at about
//                                      (1.35, 1.03, 0.50) at 0 and (1.57, 1.41, 0.50) at 1. throwOff(): over to starboard
//                                      off the desk's end, strikes the floor on an edge (0.95 s: off), falls flat with a
//                                      clang (1.08 s: dust, the loose forms fly), rocks, still at 1.3 s (returned); it
//                                      then lies flat, its middle at hatch.landed (0.95, 0.70), walked on: no collider.
//                                      Under it the radiogram pad, a snapped pencil, the mug smashed flat.
//   haleSpot: { x, y, z }              the operator's trapped right hand on the desk under the plate (1.85, 0.805, 0.22)
//   skylight: { anchor, rungs: { x, z, bottom, top, spacing }, crash() -> seconds }   Skylight.js. The opening
//                                      (WIRELESS.skylight) with its trunk up to the roof's coaming (room y ROOF_Y + 0.32),
//                                      the night above it (a patch of sky while the roof is hidden), the iron ladder on its
//                                      forward side (rungs.x; the climber stands aft of it, facing the bow; collider
//                                      'ladder'), rain blowing in, a wet patch under it. crash(): the spreader's broken end
//                                      and a tangle of wire come down through it and hang into the room, sparks, plaster,
//                                      the trunk bent in; it also calls aerial.fall(). Colliders 'wreck' from then on (the
//                                      door stays reachable). Idempotent.
//   flood: { setLevel(y), level, depthAt(x, z) }   Flood.js: water under the door, y 0..0.35 = its height over the
//                                      floor at the room's middle; level in the world, so deeper to the bow and starboard;
//                                      hidden at 0
//   wind: { setGust(k), gust }         Draught.js: loose forms lift and settle, the desk lamp's shade (and its light)
//                                      swings, rain down the opening; always a little (the skylight is open), more in a gust
//   roof                               WirelessRoof.js (its header is that contract): the roof straight above, larger than
//                                      the room, and the ship and the night round it. Hidden by default (roof.setVisible).
//
// ADDITIONS (beyond the contract)
//   key.pressed, key.lever, key.knob, key.knobPosition(out), key.contact
//   set.warn, set.receiving, set.levels, set.lights { ambient, lamp, valves, arc }, set.needles, set.lampAfterDeath
//   battery.needle;  aerial.falling, aerial.cable, aerial.bushing, aerial.hole;  door.leaf
//   ledge: { y, z0, z1, x0, x1 }       the transmitter's ledge (top, front edge, back edge, span), room-local
//   text: { callSign, position: { lat, lon }, time }   what is written in the room (the chart, the pad, the plate)
//   outside: Group, setOutsideVisible(bool)    the short passage beyond the door (hide it if the level joins another set)
//   setCeilingVisible(bool)            hide the deck head (plan views); fx: { sparks, smoke, spray }; mats; staticMeshes
//   draught (= wind), lampShade; anchor 'ladderStand' and 'hatchStand' come from WIRELESS.anchors like the others
// =====================================================================================================

import * as THREE from 'three';
import { QUALITY } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { disposeObject } from '../../core/dispose.js';
import { clamp, RNG, valueNoise2 } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeWirelessMaterials } from './materials.js';
import { buildShell, bakeShell } from './build/shell.js';
import { buildDesk, buildTransmitter, buildBatteries, buildAftWall, buildLocker, buildDebris, buildLampShade, LAMP_PIVOT } from './build/props.js';
import { MorseKey } from './Key.js';
import { WirelessSet, makeNeedle, LIGHT } from './WirelessSet.js';
import { Aerial } from './Aerial.js';
import { WirelessDoor } from './Door.js';
import { Cabinet, buildCabinetScar } from './Cabinet.js';
import { Skylight, buildSkylightStatic } from './Skylight.js';
import { Draught } from './Draught.js';
import { Flood } from './Flood.js';
import { WirelessRoof } from './WirelessRoof.js';
import { VOLT } from './paint.js';
import { W, HX, HZ, H, WT, PORT, STBD, AFT, BOW, DESK, KEY, RX, LAMP, CLOCK, CHART, TX, BATT, DOOR, OUTSIDE, CUPBOARD, EMERGENCY, COAT, EXTINGUISHER, LOCKER, AERIAL, TEXT, SKY, RUNGS, HALE_HAND, ROOF_Y } from './layout.js';

export { MorseKey, WirelessSet, Aerial, WirelessDoor, Cabinet, Skylight, Draught, Flood, WirelessRoof, LIGHT };

/** What the set is lit for: near black, a little cold, so the lamp's and the valves' warmth tell. */
export const ATMOSPHERE = { fog: { color: 0x07080a, density: 0.06 }, background: 0x030304 };

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const BAND = 1.75; // furniture is given a player-only box up to here

export class WirelessRoom {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'WirelessRoom';
    this.collision = new CollisionWorld();
    this.anchors = {};
    this.atmosphere = ATMOSPHERE;
    this.text = TEXT;
    this._t = 0;
    const shadows = opts.shadows ?? game?.quality?.shadows ?? QUALITY.shadows;
    const mats = (this.mats = makeWirelessMaterials());
    const setMat = (k) => (k === 'glass' ? mats.glass : k === 'ceiling' ? mats.set.paint : mats.set[k]);
    const rng = new RNG(6011);

    // ---- static set: the room, the furniture (one batch); the deck head and the passage in their own
    const b = new GeoBatch();
    const ob = new GeoBatch();
    buildShell(b, { outside: ob });
    buildDesk(b, rng);
    buildTransmitter(b);
    buildBatteries(b, rng);
    buildAftWall(b);
    buildLocker(b);
    const chairBox = buildDebris(b, rng);
    buildSkylightStatic(b);
    buildCabinetScar(b); // (where the fallen cabinet stood: the scar on the port wall, the torn conduit)
    bakeShell(b);
    this.staticMeshes = b.build(setMat, this.group, 'wireless');
    for (const m of this.staticMeshes) {
      m.receiveShadow = true;
      m.castShadow = shadows && m.material !== mats.glass;
    }
    // the deck head and its beams are their own mesh, so plan views can hide them
    this.ceiling = this.staticMeshes.find((m) => m.name === 'wireless:ceiling');
    this.outside = new THREE.Group();
    this.outside.name = 'WirelessRoom:outside';
    this.group.add(this.outside);
    for (const m of ob.build(setMat, this.outside, 'wirelessOutside')) {
      m.receiveShadow = true;
      m.castShadow = false;
    }

    // ---- particles: sparks (additive), smoke and plaster dust (normal)
    this.fx = {
      sparks: new ParticleSystem({ capacity: 360, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 13 }),
      smoke: new ParticleSystem({ capacity: 240, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 11 }),
      spray: new ParticleSystem({ capacity: 90, texture: spriteTexture('drop'), blending: 'normal', renderOrder: 12 }),
    };
    this.fx.sparks.mesh.name = 'WirelessRoom:sparks';
    this.fx.smoke.mesh.name = 'WirelessRoom:smoke';
    this.fx.spray.mesh.name = 'WirelessRoom:spray';
    for (const p of Object.values(this.fx)) {
      p.mesh.visible = false;
      this.group.add(p.mesh);
    }

    // ---- colliders, then the moving pieces
    const boxes = this._buildCollision(chairBox);
    this.key = new MorseKey(mats, this.group);
    this.set = new WirelessSet(mats, this.group, this.fx, this.key);
    this.aerial = new Aerial(mats, this.group, this.fx);
    this.door = new WirelessDoor(mats, this.group, boxes.door);
    this._buildBattery();

    // ---- the second Part 6: the open skylight and its ladder, the hatch that came down on the desk, the draught
    //      (loose forms, the lamp's shade swinging, rain down the opening), the water under the door, the roof
    const lampPivot = this._buildLampShade(shadows);
    this.draught = new Draught(this.group, mats, this.fx, lampPivot, new RNG(6291));
    this.wind = this.draught;
    this.cabinet = new Cabinet(mats, this.group, this.fx, this.collision, { onLand: (x, y, z) => this.draught.kick(x, y, z, 1.4) });
    this.hatch = this.cabinet; // (its old name: the level, the tests and the sandbox still call it the hatch)
    this.haleSpot = { x: HALE_HAND.x, y: HALE_HAND.y, z: HALE_HAND.z };
    this.skylight = new Skylight(mats, this.group, this.fx, this.collision, { onCrash: () => this.aerial.fall() });
    this.collision.addBox({ min: [RUNGS.x - 0.04, 0, RUNGS.z - RUNGS.halfW - 0.03], max: [RUNGS.x + 0.04, H, RUNGS.z + RUNGS.halfW + 0.03], tag: 'ladder' });
    this.flood = new Flood(this.group, { trimDeg: opts.trimDeg ?? 7, listDeg: opts.listDeg ?? 4 });
    this.roof = new WirelessRoof(game, {
      parent: this.group,
      mats,
      trimDeg: opts.trimDeg ?? 7,
      listDeg: opts.listDeg ?? 4,
      skylight: this.skylight,
      shadows,
    });

    if (!shadows) {
      this.group.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
    }
    this.ledge = { y: TX.ledgeY, z0: TX.z0, z1: TX.faceZ, x0: TX.ledgeX0, x1: TX.ledgeX1 };
    this._buildAnchors();
  }

  /** The desk lamp's shade on its swivel: its own little batch in a pivot, with the bulb's glow and the lamp's light. */
  _buildLampShade(shadows) {
    const P = LAMP_PIVOT;
    const pivot = new THREE.Group();
    pivot.name = 'WirelessRoom:lampShade';
    pivot.position.set(P.x, P.y, P.z);
    this.group.add(pivot);
    const sb = new GeoBatch();
    buildLampShade(sb);
    this.lampShade = sb.build((k) => this.mats.set[k], pivot, 'lampShade');
    for (const m of this.lampShade) {
      m.castShadow = shadows;
      m.receiveShadow = true;
    }
    // the bulb's glow and the lamp's light swing with it
    for (const o of [this.set.lampGlow, this.set.lights.lamp]) {
      if (!o) continue;
      o.removeFromParent();
      o.position.x -= P.x;
      o.position.y -= P.y;
      o.position.z -= P.z;
      pivot.add(o);
    }
    return pivot;
  }

  _buildBattery() {
    const v = BATT.volt;
    const pivotY = v.y - v.r + v.r * 2 * VOLT.pivot;
    const len = v.r * 2 * 0.355;
    const n = makeNeedle(this.mats, this.group, [v.x, pivotY, PORT + 0.08], 0, len, 'needle:volts', 0x0a0908);
    const self = this;
    this.battery = {
      level: 1,
      needle: n.mesh,
      setLevel(k) {
        if (!finite(k)) return;
        this.level = clamp(k);
        self._poseVolts(0);
      },
    };
    this._poseVolts(0);
  }

  _poseVolts(tremble) {
    const k = this.battery.level;
    const volts = 14 + 12 * k + tremble;
    const t = -VOLT.swing + clamp(volts / VOLT.max, 0, 1) * 2 * VOLT.swing;
    this.battery.needle.rotation.z = -t;
  }

  _buildCollision(chairBox) {
    const col = this.collision;
    const box = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
    /** A piece of furniture: its real box, and a player-only one above it up to BAND. */
    const solid = (min, max, tag) => {
      const b0 = box(min, max, tag);
      if (max[1] < BAND) box([min[0], max[1], min[2]], [max[0], BAND, max[2]], tag, { blocksCamera: false });
      return b0;
    };
    // walls, the door opening in the aft wall
    box([BOW, 0, PORT - WT], [BOW + WT, H, STBD + WT], 'wall');
    box([AFT - WT, 0, PORT - WT], [BOW + WT, H, PORT], 'wall');
    box([AFT - WT, 0, STBD], [BOW + WT, H, STBD + WT], 'wall');
    box([AFT - WT, 0, PORT - WT], [AFT, H, DOOR.z0], 'wall');
    box([AFT - WT, 0, DOOR.z1], [AFT, H, STBD + WT], 'wall');
    box([AFT - WT, DOOR.h, DOOR.z0], [AFT, H, DOOR.z1], 'wall');
    const door = box([AFT - WT, 0, DOOR.z0], [AFT, DOOR.h, DOOR.z1], 'door');
    // the passage beyond
    const O = OUTSIDE;
    box([O.x0 - WT, 0, O.z0 - WT], [O.x1, H, O.z0], 'outside');
    box([O.x0 - WT, 0, O.z1], [O.x1, H, O.z1 + WT], 'outside');
    box([O.x0 - WT, 0, O.z0], [O.x0, H, O.z1], 'outside');
    // the desk, the transmitter (its ledge clear for the camera), the rack, the chair
    solid([DESK.x0, 0, DESK.z0], [BOW, DESK.top, DESK.z1], 'desk');
    box([TX.x0, 0, TX.z0], [TX.x1, TX.ledgeY, STBD], 'transmitter');
    box([TX.x0, TX.ledgeY, TX.z0], [TX.tallX1, TX.h, STBD], 'transmitter');
    box([TX.tallX1, TX.ledgeY, TX.faceZ], [TX.x1, TX.h, STBD], 'transmitter');
    box([TX.tallX1, TX.ledgeY, TX.z0], [TX.x1, BAND, TX.faceZ], 'transmitter', { blocksCamera: false });
    solid([BATT.x0, 0, PORT], [BATT.x1, BATT.h, BATT.z1], 'batteries');
    solid(chairBox.min, chairBox.max, 'chair');
    // against the walls: the cupboard and the emergency set, the coat, the extinguisher, the corner locker
    solid([AFT, 0, CUPBOARD.z0], [CUPBOARD.x1 + 0.02, CUPBOARD.h + 0.02 + EMERGENCY.h, CUPBOARD.z1], 'wall');
    box([AFT, 0.7, COAT.z - 0.26], [AFT + 0.16, BAND, COAT.z + 0.42], 'wall');
    box([AFT, 0.3, EXTINGUISHER.z - 0.11], [AFT + 0.2, 1.05, EXTINGUISHER.z + 0.11], 'wall');
    solid([LOCKER.x0 - 0.03, 0, LOCKER.z0], [BOW, LOCKER.h + 0.16, STBD], 'wall');
    // camera-only floor and ceiling
    const cam = { blocksPlayer: false };
    box([O.x0 - WT, -0.5, PORT - WT], [BOW + WT, 0, STBD + WT], 'floor', cam);
    // the deck head, open where the skylight is (a camera may look up it)
    box([O.x0 - WT, H, PORT - WT], [SKY.x0, H + 0.5, STBD + WT], 'ceiling', cam);
    box([SKY.x1, H, PORT - WT], [BOW + WT, H + 0.5, STBD + WT], 'ceiling', cam);
    box([SKY.x0, H, PORT - WT], [SKY.x1, H + 0.5, SKY.z0], 'ceiling', cam);
    box([SKY.x0, H, SKY.z1], [SKY.x1, H + 0.5, STBD + WT], 'ceiling', cam);
    col.bounds = { minX: O.x0, maxX: BOW, minZ: PORT, maxZ: STBD };
    return { door };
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
    for (const [name, a] of Object.entries(W.anchors)) anchor(name, a.x, a.y ?? 0, a.z ?? 0, a.ry ?? 0);
    const west = -Math.PI / 2; // facing -X (out of the bow wall, toward the room)
    anchor('key', KEY.x, KEY.y, KEY.z, west);
    anchor('clock', CLOCK.x - 0.06, CLOCK.y, CLOCK.z, west);
    anchor('chart', CHART.x - 0.015, CHART.y, CHART.z, west);
    anchor('voltmeter', BATT.volt.x, BATT.volt.y, PORT + 0.085, 0);
    anchor('sparkGap', TX.gap.x, TX.gap.y, TX.gap.z, Math.PI);
    anchor('valves', (TX.win.x0 + TX.win.x1) / 2, (TX.win.y0 + TX.win.y1) / 2, TX.faceZ, Math.PI);
    anchor('receiver', RX.x0, (RX.y0 + RX.y1) / 2, (RX.z0 + RX.z1) / 2, west);
    anchor('leadIn', AERIAL.bushing.x, H - 0.1, AERIAL.bushing.z, Math.PI);
    anchor('lamp', LAMP.shade.x, LAMP.shade.y - 0.03, LAMP.shade.z, west);
    anchor('door', AFT, 1.0, DOOR.z, Math.PI / 2);
    anchor('emergencySet', EMERGENCY.x, CUPBOARD.h + 0.02 + EMERGENCY.h / 2, EMERGENCY.z, Math.PI / 2);
  }

  setOutsideVisible(visible) {
    this.outside.visible = !!visible;
  }

  /** Hide the deck head and its beams, the skylight's trunk and the sky over it (plan views). */
  setCeilingVisible(visible) {
    if (this.ceiling) this.ceiling.visible = !!visible;
    this.skylight.trunk.visible = !!visible;
    this.skylight.setSkyVisible(!!visible && !this.roof.visible);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = finite(time) ? time : this._t;
    this.set.update(h, t);
    this.aerial.update(h, t);
    this.cabinet.power = this.set.dead ? 0 : this.set.power;
    this.cabinet.update(h, t);
    this.skylight.update(h, t);
    this.draught.update(h, t);
    this.flood.update(h, t);
    this.roof.update(h, t);
    // the voltmeter trembles, more as the battery fails
    const k = this.battery.level;
    this._poseVolts((valueNoise2(t * 7, 1.1, 301) - 0.5) * (0.35 + (1 - k) * 0.9) + (this.key.pressed && !this.set.dead ? -0.5 * this.set.power : 0));
    for (const p of Object.values(this.fx)) {
      p.update(h);
      p.mesh.visible = p.count > 0;
    }
  }

  dispose() {
    this.key.dispose();
    this.set.dispose();
    this.aerial.dispose();
    this.door.dispose();
    this.cabinet.dispose();
    this.skylight.dispose();
    this.draught.dispose();
    this.flood.dispose();
    this.roof.dispose();
    for (const m of this.lampShade) m.geometry.dispose();
    for (const p of Object.values(this.fx)) p.dispose();
    const tex = new Set(Object.values(this.mats.tex));
    tex.add(spriteTexture('spark'));
    tex.add(spriteTexture('smoke'));
    tex.add(spriteTexture('drop'));
    disposeObject(this.group);
    this.mats.dispose();
    for (const tx of tex) tx.dispose();
  }
}

export { HX, HZ };
