// =====================================================================================================
// WirelessRoof - the roof of the wireless house (the second Part 6), straight above the wireless room, and the whole
// night round it: the first time the player sees outside from high up.
//
// The roof: wet canvas over planking with its seams, a low steel rail round the edge on stanchions, the open skylight
// (the room's opening) in its coaming with the hinges torn where the hatch went, two cowl ventilators, a locker lashed
// to eyes in the roof (the after corner of its canvas cover flogging), the aerial's lead-in post by the skylight (a
// steel post, a ribbed porcelain insulator on top: WIRELESS.roof.post), the topmast's backstays set up to its forward
// corners. Around it (roof/build.js) the ship: the house it stands on, the boat deck below on both sides with its empty
// davits swung out and their falls hanging down the side, ONE boat still in her davits far forward to starboard with a
// lantern by her, the wheelhouse forward and lower, the funnel towering aft with its guys and steam, the wireless mast
// forward carrying the aerial's spreader high overhead, the lead-in hanging from it, deck lamps alight here and there;
// she is down by the bow and forward of the bridge the forecastle is going under. And the night (roof/Night.js): the
// sea all round, level in the world for the given tilt, the moon's path, stars, four lifeboats with lanterns pulling
// away.
//
// ROOF frame: the room's own x and z (+X bow, +Z starboard), y up from the roof's surface. `group` is a child of the
// room's group at room y = WIRELESS.height + 0.12 (layout ROOF_Y), so a level can keep working in room coordinates;
// everything that takes or gives a POINT in the contract below is ROOM-LOCAL unless it says otherwise.
//
// LIGHT: a moon (DirectionalLight, no shadow map), the night's fill (HemisphereLight), two live deck lamps (the
// deckhouse front's, the last boat's lantern), the rocket's burst (PointLight, 0 except while it burns). None casts
// shadows; none is ever hidden: while the roof is not shown they are all at intensity 0 (setVisible).
//
// CONTRACT
//   new WirelessRoof(game, opts)   opts: { parent (the room's group), mats (the room's materials), skylight (the room's
//                                  Skylight: mast.fall() calls its crash()), trimDeg = 7, listDeg = 4 (the tilt the level
//                                  gives the room: the sea is placed for it), shadows }
//   group: THREE.Group             the ROOF frame (child of the room's group)
//   collision: CollisionWorld      ROOF frame x, z: the rail all round ('rail'), the skylight's coaming as a solid
//                                  block ('skylight': disable it while someone climbs through), the cowls ('vent'), the
//                                  locker ('locker'), the post ('post'), the backstays' eyes ('rail'); after the mast has
//                                  come down, the wreck ('wreck'). bounds set.
//   anchors: { name: Object3D }    children of group (ROOF frame, y up from the roof): one per WIRELESS.roof.anchors
//                                  entry (up postStand wireStand, rotation.y = ry) plus out (where someone who has just
//                                  climbed out stands, beside the opening on its port side, facing the bow), post (the
//                                  insulator's top), skylight (the middle of the opening at the roof), wireHome (the
//                                  middle of the free wire's sweeps, at hand height)
//   atmosphere: { fog: { color, density }, background }     for the night outside
//   edge(x, z) -> metres           from room-local (x, z) to the nearest rail (0 at or beyond it)
//   wire: { tipPosition(out) -> Vector3 (room-local), setFree(on), free, hold(point | null), fasten(), fastened }
//                                  free (as built): the end whips over the middle of the roof by itself, room y between
//                                  ROOF_Y + 1.2 and ROOF_Y + 2.2, x -2.4 .. 2.8, z -2.0 .. 2.0, sweeping past
//                                  wireStand; repeatable (it depends only on the clock and the gust); wider and faster
//                                  in a gust. hold(point): the end follows the room-local point (call every frame), the
//                                  wire taut up to the spreader; hold(null) lets it go. fasten(): made fast on the post
//                                  (taut, humming, sparks at the insulator). setFree(true) lets go of everything;
//                                  setFree(false) makes it fast quietly (checkpoints).
//   wind: { setGust(k), gust, dir: { x, z } }   gust 0..1 (NaN ignored, clamped): the guys hum and whip, spray drives
//                                  across the roof in streaks, the steam is torn flat, the loose canvas flogs, the wire
//                                  whips wider. dir: the way things are BLOWN, a unit vector in room x, z (aft, a
//                                  little to starboard)
//   rocket() -> seconds            a distress rocket from the bridge's starboard wing bursts overhead: the roof, the
//                                  ship, the sea and the boats lit white for a second or two
//   mast: { fall() -> seconds, fallen }    the topmast comes down across the roof into the skylight (it calls the
//                                  room's skylight.crash() when it hits), the stays whipping; the wreck then lies
//                                  across the roof (colliders 'wreck'). Returns the seconds until it hits.
//   setVisible(on), visible        shows or hides the roof and everything outside (the lights go to 0, never hidden);
//                                  hidden by default. The room's patch of sky over the skylight shows while it is hidden.
//   update(dt, time), dispose()    (the room calls both)
//   setRise(m)                     (WP35) the sea climbs the ship: metres risen in the world (the night's frame moves
//                                  up; spray breaks off the waterline at the bridge front and the hull's sides forward)
//
// ADDITIONS
//   night (Night: lights, flash, seaYAt), roofWire (LeadIn), topmast (Mast), lamps [PointLight], fx { sparks, steam },
//   streaks (LineSegments), flap (Mesh), toRoom(v) / toRoof(v) (in place), setAttitude(listDeg, trimDeg), mats (deck)
// =====================================================================================================

import * as THREE from 'three';
import { CollisionWorld } from '../../core/collision.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { clamp, RNG, valueNoise2 } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeDeckMaterials } from '../boatdeck/materials.js';
import { ROOF_Y } from './layout.js';
import { RF, RHX, RHZ, RSKY, POST, LOCKER, SHIP } from './roof/layout.js';
import { buildRoof, buildShip, ROOF_SOLIDS } from './roof/build.js';
import { Night } from './roof/Night.js';
import { LeadIn, FREE, WIND_DIR } from './roof/Wire.js';
import { Mast } from './roof/Mast.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const BAND = 1.75;
const INSET = 0.08; // the rail's line inside the roof's edge
const N_STREAK = 150;

export const ROOF_ATMOSPHERE = { fog: { color: 0x0a0f17, density: 0.0085 }, background: 0x04070b };

const _v = new THREE.Vector3();

export class WirelessRoof {
  constructor(game, opts = {}) {
    this.game = game;
    this.visible = true;
    this._skylight = opts.skylight || null;
    this.group = new THREE.Group();
    this.group.name = 'WirelessRoof';
    this.group.position.set(0, ROOF_Y, 0);
    (opts.parent || new THREE.Group()).add(this.group);
    this.content = new THREE.Group();
    this.content.name = 'WirelessRoof:content';
    this.group.add(this.content);
    this.atmosphere = ROOF_ATMOSPHERE;
    this.collision = new CollisionWorld();
    this.anchors = {};
    this._t = 0;
    const roomMats = opts.mats;
    const dm = (this.mats = makeDeckMaterials());
    const matOf = (k) => (k === 'porcelain' || k === 'metal' || k === 'bakelite' ? roomMats.set[k] : dm.set[k]);
    const shadows = !!opts.shadows;
    const trimDeg = finite(opts.trimDeg) ? opts.trimDeg : 7;
    const listDeg = finite(opts.listDeg) ? opts.listDeg : 4;

    // ---- the night first: the falls hang down to its sea
    this.night = new Night(this.group, { trimDeg, listDeg });
    const down = new THREE.Vector3(0, -1, 0).applyQuaternion(this.night.group.quaternion);
    const b = new GeoBatch();
    buildRoof(b);
    const ship = buildShip(b, (x, z) => this.night.seaYAt(x, z), down, new RNG(6601));
    this.staticMeshes = b.build(matOf, this.content, 'roof');
    for (const m of this.staticMeshes) {
      m.receiveShadow = true;
      m.castShadow = false;
    }
    this.night._glowsRoof = ship.glows;
    this.night.setAttitude(listDeg, trimDeg);
    // the static ropes and guys
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(ship.lines, 3));
    this.lineMat = new THREE.LineBasicMaterial({ color: 0x525a64 });
    this.lineMat.name = 'roof:ropes';
    this.ropes = new THREE.LineSegments(lg, this.lineMat);
    this.ropes.name = 'WirelessRoof:ropes';
    this.content.add(this.ropes);

    // ---- the two live deck lamps (outside `content`: lights are never hidden)
    this.lamps = ship.lamps.map((l, i) => {
      const p = new THREE.PointLight(l.color, 0, 14, 1.3);
      p.name = `roof:lamp${i}`;
      p.castShadow = false;
      p.position.set(l.x, l.y, l.z);
      p.userData.on = l.intensity;
      this.group.add(p);
      return p;
    });

    // ---- the topmast and spreader, the lead-in, the particles
    this.fx = {
      sparks: new ParticleSystem({ capacity: 160, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 13 }),
      steam: new ParticleSystem({ capacity: 90, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 11 }),
      dust: new ParticleSystem({ capacity: 80, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 11 }),
    };
    for (const [k, p] of Object.entries(this.fx)) {
      p.mesh.name = `WirelessRoof:${k}`;
      p.mesh.visible = false;
      this.content.add(p.mesh);
    }
    this.topmast = new Mast(this.content, roomMats, { onLand: () => this._mastDown() });
    this.roofWire = new LeadIn(this.content, roomMats);
    this.roofWire.setPost({ x: POST.x, y: POST.top + 0.012, z: POST.z });
    this.roofWire.onSpark = (x, y, z, n) => this._spark(x, y, z, 1.4, n);

    // ---- the weather: spray in streaks, the steam, the flogging canvas
    this._buildStreaks();
    this._buildFlap(dm);
    this._steamAcc = 0;
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.03, 0.006], color: 0xe8f0ff, colorEnd: 0xff7020, alpha: 1, fadeIn: 0, fadeOut: 0.5, gravity: -9.8, drag: 0.5, rotation: 0, spin: 0 };
    this._steamEm = { position: [0, 0, 0], velocity: [0, 0, 0], life: 4, size: [0.8, 5.5], color: 0xb4b8bc, colorEnd: 0x6a7078, alpha: 0.22, fadeIn: 0.1, fadeOut: 0.6, gravity: 0.5, drag: 0.4, rotation: 0, spin: 0, windFactor: 1 };
    this._rng = new RNG(6719);

    // ---- contract objects
    this._buildCollision();
    this._buildAnchors();
    const self = this;
    this._gust = 0;
    this.wind = {
      gust: 0,
      dir: { x: WIND_DIR.x, z: WIND_DIR.z },
      setGust(k) {
        if (!finite(k)) return;
        this.gust = clamp(k);
      },
    };
    this.wire = {
      get free() {
        return self.roofWire.free;
      },
      get fastened() {
        return self.roofWire.fastened;
      },
      get held() {
        return self.roofWire.held;
      },
      tipPosition(out = new THREE.Vector3()) {
        self.roofWire.tipPosition(out);
        out.y += ROOF_Y;
        return out;
      },
      setFree(on) {
        self.roofWire.setFree(!!on);
      },
      hold(point) {
        if (point && finite(point.x) && finite(point.y) && finite(point.z)) self.roofWire.hold(_v.set(point.x, point.y - ROOF_Y, point.z));
        else self.roofWire.hold(null);
      },
      fasten() {
        self.roofWire.fasten({ x: POST.x, y: POST.top + 0.012, z: POST.z });
      },
    };
    this.mast = {
      get fallen() {
        return self.topmast.fallen;
      },
      get falling() {
        return self.topmast.falling;
      },
      fall() {
        return self.topmast.fall();
      },
    };
    if (!shadows) this.content.traverse((o) => o.isMesh && (o.castShadow = false));
    this.setVisible(false);
    this._sync(0);
  }

  // ------------------------------------------------------------------------------------------ building

  _buildStreaks() {
    const r = new RNG(6733);
    this._st = [];
    for (let i = 0; i < N_STREAK; i++) this._st.push({ x: r.range(-7, 7), y: r.range(0, 3.4), z: r.range(-4.5, 4.5), v: r.range(0.75, 1.25), l: r.range(0.25, 0.6) });
    const g = new THREE.BufferGeometry();
    this._stPos = new Float32Array(N_STREAK * 6);
    const col = new Float32Array(N_STREAK * 6);
    for (let i = 0; i < N_STREAK; i++) {
      col.set([0.62, 0.68, 0.76, 0, 0, 0], i * 6);
    }
    this._stAttr = new THREE.BufferAttribute(this._stPos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this._stAttr);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.streakMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
    this.streakMat.name = 'roof:spray';
    this.streaks = new THREE.LineSegments(g, this.streakMat);
    this.streaks.name = 'WirelessRoof:spray';
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 12;
    this.content.add(this.streaks);
  }

  _buildFlap(dm) {
    // the torn-loose after corner of the locker's canvas: a little grid hanging over its after end
    const L = LOCKER;
    const nu = 6;
    const nv = 4;
    this._flapN = [nu, nv];
    const g = new THREE.PlaneGeometry(1, 1, nu, nv);
    this._flap0 = [];
    const p = g.attributes.position;
    const nrm = g.attributes.normal;
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5; // 0..1 along z
      const v = 0.5 - p.getY(i); // 0 at the top edge .. 1 at the free edge
      this._flap0.push({ u, v });
    }
    this.flapMat = new THREE.MeshLambertMaterial({ map: dm.tex.cloth, color: 0x6a6650, side: THREE.DoubleSide });
    this.flapMat.name = 'roof:canvasFlap';
    this.flap = new THREE.Mesh(g, this.flapMat);
    this.flap.name = 'WirelessRoof:flap';
    this.flap.frustumCulled = false;
    this.content.add(this.flap);
    this._flapAt = { x: L.x0 + 0.35, y: L.h + 0.04, z0: L.z0 - 0.03, z1: L.z1 + 0.03 };
  }

  _buildCollision() {
    const col = this.collision;
    const box = (x0, z0, x1, z1, tag, extra = {}) => col.addBox({ min: [x0, 0, z0], max: [x1, BAND, z1], tag, ...extra });
    const T = 0.3;
    const rx = RHX - INSET;
    const rz = RHZ - INSET;
    box(-rx - T, -rz - T, rx + T, -rz, 'rail');
    box(-rx - T, rz, rx + T, rz + T, 'rail');
    box(-rx - T, -rz, -rx, rz, 'rail');
    box(rx, -rz, rx + T, rz, 'rail');
    const S = RSKY;
    this.skylightBox = box(S.x0 - 0.05, S.z0 - 0.05, S.x1 + 0.05, S.z1 + 0.05, 'skylight');
    for (const c of ROOF_SOLIDS.cowls) box(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r, 'vent');
    const L = ROOF_SOLIDS.locker;
    box(L.x0 - 0.04, L.z0 - 0.17, L.x1 + 0.06, L.z1 + 0.17, 'locker');
    const P = ROOF_SOLIDS.post;
    box(P.x - P.r, P.z - P.r, P.x + P.r, P.z + P.r, 'post');
    for (const e of ROOF_SOLIDS.eyes) box(e.x - 0.12, e.z - 0.12, e.x + 0.2, e.z + 0.12, 'rail');
    if (ROOF_SOLIDS.slid) box(ROOF_SOLIDS.slid.x0, ROOF_SOLIDS.slid.z0, ROOF_SOLIDS.slid.x1, ROOF_SOLIDS.slid.z1, 'debris');
    // the wreck, once the mast is down: the topmast where it lies low over the roof, the two halves of the spreader
    const xLow = SHIP.mast.x - ((SHIP.mast.break - BAND) / (SHIP.mast.break - (RSKY.coam + 0.06))) * (SHIP.mast.x - RSKY.x);
    this.wreck = [
      box(RSKY.x - 0.15, -0.2, Math.min(rx, xLow), 0.2, 'wreck', { enabled: false }),
      box(RSKY.x - 0.14, -rz, RSKY.x + 0.14, S.z0 - 0.04, 'wreck', { enabled: false }),
      box(RSKY.x - 0.12, S.z1, RSKY.x + 0.2, rz, 'wreck', { enabled: false }),
    ];
    col.bounds = { minX: -rx + 0.05, maxX: rx - 0.05, minZ: -rz + 0.05, maxZ: rz - 0.05 };
  }

  _buildAnchors() {
    const anchor = (name, x, y, z, ry = 0) => {
      const o = new THREE.Object3D();
      o.name = `roofAnchor:${name}`;
      o.position.set(x, y, z);
      o.rotation.y = ry;
      this.group.add(o);
      this.anchors[name] = o;
      return o;
    };
    for (const [name, a] of Object.entries(RF.anchors)) anchor(name, a.x, a.y ?? 0, a.z ?? 0, a.ry ?? 0);
    anchor('out', RSKY.x, 0, RSKY.z0 - 0.42, Math.PI / 2);
    anchor('post', POST.x, POST.top, POST.z);
    anchor('skylight', RSKY.x, 0, RSKY.z);
    anchor('wireHome', FREE.cx, 1.7, FREE.cz);
  }

  // ------------------------------------------------------------------------------------------ contract

  /** Metres from room-local (x, z) to the nearest rail. */
  edge(x, z) {
    if (!finite(x) || !finite(z)) return 0;
    return Math.max(0, Math.min(RHX - INSET - Math.abs(x), RHZ - INSET - Math.abs(z)));
  }

  rocket() {
    return this.night.rocket();
  }

  setVisible(on) {
    this.visible = !!on;
    this.content.visible = this.visible;
    this.night.setVisible(this.visible);
    for (const l of this.lamps) l.intensity = this.visible ? l.userData.on : 0;
    if (this._skylight) this._skylight.setSkyVisible(!this.visible);
  }

  setAttitude(listDeg, trimDeg) {
    this.night.setAttitude(listDeg, trimDeg);
  }

  /** (WP35) The sea has climbed `m` metres up the ship (in the world) since the part began: she is going. */
  setRise(m) {
    this.night.setRise(m);
  }

  /** (WP35) The rise that puts the sea at roof-frame height y over roof-frame (x, z). */
  riseFor(x, z, y) {
    return this.night.riseFor(x, z, y);
  }

  toRoom(v) {
    v.y += ROOF_Y;
    return v;
  }

  toRoof(v) {
    v.y -= ROOF_Y;
    return v;
  }

  // ------------------------------------------------------------------------------------------ events

  _spark(x, y, z, speed, n) {
    const r = this._rng;
    const e = this._em;
    for (let i = 0; i < n; i++) {
      e.position[0] = x + r.range(-0.03, 0.03);
      e.position[1] = y;
      e.position[2] = z + r.range(-0.03, 0.03);
      e.velocity[0] = r.range(-1, 1) * speed + WIND_DIR.x * 1.5;
      e.velocity[1] = r.range(-0.4, 1.0) * speed;
      e.velocity[2] = r.range(-1, 1) * speed + WIND_DIR.z * 1.5;
      e.life = r.range(0.3, 0.8);
      e.size[0] = r.range(0.02, 0.045);
      e.rotation = r.range(0, 6.28);
      this.fx.sparks.emit(e);
    }
  }

  _mastDown() {
    for (const w of this.wreck) w.enabled = true;
    // sparks where the aerial's wires hit, splinters and grit off the roof
    this._spark(RSKY.x, RSKY.coam + 0.1, RSKY.z, 3, 40);
    this._spark(RSKY.x, 0.9, -RHZ + 0.1, 2, 16);
    this._spark(RSKY.x, 0.9, RHZ - 0.1, 2, 16);
    const r = this._rng;
    const e = { position: [0, 0, 0], velocity: [0, 0, 0], life: 2, size: [0.15, 0.7], color: 0x8a8a84, colorEnd: 0x4a4c50, alpha: 0.35, fadeIn: 0.05, fadeOut: 0.6, gravity: -0.3, drag: 1.4, rotation: 0, spin: 0 };
    for (let i = 0; i < 24; i++) {
      e.position[0] = RSKY.x + r.range(-0.3, 0.3);
      e.position[1] = r.range(0.1, 0.5);
      e.position[2] = r.range(-2.4, 2.4);
      e.velocity[0] = r.range(-1, 1) + WIND_DIR.x;
      e.velocity[1] = r.range(0.2, 1.4);
      e.velocity[2] = r.range(-1, 1);
      e.rotation = r.range(0, 6.28);
      this.fx.dust.emit(e);
    }
    if (this._skylight) this._skylight.crash();
  }

  // ------------------------------------------------------------------------------------------ per frame

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = finite(time) ? time : this._t;
    this._gust += (this.wind.gust - this._gust) * Math.min(1, h * 2.5);
    const g = this._gust;
    this.night.gust = g;
    this.topmast.update(h, g);
    this.roofWire.top.copy(this.topmast.spreaderMid(_v));
    this.roofWire.update(h, g);
    this.night.update(h, t);
    // the rocket's burst lights the roof more than the moon's angle would suggest: the lamps dim a little against it
    this._sync(t);
    for (const p of Object.values(this.fx)) {
      p.update(h);
      p.mesh.visible = p.count > 0;
    }
    if (!this.visible) return;
    this._steam(h, g);
    this._weather(h, t, g);
  }

  _sync() {
    if (!this.visible) return;
    const f = this.night.flash;
    for (const l of this.lamps) l.intensity = l.userData.on * (1 - 0.3 * f);
  }

  _steam(h, g) {
    const F = SHIP.funnel;
    const S = this.fx.steam;
    S.wind.set(WIND_DIR.x * (2 + 11 * g), -1.5 * g, WIND_DIR.z * (2 + 11 * g));
    this._steamAcc += h * (9 + 4 * g);
    const r = this._rng;
    const e = this._steamEm;
    const top = F.y1 + 1.0;
    const x = F.x + F.rx + 0.15 - (top - 0.2) * F.rake * 0.98;
    while (this._steamAcc >= 1) {
      this._steamAcc -= 1;
      e.position[0] = x + r.range(-0.1, 0.1);
      e.position[1] = top;
      e.position[2] = r.chance(0.5) ? -0.55 : 0.55;
      e.velocity[0] = r.range(-0.3, 0.3);
      e.velocity[1] = r.range(2.2, 3.4) * (1 - 0.6 * g);
      e.velocity[2] = r.range(-0.3, 0.3);
      e.life = r.range(3.2, 4.6);
      e.size[1] = r.range(4.5, 7) * (1 + 0.3 * g);
      e.gravity = 0.5 * (1 - g);
      e.rotation = r.range(0, 6.28);
      e.spin = r.range(-0.3, 0.3);
      S.emit(e);
    }
  }

  _weather(h, t, g) {
    // spray: streaks driven aft across the roof, more and faster and brighter in a gust
    const speed = 9 + 10 * g;
    const a = this._stPos;
    for (let i = 0; i < N_STREAK; i++) {
      const s = this._st[i];
      const v = speed * s.v;
      s.x += WIND_DIR.x * v * h;
      s.z += WIND_DIR.z * v * h;
      s.y -= (1.2 + 0.6 * s.v) * h;
      if (s.x < -7 || s.y < 0.02 || s.z > 4.8) {
        s.x = 7 + (s.x < -7 ? s.x + 7 : 0);
        s.y = 0.2 + ((i * 0.618) % 1) * 3.2;
        s.z = -4.5 + ((i * 0.381 + t * 0.07) % 1) * 9;
      }
      const L = s.l * (0.4 + 0.25 * v / 10);
      const k = i * 6;
      a[k] = s.x;
      a[k + 1] = s.y;
      a[k + 2] = s.z;
      a[k + 3] = s.x - WIND_DIR.x * L;
      a[k + 4] = s.y + 0.06 * L;
      a[k + 5] = s.z - WIND_DIR.z * L;
    }
    this._stAttr.needsUpdate = true;
    this.streakMat.opacity = 0.07 + 0.42 * g;
    // the canvas flogs: the free edge thrashes in the wind
    const F = this._flapAt;
    const p = this.flap.geometry.attributes.position;
    const amp = 0.05 + 0.3 * g;
    for (let i = 0; i < p.count; i++) {
      const { u, v } = this._flap0[i];
      const z = F.z0 + (F.z1 - F.z0) * u;
      const wv = v * v;
      const w = Math.sin(t * (9 + 8 * g) + u * 5 + v * 3) * amp * wv + (valueNoise2(t * 4, u * 3, 619) - 0.5) * amp * wv;
      // it lies back over the bare after end of the locker's top and lifts and thrashes, more in a gust
      const lift = clamp(0.2 + 0.8 * g);
      const x = F.x - v * 0.4 + w * 0.15;
      const y = F.y + 0.01 + v * (0.04 + 0.22 * lift) + Math.max(-v * 0.03, w);
      p.setXYZ(i, x, y, z + w * 0.2);
    }
    p.needsUpdate = true;
  }

  dispose() {
    this.topmast.dispose();
    this.roofWire.dispose();
    this.night.dispose();
    for (const p of Object.values(this.fx)) p.dispose();
    for (const m of this.staticMeshes) m.geometry.dispose();
    this.ropes.geometry.dispose();
    this.lineMat.dispose();
    this.streaks.geometry.dispose();
    this.streakMat.dispose();
    this.flap.geometry.dispose();
    this.flapMat.dispose();
    for (const l of this.lamps) l.dispose();
    this.mats.dispose();
    this.group.removeFromParent();
  }
}

