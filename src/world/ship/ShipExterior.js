// =====================================================================================================
// ShipExterior - the ocean liner S.S. Meridian as seen from outside (the cinematic's star).
//
// SHIP-LOCAL frame (see config.js): origin on the centreline, amidships, AT THE WATERLINE.
// +X = bow, +Y = up, +Z = starboard. Dimensions and deck heights come from SHIP in config.js.
// The owner moves/rotates `group` (sailing, turning, listing); nothing in here moves the group itself.
//
// CONTRACT
//   new ShipExterior(game, opts?)
//   group: THREE.Group
//   anchors: { [name]: THREE.Object3D }   children of `group` marking useful spots (ship-local):
//       bowTip          the stem at deck level
//       forecastle      standing spot on the forecastle deck near the bow
//       crowsNest       the lookout platform on the foremast (SHIP.crowsNest) - a crew Humanoid stands here
//       bell            the lookout's bell
//       bridge          centre of the navigating bridge
//       promenadeFwd    forward end of the STARBOARD promenade walkway, at deck level   } passengers stroll along the
//       promenadeAft    aft end of the same walkway                                     } straight line between these
//       railSpots       an Object3D whose children are standing spots at the starboard promenade rail, each
//                       rotated so +Z looks out to sea (a Humanoid playing `leanRail` can copy position + rotation)
//       boatDeck        open spot on the boat deck
//       impactPoint     where the iceberg strikes: starboard bow at the waterline (SHIP.impactPoint)
//       heroPorthole    the porthole of cabin C-47 on the starboard hull (SHIP.heroPorthole)
//       funnel1..funnelN  top centre of each funnel, 1 = foremost
//       stern           the taffrail at the stern
//   setLights(level)                  0 = blackout .. 1 = every window and deck lamp lit
//   setFlicker(amount)                0 steady .. 1 the dynamos are failing
//   setSpeed(k)                       0 = dead in the water (wisps of steam, no wake) .. 1 = full ahead (heavy funnel
//                                     smoke streaming aft, bow wave, foaming wake)
//   update(dt, time)
//   dispose()
//
// WHAT IS BUILT
//   A lofted hull (fine entry, flare, tumblehome, counter stern, rising sheer) that runs down to the keel, painted
//   with riveted navy plating, gold sheer stripe, oxide boot-topping, red anti-fouling and four rows of portholes
//   whose lit ones glow through an emissive map. Forecastle, well decks and poop with planked decks, bulwarks,
//   capstans, windlass, chain, bollards, hatches, derricks and rails. The superstructure carries two walkable covered
//   promenade galleries on A deck (SHIP.deckY.promenade) and the boat deck with eight lifeboats a side under davits,
//   three raked funnels with steam pipes and stays, ventilators, skylights, deckhouses, wheelhouse and bridge wings.
//   Fore- and mainmast with crow's nest and bell, stays, shrouds, a wireless aerial and an ensign staff.
//   Lighting: windows and portholes glow (and bloom), small warm deck lamps and the navigation lights are additive
//   sprites, the promenade galleries get their lamp row analytically in the shaders, and six PointLights are spent
//   where characters stand (3 on the starboard promenade, forecastle, crow's nest, bridge). Every emissive, sprite,
//   lamp term and PointLight follows three electric circuits (forward / midships / aft, see zoneLevels).
//   Effects (core/particles.js): coal smoke streaming aft or pale steam wisps, bow wave, waterline foam, stern churn,
//   plus a flat foam ribbon laid on the water along the stern's track for the wake.
//   About 30 draw calls and 75k triangles; tools/smoke/ship-extra.mjs checks the budgets and the walkway.
//
// OPTIONS
//   opts.effects = true               build the smoke and water particles (false for distant / static uses)
//   opts.pointLights = true           create the (at most six) real PointLights
//   opts.sea                          see setSea()
//
// ADDITIONAL MEMBERS
//   effects: THREE.Object3D           parent of every particle system; a child of `group` until attachEffects()
//   attachEffects(parent)             re-parent `effects` to `parent` (normally the scene) so smoke and wake trail
//                                     behind a moving ship; emission then follows the anchors' world positions
//   showDamage(k, aftX?)              0 .. 1 reveals the torn, buckled plating at the waterline on the starboard bow
//                                     and the plating scored and dented above it (x 44 to 93, up to 9.5 m).
//                                     aftX (ship-local x): only the seam forward of it shows, so it can be opened from
//                                     the bow aft as the ice grinds along the hull; omitted, the whole seam shows
//   setSea(sea)                       lay the wake ribbon on a sea surface: anything with getHeightAt(x, z) in world
//                                     space (the Seascape); without one the wake lies at world y = 0
//   prewarm(seconds = 10)             run the effects ahead so smoke and wake are fully formed on the first frame
//   lights: THREE.PointLight[]        the real light sources (read-only use: setLights / setFlicker drive them)
//   lightLevel, flicker, speed        the current setLights / setFlicker / setSpeed values
//   zoneLevels: THREE.Vector3         live level of the forward / midships / aft electric circuits (after flicker)
//   EXTRA ANCHORS (local +Z of an anchor is the way a person standing there naturally faces; most face the bow)
//       bowWaterline    the stem where it cuts the water          sternWaterline  the sternpost at the waterline
//       wellDeckFwd     forward well deck, starboard of the hatch wellDeckAft    aft well deck, starboard side
//       bridgeWing      end of the starboard bridge wing          wheelhouse      inside the wheelhouse, at the wheel
//       poop            the poop deck, facing aft                 mastheadLight   the white masthead lamp
//       boatDeckPort    open spot on the port boat deck           promenadePort   middle of the port gallery walk
//       promenadeFwd faces aft along the walk, promenadeAft faces forward; railSpots children face +Z (the sea).
// =====================================================================================================

import * as THREE from 'three';
import { SHIP } from '../../config.js';
import { clamp, smoothstep, valueNoise2 } from '../../core/mathx.js';
import { LAYOUT, deckY, sheerY, stemX, sternX } from './hull.js';
import { ShipMaterials } from './materials.js';
import { Kit } from './kit.js';
import { buildStructure, funnelCx, platingPatch } from './structure.js';
import { buildFittings } from './fittings.js';
import { gashTexture, scoreTexture } from './paint.js';
import { ShipEffects } from './effects.js';

const HALF_PI = Math.PI / 2;

/** Weights of the forward / midships / aft circuits at ship-local x (same blend as the shader). */
function zoneWeights(x, out) {
  const wF = smoothstep(LAYOUT.zoneFwd - 2, LAYOUT.zoneFwd + 2, x);
  const wA = 1 - smoothstep(LAYOUT.zoneAft - 2, LAYOUT.zoneAft + 2, x);
  return out.set(wF, Math.max(0, 1 - wF - wA), wA);
}

export class ShipExterior {
  constructor(game, opts = {}) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'ShipExterior';
    this.anchors = {};
    this.lightLevel = 1;
    this.flicker = 0;
    this.speed = 1;
    this._time = 0;

    this.materials = new ShipMaterials();
    this.zoneLevels = this.materials.zone;
    this.kit = new Kit(this.materials);
    buildStructure(this.kit);
    buildFittings(this.kit);
    this.kit.build(this.group);

    this.lights = [];
    if (opts.pointLights !== false) {
      for (const l of this.kit.lights.slice(0, 6)) {
        const light = new THREE.PointLight(l.color, l.intensity, l.distance, 2);
        light.position.set(l.x, l.y, l.z);
        light.userData.base = l.intensity;
        light.userData.zone = zoneWeights(l.x, new THREE.Vector3());
        light.name = 'ship:light';
        this.group.add(light);
        this.lights.push(light);
      }
    }

    this.effects = new THREE.Object3D();
    this.effects.name = 'ShipExterior:effects';
    this.group.add(this.effects);

    this._buildDamage();
    this._buildAnchors();
    const tops = LAYOUT.funnelX.map((_, i) => this.anchors[`funnel${i + 1}`].position);
    this._fx = opts.effects === false ? null : new ShipEffects(this.group, this.effects, tops);
    if (opts.sea) this.setSea(opts.sea);
  }

  /** The iceberg's work: a long torn seam low on the starboard bow, hidden until showDamage(). */
  _buildDamage() {
    const p = SHIP.impactPoint;
    // the tear low down (from the bow back past the forecastle, the whole run of the scrape) and, over it, plating
    // scored and dented up to the height the ice ground on her
    // (they lie close on the plating, 1-1.5 cm off it with a polygon offset: the iceberg's crushed flank is pressed
    // to within 3 cm of the steel - SeaStage's CONTACT_GAP - and must stay outboard of them)
    this._damage = this._damagePatch('ship:damage', p.x - 34, p.x + 14, p.y - 1.6, p.y + 3.4, 0.015, 44, gashTexture());
    this._score = this._damagePatch('ship:score', p.x - 34, p.x + 15, p.y + 1.0, p.y + 9.5, 0.012, 48, scoreTexture());
    this._scars = [this._damage, this._score];
    this._damageMaterial = this._damage.material;
    this._damageAft = -Infinity;
  }

  _damagePatch(name, x0, x1, y0, y1, offset, nu, map) {
    const geo = platingPatch(x0, x1, y0, y1, 1, { offset, nu, nv: 6 });
    // per-vertex alpha, so the seam can be opened from the bow aft as the ice grinds along it (showDamage's aftX)
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
    const material = new THREE.MeshLambertMaterial({
      map,
      transparent: true,
      vertexColors: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.visible = false;
    mesh.renderOrder = 2;
    this.group.add(mesh);
    return mesh;
  }

  /**
   * 0 .. 1: reveal the gash and buckled plating at the impact point.
   * aftX (optional, ship-local x): how far aft the tear has run. Only the seam forward of it shows, so the caller
   * can open it from the bow aft as the contact point moves. Omitted, the whole seam shows.
   */
  showDamage(k, aftX = -Infinity) {
    const v = clamp(k, 0, 1);
    const same = aftX === this._damageAft;
    this._damageAft = aftX;
    for (const mesh of this._scars) {
      mesh.material.opacity = v;
      mesh.visible = v > 0.001;
      if (same) continue;
      const pos = mesh.geometry.attributes.position;
      const col = mesh.geometry.attributes.color;
      for (let i = 0; i < pos.count; i++) col.setW(i, clamp((pos.getX(i) - aftX) / 2.5 + 0.5, 0, 1)); // a soft leading edge
      col.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------------------------------------ anchors

  _anchor(name, x, y, z, ry = 0) {
    const o = new THREE.Object3D();
    o.name = `anchor:${name}`;
    o.position.set(x, y, z);
    o.rotation.y = ry;
    this.group.add(o);
    this.anchors[name] = o;
    return o;
  }

  _buildAnchors() {
    const prom = SHIP.deckY.promenade;
    const boat = SHIP.deckY.boat;
    const walkZ = LAYOUT.galleryWalkZ;
    const bowX = stemX(deckY(SHIP.length / 2)) - 0.4;
    this._anchor('bowTip', bowX, deckY(bowX), 0, HALF_PI);
    this._anchor('forecastle', 80, deckY(80), 0, HALF_PI);
    this._anchor('crowsNest', SHIP.crowsNest.x, SHIP.crowsNest.y, SHIP.crowsNest.z, HALF_PI);
    this._anchor('bell', SHIP.crowsNest.x + 0.25, SHIP.crowsNest.y + 1.55, SHIP.crowsNest.z + 1.05, HALF_PI);
    this._anchor('bridge', 48.2, boat, 0, HALF_PI);
    this._anchor('promenadeFwd', LAYOUT.galleryFwd - 1.5, prom, walkZ, -HALF_PI);
    this._anchor('promenadeAft', LAYOUT.galleryAft + 1.5, prom, walkZ, HALF_PI);
    const rail = this._anchor('railSpots', 0, prom, LAYOUT.galleryRailZ - 0.5);
    for (let k = 1; k <= 37; k += 4) {
      const s = new THREE.Object3D();
      s.name = `railSpot${rail.children.length}`;
      s.position.x = LAYOUT.galleryFwd - LAYOUT.bay * (k + 0.5);
      rail.add(s);
    }
    this._anchor('boatDeck', -6, boat, 6.4, HALF_PI);
    this._anchor('impactPoint', SHIP.impactPoint.x, SHIP.impactPoint.y, SHIP.impactPoint.z);
    this._anchor('heroPorthole', SHIP.heroPorthole.x, SHIP.heroPorthole.y, SHIP.heroPorthole.z);
    LAYOUT.funnelX.forEach((fx, i) => this._anchor(`funnel${i + 1}`, funnelCx(fx, SHIP.funnelTopY), SHIP.funnelTopY, 0));
    const sx = sternX(deckY(-SHIP.length / 2)) + 0.5;
    this._anchor('stern', sx, deckY(sx), 0, -HALF_PI);
    // extras for film-making and level logic
    this._anchor('bowWaterline', stemX(0), 0, 0, HALF_PI);
    this._anchor('sternWaterline', sternX(0), 0, 0, -HALF_PI);
    this._anchor('wellDeckFwd', 57, sheerY(57), 4.5, HALF_PI);
    this._anchor('wellDeckAft', -69, sheerY(-69), 4.5, -HALF_PI);
    this._anchor('bridgeWing', 48.3, boat, LAYOUT.boatEdgeZ + 0.9, HALF_PI);
    this._anchor('wheelhouse', 45.4, boat, 0, HALF_PI);
    this._anchor('poop', -84, deckY(-84), 0, -HALF_PI);
    this._anchor('mastheadLight', 61.0, 36.2, 0, HALF_PI);
    this._anchor('boatDeckPort', -6, boat, -6.4, HALF_PI);
    this._anchor('promenadePort', -6, prom, -walkZ, HALF_PI);
  }

  // ------------------------------------------------------------------------------------------------ controls

  setLights(level) {
    this.lightLevel = clamp(level, 0, 1);
  }

  setFlicker(amount) {
    this.flicker = clamp(amount, 0, 1);
  }

  setSpeed(k) {
    this.speed = clamp(k, 0, 1);
  }

  /** Brown-out model of one circuit: slow sags, fast stutter and outright drop-outs, scaled by the flicker amount. */
  _circuit(i, t) {
    const f = this.flicker;
    if (f <= 0) return 1;
    const sag = valueNoise2(t * 1.7, i * 7.3, 11);
    const jitter = valueNoise2(t * 19, i * 3.1, 23);
    const drop = valueNoise2(t * 7.5, i * 5.9, 37);
    let k = 1 - f * (0.5 * sag + 0.25 * jitter);
    if (drop > 1 - 0.32 * f) k *= 0.06;
    return clamp(k, 0, 1);
  }

  update(dt, time) {
    this._time += dt;
    const t = time ?? this._time;
    const L = this.lightLevel;
    const z = this.zoneLevels;
    z.set(L * this._circuit(0, t), L * this._circuit(1, t + 0.37), L * this._circuit(2, t + 0.81));
    for (const light of this.lights) light.intensity = light.userData.base * light.userData.zone.dot(z);
    this.kit.glows.setViewportHeight(this.game?.viewport?.height ?? 1080);
    this._fx?.update(dt, this.speed);
  }

  /** Lay the wake on this sea surface (anything with getHeightAt(x, z) in world space, e.g. the Seascape). */
  setSea(sea) {
    if (this._fx) this._fx.sea = sea || null;
  }

  /** Run the particle effects for seconds (in 1/30 s steps) so smoke and wake are fully formed on the first frame. */
  prewarm(seconds = 10) {
    for (let t = 0; t < seconds; t += 1 / 30) this._fx?.update(1 / 30, this.speed);
  }

  attachEffects(parent) {
    this.effects.removeFromParent();
    (parent || this.group).add(this.effects);
    this._fx?.reset();
  }

  dispose() {
    this._fx?.dispose();
    this.kit.dispose();
    this.materials.dispose();
    for (const mesh of this._scars) {
      mesh.geometry.dispose();
      mesh.material.map.dispose();
      mesh.material.dispose();
    }
    for (const light of this.lights) {
      light.removeFromParent();
      light.dispose();
    }
    this.lights.length = 0;
    this.effects.removeFromParent();
    this.group.removeFromParent();
  }
}
