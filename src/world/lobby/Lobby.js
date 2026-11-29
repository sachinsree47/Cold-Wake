// =====================================================================================================
// Lobby - the Part 3 set, "The Lift Shaft": the B deck first-class lobby of the S.S. Meridian at the head of the aft
// stairs (LOBBY in config.js), 8 m by 6 m by 2.5 m (3.3 m in the bay at the bow end, LOBBY.bay), pitch dark, and the lift well behind its starboard wall, from a pit
// nine metres down to the headgear over A deck.
//
// THE ROOM. Mahogany wainscot to the dado rail, cream wallpaper, a white boarded ceiling with its fittings dead, a red
// carpet with a patterned border, a brass B DECK plate, and the room knocked about by the list: a sofa slid back
// against the starboard wall, a potted palm fallen and spilled, a side table on its side, a lamp knocked over on the
// console, the deck plan hanging crooked, the clock stopped at 11:52. In the aft port corner the well of the aft
// stairs, the top steps going down into black water. On the port wall a red fire-axe case, IN CASE OF FIRE / BREAK
// GLASS, the axe inside. In the starboard wall the lift: B deck's openwork brass landing gate in a brass surround, the
// floor indicator over it, a call button, the interlock box on the gate's bow jamb. In the bow wall, under the bay where
// the ceiling steps up, the tall glazed double doors to the grand staircase (a clear opening LOBBY.exit.height = 2.7 m
// high: a child on an adult's shoulders goes through under the head), the GRAND STAIRCASE board over them, chalked WATER BEYOND. DO NOT OPEN. A.P., bolted, the sea spraying through their seams.
// One dim, flickering, red emergency lamp over the stairhead.
//
// THE WELL (SHAFT in layout.js). Steel walls; in the lobby-side wall the landings of C deck (shut, the sea forced
// through its lattice and pouring across the well), B deck (the lobby's) and A deck (shut, wet). The car, stuck two
// decks down, on guide rails on the aft and bow walls; its flat roof with a hatch, the crosshead over it on the sling's
// two uprights, the safety brake's shoe on the bow rail. The counterweight on the aft wall in its own guides. The hoist
// ropes from the crosshead over the traction sheave in the headgear and down to the counterweight. The service ladder
// down the bow wall (some rungs missing, some rusted through). A steel joist fallen slantwise across the well between B
// and A deck. Black water in the pit, rising. One dim red bulkhead lamp on the outboard wall.
//
// CUT-AWAY: every wall of the well is one-sided, facing in; a camera outside its bow wall (LOBBY.shaft.view, looking
// aft) sees the whole inside of the well at any height (the ladder stays). The outside of the lobby block is a dark
// steel skin facing out (never seen from inside the lobby), so no back face of the room shows from there.
//
// LIGHT: stock Lambert / Phong materials that answer to ordinary scene lights; the water is Phong with a shader
// injection (waterMat.js). The level owns the real lights (the boy's torch, the hero's). The set brings a very low
// hemisphere fill and two dim shadowless red lamps (the stairhead, the well). Nothing toggles a light's `visible`.
// Spray and mist particles take the colour of the light that reaches them (lightProbe.js).
// Files: layout.js (derived numbers), materials.js, waterMat.js, paint.js (atlas, rust), lightProbe.js, build/ (shell,
// stairwell, shaft and skin, props), FoldingGate.js, Water.js, Lift.js, Shaft.js (ladder, holds, joist),
// ShaftWater.js (pour, top pour, spill, pit, crash), GateGush.js (the sea out of B deck's gate), AxeCase.js,
// ExitDoors.js, DoorLeak.js (the jets round the shut doors, the stream through them once open), LitSpray.js,
// LobbyLights.js; props/FireAxe.js.
//
// Everything is authored in the LOBBY-LOCAL frame of config.js (origin = centre of the lobby floor, +X bow, +Y up, +Z
// starboard; the starboard wall face is z = +3; B deck's floor is y = 0). The level parents `group` under a room root
// that it tilts.
//
// CONTRACT
//   new Lobby(game, opts?)             opts.shadows (default game.quality.shadows ?? QUALITY.shadows)
//   group: THREE.Group                 lobby-local frame
//   collision: CollisionWorld          walls ('wall'), the stairwell ('stairwell'), the lift well ('shaft', always on:
//                                      nobody walks into the well; the level places the climber itself), B deck's
//                                      landing gate ('liftGate', while gate < 0.85), the fire-axe case ('axeCase'), the
//                                      exit ('exit', while open < 0.85) and its leaves back against the bow wall once
//                                      open ('exitOpen'), the vestibule ('wall'), furniture ('sofa', 'palm', 'table',
//                                      'console'); floor and ceiling as camera-only boxes. collision.bounds is set.
//   anchors: { name: Object3D }        children of group; one per LOBBY.anchors entry (position, rotation.y = ry) plus:
//                                      lamp gateSpot lock axeCase bolt exitDoors stairTop dial clock deckPlan bDeckPlate
//                                      ladderTop rung (the top rung) wellLamp joist cutaway (LOBBY.shaft.view at B deck)
//   shaft: {
//     bounds: { x0, x1, z0, z1, y0, y1 }     the inside of the well
//     holds: [{ id, x, y, z, ok, kind }]     every place a hand can take on the way down the bow wall, sorted from the
//                                            top down: rungs (kind 'rung', x, z = the middle of the rung) and, beside the
//                                            gaps where rungs are missing, grips within 0.5 m of the ladder line (kind
//                                            'bracket'). Three rungs are missing; four rungs are rotten (ok = false):
//                                            never two bad holds in a row, none in the top four. A rotten rung looks
//                                            sound in the dark and shows eaten with rust in a light.
//     breakHold(id)                          it gives way: a rung snaps (one half hangs, the other falls), a bracket
//                                            tears off and falls (the level plays the sounds)
//     setWater(y), water                     the water in the well (clamped to the pit .. the headgear)
//     pour: { setFlow(k), flow, pulse(strength = 1) -> seconds, pulsing, zone: { y0, y1 } }   C deck's pour; pulse:
//                                            it swells for about a second and fans out against the bow wall and the
//                                            ladder between zone.y0 and zone.y1
//     topPour: { setFlow(k), flow }          water through A deck's gate, running down on the car (0 by default)
//     view: { x, z }                         = LOBBY.shaft.view
//   }
//   lift: {                                Lift.js
//     setY(y), y                             the car's floor, lobby-local; starts at -LOBBY.lift.stuckBelow, clamped to
//                                            the pit buffers .. LOBBY.shaft.jam (where the crosshead meets the joist).
//                                            The counterweight moves the opposite way (until the rope parts); the ropes
//                                            follow. Poses at once
//     cage, roof, roofY                      Object3D at the middle of the car's floor; Object3D at the middle of the top
//                                            of the roof; lobby-local y of the roof's top
//     crosshead: { y }                       the crosshead's underside, metres over the roof's top
//     hatch: { setOpen(k), open, x, z, size } x, z relative to `roof`; 0 shut (flush) .. 1 thrown back flat on the roof
//     brake: { anchor, hit() -> blowsLeft, released }   3 blows; sparks each; the last knocks the shoe off: it falls
//     shudder(strength), jam()               jam: the crosshead hits the joist: sparks, dust, the joist rings and lurches
//     rope: { fray(k 0..1), part(), frayed, parted, strands }
//     crash() -> seconds                     the car has hit the water: a column of water and spray up the well, bursting
//                                            out through B deck's gate into the lobby
//     setGate(k), gate                       B deck's landing gate (and the car's own), 0 shut .. 1 folded open
//     lock: { anchor, hit() -> blowsLeft, broken }   the interlock, 2 blows
//     counterweight, landingGate, cageGate, cGate, aGate, needle, body, cageFloorY
//   }
//   axeCase: { anchor, break(), broken, axe }        AxeCase.js; axe: the axe hanging inside (hide it when it is taken)
//   exit: { setOpen(k), open, setLeak(k), leak, bolt: { anchor, setDrawn(k), drawn }, burst() -> seconds, bursting }
//                                      ExitDoors.js: the leaves open TOWARD the lobby, back against the bow wall
//   stairwell: { setWater(y), water }  the water in the stairwell (starts at -1.2; never above the floor; hidden while the
//                                      flood sheet is up)
//   flood: { setLevel(y), level }      a sheet of water over the whole lobby floor and the vestibule beyond the doors
//                                      (hidden at y <= 0.005, clamped to 1.6); setWake(x, z, k): foam and rings round
//                                      someone wading there. Once the doors are open the sea keeps streaming in
//                                      through the doorway at that level (ExitDoors.setStream, done here)
//   lights: { setEmergency(k), setFlicker(k), setWell(k), lamp, wellLamp }   LobbyLights.js
//   update(dt, time)                   a no-op for dt <= 0 or NaN
//   dispose()                          releases every geometry, material and texture the set created
// Every setter ignores NaN and clamps out-of-range input.
//
// ADDITIONS (beyond the contract)
//   atmosphere: { fog: { color, density }, background }   setCeilingVisible(bool)
//   parts (Shaft.js: ladder, joist), water (ShaftWater.js), probe (LightProbe), fx (dust), sparks, mats, staticMeshes
//   water.gush(strength = 1) -> seconds   the sea thrown out through B deck's open gate into the lobby (GateGush.js:
//                                      a thick broken sheet, its foaming tongue over the carpet, the carpet left dark and
//                                      wet, lit spray and mist); the car's crash at the bottom of the well makes a smaller one
// =====================================================================================================

import * as THREE from 'three';
import { QUALITY } from '../../config.js';
import { CollisionWorld } from '../../core/collision.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { disposeObject } from '../../core/dispose.js';
import { clamp, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { makeLobbyMaterials } from './materials.js';
import { gushMaterial, poolMaterial } from './waterMat.js';
import { buildShell, bakeShell } from './build/shell.js';
import { buildStairwell } from './build/stairwell.js';
import { buildShaft, buildSkin } from './build/shaft.js';
import { buildProps } from './build/props.js';
import { WaterSurface } from './Water.js';
import { Lift } from './Lift.js';
import { ShaftParts } from './Shaft.js';
import { ShaftWater } from './ShaftWater.js';
import { AxeCase } from './AxeCase.js';
import { ExitDoors } from './ExitDoors.js';
import { LobbyLights } from './LobbyLights.js';
import { LightProbe } from './lightProbe.js';
import { L, HX, HZ, H, WT, PORT, STBD, AFT, BOW, BAY, WELL, LIFT, SHAFT, LADDER, EXIT, AXE_CASE, LOCK, SOFA, PALM, SIDE_TABLE, CONSOLE, CLOCK, DECK_PLAN, B_PLATE, DIAL, WELL_LAMP } from './layout.js';

export { Lift, ShaftParts, ShaftWater, AxeCase, ExitDoors, LobbyLights };

/** What the set is lit for: near black with a little warmth, so the torch beam falls off into murk. */
export const ATMOSPHERE = { fog: { color: 0x0c0605, density: 0.07 }, background: 0x050302 };

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const FLOOD_MAX = 1.6;
const FLOOD_MIN = 0.005;

export class Lobby {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'Lobby';
    this.collision = new CollisionWorld();
    this.anchors = {};
    this.atmosphere = ATMOSPHERE;
    this._t = 0;
    const shadows = opts.shadows ?? game?.quality?.shadows ?? QUALITY.shadows;
    const mats = (this.mats = makeLobbyMaterials());
    const setMat = (k) => (k === 'glow' ? mats.glow : mats.set[k]);
    const rng = new RNG(3011);

    // ---- static set: room, stairwell, the well, the skin, furniture (one batch); the ceiling its own
    const b = new GeoBatch();
    const c = new GeoBatch();
    const g = new GeoBatch();
    buildShell(b, g);
    buildStairwell(b, rng);
    buildShaft(b);
    buildSkin(b);
    buildProps(b, rng);
    bakeShell(b);
    const ceil = b.buckets.get('ceiling');
    if (ceil) {
      c.buckets.set('ceiling', ceil);
      b.buckets.delete('ceiling');
    }
    this.staticMeshes = b.build(setMat, this.group, 'lobby');
    for (const m of this.staticMeshes) {
      m.receiveShadow = true;
      m.castShadow = shadows;
    }
    this.ceiling = new THREE.Group();
    this.ceiling.name = 'Lobby:ceiling';
    this.group.add(this.ceiling);
    for (const m of c.build(setMat, this.ceiling, 'lobbyCeiling')) {
      m.receiveShadow = true;
      m.castShadow = shadows;
    }
    for (const m of g.build(setMat, this.group, 'lobbyGlow')) m.renderOrder = 6;

    // ---- particles: dust and grit; sparks (they are light, so additive)
    this.fx = new ParticleSystem({ capacity: 320, texture: spriteTexture('soft'), blending: 'normal' });
    this.fx.mesh.name = 'Lobby:fx';
    this.fx.mesh.visible = false;
    this.group.add(this.fx.mesh);
    this.sparks = new ParticleSystem({ capacity: 260, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 11 });
    this.sparks.mesh.name = 'Lobby:sparks';
    this.sparks.mesh.visible = false;
    this.group.add(this.sparks.mesh);
    this.probe = new LightProbe(this.group);

    const boxes = this._buildCollision();

    // ---- the moving pieces
    this.parts = new ShaftParts(mats, this.group, this.fx);
    this.lift = new Lift(mats, this.group, { fx: this.fx, sparks: this.sparks, joist: this.parts.joist, boxes: { gate: boxes.gate } });
    this.water = new ShaftWater(mats, this.group, { lift: this.lift, probe: this.probe });
    this.lift.crash = () => this.water.crash();
    this.axeCase = new AxeCase(mats, this.group, this.fx);
    this.exit = new ExitDoors(mats, this.group, {
      boxes: { shut: boxes.exit, open: boxes.exitOpen },
      waveMaterial: mats.track(gushMaterial('lobby:wave')), // (a heavy body of water, not a falling curtain)
    });
    this.lights = new LobbyLights(mats, this.group);
    if (!shadows) {
      this.group.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
    }

    // ---- water in the stairwell, and the flood sheet over the floor
    this._floodMat = mats.track(poolMaterial('lobby:flood', { alpha: 0.9, scum: 0 }));
    const sw = new WaterSurface(this._floodMat, { x0: WELL.x0 - 1.6, x1: WELL.x1, z0: WELL.z0, z1: WELL.z1, nx: 10, nz: 4, amp: 0.012, name: 'Lobby:stairwellWater' });
    this.group.add(sw.mesh);
    const fl = new WaterSurface(this._floodMat, { x0: AFT, x1: BOW, z0: PORT, z1: STBD, nx: 16, nz: 12, amp: 0.02, name: 'Lobby:flood' });
    this.group.add(fl.mesh);
    // the vestibule beyond the doors: the same water, seen through the open doorway and waded through
    const vz = EXIT.w / 2 + 0.05;
    const fv = new WaterSurface(this._floodMat, { x0: BOW - 0.02, x1: EXIT.hallX + 0.02, z0: EXIT.z - vz, z1: EXIT.z + vz, nx: 6, nz: 3, amp: 0.02, name: 'Lobby:floodVestibule' });
    this.group.add(fv.mesh);
    this._surfaces = [sw, fl, fv];
    this._wake = { x: 0, z: 0, k: 0 };
    const self = this;
    this.stairwell = {
      surface: sw,
      water: -1.2,
      setWater(y) {
        if (!finite(y)) return;
        this.water = clamp(y, WELL.bottom, -0.01);
        sw.setLevel(this.water);
      },
    };
    this.flood = {
      surface: fl,
      level: 0,
      setLevel(y) {
        if (!finite(y)) return;
        this.level = clamp(y, 0, FLOOD_MAX);
        fl.setLevel(Math.max(this.level, 0.002));
        fv.setLevel(Math.max(this.level, 0.002));
        self._waterVisibility();
      },
      /** A wake where someone wades: foam and rings round (x, z), strength k (0 = none). */
      setWake(x, z, k) {
        if (!finite(x) || !finite(z) || !finite(k)) return;
        self._wake.x = x;
        self._wake.z = z;
        self._wake.k = clamp(k);
      },
    };
    this.stairwell.setWater(-1.2);
    this.flood.setLevel(0);

    // ---- the well, as the level sees it
    const water = this.water;
    const parts = this.parts;
    this.shaft = {
      bounds: { x0: SHAFT.x0, x1: SHAFT.x1, z0: SHAFT.z0, z1: SHAFT.z1, y0: SHAFT.y0, y1: SHAFT.y1 },
      holds: parts.holds,
      breakHold: (id) => parts.breakHold(id),
      water: water.water,
      setWater(y) {
        if (!finite(y)) return;
        water.setWater(y);
        parts.setWater(water.water);
        this.water = water.water;
      },
      pour: water.pour,
      topPour: water.topPour,
      view: { x: L.shaft.view.x, z: L.shaft.view.z },
    };
    this.shaft.setWater(SHAFT.water);

    this._buildAnchors();
  }

  _waterVisibility() {
    const up = this.flood.level > FLOOD_MIN;
    this.flood.surface.mesh.visible = up;
    this._surfaces[2].mesh.visible = up;
    this.stairwell.surface.mesh.visible = !up; // the sheet covers the well: never two surfaces at once
  }

  _buildCollision() {
    const col = this.collision;
    const box = (min, max, tag, extra = {}) => col.addBox({ min, max, tag, ...extra });
    const O = LIFT.open;
    const S = SHAFT;
    // walls, with their openings
    box([AFT - WT, 0, PORT - WT], [AFT, H, STBD + WT], 'wall');
    box([AFT - WT, 0, PORT - WT], [BOW + WT, BAY.h, PORT], 'wall');
    box([AFT - WT, 0, STBD], [O.x0, H, STBD + WT], 'wall');
    box([O.x1, 0, STBD], [BOW + WT, BAY.h, STBD + WT], 'wall');
    box([O.x0, O.h, STBD], [O.x1, H, STBD + WT], 'wall');
    const gate = box([O.x0, 0, STBD - 0.03], [O.x1, O.h, LIFT.landingGateZ + 0.05], 'liftGate');
    box([S.x0, S.y0, LIFT.landingGateZ + 0.05], [S.x1, H, S.z1 + 0.1], 'shaft');
    // the fire-axe case standing out of the port wall
    const A = AXE_CASE;
    box([A.x - A.w / 2 - 0.03, A.y - A.h / 2, PORT], [A.x + A.w / 2 + 0.05, A.y + A.h / 2, PORT + A.d + 0.02], 'axeCase');
    const ez0 = EXIT.z - EXIT.w / 2;
    const ez1 = EXIT.z + EXIT.w / 2;
    box([BOW, 0, PORT - WT], [BOW + WT, BAY.h, ez0], 'wall');
    box([BOW, 0, ez1], [BOW + WT, BAY.h, STBD + WT], 'wall');
    box([BOW, EXIT.h, ez0], [BOW + WT, BAY.h, ez1], 'wall');
    const exit = box([BOW - 0.09, 0, ez0], [BOW + WT, EXIT.h, ez1], 'exit');
    // the vestibule beyond: its side walls and its far end
    const vx1 = EXIT.hallX;
    const vh = EXIT.h + 0.25; // the vestibule's ceiling (build/shell.js)
    box([BOW + WT, 0, ez0 - 0.05 - WT], [vx1 + WT, vh, ez0 - 0.05], 'wall');
    box([BOW + WT, 0, ez1 + 0.05], [vx1 + WT, vh, ez1 + 0.05 + WT], 'wall');
    box([vx1 - 0.25, 0, ez0 - 0.05], [vx1 + WT, vh, ez1 + 0.05], 'wall');
    // the leaves, thrown back against the bow wall either side of the doorway
    const lw = EXIT.leafW + 0.06;
    const exitOpen = [
      box([BOW - 0.13, 0, ez0 - lw], [BOW, EXIT.h, ez0], 'exitOpen', { enabled: false }),
      box([BOW - 0.13, 0, ez1], [BOW, EXIT.h, ez1 + lw], 'exitOpen', { enabled: false }),
    ];
    // the stairwell, wall to wall, with its balustrade and the open top step
    box([AFT, WELL.bottom, PORT], [WELL.x1, WELL.railH + 0.15, WELL.railZ + 0.06], 'stairwell');
    // furniture: the sofa's rotated footprint in three cells, the palm, the table, the console
    {
      const c = Math.cos(SOFA.ry);
      const s = Math.sin(SOFA.ry);
      const n = 3;
      const hu = SOFA.L / n / 2;
      const hv = SOFA.D / 2;
      const ex = Math.abs(c) * hu + Math.abs(s) * hv;
      const ez = Math.abs(s) * hu + Math.abs(c) * hv;
      for (let i = 0; i < n; i++) {
        const u = -SOFA.L / 2 + (i + 0.5) * (SOFA.L / n);
        const wx = SOFA.x + u * c;
        const wz = SOFA.z - u * s;
        box([Math.max(wx - ex, AFT), 0, Math.max(wz - ez, PORT)], [Math.min(wx + ex, BOW), 0.9, Math.min(wz + ez, STBD)], 'sofa');
      }
    }
    box([PALM.x - 0.3, 0, PALM.z - 0.32], [PALM.x + 0.55, 0.45, PALM.z + 0.3], 'palm');
    box([SIDE_TABLE.x - 0.25, 0, SIDE_TABLE.z - 0.3], [SIDE_TABLE.x + 0.45, 0.56, SIDE_TABLE.z + 0.35], 'table');
    box([CONSOLE.x - CONSOLE.w / 2, 0, PORT], [CONSOLE.x + CONSOLE.w / 2, CONSOLE.h + 0.1, PORT + CONSOLE.d + 0.02], 'console');
    // camera-only floor and ceiling
    const cam = { blocksPlayer: false };
    box([AFT - WT, -0.5, PORT - WT], [vx1 + WT, 0, STBD + WT], 'floor', cam);
    box([AFT - WT, H, PORT - WT], [BAY.x0, H + 0.5, STBD + WT], 'ceiling', cam);
    box([BAY.x0, BAY.h, PORT - WT], [BOW + WT, BAY.h + 0.5, STBD + WT], 'ceiling', cam);
    box([BOW + WT, vh, PORT - WT], [vx1 + WT, vh + 0.5, STBD + WT], 'ceiling', cam);
    col.bounds = { minX: AFT, maxX: vx1 - 0.25, minZ: PORT, maxZ: STBD };
    return { gate, exit, exitOpen };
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
    for (const [name, a] of Object.entries(L.anchors)) anchor(name, a.x, a.y ?? 0, a.z ?? 0, a.ry ?? 0);
    const lead = LIFT.open.x0 + this.lift.landingGate.width;
    anchor('lamp', this.lights.lamp.x, this.lights.lamp.y, this.lights.lamp.z);
    anchor('gateSpot', lead + 0.02, 1.05, LIFT.landingGateZ - 0.03, Math.PI);
    anchor('lock', LOCK.x, LOCK.y, LOCK.z - 0.05, Math.PI);
    anchor('axeCase', AXE_CASE.x, this.axeCase.anchor.position.y, PORT + AXE_CASE.d, 0);
    anchor('bolt', BOW - 0.12, EXIT.boltY, EXIT.z - 0.12, -Math.PI / 2);
    anchor('exitDoors', BOW, 1.0, EXIT.z, -Math.PI / 2);
    anchor('stairTop', WELL.x1, 0, (WELL.z0 + WELL.z1) / 2, Math.PI / 2);
    anchor('dial', DIAL.x, DIAL.y, STBD - 0.04, Math.PI);
    anchor('clock', CLOCK.x - 0.05, CLOCK.y, CLOCK.z, -Math.PI / 2);
    anchor('deckPlan', DECK_PLAN.x, DECK_PLAN.y, PORT + 0.02, 0);
    anchor('bDeckPlate', B_PLATE.x, B_PLATE.y, PORT + 0.01, 0);
    anchor('rung', LADDER.x, LADDER.top, LADDER.z, Math.PI / 2);
    anchor('wellLamp', WELL_LAMP.x, WELL_LAMP.y, WELL_LAMP.z, Math.PI);
    anchor('joist', this.parts.joist.cross.x, this.parts.joist.cross.y, this.parts.joist.cross.z, 0);
    anchor('cutaway', L.shaft.view.x, 1.6, L.shaft.view.z, -Math.PI / 2);
  }

  setCeilingVisible(visible) {
    this.ceiling.visible = !!visible;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t += h;
    const t = finite(time) ? time : this._t;
    this.lift.update(h);
    this.parts.update(h);
    this.water.update(h, t);
    this.exit.update(h, t);
    this.lights.update(h, t);
    // the flood: foam where it comes in (the doorway in a burst, the lift's gate in the crash)
    const U = this._floodMat.userData.uniforms;
    U.uTime.value = t;
    U.uImpact.value[0].set(BOW - 0.4, EXIT.z, 1.4, this.exit.bursting || this.exit.open > 0.5 ? 0.9 : 0);
    U.uImpact.value[1].set(LIFT.x, STBD - 0.5, 1.1, this.water.column.visible ? 0.9 : 0);
    U.uImpact.value[2].set(this._wake.x, this._wake.z, 0.55, this._wake.k);
    // once the doors are open the sea keeps coming through the doorway at the flood's level
    const ex = this.exit;
    this._stream = (this._stream || 0) + ((ex.open > 0.85 && this.flood.level > 0.05 ? 1 : 0) - (this._stream || 0)) * (1 - Math.exp(-1.5 * h));
    ex.setStream(this._stream, this.flood.level);
    for (const s of this._surfaces) if (s.mesh.visible) s.update(h, t);
    this.fx.update(h);
    this.fx.mesh.visible = this.fx.count > 0;
    this.sparks.update(h);
    this.sparks.mesh.visible = this.sparks.count > 0;
  }

  dispose() {
    this.lift.dispose();
    this.parts.dispose();
    this.water.dispose();
    this.axeCase.dispose();
    this.exit.dispose();
    this.lights.dispose();
    for (const s of this._surfaces) s.dispose();
    this.fx.dispose();
    this.sparks.dispose();
    const tex = new Set(Object.values(this.mats.tex));
    for (const k of ['soft', 'smoke', 'spark', 'drop']) tex.add(spriteTexture(k)); // the particles' and the halo's (re-uploaded if used again)
    disposeObject(this.group);
    this.mats.dispose();
    for (const tx of tex) tx.dispose();
  }
}

export { HX, HZ };
