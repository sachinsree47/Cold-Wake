// The rescue helicopter of Part 9: a big single-rotor 1950s machine (a deep cabin with a sliding door on the starboard
// side, the engine in the nose under clamshell doors, the cockpit high over it, a long tail boom with the tail rotor
// on a swept fin, wheels), sea grey with a yellow band and RESCUE on it. A searchlight under the nose, a rope ladder
// hung from the door sill. Everything made here.
//
// FRAME: origin = the middle of the cabin floor at the door; +X the nose, +Y up, +Z out of the door (starboard).
//   group                          the level places and turns it (position, quaternion)
//   door: Object3D                 the outer edge of the door sill, its middle; +Z out of the door, +Y up
//   setRotor(k)                    0 stopped .. 1 flying (blade speed; the disc of the blur shows at speed)
//   light: SpotLight, lightTarget  the searchlight; aimLight(worldPoint) swings it; setLight(k)
//   ladder                         the rope ladder: setLadder(length m), ladderPoint(s, out) world point s metres down
//                                  from the sill along the ladder, rung(i, out) the middle of rung i (0 = the top),
//                                  RUNG (spacing), sway: Vector3 the bottom's offset (world, set by the level)
//   update(dt)
//   dispose()

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';

export const RUNG = 0.3;
const LADDER_MAX = 13;
const RUNGS = Math.floor(LADDER_MAX / RUNG);

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

function bandTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#56606a';
  g.fillRect(0, 0, 512, 128);
  // weathering: streaks down from the panel lines, exhaust soot aft
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(30,34,38,${0.05 + Math.random() * 0.08})`;
    g.fillRect(Math.random() * 512, 0, 2 + Math.random() * 6, 128);
  }
  g.fillStyle = '#d9a91c';
  g.fillRect(0, 54, 512, 26);
  g.fillStyle = '#1b1f23';
  g.font = 'bold 22px sans-serif';
  g.textAlign = 'center';
  g.fillText('R E S C U E', 256, 75);
  g.strokeStyle = 'rgba(20,24,28,0.6)';
  for (let x = 40; x < 512; x += 64) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 128);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Helicopter {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'iceshelf:helicopter';
    const body = new THREE.MeshStandardMaterial({ name: 'Heli:body', color: 0xffffff, map: bandTexture(), metalness: 0.35, roughness: 0.55 });
    const grey = new THREE.MeshStandardMaterial({ name: 'Heli:grey', color: 0x535d66, metalness: 0.35, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ name: 'Heli:dark', color: 0x1e2226, metalness: 0.5, roughness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ name: 'Heli:glass', color: 0x1c2a33, metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.85 });
    const inside = new THREE.MeshStandardMaterial({ name: 'Heli:inside', color: 0x2e3530, metalness: 0.1, roughness: 0.85, side: THREE.BackSide });
    const blade = new THREE.MeshStandardMaterial({ name: 'Heli:blade', color: 0x1a1c1e, metalness: 0.3, roughness: 0.6 });
    this._mats = [body, grey, dark, glass, inside, blade];
    const mesh = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = this.group) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      o.castShadow = true;
      parent.add(o);
      return o;
    };
    // the fuselage: a lathe along X (deep cabin, rounded nose, tapering aft into the boom)
    const prof = [];
    const R = (u) => {
      // u 0 (tail end of the cabin) .. 1 (nose)
      if (u > 0.82) return 1.25 * Math.sqrt(Math.max(0, 1 - ((u - 0.82) / 0.18) ** 2));
      return 1.25 * (0.55 + 0.45 * Math.min(1, u / 0.35));
    };
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      prof.push(new THREE.Vector2(Math.max(0.01, R(u)), -3.2 + 7.0 * u));
    }
    const fuse = new THREE.LatheGeometry(prof, 24);
    fuse.rotateZ(-Math.PI / 2); // the lathe's axis (Y) along +X
    {
      // the door is a real opening: the skin's faces over it are cut away (tested in the group's frame, as placed below)
      const P = fuse.attributes.position;
      const I = fuse.index.array;
      const keep = [];
      const at = (k) => [P.getX(k) + 0.2, P.getY(k) * 1.15 + 0.95, P.getZ(k) * 0.9];
      for (let t = 0; t < I.length; t += 3) {
        const p0 = at(I[t]);
        const p1 = at(I[t + 1]);
        const p2 = at(I[t + 2]);
        const cx = (p0[0] + p1[0] + p2[0]) / 3;
        const cy = (p0[1] + p1[1] + p2[1]) / 3;
        const cz = (p0[2] + p1[2] + p2[2]) / 3;
        if (cz > 0.3 && cx > -0.72 && cx < 0.72 && cy > -0.05 && cy < 1.62) continue;
        keep.push(I[t], I[t + 1], I[t + 2]);
      }
      fuse.setIndex(keep);
    }
    const hull = mesh(fuse, body, 0.2, 0.95, 0);
    hull.scale.set(1, 1.15, 0.9);
    hull.name = 'heli:fuselage';
    // the cabin's inside, seen through the door (a dark box, back faces)
    mesh(new THREE.BoxGeometry(3.0, 1.75, 1.9), inside, -0.3, 0.88, 0);
    // the floor of the cabin and the sill
    mesh(new THREE.BoxGeometry(3.0, 0.06, 1.9), grey, -0.3, -0.03, 0);
    mesh(new THREE.BoxGeometry(1.5, 0.08, 0.1), dark, 0, -0.02, 1.0);
    // the open door: the sliding panel run back along the side
    mesh(new THREE.BoxGeometry(1.4, 1.5, 0.05), body, -1.5, 0.8, 1.08);
    // the cockpit up over the nose: its glazing
    const canopy = mesh(new THREE.SphereGeometry(1.05, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), glass, 2.35, 1.85, 0);
    canopy.scale.set(1.15, 0.7, 0.95);
    // the door's frame round the opening (a dark rubbered edge), its runner rail over it
    mesh(new THREE.BoxGeometry(0.06, 1.66, 0.08), dark, -0.74, 0.8, 1.04);
    mesh(new THREE.BoxGeometry(0.06, 1.66, 0.08), dark, 0.74, 0.8, 1.04);
    mesh(new THREE.BoxGeometry(1.54, 0.06, 0.08), dark, 0, 1.63, 1.03);
    mesh(new THREE.BoxGeometry(3.0, 0.04, 0.05), dark, -0.9, 1.72, 1.06);
    // the canopy's frame: bars over the glazing
    for (const z of [-0.45, 0, 0.45]) mesh(new THREE.BoxGeometry(2.0, 0.04, 0.04), dark, 2.4, 2.3 - Math.abs(z) * 0.3, z, 0, 0, -0.35 + Math.abs(z) * 0.2);
    // the pilot, up in the cockpit: flight suit, white helmet, the cyclic in his hand
    {
      const suit = new THREE.MeshStandardMaterial({ name: 'Heli:pilot', color: 0x4a5236, roughness: 0.85 });
      const helmet = new THREE.MeshStandardMaterial({ name: 'Heli:helmet', color: 0xe8e4da, roughness: 0.4 });
      const skin = new THREE.MeshStandardMaterial({ name: 'Heli:skin', color: 0xc89a7a, roughness: 0.7 });
      this._mats.push(suit, helmet, skin);
      mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 10), suit, 2.3, 1.62, 0.38, 0, 0, -0.15);
      mesh(new THREE.SphereGeometry(0.12, 12, 10), skin, 2.36, 2.08, 0.38);
      const hm = mesh(new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet, 2.34, 2.1, 0.38);
      hm.scale.set(1.05, 1, 1);
      mesh(new THREE.CapsuleGeometry(0.06, 0.32, 3, 6), suit, 2.55, 1.6, 0.52, 0, 0, -1.2);
      mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), dark, 2.25, 1.32, 0.38); // his seat pan
      mesh(new THREE.BoxGeometry(0.06, 0.6, 0.5), dark, 2.0, 1.6, 0.38); // its back
    }
    // the rescue hoist over the door: an arm out from the cabin roof, the winch drum, the cable and its hook
    mesh(new THREE.BoxGeometry(0.12, 0.12, 0.85), grey, 0.35, 1.95, 1.25);
    mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 12), dark, 0.35, 1.95, 1.62, Math.PI / 2, 0, 0);
    mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 4), dark, 0.35, 1.62, 1.68);
    mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 10, Math.PI * 1.5), dark, 0.35, 1.34, 1.68);
    // navigation lights: red to port, green to starboard, white aft; a red beacon on the pylon (it winks)
    const lamp = (color, x, y, z) => {
      const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      this._mats.push(m);
      return mesh(new THREE.SphereGeometry(0.06, 8, 6), m, x, y, z);
    };
    lamp(0xff2a20, 1.2, 1.1, -1.18);
    lamp(0x30ff60, 1.2, 1.1, 1.18);
    lamp(0xfff4e0, -9.9, 2.0, 0);
    this._beacon = lamp(0xff3020, 0.3, 2.05, 0);
    const boom = mesh(new THREE.CylinderGeometry(0.28, 0.6, 6.6, 12), body, -6.1, 1.35, 0, 0, 0, Math.PI / 2 + 0.06);
    boom.name = 'heli:boom';
    mesh(new THREE.BoxGeometry(1.2, 1.9, 0.12), body, -9.4, 2.3, 0, 0, 0, -0.45);
    mesh(new THREE.BoxGeometry(0.7, 0.06, 1.8), body, -8.9, 1.25, 0);
    this.tail = new THREE.Group();
    this.tail.position.set(-9.75, 2.75, 0.2);
    this.group.add(this.tail);
    for (let i = 0; i < 2; i++) mesh(new THREE.BoxGeometry(0.14, 1.5, 0.03), blade, 0, 0, 0, 0, 0, (i * Math.PI) / 2, this.tail);
    // the rotor head on its pylon, four long blades
    mesh(new THREE.CylinderGeometry(0.3, 0.45, 0.6, 12), grey, 0.3, 2.3, 0);
    this.rotor = new THREE.Group();
    this.rotor.position.set(0.3, 2.65, 0);
    this.group.add(this.rotor);
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 10), dark, 0, 0, 0, 0, 0, 0, this.rotor);
    for (let i = 0; i < 4; i++) {
      const b = mesh(new THREE.BoxGeometry(8.4, 0.05, 0.42), blade, 0, 0, 0, 0, (i * Math.PI) / 2, 0, this.rotor);
      b.geometry.translate(4.3, 0, 0);
      b.rotation.z = -0.03; // the droop
    }
    // the blur of the turning blades: a faint dark disc with blade streaks (at speed only)
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 8.7, 48, 1),
      new THREE.MeshBasicMaterial({ color: 0x15181a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(0.3, 2.66, 0);
    this.group.add(disc);
    this._disc = disc;
    // wheels
    for (const z of [-1.2, 1.2]) {
      mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6), dark, 1.2, -0.35, z * 0.85, 0.35 * Math.sign(z));
      mesh(new THREE.TorusGeometry(0.3, 0.12, 8, 14), dark, 1.2, -0.75, z, 0, 0, 0);
    }
    mesh(new THREE.TorusGeometry(0.2, 0.08, 8, 12), dark, -7.5, 0.45, 0);
    // the searchlight under the nose
    mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.25, 12), dark, 2.9, 0.05, 0.3, 0, 0, Math.PI / 2);
    this.light = new THREE.SpotLight(0xfff4dc, 0, 0, 0.13, 0.5, 1.2);
    this.light.position.set(3.0, 0.0, 0.3);
    this.lightTarget = new THREE.Object3D();
    this.light.target = this.lightTarget;
    this.group.add(this.light);
    // its beam in the damp air: a long soft cone, brightest at its axis and its source, fading out
    const beamGeo = new THREE.CylinderGeometry(0.12, 9, 70, 24, 1, true);
    beamGeo.translate(0, -35, 0);
    beamGeo.rotateX(-Math.PI / 2); // along +Z from the lamp
    this._beam = new THREE.Mesh(
      beamGeo,
      new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          varying float vAlong; varying vec3 vN; varying vec3 vV;
          void main() {
            vAlong = position.z / 70.0;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uK; varying float vAlong; varying vec3 vN; varying vec3 vV;
          void main() {
            float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
            float a = uK * edge * pow(1.0 - clamp(vAlong, 0.0, 1.0), 2.2) * 0.16;
            gl_FragColor = vec4(vec3(1.0, 0.96, 0.86) * a, 1.0);
          }`,
      }),
    );
    this._beam.position.copy(this.light.position);
    this._beam.frustumCulled = false;
    this.group.add(this._beam);
    // the door: the outer edge of the sill
    this.door = new THREE.Object3D();
    this.door.position.set(0, 0, 1.0);
    this.group.add(this.door);
    // the rope ladder
    this.ladder = new RopeLadder();
    this._spin = 0;
    this.rotorK = 0;
    this.lightK = 0;
  }

  setRotor(k) {
    if (Number.isFinite(k)) this.rotorK = clamp(k, 0, 1);
  }

  setLight(k) {
    if (!Number.isFinite(k)) return;
    this.lightK = clamp(k, 0, 1);
    this.light.intensity = 30000 * this.lightK;
    this._beam.material.uniforms.uK.value = this.lightK;
  }

  aimLight(world) {
    this.lightTarget.position.copy(world);
    this.group.add(this.lightTarget);
    this.group.worldToLocal(this.lightTarget.position);
    // the beam mesh points along the same line
    _v.copy(this.lightTarget.position).sub(this.light.position).normalize();
    this._beam.quaternion.setFromUnitVectors(_w.set(0, 0, 1), _v);
  }

  update(dt) {
    if (!(dt > 0)) return;
    // the blades seen through the camera's shutter: turning fast, a little backward strobe, never a frozen cross
    this._spin += dt * this.rotorK * 7.3;
    this.rotor.rotation.y = this._spin;
    this.tail.rotation.z = this._spin * 4.1;
    this._disc.material.opacity = 0.2 * this.rotorK;
    this._t = (this._t || 0) + dt;
    this._beacon.material.color.setRGB(Math.sin(this._t * 6) > 0.6 ? 2.4 : 0.15, 0.04, 0.02);
    this.group.updateMatrixWorld();
    this.ladder.update(this);
  }

  dispose() {
    this.group.traverse((o) => o.isMesh && o.geometry.dispose());
    for (const m of this._mats) {
      m.map?.dispose();
      m.dispose();
    }
    this._disc.material.dispose();
    this._beam.material.dispose();
    this.ladder.dispose();
    this.group.removeFromParent();
  }
}

/** The rope ladder: two side ropes (crossed ribbons), wooden rungs (instanced). World space, rebuilt each frame. */
class RopeLadder {
  constructor() {
    this.length = 0;
    this.sway = new THREE.Vector3();
    this.half = 0.22;
    this.group = new THREE.Group();
    this.group.name = 'iceshelf:ladder';
    const ropeMat = new THREE.MeshStandardMaterial({ name: 'Ladder:rope', color: 0xb9a57c, roughness: 0.9, side: THREE.DoubleSide });
    const rungMat = new THREE.MeshStandardMaterial({ name: 'Ladder:rung', color: 0x8a6239, roughness: 0.75 });
    this._mats = [ropeMat, rungMat];
    this.N = 48;
    this.ropes = [0, 1].map(() => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((this.N + 1) * 4 * 3), 3));
      const I = [];
      for (let i = 0; i < this.N; i++) {
        for (const k of [0, 2]) {
          const a = i * 4 + k;
          I.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
        }
      }
      g.setIndex(I);
      const m = new THREE.Mesh(g, ropeMat);
      m.frustumCulled = false;
      m.castShadow = true;
      this.group.add(m);
      return m;
    });
    this.rungs = new THREE.InstancedMesh(new THREE.BoxGeometry(this.half * 2 + 0.06, 0.035, 0.05), rungMat, RUNGS);
    this.rungs.frustumCulled = false;
    this.rungs.castShadow = true;
    this.group.add(this.rungs);
    this._top = new THREE.Vector3();
    this._side = new THREE.Vector3(1, 0, 0);
    this._out = new THREE.Vector3(0, 0, 1);
  }

  /** World point s metres down the ladder from the sill's middle (the ladder's centre line). */
  point(s, out = new THREE.Vector3()) {
    const L = Math.max(0.01, this.length);
    const u = clamp(s / L, 0, 1);
    // hanging plumb from the sill, the bottom swung out by `sway`, bending more toward the bottom
    const bend = Math.pow(u, 1.35);
    out.copy(this._top).addScaledVector(this._out, 0.04);
    out.y -= Math.min(s, L);
    out.addScaledVector(this.sway, bend);
    return out;
  }

  rung(i, out = new THREE.Vector3()) {
    return this.point(0.25 + i * RUNG, out);
  }

  update(heli) {
    heli.door.getWorldPosition(this._top);
    _q.setFromRotationMatrix(_m.extractRotation(heli.group.matrixWorld));
    this._side.set(1, 0, 0).applyQuaternion(_q);
    this._side.y = 0;
    this._side.normalize();
    this._out.set(0, 0, 1).applyQuaternion(_q);
    this._out.y = 0;
    this._out.normalize();
    const L = this.length;
    this.group.visible = L > 0.05;
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    for (let r = 0; r < 2; r++) {
      const sgn = r ? 1 : -1;
      const pos = this.ropes[r].geometry.attributes.position;
      for (let i = 0; i <= this.N; i++) {
        const s = (L * i) / this.N;
        this.point(s, p).addScaledVector(this._side, sgn * this.half);
        const w = 0.012;
        pos.setXYZ(i * 4, p.x - this._out.x * w, p.y, p.z - this._out.z * w);
        pos.setXYZ(i * 4 + 1, p.x + this._out.x * w, p.y, p.z + this._out.z * w);
        pos.setXYZ(i * 4 + 2, p.x - this._side.x * w, p.y, p.z - this._side.z * w);
        pos.setXYZ(i * 4 + 3, p.x + this._side.x * w, p.y, p.z + this._side.z * w);
      }
      pos.needsUpdate = true;
      this.ropes[r].geometry.computeVertexNormals();
      this.ropes[r].geometry.computeBoundingSphere();
    }
    const yaw = Math.atan2(this._side.z, this._side.x);
    _q.setFromAxisAngle(_w.set(0, 1, 0), -yaw);
    for (let i = 0; i < RUNGS; i++) {
      const s = 0.25 + i * RUNG;
      if (s > L) {
        _m.makeScale(0, 0, 0);
      } else {
        this.point(s, q);
        _m.compose(q, _q, _v.set(1, 1, 1));
      }
      this.rungs.setMatrixAt(i, _m);
    }
    this.rungs.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const r of this.ropes) r.geometry.dispose();
    this.rungs.geometry.dispose();
    this.rungs.dispose();
    for (const m of this._mats) m.dispose();
    this.group.removeFromParent();
  }
}
