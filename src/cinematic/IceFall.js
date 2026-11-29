// IceFall - the ice the collision tears off the berg's flank where it grinds on the plating: slabs shearing off the
// aft end of the contact line and tumbling into the widening seam of water behind it, blocks hurled up over the
// bulwark onto the forecastle and the well deck, and all along the contact line for the whole scrape: sheets of white
// spray thrown up the hull side, powdered ice, chips, and orange sparks where steel is torn.
//
// Everything lives in the ship's local frame (children of ship.group) so it rides with her.
//   new IceFall(ship, { contact? })  contact(t, out) -> out { x0, x1 }: ship-local x of the aft and fore ends of the
//                        contact line at film time t (pure; SeaStage.contactAt). Every chunk breaks off the contact
//                        line where it is at the chunk's moment.
//   pose(t)              place every chunk: a closed-form ballistic arc from its break-off time, then resting on
//                        the deck or drifting aft on the water (pure function of t)
//   update(dt, t, contact)   spray, chips, dust and sparks along the contact line while there is one (contact =
//                        { x0, x1, xm, ym, top } ship-local, as IceContact measures it, or null); bursts where chunks land
//   onLand(kind, chunk)  optional callback when a chunk lands during playback (kind 'deck' | 'sea')
//   reset(t), dispose()

import * as THREE from 'three';
import { RNG } from '../core/mathx.js';
import { ParticleSystem } from '../core/particles.js';
import { spriteTexture } from '../core/textures.js';
import { createIceChunk } from '../world/seascape/Seascape.js';
import { deckY, halfBeam, topY } from '../world/ship/hull.js';
import { clearance } from './IceContact.js';
import { T } from './timeline.js';

const _e = new THREE.Euler();
const _mr = new THREE.Matrix4();
const _v = new THREE.Vector3();

/** Lowest local y of a chunk's corners when it is turned by (rx, ry, rz) (radians, the mesh's Euler order). */
function lowest(c, rx, ry, rz) {
  _mr.makeRotationFromEuler(_e.set(rx, ry, rz));
  const p = c.corners;
  let lo = Infinity;
  for (let i = 0; i < p.length; i += 3) {
    _v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(_mr);
    if (_v.y < lo) lo = _v.y;
  }
  return lo;
}

/** The widest the hull (with what stands proud of it) is at station x between heights y0 and y1. */
function widest(x, y0, y1) {
  let w = 0;
  for (let k = 0; k <= 8; k++) w = Math.max(w, clearance(x, y0 + ((y1 - y0) * k) / 8));
  return w;
}

/** The highest deck under a chunk of radius r centred over station x. */
function deckUnder(x, r) {
  let h = -Infinity;
  for (let k = -2; k <= 2; k++) h = Math.max(h, deckY(x + (r * k) / 2));
  return h;
}

const G = 9.8;
const DRIFT = 6.5; // m/s the sea carries a floating chunk aft along the slowing hull
const DECK_EARLY = 6; // blocks hurled onto the forecastle in the first seconds (seen in the wide shot)
const DECK_LATE = 8; // and more while the deck shot looks down at the contact
const SEA_CHUNKS = 28;
const SCRAPE = 7.0; // seconds the ice grinds along her side (SeaStage uses the same figure)
const SPARKS = 4.5; // seconds steel throws sparks along the tearing seam
const COLUMN = 460; // particles in the column of spray thrown up at the blow itself

/** A random point on the seams of the contact line (its top, its aft end, its fore end), ship-local x / y. */
function seamPoint(out, x0, len, top) {
  const r = Math.random();
  if (r < 0.55) {
    out.x = x0 + Math.random() * len;
    out.y = top - 0.4 + Math.random() * 0.8;
  } else if (r < 0.85) {
    out.x = x0 - 0.5 + Math.random() * 2;
    out.y = -0.3 + Math.random() * top;
  } else {
    out.x = x0 + len - 1 + Math.random() * 2.5;
    out.y = -0.3 + Math.random() * top;
  }
  return out;
}

export class IceFall {
  constructor(ship, opts = {}) {
    this.ship = ship;
    this.onLand = null;
    this.root = new THREE.Group();
    this.root.name = 'IceFall';
    ship.group.add(this.root);
    const contact = opts.contact || ((t, out) => ((out.x0 = 76 - (t - T.impact) * 5), (out.x1 = out.x0 + 14), out));
    const span = {};

    const rng = new RNG(913);
    this.chunks = [];
    const add = (i, kind) => {
      const onDeck = kind !== 'sea';
      const size = onDeck ? rng.range(1.2, 2.8) : rng.range(1.6, 4.0);
      const mesh = createIceChunk(size, 40 + i);
      mesh.visible = false;
      this.root.add(mesh);
      // its corners (for resting it ON the planking) and its radius (for keeping it outside her plating)
      const corners = Float32Array.from(mesh.geometry.attributes.position.array);
      let r = 0;
      for (let k = 0; k < corners.length; k += 3) r = Math.max(r, Math.hypot(corners[k], corners[k + 1], corners[k + 2]));
      let t0, p0, v0;
      if (onDeck) {
        // blocks crushed off the top of the flank where it grinds on her, hurled up and in over the bulwark: they
        // break out of the top of the ice wall standing against her side (wholly outboard of the plating and its
        // flare), and cross the line of her side with their underside clear above the bulwark top
        t0 = kind === 'early' ? T.impact + 0.12 + rng.range(0, 1.6) : T.deckIce - 1.5 + rng.range(0, 1.8);
        contact(t0, span);
        // (the late ones come down on the well deck the deck shot looks at, not past its lens on the forecastle)
        const x = Math.min(kind === 'early' ? 88 : 60, span.x0 + rng.range(0.1, 0.95) * Math.max(4, span.x1 - span.x0));
        const top = topY(x);
        const y = rng.range(6.2, 7.4);
        const side = widest(x, y - r, top + r); // her side and its flare, all the way up past the bulwark
        // it reaches the line of her side still climbing, its underside above the bulwark top, and comes down well
        // inboard on the planking
        const over = top + r + 0.35;
        const vy = Math.sqrt(2 * G * (over + rng.range(1.4, 2.4) - y));
        const tc = (vy - Math.sqrt(Math.max(0, vy * vy - 2 * G * (over - y)))) / G;
        const vz = -rng.range(3.6, 5.2);
        const zOut = side + r + 0.12 + -vz * tc;
        p0 = new THREE.Vector3(x, y, zOut);
        v0 = new THREE.Vector3(rng.range(-2.5, 0.8), vy, vz);
      } else {
        // slabs shear off the face at the aft end of the contact line and tumble into the seam opening behind it,
        // flung aft (the berg slides aft past her) and outward
        t0 = T.impact + 0.12 + (i / SEA_CHUNKS) * (SCRAPE - 1.2) + rng.range(0, 0.2);
        contact(t0, span);
        const x = span.x0 - rng.range(0.5, 4);
        const y = rng.range(2, 9);
        p0 = new THREE.Vector3(x, y, widest(x, y - r, Math.min(y + r, deckY(x))) + r + rng.range(0.1, 0.6));
        v0 = new THREE.Vector3(-rng.range(3, 7), rng.range(0.5, 4), rng.range(1.0, 3.2));
      }
      const spin = new THREE.Vector3(rng.range(-3, 3), rng.range(-2, 2), rng.range(-3, 3)).multiplyScalar(onDeck ? 1 : 0.7);
      const c = { mesh, size, r, corners, t0, p0, v0, spin };
      this._solveLanding(c);
      this.chunks.push(c);
    };
    let i = 0;
    for (let k = 0; k < DECK_EARLY; k++) add(i++, 'early');
    for (let k = 0; k < DECK_LATE; k++) add(i++, 'late');
    for (let k = 0; k < SEA_CHUNKS; k++) add(i++, 'sea');

    this.spray = new ParticleSystem({ capacity: 3600, texture: spriteTexture('smoke'), blending: 'normal' });
    this.root.add(this.spray.mesh);
    // powdered ice and chips: small hard white bits flying off the grinding face
    this.chips = new ParticleSystem({ capacity: 900, texture: spriteTexture('soft'), blending: 'normal' });
    this.root.add(this.chips.mesh);
    // steel on ice: orange sparks torn off the seam
    this.sparks = new ParticleSystem({ capacity: 600, texture: spriteTexture('soft'), blending: 'additive' });
    this.root.add(this.sparks.mesh);
    this._sprayCarry = 0;
    this._dustCarry = 0;
    this._chipCarry = 0;
    this._sparkCarry = 0;
    this._at = { x: 0, y: 0 };
    this._last = -1;
  }

  /**
   * Find when and where the arc meets the deck or the sea (the first surface it reaches). On the deck the block comes
   * to rest with its lowest corner on the planking (turned as it is when it lands), never sunk into it; and its arc
   * never takes it through her side: while it is over the line of the plating its underside stays above the bulwark
   * (if a launch would clip it, the throw is made a little higher until it does not).
   */
  _solveLanding(c) {
    const { p0, v0 } = c;
    const p = new THREE.Vector3();
    for (let attempt = 0; attempt < 40; attempt++) {
      let tl = 0;
      let kind = 'sea';
      let clipped = false;
      for (let s = 0; s < 6; s += 1 / 240) {
        p.set(p0.x + v0.x * s, p0.y + v0.y * s - 0.5 * G * s * s, p0.z + v0.z * s);
        const lo = lowest(c, c.spin.x * s, c.spin.y * s, c.spin.z * s);
        const deck = deckUnder(p.x, c.r);
        const inboard = halfBeam(p.x, Math.min(deck, topY(p.x))) - 0.3; // inside the bulwark
        const overDeck = Math.abs(p.z) < inboard - c.r && p.x < 95;
        if (!overDeck && Math.abs(p.z) < widest(p.x, p.y - c.r, p.y + c.r) + c.r && p.y + lo < topY(p.x) + 0.05 && p.y - c.r > -9) {
          clipped = true; // its corners would reach her side or the bulwark
          break;
        }
        const floor = overDeck ? deck - lo : -0.15;
        if (p.y <= floor) {
          tl = s;
          kind = overDeck ? 'deck' : 'sea';
          p.y = floor;
          break;
        }
      }
      if (!clipped) {
        c.land = { s: tl, kind, at: p.clone() };
        if (kind === 'deck') {
          // the short skid after the crash stays on the planking, inside the bulwark
          const skid = p.clone().addScaledVector(v0, 0.12);
          const inboard = halfBeam(skid.x, Math.min(deckY(skid.x), topY(skid.x))) - 0.3 - c.r;
          if (Math.abs(skid.z) > inboard) c.skid = 0;
          c.land.at.y = Math.max(deckUnder(p.x, c.r), deckUnder(skid.x, c.r)) - lowest(c, c.spin.x * tl, c.spin.y * tl, c.spin.z * tl);
        }
        return;
      }
      v0.y += 0.35;
    }
    c.land = { s: 0, kind: 'sea', at: p0.clone() };
  }

  pose(t) {
    for (const c of this.chunks) {
      const s = t - c.t0;
      const m = c.mesh;
      const sunk = c.land.kind === 'sea' && s > c.land.s + 9;
      m.visible = s >= 0 && !sunk;
      if (!m.visible) continue;
      const fall = Math.min(s, c.land.s);
      if (s < c.land.s) {
        m.position.set(c.p0.x + c.v0.x * s, c.p0.y + c.v0.y * s - 0.5 * G * s * s, c.p0.z + c.v0.z * s);
      } else if (c.land.kind === 'deck') {
        // a short skid across the planking after the crash
        const k = 1 - Math.exp(-(s - c.land.s) * 3);
        m.position.copy(c.land.at).addScaledVector(c.v0, (c.skid ?? 0.12) * k).setY(c.land.at.y);
      } else {
        // plunges, bobs back up, then rides low and drifts aft
        const d = s - c.land.s;
        m.position.copy(c.land.at);
        m.position.x -= DRIFT * d;
        m.position.z += Math.min(d, 2) * 0.8;
        const plunge = -c.size * 0.6 * Math.exp(-d * 2.2) * Math.cos(d * 4);
        m.position.y = -0.15 - c.size * 0.12 + plunge - Math.min(0.5, d * 0.05) + Math.sin(d * 1.7 + c.t0) * 0.08;
        // drifting aft along her side, where she widens: it is shouldered off by her plating, never into it
        m.position.z = Math.max(m.position.z, widest(m.position.x, m.position.y - c.r, m.position.y + c.r) + c.r + 0.05);
      }
      // the spin carries on, slowed, while it wallows in the sea (and stops dead on the planking)
      const turn = c.land.kind === 'sea' && s > c.land.s ? fall + (1 - Math.exp(-(s - c.land.s) * 0.8)) * 0.6 : fall;
      m.rotation.set(c.spin.x * turn, c.spin.y * turn, c.spin.z * turn);
    }
  }

  update(dt, t, contact) {
    if (dt > 0 && this._last >= 0) {
      for (const c of this.chunks) {
        const tl = c.t0 + c.land.s;
        if (this._last < tl && t >= tl) this._burst(c);
      }
      // the blow itself: one tall column of spray and ice dust where the flank first meets the plating
      if (contact && this._last < T.impact + 0.02 && t >= T.impact + 0.02) this._column(contact);
    }
    this._last = t;

    if (contact && dt > 0) {
      const since = Math.max(0, t - T.impact);
      const x0 = contact.x0;
      const len = Math.max(3, contact.x1 - contact.x0);
      const tail = since > SCRAPE - 1.2 ? Math.max(0, (SCRAPE - since) / 1.2) : 1;
      const top = Math.min(9, Math.max(2, contact.top));
      // (the face of the ice lies on the plating along the whole line: what it throws off comes out at the seams
      // where ice and steel part - along the top of the contact, at its aft end, and where the bow drives in)
      const at = this._at;
      if (since < SPARKS) {
        // sparks along the seams where the plating tears, thickest at the blow
        this._sparkCarry += (320 * Math.exp(-since / 1.2) + 50) * dt;
        while (this._sparkCarry >= 1) {
          this._sparkCarry -= 1;
          seamPoint(at, x0, len, top);
          const { x, y } = at;
          this.sparks.emit({
            position: [x, y, halfBeam(x, Math.max(0, y)) + 0.12],
            velocity: [-4 - Math.random() * 9, 1 + Math.random() * 7, 1.2 + Math.random() * 5],
            life: 0.3 + Math.random() * 0.5,
            size: [0.45 + Math.random() * 0.5, 0.1],
            color: Math.random() < 0.7 ? 0xff8a2c : 0xffc266,
            alpha: 0.95,
            gravity: -G,
            drag: 0.4,
            fadeOut: 0.5,
          });
        }
      }
      // white spray thrown up the hull side all along the contact line, strongest at the blow, still heavy at the end
      const rate = (420 + 1000 * Math.exp(-since / 1.4)) * (0.6 + len / 40);
      this._sprayCarry += rate * tail * dt;
      while (this._sprayCarry >= 1) {
        this._sprayCarry -= 1;
        // water squeezed out between ice and steel: up the hull side over the top of the contact, and boiling
        // out of the seam at both ends
        const r = Math.random();
        let x;
        let y;
        if (r < 0.5) {
          x = x0 + Math.random() * len;
          y = top - 0.6 + Math.random() * 0.8;
        } else if (r < 0.85) {
          x = x0 - 3.5 + Math.random() * 4;
          y = -0.5 + Math.random() * 1.6;
        } else {
          x = x0 + len - 1 + Math.random() * 3;
          y = -0.5 + Math.random() * 1.6;
        }
        const up = 5 + Math.random() * 13;
        this.spray.emit({
          position: [x, y, halfBeam(x, Math.max(0.8, Math.min(y, deckY(x) - 0.5))) + 0.2 + Math.random() * 0.5],
          velocity: [-3 - Math.random() * 6, up, 0.4 + Math.random() * 3.2],
          life: 1.0 + Math.random() * 1.2,
          size: [1.0, 4.5 + Math.random() * 4.5],
          color: Math.random() < 0.6 ? 0xb4c6d4 : 0x8ea3b4, // moonlit spray: grey-white, never white enough to bloom
          alpha: 0.62,
          gravity: -G,
          drag: 0.55,
          fadeIn: 0.04,
          fadeOut: 0.6,
        });
      }
      // chips and powder broken off the face, flying out and aft off the contact line
      this._chipCarry += (260 + 500 * Math.exp(-since / 1.5)) * tail * dt;
      while (this._chipCarry >= 1) {
        this._chipCarry -= 1;
        seamPoint(at, x0, len, top);
        const { x, y } = at;
        this.chips.emit({
          position: [x, y, halfBeam(x, Math.max(0, y)) + 0.2],
          velocity: [-2 - Math.random() * 7, 1 + Math.random() * 5, 0.8 + Math.random() * 4],
          life: 0.7 + Math.random() * 0.8,
          size: [0.18 + Math.random() * 0.3, 0.12],
          color: Math.random() < 0.5 ? 0xdbe7ef : 0xb9cddb,
          alpha: 0.95,
          gravity: -G,
          drag: 0.2,
          fadeOut: 0.3,
        });
      }
      // ice dust ground off the face: a pale haze hanging up the seam
      this._dustCarry += 150 * tail * dt;
      while (this._dustCarry >= 1) {
        this._dustCarry -= 1;
        const x = x0 - 3 + Math.random() * (len + 3);
        const y = top - 1 + Math.random() * 5;
        this.spray.emit({
          position: [x, y, halfBeam(x, Math.min(y, deckY(x) - 0.5)) + 0.4 + Math.random() * 1.2],
          velocity: [-2 - Math.random() * 4, 0.5 + Math.random() * 1.5, 0.5 + Math.random() * 1.5],
          life: 1.6 + Math.random() * 1.6,
          size: [2, 6 + Math.random() * 4],
          color: 0xa2b4c3,
          alpha: 0.24,
          gravity: -1.2,
          drag: 1.2,
          fadeIn: 0.2,
          fadeOut: 0.9,
        });
      }
    }
    this.spray.update(dt);
    this.chips.update(dt);
    this.sparks.update(dt);
  }

  /** The column thrown up at the instant of the blow: taller than the funnels' bases, falling back over the bow. */
  _column(contact) {
    const len = Math.max(3, contact.x1 - contact.x0);
    for (let i = 0; i < COLUMN; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random();
      const x = contact.x0 + Math.random() * len;
      this.spray.emit({
        position: [x, -0.3 + Math.random() * 1.5, halfBeam(x, 0.8) + 0.3 + Math.random() * 1.0],
        velocity: [Math.cos(a) * r * 7 - 3, 13 + Math.random() * 19 * (1 - r * 0.5), Math.sin(a) * r * 5 + 2.5],
        life: 1.8 + Math.random() * 1.8,
        size: [2, 9 + Math.random() * 9],
        color: Math.random() < 0.55 ? 0xb8c9d6 : 0x8a9fb1,
        alpha: 0.64,
        gravity: -G,
        drag: 0.45,
        fadeIn: 0.03,
        fadeOut: 0.7,
      });
    }
  }

  _burst(c) {
    const at = c.land.at;
    const sea = c.land.kind === 'sea';
    const k = c.size / 2;
    // the splash column / the shatter on the planking
    for (let i = 0; i < Math.round((sea ? 70 : 44) * k); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random();
      this.spray.emit({
        position: [at.x + Math.cos(a) * c.size * 0.4, at.y + 0.2, at.z + Math.sin(a) * c.size * 0.4],
        velocity: [Math.cos(a) * r * 5 * k, (sea ? 6 : 2.5) + Math.random() * (sea ? 9 : 4) * k, Math.sin(a) * r * 5 * k],
        life: 0.9 + Math.random() * 1.0,
        size: sea ? [0.8, 3.6 * k] : [0.3, 1.8 * k],
        color: sea ? 0xa7bccc : 0xc4d3de,
        alpha: sea ? 0.7 : 0.8,
        gravity: -G,
        drag: 0.7,
        fadeOut: 0.6,
      });
    }
    if (!sea) {
      // splinters of ice skittering over the planking
      for (let i = 0; i < Math.round(26 * k); i++) {
        const a = Math.random() * Math.PI * 2;
        this.chips.emit({
          position: [at.x, at.y + 0.1, at.z],
          velocity: [Math.cos(a) * (2 + Math.random() * 4), 1 + Math.random() * 3, Math.sin(a) * (2 + Math.random() * 4)],
          life: 0.6 + Math.random() * 0.6,
          size: [0.2 + Math.random() * 0.2, 0.12],
          color: 0xd6e3ec,
          alpha: 0.95,
          gravity: -G,
          drag: 0.3,
          fadeOut: 0.3,
        });
      }
    }
    this.onLand?.(c.land.kind, c);
  }

  /** Forget the spray (after a seek or a cut). */
  reset(t) {
    this.spray.clear();
    this.chips.clear();
    this.sparks.clear();
    this._last = t;
  }

  dispose() {
    for (const c of this.chunks) {
      c.mesh.geometry.dispose();
      c.mesh.material.dispose();
    }
    this.spray.dispose();
    this.chips.dispose();
    this.sparks.dispose();
    this.root.removeFromParent();
  }
}
