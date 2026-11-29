// SeaStage - the exterior set of the opening film: the night sea, the Meridian under way, the iceberg, the
// passengers on the starboard promenade, the lookout in the crow's nest and the ice that breaks away at the impact.
//
// Everything that matters to the picture is a pure function of the film time:
//   pose(t, jump)       sail the ship along its track (ShipPath), set her attitude, lights and engines, the fog
//                       and the berg; jump = true after a seek or a cut (effects are rebuilt instead of smeared)
//   poseCast(which, t, jump)    place and animate the people: 'deck' (the stroll), 'jolt' (the collision), 'nest'
//   setBergAstern(t, x, z)      a shot's own placement of the berg after a cut (no shot uses it now: the berg stays
//                               where the scrape left it, beside the starboard bow)
//   shipFrame(t), fill          camera rigs ride the ship's track; a cool fill light the shots may switch on
//   heroGlow                    a warm halo on C-47's porthole (hidden by pose(); the porthole shot shows it)
//   lightsAt(t), bergLocalX(t)  the ship's light level (stutters with each blow); the berg middle's ship-local x
//   attitude(t)                 her list / trim / sink (thrown to port by the blow, shuddering while the ice grinds)
//   flank                       the berg's contact flank (IceContact): a wall of ice on its ship-facing side, crushed
//                               flat on the starboard plating wherever she drives into it, every frame
//   contactAt(t, out?)          the contact line, ship-local { x0, x1, xm, len } (IceFall throws its ice from it)
//   gapAt(t)                    open water between plating and ice at the contact (contract tests; CONTACT_GAP
//                               while they touch)
//   rocket                      the distress rocket of the aftermath (Rocket.js), a pure function of film time
// The collision: at T.impact the flank just touches her plating; from then on the berg is pushed out only so far that
// the hull stays BITE metres into the uncrushed flank, and slews round to lie along her side, so ice and steel touch
// along a line 12 to 25 m long that grinds aft for SCRAPE seconds (the berg's push, slew and the contact line are
// tabulated at build: pose stays a pure function of t). The berg also rocks back from the blow.
// The ship's smoke, wake and the impact spray and sparks are particles and are the only history-dependent things.

import * as THREE from 'three';
import { SHIP, PALETTE } from '../config.js';
import { DEG, clamp, piecewise, smoothstep } from '../core/mathx.js';
import { spriteTexture } from '../core/textures.js';
import { Seascape, Iceberg } from '../world/seascape/Seascape.js';
import { ShipExterior } from '../world/ship/ShipExterior.js';
import { halfBeam } from '../world/ship/hull.js';
import { Humanoid } from '../characters/Humanoid.js';
import { ShipPath } from './ShipPath.js';
import { Actor } from './Actor.js';
import { IceFall } from './IceFall.js';
import { IceContact } from './IceContact.js';
import { Rocket } from './Rocket.js';
import { T } from './timeline.js';

const PROM = SHIP.deckY.promenade;
const RAIL_Z = 10.25; // the starboard gallery rail (ship report: spots stand 0.5 m inboard of it)
const FOG_CLEAR = new THREE.Color(PALETTE.fogSea);
const FOG_BANK = new THREE.Color(0x22324a);
const _c = new THREE.Color();
const _m = new THREE.Matrix4();

// Speed (m/s) and rate of turn (rad/s): full ahead, the order to turn after the bells, then the blow. She loses more
// than 2 m/s in the first 0.6 s, her bow is knocked to port, and twelve seconds later she lies dead in the water;
// her heading does not change after T.impact + 6.
const SPEED = [[0, 11], [T.turnOrder, 11], [T.impact, 8.6], [T.impact + 0.6, 6.4], [T.impact + 3.5, 3.0], [T.impact + 8, 0.8], [T.impact + 12, 0], [200, 0]]; // prettier-ignore
// Sea fog density: clear; the bank is coming in while we are below decks, thickens round the crow's nest and then
// thins just enough for the berg to resolve out of it.
const FOG = [[0, 0.0016], [T.cabin, 0.0016], [T.nest, 0.0105], [T.nest + 3, 0.017], [T.sighting - 1.5, 0.0125], [T.sighting + 2, 0.0085], [T.turn, 0.0058], [T.after, 0.0044], [200, 0.0042]]; // prettier-ignore
const TURN = [[0, 0], [T.turnOrder, 0], [T.turnOrder + 4, 1.25 * DEG], [T.impact, 1.3 * DEG], [T.impact + 0.4, 2.2 * DEG], [T.impact + 3, 0.5 * DEG], [T.impact + 6, 0], [200, 0]]; // prettier-ignore
// The distress rocket of the aftermath: fired from the bridge, it climbs and bursts white. Nobody answers it.
const ROCKET_AT = T.after + 2.5;
const SCRAPE = 7.0; // seconds the ice grinds along her side (IceFall uses the same figure)
// metres left between the crushed ice face and the plating: ice on steel (and outboard of the scars painted on her
// plating, ShipExterior's damage patches, which stand 1-1.5 cm off it)
const CONTACT_GAP = 0.03;
// How deep (metres) the hull would reach into the berg's UNCRUSHED flank once she has struck: the wall of ice is
// crushed flat on her plating over that overlap (IceContact), which is what makes the contact a LINE 10 to 20 m long
// instead of a point. Kept shallow and reached over most of a second: the ice resists, it does not swallow her bow.
const BITE = 0.75;
const BITE_IN = 0.8; // seconds from the first touch to the full bite
// The berg's motion along the plating's normal is smoothed (a Gaussian of this many seconds over the tabulated push):
// its velocity has no jump at the blow, so it never lurches at her - it is pressed along her side.
const PUSH_SMOOTH = 0.15;
// The flank (IceContact) in the berg's frame: from 18 m forward of its middle to 11 m aft, about 6.5 m high (so
// the black plating shows above the line where it grinds on her, from the deck and in the wide shot).
const WALL = { z0: -18, z1: 11, top: 6.5 };
const ROCK = 1.5 * DEG; // the berg rocks back from the blow (its crown away from her), and rings down
const _e = new THREE.Euler();
const _qa = new THREE.Quaternion();
const _pa = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _ms = new THREE.Matrix4();
const _mb = new THREE.Matrix4();
const _toShip = new THREE.Matrix4();
const _fromShip = new THREE.Matrix4();

// The lights stutter with each blow of the scrape: [film time, seconds].
const STUTTER = [[T.impact, 0.9], [T.impact + 0.7, 0.5], [T.impact + 2.2, 0.6], [T.deckIce + 0.9, 0.45], [T.jolt + 0.45, 0.6]]; // prettier-ignore
const TABLE_HZ = 30; // the berg's push and the contact line are tabulated at build (pure lookups afterwards)

// The crowd on the starboard promenade (ship-local). Walkers: x(t) = x + dir * speed * (t - T.deck).
const WALKERS = [
  { seed: 3, x: -7.5, z: 8.65, dir: 1, speed: 0.95 },
  { seed: 8, x: -7.9, z: 9.25, dir: 1, speed: 0.95 },
  { seed: 12, x: 17.0, z: 9.45, dir: -1, speed: 0.9 },
  { seed: 5, x: 17.3, z: 8.85, dir: -1, speed: 0.9 },
  { seed: 21, x: 24.0, z: 9.1, dir: -1, speed: 1.05 },
  { seed: 16, x: 0.0, z: 9.55, dir: 1, speed: 0.85 },
];
const RAIL = [
  { seed: 31, spot: 5, dx: 0.3 },
  { seed: 9, spot: 4, dx: 0 },
  { seed: 14, spot: 3, dx: -0.45 },
  { seed: 4, spot: 3, dx: 0.4 },
];
const TALKERS = [
  { seed: 6, x: 6.0, z: 8.0, ry: Math.PI / 2 + 0.35 },
  { seed: 11, x: 6.85, z: 8.15, ry: -Math.PI / 2 - 0.2 },
  { seed: 18, x: 15.6, z: 8.05, ry: Math.PI / 2 + 0.25 },
  { seed: 2, x: 16.4, z: 8.25, ry: -Math.PI / 2 - 0.4 },
];

export class SeaStage {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.camera = game.makeCamera(40, 0.3, 6000);
    this.actors = [];
    this._pose = {};
  }

  build() {
    const { game, scene } = this;
    this.sea = new Seascape(game, { seed: 4 });
    this.sea.attach(scene);
    this.sea.setWaveScale(0.3);

    this.ship = new ShipExterior(game, { sea: this.sea });
    scene.add(this.ship.group);
    this.ship.attachEffects(scene);

    this.path = new ShipPath({
      speed: (t) => piecewise(SPEED, t),
      turnRate: (t) => piecewise(TURN, t),
      duration: T.end + 2,
    });

    // (clearOf: its growlers drift round the far side - she grinds along its local -X flank, and a growler there
    // would stand inside her hull)
    this.berg = new Iceberg({ seed: 7, height: 24, radius: 30, sea: this.sea, clearOf: Math.PI });
    scene.add(this.berg.group);
    this._placeBerg();

    // a cool fill for the shaded starboard plating, switched on by the shots that need it
    this.fill = new THREE.DirectionalLight(0x7d95c4, 0);
    this.fill.position.set(0, 60, 120);
    this.fill.target = this.ship.group;
    scene.add(this.fill);

    // a warm halo on C-47's porthole, so one light on the great hull reads as *his* (the porthole shot fades it in)
    const hp = SHIP.heroPorthole;
    this.heroGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: spriteTexture('soft'), color: 0xffb35c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.heroGlow.position.set(hp.x, hp.y, hp.z + 0.6);
    this.heroGlow.scale.setScalar(1.5);
    this.heroGlow.visible = false;
    this.ship.group.add(this.heroGlow);

    this._buildCrowd();
    // the distress rocket: from the bridge of the ship as she lies at ROCKET_AT (she has all but stopped by then)
    const bridge = this.ship.anchors.bridge.position;
    const from = new THREE.Vector3(bridge.x - 3, bridge.y + 3, bridge.z + 6).applyMatrix4(this.shipFrame(ROCKET_AT));
    this.rocket = new Rocket({ at: ROCKET_AT, from, rise: 40 });
    scene.add(this.rocket.object);
    this._span = {};
    this.ice = new IceFall(this.ship, { contact: (t, out) => this.contactAt(t, out) });
    this._contact = { x0: 0, x1: 0, xm: 0, ym: 0, top: 0 };
    this._hasContact = false;
  }

  // ---------------------------------------------------------------------------------------------- the ship

  /** Ship-local -> world for the ship's pose at time t (position and heading only, no list): for camera rigs. */
  shipFrame(t, out = new THREE.Matrix4()) {
    const p = this.path.pose(t, this._pose);
    return out.makeRotationY(p.yaw).setPosition(p.x, 0, p.z);
  }

  /**
   * List (starboard down) and trim (bow down) in radians, and how far she has sunk (metres), at time t.
   * She heels into the turn, is thrown at least 2 degrees to port by the blow and rings back, then settles: by
   * T.flood she lists 4 degrees to starboard, is 3 degrees down by the bow and sits 2 m lower. (The exterior is
   * allowed to look steeper than the cabin's tilt in chapter 1.)
   */
  attitude(t) {
    const s = t - T.impact;
    const heel = smoothstep(T.turnOrder + 1, T.impact, t) * (1 - smoothstep(T.impact, T.impact + 1.5, t)) * 1.3 * DEG;
    // the blow is an impulse: she is thrown to port (more than 2 degrees from where she lay within 0.6 s) and rings down
    const kick = s > 0 ? -3.0 * DEG * Math.exp(-0.55 * s) * Math.sin(2.4 * s) : 0;
    const settle = smoothstep(T.impact + 1.5, T.flood, t);
    const sway = (Math.sin(t * 0.42) * 0.22 + Math.sin(t * 0.71 + 1) * 0.1) * DEG * (1 - 0.6 * settle);
    // the shudder of steel grinding on ice, strongest at the blow, dying with the scrape
    const grind = s > 0 && s < SCRAPE ? smoothstep(0, 0.08, s) * (0.25 + 0.75 * Math.exp(-s / 1.6)) * (1 - s / SCRAPE) : 0;
    const shudder = grind * 0.32 * DEG * Math.sin(t * 41) * (0.6 + 0.4 * Math.sin(t * 7.3 + 1));
    return {
      list: heel + kick + settle * 4.0 * DEG + sway + shudder, // starboard down
      trim: settle * 3.0 * DEG + Math.sin(t * 0.33 + 2) * 0.06 * DEG * (1 - settle), // bow down
      sink: settle * 2.0,
    };
  }

  /**
   * Open water (metres) between the plating and the ice face at the waterline, abreast of the berg, at time t.
   * About 0.05 from the blow on; negative would mean the ice cuts into the hull.
   */
  gapAt(t) {
    const pen = this._penetration(t, this._pushAt(t));
    return pen >= 0 ? CONTACT_GAP : CONTACT_GAP - pen;
  }

  /**
   * The contact line at time t, ship-local (tabulated at build, pure): { x0, x1 } its aft and fore ends at the
   * waterline, { xm } its middle, { len } its length (0 = no contact). Before the blow it is where she will be struck.
   */
  contactAt(t, out = {}) {
    const i = clamp(Math.round((t - this._pushT0) * TABLE_HZ), 0, this._cx0.length - 1);
    const k = t < this._pushT0 ? 0 : i;
    out.x0 = this._cx0[k];
    out.x1 = this._cx1[k];
    out.xm = 0.5 * (out.x0 + out.x1);
    out.len = t < this._pushT0 ? 0 : out.x1 - out.x0;
    return out;
  }

  _pushAt(t) {
    if (t < this._pushT0) return 0;
    const f = (t - this._pushT0) * TABLE_HZ;
    const i = Math.min(Math.floor(f), this._push.length - 2);
    const k = Math.min(1, f - i);
    return this._push[i] + (this._push[i + 1] - this._push[i]) * k;
  }

  /** The ship's world matrix at time t (track, heel, trim, sinkage, bob): what pose() gives her group. */
  _shipMatrix(t, out) {
    const p = this.path.pose(t, this._pose);
    const a = this.attitude(t);
    _pa.set(p.x, Math.sin(t * 0.5) * 0.08 - a.sink, p.z);
    _qa.setFromEuler(_e.set(a.list, p.yaw, -a.trim, 'YXZ'));
    return out.compose(_pa, _qa, _one);
  }

  /** The berg's world matrix at time t with the given push: where it stands, its heading and its rocking. */
  _bergMatrix(t, push, out) {
    _pa.copy(this._bergAt).addScaledVector(this._normal, push);
    const s = t - T.impact;
    const rock = s > 0 ? -ROCK * Math.exp(-1.1 * s) * Math.sin(3.1 * s) : 0; // crown away from her first
    _qa.setFromEuler(_e.set(0, this._bergYaw + this._turnAt(t), rock, 'XYZ'));
    return out.compose(_pa, _qa, _one);
  }

  /** How far (radians) the berg has been slewed round by the scrape at time t (tabulated: it swings with her side). */
  _turnAt(t) {
    if (!this._turn || t < this._pushT0) return 0;
    const f = (t - this._pushT0) * TABLE_HZ;
    const i = Math.min(Math.floor(f), this._turn.length - 2);
    const k = Math.min(1, f - i);
    return this._turn[i] + (this._turn[i + 1] - this._turn[i]) * k;
  }

  /** How deep the hull is inside the uncrushed flank at time t with the berg pushed `push` metres (> 0: biting). */
  _penetration(t, push) {
    this._shipMatrix(t, _ms);
    this._bergMatrix(t, push, _mb);
    _toShip.copy(_ms).invert().multiply(_mb);
    return this.flank.penetration(_toShip);
  }

  /** Every light on the ship (0..1): steady, then stuttering hard with each blow of the scrape (pure function of t). */
  lightsAt(t) {
    for (const [tj, len] of STUTTER) {
      const s = t - tj;
      if (s < 0 || s > len) continue;
      const n = Math.floor(s * 13);
      const h = Math.abs(Math.sin(n * 91.7 + tj * 13.1) * 43758.5) % 1;
      if (h < 0.55 - (0.35 * s) / len) return 0.06 + 0.3 * ((h * 7) % 1);
    }
    return 1;
  }

  /** Ship-local x of the middle of the ice face abreast of her at time t (berg pose and ship track only). */
  bergLocalX(t) {
    const push = this._pushAt(t);
    const q = this.path.pose(t);
    const dx = this._bergAt.x + this._normal.x * push - q.x;
    const dz = this._bergAt.z + this._normal.z * push - q.z;
    return dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw);
  }

  pose(t, jump) {
    const { ship, sea } = this;
    this._shipMatrix(t, _ms).decompose(ship.group.position, ship.group.quaternion, ship.group.scale);
    ship.group.updateMatrixWorld(true);
    const p = this.path.pose(t, this._pose);
    ship.setSpeed(t < T.impact ? p.speed / SHIP.cruiseSpeed : 0);
    ship.setLights(this.lightsAt(t));
    const flicker = t < T.impact ? 0 : piecewise([[T.impact, 1], [T.impact + 2.5, 0.9], [T.impact + 5, 0.7], [T.after + 3, 0.35], [T.after + 7.5, 0]], t);
    ship.setFlicker(flicker);
    // the seam opens from the bow aft, following the ice as it grinds along her side
    // (the torn, scored plating shows forward of the contact line: where the ice has already ground past her)
    ship.showDamage(smoothstep(T.impact, T.impact + 0.35, t), t < T.impact ? Infinity : this.contactAt(t, this._span).x1 + 1.5);
    this.rocket.pose(t);

    const bank = smoothstep(T.nest, T.nest + 4, t);
    sea.setFog({ density: piecewise(FOG, t), color: _c.copy(FOG_CLEAR).lerp(FOG_BANK, bank) });
    this.fill.intensity = this.rocket.flashAt(t) * 2.4; // the burst lights her for a moment (shots may add their own fill)
    this.heroGlow.visible = false;
    sea.time = 120 + t;

    this._poseBerg(t);
    // the flank is crushed onto the plating wherever she is inside it
    _toShip.copy(ship.group.matrixWorld).invert().multiply(this.berg.group.matrixWorld);
    _fromShip.copy(_toShip).invert();
    const c = this.flank.crush(_toShip, _fromShip);
    this._hasContact = t >= T.impact && t <= T.impact + SCRAPE && c.n > 0;
    if (this._hasContact) {
      const k = this._contact;
      k.x0 = c.x0;
      k.x1 = c.x1;
      k.xm = c.xm;
      k.ym = c.ym;
      k.top = c.top;
    }
    this.ice.pose(t);
    if (jump) {
      ship.prewarm(6);
      this.ice.reset(t);
    }
  }

  update(dt, t, camera) {
    this.ship.update(dt, t);
    this.sea.update(0, camera);
    this.ice.update(dt, t, this._hasContact ? this._contact : null);
    for (const a of this.actors) if (a.h.group.visible) a.update(dt);
  }

  // ---------------------------------------------------------------------------------------------- the berg

  /**
   * Put the berg where the ship's starboard bow meets it at T.impact, its flank (IceContact) laid along her side.
   * The flank is a flat wall of ice tangent to the plating at the impact point's station, leaning back with her
   * flare; the berg's heading follows the line of her side there. At T.impact the wall just touches the steel; from
   * then on the berg is eased outward only so far that the hull stays BITE metres inside the uncrushed wall (the
   * crushed face lies on the plating over the whole overlap, which is the contact line), and as her bow is knocked
   * away to port the berg follows her side. After the scrape it only ever gives way, so it comes to rest beside
   * the starboard bow where the grinding left it.
   */
  _placeBerg() {
    const p = this.path.pose(T.impact);
    const m = this.shipFrame(T.impact);
    const xc = SHIP.impactPoint.x;
    const slope = (halfBeam(xc + 0.5, 0.5) - halfBeam(xc - 0.5, 0.5)) / 1; // < 0: she narrows toward the stem
    const flare = (halfBeam(xc, 6) - halfBeam(xc, 0.5)) / 5.5;
    const phi = Math.atan(-slope);
    // the plating's outward normal at the station, in the world (horizontal)
    this._normal = new THREE.Vector3(-slope, 0, 1).normalize().transformDirection(m).setY(0).normalize();
    // how far the berg's waterline stands out toward her side (its local -X), wherever along the face that is
    let reachOut = 0;
    for (let d = -75; d <= 75; d += 3) reachOut = Math.max(reachOut, this.berg.waterlineRadius(Math.PI + d * DEG) * Math.cos(d * DEG));
    this._radius = reachOut;
    const reach = reachOut + 0.6; // the wall stands a little proud of the berg's own waterline
    this.flank = new IceContact(this.berg, { reach, flare, z0: WALL.z0, z1: WALL.z1, top: WALL.top, gap: CONTACT_GAP, seed: 7 });
    this.flank.carve(this.berg.body.geometry, BITE);
    const contact = new THREE.Vector3(xc, 0.5, halfBeam(xc, 0.5)).applyMatrix4(m);
    this._bergAt = contact.addScaledVector(this._normal, reach + CONTACT_GAP);
    this._bergYaw = p.yaw - Math.PI / 2 + phi;
    // exactly touching at the blow
    for (let i = 0; i < 3; i++) this._bergAt.addScaledVector(this._normal, this._penetration(T.impact, 0));

    // The tables start LEAD seconds before the blow (push and turn 0 there), so the smoothed push can ease in.
    const step = 1 / TABLE_HZ;
    const lead = Math.ceil(PUSH_SMOOTH * 3 * TABLE_HZ);
    this._pushT0 = T.impact - lead * step;
    const n = lead + Math.ceil((T.end + 2 - T.impact) * TABLE_HZ) + 2;
    const raw = new Float64Array(n);
    this._push = new Float32Array(n);
    this._cx0 = new Float32Array(n);
    this._cx1 = new Float32Array(n);
    this._turn = new Float32Array(n);
    const crushAt = (t) => {
      this._shipMatrix(t, _ms);
      this._bergMatrix(t, this._push[Math.round((t - this._pushT0) * TABLE_HZ)], _mb);
      _toShip.copy(_ms).invert().multiply(_mb);
      _fromShip.copy(_toShip).invert();
      return this.flank.crush(_toShip, _fromShip, true);
    };
    // pass 1: the push that would hold the bite exactly, frame by frame, and the slew that follows her side
    let push = 0;
    let turn = 0;
    let xm = xc;
    for (let i = lead; i < n; i++) {
      const t = this._pushT0 + i * step;
      const bite = BITE * smoothstep(0, BITE_IN, t - T.impact);
      const scraping = t <= T.impact + SCRAPE;
      // shoved along her side, the berg slews round to lie along it: its flank follows the line of her plating at
      // the contact (she turns to port and her side straightens out aft of the bow), so the ice stays on the steel
      // over the whole flank instead of only at one end of it
      if (scraping) {
        const q = this.path.pose(t);
        const s = halfBeam(xm + 0.5, 0.5) - halfBeam(xm - 0.5, 0.5);
        const target = q.yaw + Math.atan(-s) - (p.yaw + phi);
        turn += (target - turn) * (1 - Math.exp(-step / 0.35));
      }
      this._turn[i] = turn;
      for (let k = 0; k < 3; k++) {
        const need = this._penetration(t, push) - bite; // > 0: deeper than the bite; < 0: she is pulling away
        if (Number.isFinite(need) && (scraping || need > 0)) push += need; // (after the scrape it only gives way)
      }
      raw[i] = push;
      this._push[i] = push;
      const c = crushAt(t);
      if (c.n) xm = 0.5 * (c.x0 + c.x1);
    }
    // pass 2: smooth it (no step in the berg's velocity anywhere, the blow included) ...
    const sig = PUSH_SMOOTH * TABLE_HZ;
    const span = Math.ceil(sig * 3);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let wsum = 0;
      for (let j = -span; j <= span; j++) {
        const w = Math.exp((-0.5 * j * j) / (sig * sig));
        sum += raw[clamp(i + j, 0, n - 1)] * w;
        wsum += w;
      }
      this._push[i] = sum / wsum;
    }
    // ... and read the contact line it gives
    for (let i = 0; i < n; i++) {
      const t = this._pushT0 + i * step;
      const c = t >= T.impact ? crushAt(t) : { n: 0 };
      this._cx0[i] = c.n ? c.x0 : i ? this._cx0[i - 1] : xc;
      this._cx1[i] = c.n ? c.x1 : i ? this._cx1[i - 1] : xc;
    }
  }

  _poseBerg(t) {
    this._bergMatrix(t, this._pushAt(t), _mb).decompose(this.berg.group.position, this.berg.group.quaternion, this.berg.group.scale);
    this.berg.group.updateMatrixWorld(true);
  }

  /** For a shot after a cut: stand the berg at ship-local (x, z) of the ship's pose at time t. */
  setBergAstern(t, x, z) {
    this.shipFrame(t, _m);
    this.berg.group.position.set(x, 0, z).applyMatrix4(_m);
    this.berg.group.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------------------------------------- people

  _buildCrowd() {
    const ship = this.ship;
    const add = (h, cues, place) => {
      ship.group.add(h.group);
      const actor = new Actor(h, cues);
      actor.place = place;
      this.actors.push(actor);
      return actor;
    };
    const jolt = T.jolt + 0.45;
    const spots = ship.anchors.railSpots.children;

    this.walkers = WALKERS.map((w) => {
      const h = new Humanoid({ preset: 'passenger', seed: w.seed });
      const stride = w.speed / Math.max(0.1, h.groundSpeed('stroll'));
      const cues = [
        { t: 0, clip: 'stroll', speed: stride },
        { t: jolt, clip: 'stumble', once: true, fade: 0.12 },
      ];
      return add(h, cues, (t) => {
        // the jolt shot picks the stroll up as if six seconds into it; the stumble stops them where they are
        const lt = Math.min(t, jolt) - (t >= T.jolt ? T.jolt - 6 : T.deck);
        h.group.position.set(w.x + w.dir * w.speed * lt, PROM, w.z);
        h.group.rotation.set(0, (w.dir * Math.PI) / 2, 0);
      });
    });
    this.rail = RAIL.map((r) =>
      add(new Humanoid({ preset: 'passenger', seed: r.seed }), [
        { t: 0, clip: 'leanRail' },
        { t: jolt + 0.15, clip: 'flinch', once: true, fade: 0.1 },
      ], (t, h) => {
        const s = spots[r.spot];
        h.group.position.set(s.position.x + r.dx, PROM, RAIL_Z - 0.35);
        h.group.rotation.set(0, 0, 0);
      }),
    );
    this.talkers = TALKERS.map((p) =>
      add(new Humanoid({ preset: 'passenger', seed: p.seed }), [
        { t: 0, clip: 'talk' },
        { t: jolt + 0.1, clip: 'flinch', once: true, fade: 0.1 },
      ], (t, h) => {
        h.group.position.set(p.x, PROM, p.z);
        h.group.rotation.set(0, p.ry, 0);
      }),
    );
    this.passengers = [...this.walkers, ...this.rail, ...this.talkers];

    const nest = ship.anchors.crowsNest;
    this.lookout = add(new Humanoid({ preset: 'crew', seed: 2 }), [
      { t: 0, clip: 'lookout' },
      { t: T.sighting + 0.5, clip: 'point', once: true, fade: 0.15 },
    ], (t, h) => {
      h.group.position.copy(nest.position);
      h.group.rotation.set(0, nest.rotation.y, 0);
    });
    for (const a of this.actors) a.h.group.visible = false;
  }

  /** Show and pose a set of actors ('deck' / 'jolt' = the passengers, 'nest' = the lookout, null = nobody). */
  poseCast(which, t, jump) {
    for (const a of this.actors) {
      const on = which === 'nest' ? a === this.lookout : (which === 'deck' || which === 'jolt') && a !== this.lookout;
      const appear = on && !a.h.group.visible;
      a.h.group.visible = on;
      if (!on) continue;
      a.place(t, a.h);
      a.sync(t, jump || appear);
    }
  }

  dispose() {
    for (const a of this.actors) a.h.dispose();
    this.actors.length = 0;
    this.ice.dispose();
    this.flank.dispose();
    this.rocket.dispose();
    this.fill.removeFromParent();
    this.fill.dispose();
    this.heroGlow.removeFromParent();
    this.heroGlow.material.dispose(); // (the sprite texture is the shared cached one)
    this.ship.dispose();
    this.berg.dispose();
    this.sea.dispose();
  }
}

