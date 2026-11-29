// =====================================================================================================
// FloodWater - the sea coming into the cabin: the rising surface, leaks, splashes and floating debris.
//
// The public API below is the CONTRACT other modules code against: keep every exported name and documented member.
//
// FRAMES. The room (a "room root" Object3D carrying the Cabin) is tilted by the level as the ship lists, but water
// stays level with the WORLD. So `group` is added to the SCENE (not to the room) and the surface is a world-horizontal
// plane; because the floor under it is tilted, the water is deeper on the low (starboard / bow) side.
// The room root sits at the world origin; `level` is the world-space Y of the surface (= height above the floor centre).
// Positions passed to this class are ROOM-LOCAL unless a parameter says world.
//
// CONTRACT
//   new FloodWater(game, { room, layout })
//                                     room: the room-root Object3D (reads room.matrixWorld every update)
//                                     layout: the shape of the room (layout.js): its box of walls, where the surface
//                                     lies, its door, furniture, lamps. Default cabinLayout(): the hero's cabin.
//                                     Chapter 2 passes corridorLayout().
//   group: THREE.Group                add to the scene root
//   level: number                     current surface height (world Y); read-only, change with setLevel()
//   setLevel(y)                       set the surface height immediately (the level script calls this every frame)
//   depthAt(x, z) -> number           water depth in metres (>= 0) above the cabin floor at room-local (x, z)
//   setFloatables(list)               Cabin.floatables - lift, bob and drift them once the water reaches them, keep them
//                                     inside the cabin walls; before that leave them where they rest
//   addLeak({ position, direction, strength = 1, kind = 'jet' }) -> { setStrength(v), remove() }
//                                     position/direction: THREE.Vector3, room-local. kind: 'jet' (pressurised stream, e.g.
//                                     through a cracked door frame) | 'spray' (fan of droplets) | 'drip' | 'sheet' (water
//                                     pouring down a wall / under the door)
//   splash(x, z, strength = 1)        one-off splash at a room-local point: ring ripple + droplets
//   wake(x, z, speed)                 call every frame for a body wading through the water (ripples / foam trail)
//   surge(strength = 1, from?)        a wave rolls through the room (the door gives way). from: { x, z } room-local,
//                                     where it comes in (default: the layout's surgeFrom, the cabin door)
//   isUnderwater(worldPos) -> bool    is this world-space point (e.g. the camera) below the surface inside the flooded area
//   update(dt, time)
//   dispose()
//
// ADDITIONS
//   setLight({ position?, color?, intensity?, ambient?, bedside? })
//                                     the lamp the water is lit by (glints, body colour, foam, droplets). position is
//                                     room-local (default CABIN.anchors.ceilingLamp), color default PALETTE.lampWarm,
//                                     intensity 1 = the normal ceiling lamp (0 = dark; dim it with the electric light and
//                                     switch it to the red emergency lamp), ambient = indirect share (default 0.22).
//                                     The water does not read scene lights: call this whenever the cabin lighting changes.
//                                     bedside (0..1) = the nightstand lamp's glow on the water; unset it follows intensity
//                                     while the key keeps its default warm colour and is off once the colour changes.
//   addLeak extra option: width (m) - breadth of a 'sheet' (default 0.75) or a 'jet' mouth (default 0.06).
//   surfaceY(x, z) -> number          world Y of the (sloshing / surging) surface over room-local (x, z)
//   floorY(x, z) -> number            world Y of the tilted floor at room-local (x, z)
//   bubbleRate: number                0..1, bubbles rising along the foot of the door once it is under water (default 1)
//   scum: number                      0..1, scum and old foam collecting against the walls on the low side (default 1)
//   doorOpen: boolean                 the doorway is open, so the contact foam runs round the jambs instead of across it
//                                     (default false; surge() sets it, since the surge is the door giving way)
//   ripples: number                   live ring sources (diagnostics)
//
// HOW IT WORKS
//   surface   a ~5k-triangle grid over the cabin, doorway and corridor (surfaceMaterial.js); the shader knows the
//             tilted floor analytically, so the shoreline, foam edge and depth colour agree with depthAt() exactly.
//   motion    WaveField.js - slosh, surge ridge and heave (these move the surface and count toward depth), plus a
//             pool of ring sources (splash / wake / drip / jet) and foam boils drawn as normals + foam.
//   leaks     Leaks.js - world-space ballistic streams, droplets, mist and impact effects.
//   debris    Debris.js - the floating props.
//   extras    bubbles along the door foot, silt motes around the camera while it is under water (the camera is
//             picked up from the render call, no wiring needed), splash crowns and surge spray.
//   Particles: about 1300 at most across four shared ParticleSystems.
// =====================================================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../../core/mathx.js';
import { floorWorldY } from '../../core/attitude.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { WaveField } from './WaveField.js';
import { LightRig } from './LightRig.js';
import { createSurfaceMaterial } from './surfaceMaterial.js';
import { LeakSystem } from './Leaks.js';
import { Debris } from './Debris.js';
import { cabinLayout } from './layout.js';

const G = 9.8;

/** Is room-local (x, z) inside one of the layout's wet regions? */
function inRegions(regions, x, z) {
  for (const r of regions) if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return true;
  return false;
}

/** One grid over every wet region of the layout (room-local x / z; the shader places the vertices). */
function buildSurfaceGeometry(regions) {
  const parts = regions.map((r) => {
    const w = r.maxX - r.minX;
    const d = r.maxZ - r.minZ;
    const g = new THREE.PlaneGeometry(w, d, Math.max(1, Math.round(w / r.cell)), Math.max(1, Math.round(d / r.cell)));
    g.rotateX(-Math.PI / 2);
    g.translate((r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

const _v = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _cam = new THREE.Vector3();

export class FloodWater {
  constructor(game, { room, layout } = {}) {
    this.game = game;
    this.room = room || new THREE.Object3D();
    this.layout = layout || cabinLayout();
    this.level = 0;
    this.bubbleRate = 1;
    this.scum = 1;
    this.doorOpen = false;
    this.group = new THREE.Group();
    this.group.name = 'FloodWater';
    this._time = 0;
    this._camera = null;

    this.wave = new WaveField(this.layout);
    this.light = new LightRig(this.layout);

    this.material = createSurfaceMaterial(this.layout);
    const u = this.material.uniforms;
    u.uRip.value = this.wave.ripples;
    u.uBoil.value = this.wave.boils;
    u.uBody.value = this.wave.bodies;
    u.uSlosh.value = this.wave.slosh;
    u.uSurge.value = this.wave.surgeVec;
    this.surface = new THREE.Mesh(buildSurfaceGeometry(this.layout.regions), this.material);
    this.surface.name = 'FloodSurface';
    this.surface.frustumCulled = false; // vertices are placed by the shader
    this.surface.renderOrder = 5;
    // remember the camera the scene is drawn with: silt motes follow it while it is under water
    this.surface.onBeforeRender = (_r, _s, camera) => {
      this._camera = camera;
    };
    this.group.add(this.surface);

    this.drops = new ParticleSystem({ capacity: 650, texture: spriteTexture('drop'), renderOrder: 11 });
    this.mist = new ParticleSystem({ capacity: 260, texture: spriteTexture('smoke'), renderOrder: 12 });
    this.bubbles = new ParticleSystem({ capacity: 200, texture: spriteTexture('ring'), renderOrder: 10 });
    this.silt = new ParticleSystem({ capacity: 200, texture: spriteTexture('soft'), renderOrder: 10 });
    for (const ps of [this.drops, this.mist, this.bubbles, this.silt]) this.group.add(ps.mesh);

    this.leaks = new LeakSystem(this);
    this.debris = new Debris(this);
    this._bubbleAcc = 0;
    this._doorAcc = 0;
    this._siltAcc = 0;
    this._camUnder = false;
    this._syncUniforms();
  }

  // ------------------------------------------------------------------------------------------ queries

  setLevel(y) {
    if (Number.isFinite(y)) this.level = y;
  }

  floorY(x, z) {
    return floorWorldY(this.room, x, z);
  }

  surfaceY(x, z) {
    return this.wave.heightAt(this.level, x, z);
  }

  depthAt(x, z) {
    return Math.max(0, this.surfaceY(x, z) - this.floorY(x, z));
  }

  isUnderwater(worldPos) {
    _inv.copy(this.room.matrixWorld).invert();
    const p = _v.copy(worldPos).applyMatrix4(_inv);
    if (!inRegions(this.layout.regions, p.x, p.z)) return false;
    return worldPos.y < this.surfaceY(p.x, p.z) && this.depthAt(p.x, p.z) > 0;
  }

  get ripples() {
    return this.wave.ringCount;
  }

  // ------------------------------------------------------------------------------------------ control

  setLight(def) {
    this.light.set(def || {});
  }

  setFloatables(list) {
    this.debris.set(list);
  }

  addLeak(def = {}) {
    return this.leaks.add(def);
  }

  splash(x, z, strength = 1) {
    const s = clamp(strength, 0, 2);
    if (!(s > 0)) return;
    const wet = this.depthAt(x, z) > 0.004;
    if (wet) this.wave.ring(x, z, s);
    this.wave.pushes.push({ x, z, speed: 1.5 * s });
    const base = _v.set(x, 0, z).applyMatrix4(this.room.matrixWorld);
    base.y = wet ? this.surfaceY(x, z) : this.floorY(x, z);
    const tint = this.light.tint;
    const n = Math.round(10 + 22 * s);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (0.3 + Math.random() * 0.9) * (0.6 + 0.4 * s);
      this.drops.emit({
        position: [base.x + Math.cos(a) * 0.08, base.y + 0.02, base.z + Math.sin(a) * 0.08],
        velocity: [Math.cos(a) * r, (1.1 + Math.random() * 1.6) * (0.6 + 0.4 * s), Math.sin(a) * r],
        life: 0.35 + Math.random() * 0.35,
        size: 0.01 + Math.random() * 0.018,
        color: tint,
        alpha: 0.85,
        gravity: -G,
        rotation: 0,
      });
    }
    for (let i = 0; i < 3; i++) {
      this.mist.emit({
        position: [base.x + (Math.random() - 0.5) * 0.2, base.y + 0.05, base.z + (Math.random() - 0.5) * 0.2],
        velocity: [(Math.random() - 0.5) * 0.3, 0.25, (Math.random() - 0.5) * 0.3],
        life: 0.9,
        size: [0.15, 0.5 * s + 0.2],
        color: tint,
        alpha: 0.1,
        drag: 1.5,
      });
    }
  }

  wake(x, z, speed) {
    if (Number.isFinite(x) && Number.isFinite(z)) this.wave.wake(x, z, speed);
  }

  surge(strength = 1, from = null) {
    const s = clamp(strength, 0, 2);
    const o = from && Number.isFinite(from.x) && Number.isFinite(from.z) ? from : this.layout.surgeFrom;
    this.wave.surge(s, o.x, o.z);
    this.doorOpen = true;
    // a burst of spray where the wave comes in (across the cabin door's width, or round the given spot)
    const d = this.layout.door;
    const width = d && o === this.layout.surgeFrom ? d.x1 - d.x0 : 0.9;
    const tint = this.light.tint;
    for (let i = 0; i < 60 * s; i++) {
      const lx = o.x + (Math.random() - 0.5) * width;
      const p = _v.set(lx, 0, o.z + 0.05).applyMatrix4(this.room.matrixWorld);
      p.y = Math.max(this.surfaceY(lx, o.z), this.floorY(lx, o.z)) + 0.05;
      this.drops.emit({
        position: p,
        velocity: [(Math.random() - 0.5) * 1.2, 1 + Math.random() * 1.8, 1.2 + Math.random() * 2.2],
        life: 0.4 + Math.random() * 0.4,
        size: 0.012 + Math.random() * 0.02,
        color: tint,
        alpha: 0.85,
        gravity: -G,
        rotation: 0,
      });
      if (i % 6 === 0) {
        this.mist.emit({
          position: p,
          velocity: [(Math.random() - 0.5) * 0.4, 0.3, 0.8 + Math.random()],
          life: 1.4,
          size: [0.2, 0.8],
          color: tint,
          alpha: 0.12,
          drag: 1.2,
        });
      }
    }
  }

  /** Bubbles rising from a submerged room-local point (n may be fractional; spread widens the source). */
  bubbleBurst(local, n, spread = 0.1) {
    this._bubbleAcc += n;
    while (this._bubbleAcc >= 1) {
      this._bubbleAcc -= 1;
      this._emitBubble(local.x + (Math.random() - 0.5) * spread, local.y, local.z + (Math.random() - 0.5) * 0.08);
    }
  }

  _emitBubble(x, y, z) {
    const top = this.surfaceY(x, z);
    const p = _v.set(x, Math.max(0.02, y), z).applyMatrix4(this.room.matrixWorld);
    const rise = 0.3 + Math.random() * 0.3;
    const life = (top - p.y) / rise;
    if (life <= 0.05) return;
    this.bubbles.emit({
      position: p,
      velocity: [(Math.random() - 0.5) * 0.06, rise, (Math.random() - 0.5) * 0.06],
      life,
      size: [0.008 + Math.random() * 0.012, 0.018 + Math.random() * 0.016],
      color: this.light.tint,
      alpha: 0.6,
      fadeIn: 0.1,
      fadeOut: 0.08,
    });
  }

  // ------------------------------------------------------------------------------------------ frame

  update(dt, time) {
    dt = Math.max(0, dt || 0);
    this._time += dt;
    const t = Number.isFinite(time) ? time : this._time;
    this.room.updateMatrixWorld();

    this.wave.update(dt, (x, z) => this.depthAt(x, z) > 0.02);
    this.light.update(this.room.matrixWorld);
    this.leaks.update(dt, t);
    this._doorBubbles(dt);
    this._siltMotes(dt);
    this.debris.update(dt, t);
    this.wave.upload();
    this._syncUniforms(t);

    for (const ps of [this.drops, this.mist, this.bubbles, this.silt]) ps.update(dt);
  }

  /** Bubbles rising along the foot of the layout's door once it is under water (a room with no door has none). */
  _doorBubbles(dt) {
    const d = this.layout.door;
    if (!d) return;
    const z = d.wallZ + 0.06;
    const depth = this.depthAt(d.centerX, z);
    const k = this.bubbleRate * clamp((depth - 0.06) / 0.25);
    if (k <= 0) return;
    this.wave.boil(d.centerX, z + 0.12, 0.32, 0.22 * k);
    this._doorAcc += 26 * k * dt;
    while (this._doorAcc >= 1) {
      this._doorAcc -= 1;
      this._emitBubble(d.x0 + 0.05 + Math.random() * (d.x1 - d.x0 - 0.1), 0.02, z + Math.random() * 0.06);
    }
  }

  _siltMotes(dt) {
    const cam = this._camera;
    if (!cam) return;
    _cam.setFromMatrixPosition(cam.matrixWorld);
    const under = this.isUnderwater(_cam);
    // diving in: fill the water around the camera at once (the level's screen tint switches on the same frame)
    if (under && !this._camUnder) this._siltAcc += 120;
    this._camUnder = under;
    if (!under) return;
    this._siltAcc += 70 * dt;
    const tint = this.light.tint;
    while (this._siltAcc >= 1) {
      this._siltAcc -= 1;
      const p = _v.set(_cam.x + (Math.random() - 0.5) * 3.2, _cam.y + (Math.random() - 0.5) * 2, _cam.z + (Math.random() - 0.5) * 3.2);
      if (!this.isUnderwater(p)) continue;
      this.silt.emit({
        position: p,
        velocity: [(Math.random() - 0.5) * 0.05, (Math.random() - 0.4) * 0.03, (Math.random() - 0.5) * 0.05],
        life: 3 + Math.random() * 2,
        size: 0.008 + Math.random() * 0.016,
        color: [0.55 * tint.r + 0.08, 0.7 * tint.g + 0.1, 0.6 * tint.b + 0.09],
        alpha: 0.45,
        fadeIn: 0,
        fadeOut: 0.4,
      });
    }
  }

  _syncUniforms(time = this._time) {
    const u = this.material.uniforms;
    const e = this.room.matrixWorld.elements;
    u.uRoom.value.copy(this.room.matrixWorld);
    u.uRoomInv.value.copy(this.room.matrixWorld).invert();
    u.uFloor.value.set(e[1], e[9], e[13]);
    // local x / z axes projected onto the world ground plane (turns local ripple slopes into world normals)
    const lx = Math.hypot(e[0], e[2]) || 1;
    const lz = Math.hypot(e[8], e[10]) || 1;
    u.uAxes.value.set(e[0] / lx, e[2] / lx, e[8] / lz, e[10] / lz);
    u.uLevel.value = this.level + this.wave.bob;
    u.uTime.value = time;
    u.uLowDir.value.copy(this.leaks.downhill);
    u.uScum.value = clamp(this.scum);
    u.uDoorOpen.value = this.doorOpen ? 1 : 0;
    u.uLightPos.value.copy(this.light.worldPosition);
    u.uLightLocal.value.copy(this.light.localPosition);
    u.uLamp2Pos.value.copy(this.light.bedsideWorld);
    u.uLamp2Color.value.copy(this.light.bedsideRadiance);
    const port = this.layout.porthole;
    if (port) u.uPortPos.value.set(port.x, port.y, port.z).applyMatrix4(this.room.matrixWorld);
    else u.uPortPos.value.set(0, -1000, 0); // no porthole: its glint can never be seen
    u.uLightColor.value.copy(this.light.radiance);
    u.uAmbient.value.copy(this.light.ambientColor);
    this.surface.visible = this.level > -1.5;
  }

  dispose() {
    this.leaks.dispose();
    this.debris.dispose();
    for (const ps of [this.drops, this.mist, this.bubbles, this.silt]) ps.dispose();
    this.surface.geometry.dispose();
    // the flood's own canvas textures free their GPU copies (they re-upload if another flood uses them later);
    // the shared particle sprites belong to core/textures and stay
    this.material.uniforms.uRipple.value.dispose();
    this.material.uniforms.uFoamTex.value.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
