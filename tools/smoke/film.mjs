// Contract tests for the opening film (brief section 7): the clock, the ship's motion through the collision and
// the aftermath, the ice against the plating, the cue sheet, the rocket. Built under Node; the look is judged from
// stills (tools/shot.mjs "/?start=cinematic&t=<seconds>&speed=0.01&mute=1").

import { T } from '../../src/cinematic/timeline.js';
import { SeaStage } from '../../src/cinematic/SeaStage.js';
import { SHOTS, CUES } from '../../src/cinematic/shots.js';
import { LINES } from '../../src/cinematic/script.js';
import { IntroCinematic } from '../../src/cinematic/IntroCinematic.js';
import { Rocket } from '../../src/cinematic/Rocket.js';
import { setProfile, resetProfile } from '../../src/core/profile.js';
import { DEG, angleDelta } from '../../src/core/mathx.js';
import { STORY } from '../../src/config.js';
import { DRAFT, HALF_L, deckY, halfBeam, hullY, sheerY, topY } from '../../src/world/ship/hull.js';
import { clearance } from '../../src/cinematic/IceContact.js';

const SCRAPE_S = 7.0; // seconds the ice grinds along her side (SeaStage's SCRAPE)

export default async function (t) {
  const { THREE } = t;

  // ---- the clock: about 58 seconds, every moment in order
  t.ok(T.end > 56 && T.end < 61, `the film runs about 58 seconds (${T.end})`);
  const order = ['voyage', 'deck', 'porthole', 'cabin', 'nest', 'sighting', 'turnOrder', 'turn', 'impactWide', 'impact', 'strike', 'deckIce', 'jolt', 'after', 'flood', 'floodFace', 'fadeOut', 'end'];
  for (let i = 1; i < order.length; i++) t.ok(T[order[i]] > T[order[i - 1]], `${order[i]} comes after ${order[i - 1]}`);
  t.ok(T.impact - T.impactWide > 0.3 && T.strike - T.impact >= 1.9, 'the wide shot holds from before the contact until two seconds after');

  // ---- the shots tile the film with no gap or overlap
  t.eq(SHOTS[0].t0, 0, 'the first shot starts at 0');
  for (let i = 1; i < SHOTS.length; i++) t.near(SHOTS[i].t0, SHOTS[i - 1].t1, 1e-9, `shot "${SHOTS[i].name}" starts where "${SHOTS[i - 1].name}" ends`);
  t.near(SHOTS[SHOTS.length - 1].t1, T.end, 1e-9, 'the last shot ends with the film');
  const names = SHOTS.map((s) => s.name);
  for (const n of ['voyage', 'deck', 'porthole', 'cabin', 'nest', 'nestClose', 'bergPov', 'turn', 'impactWide', 'strike', 'deckIce', 'jolt', 'after', 'flood', 'floodFace']) t.ok(names.includes(n), `shot "${n}" exists`);
  const wide = SHOTS.find((s) => s.name === 'impactWide');
  t.ok(wide && wide.t0 === T.impactWide && wide.t1 === T.strike && wide.stage === 'sea', 'impactWide runs from T.impactWide to T.strike');

  // ---- the ship through the collision and the aftermath
  const game = t.game();
  const stage = t.noThrow(() => {
    const s = new SeaStage(game);
    s.build();
    return s;
  }, 'build the sea stage');
  if (!stage) return;
  const pose = (time) => stage.path.pose(time, {});
  t.near(pose(T.turnOrder - 1).speed, 11, 1e-6, 'full ahead before the turn');
  t.ok(pose(T.impact).speed - pose(T.impact + 0.6).speed >= 2, `she loses at least 2 m/s within 0.6 s of the blow (${(pose(T.impact).speed - pose(T.impact + 0.6).speed).toFixed(2)})`);
  t.eq(pose(T.impact + 12).speed, 0, 'speed is exactly 0 from T.impact + 12');
  t.eq(pose(T.end).speed, 0, 'and she stays stopped');
  const a = pose(T.impact + 12);
  const b = pose(T.end);
  t.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-6, 'she does not move after T.impact + 12');
  t.ok(Math.abs(angleDelta(pose(T.impact + 6).yaw, pose(T.end).yaw)) < 1e-9, 'the heading does not change after T.impact + 6');
  t.ok(pose(T.impact + 0.5).yaw - pose(T.impact).yaw > 0.5 * DEG, 'the blow knocks her bow to port');

  const at = (time) => stage.attitude(time);
  const before = at(T.impact - 0.01).list;
  let port = Infinity;
  let portAt = 0;
  for (let s = 0; s < 1.2; s += 0.02) {
    const l = at(T.impact + s).list;
    if (l < port) {
      port = l;
      portAt = s;
    }
  }
  t.ok(before - port >= 2 * DEG && port < 0, `the blow rolls her at least 2 degrees to port (${((before - port) / DEG).toFixed(2)} degrees in ${portAt.toFixed(2)} s, to ${(port / DEG).toFixed(2)})`);
  t.ok(Math.abs(at(T.impact + 0.001).list - before) < 0.05 * DEG, 'the roll starts from where she lay (no snap)');
  let back = -Infinity;
  for (let s = portAt; s < portAt + 2; s += 0.02) back = Math.max(back, at(T.impact + s).list);
  t.ok(back > port + 1.5 * DEG, 'and she rings back');
  const end = at(T.flood);
  t.ok(end.trim >= 3 * DEG - 1e-9, `at T.flood she is at least 3 degrees down by the bow (${(end.trim / DEG).toFixed(2)})`);
  t.ok(end.list >= 4 * DEG - 0.4 * DEG, `at T.flood she lists about 4 degrees to starboard (${(end.list / DEG).toFixed(2)})`);
  t.ok(end.sink >= 2 - 1e-9, `at T.flood she sits at least 2 m lower (${end.sink.toFixed(2)})`);
  t.ok(at(T.voyage).sink === 0 && Math.abs(at(T.voyage).trim) < 0.2 * DEG, 'on an even keel during the voyage');

  // ---- ice against steel
  const gap = stage.gapAt(T.impact);
  t.ok(gap >= -0.05 && gap < 0.1, `the gap at the waterline at T.impact is under 0.1 m (${gap.toFixed(3)})`);
  let worstCut = 0;
  let worstGap = 0;
  for (let s = 0; s <= 5.5; s += 0.05) {
    const g = stage.gapAt(T.impact + s);
    worstCut = Math.min(worstCut, g);
    worstGap = Math.max(worstGap, g);
  }
  t.ok(worstCut >= -0.3, `the ice never cuts more than 0.3 m into the hull during the scrape (${worstCut.toFixed(3)})`);
  t.ok(worstGap < 0.3, `and no open water shows between ice and plating for the whole scrape (widest ${worstGap.toFixed(3)} m)`);
  for (let s = 5.6; s < T.end - T.impact; s += 0.25) worstCut = Math.min(worstCut, stage.gapAt(T.impact + s));
  t.ok(worstCut >= -0.3, `nor does the ice cut into her afterwards (${worstCut.toFixed(3)})`);
  // THE WHOLE BERG, not only its waterline: no ice above the water may stand inside the hull or over her decks at
  // any moment (the owner: "you see the ship is into the iceberg"). Every vertex of the berg, in the ship's own
  // frame as she lies at that moment (heel, trim and sinkage included), against the hull form.
  const icePos = stage.berg.body.geometry.attributes.position;
  const iv = new THREE.Vector3();
  const toShip = new THREE.Matrix4();
  let deepest = 0;
  let where = '';
  for (let time = T.impact - 2; time <= T.end; time += 0.2) {
    stage.pose(time, true);
    toShip.copy(stage.ship.group.matrixWorld).invert().multiply(stage.berg.group.matrixWorld);
    for (let i = 0; i < icePos.count; i++) {
      iv.fromBufferAttribute(icePos, i);
      if (iv.y < 0.3) continue; // (the drowned foot is what tears her open: it is meant to touch)
      iv.applyMatrix4(toShip);
      if (Math.abs(iv.x) >= HALF_L || iv.y < 0 || iv.y > deckY(iv.x) + 6) continue;
      const cut = halfBeam(iv.x, Math.min(iv.y, sheerY(iv.x))) - Math.abs(iv.z); // > 0: inside the plating line
      if (cut > deepest) {
        deepest = cut;
        where = `t = ${time.toFixed(1)}, ship-local ${iv.x.toFixed(1)}, ${iv.y.toFixed(1)}, ${iv.z.toFixed(1)}`;
      }
    }
  }
  t.ok(deepest <= 0.05, `no ice above the water ever stands inside the hull or over her decks (deepest ${deepest.toFixed(2)} m${where ? ' at ' + where : ''})`);

  // THE CONTACT (the owner: "you're missing the contact of the iceberg and the ship"). The berg's flank is crushed
  // flat on the plating wherever she drives into it: a contact LINE, not a point with open water round it.
  t.ok(stage.flank && stage.flank.mesh.parent === stage.berg.group, 'the berg has its contact flank');
  t.ok(stage.gapAt(T.impact - 0.4) > 0.15, `open water until the blow (${stage.gapAt(T.impact - 0.4).toFixed(2)} m 0.4 s before)`);
  const span = {};
  let shortest = Infinity;
  let longest = 0;
  for (let s = 0.5; s <= 6.6; s += 0.1) {
    const c = stage.contactAt(T.impact + s, span);
    shortest = Math.min(shortest, c.len);
    longest = Math.max(longest, c.len);
  }
  t.ok(shortest >= 10, `ice and steel touch along a line at least 10 m long through the scrape (${shortest.toFixed(1)} .. ${longest.toFixed(1)} m)`);
  t.ok(stage.contactAt(T.impact + 0.5, span).x1 > stage.contactAt(T.impact + 5, {}).x1 + 10, 'the contact grinds aft along her side');
  const flankPos = stage.flank.mesh.geometry.attributes.position;
  let flankCut = 0;
  let flankWhere = '';
  let touching = 0;
  for (let time = T.impact - 1; time <= T.end; time += 0.25) {
    stage.pose(time, true);
    toShip.copy(stage.ship.group.matrixWorld).invert().multiply(stage.berg.group.matrixWorld);
    let near = 0;
    for (let i = 0; i < flankPos.count; i++) {
      iv.fromBufferAttribute(flankPos, i).applyMatrix4(toShip);
      if (Math.abs(iv.x) >= HALF_L || iv.y < -8 || iv.y > deckY(iv.x) + 6) continue;
      const cut = halfBeam(iv.x, Math.min(Math.max(iv.y, -8.9), sheerY(iv.x))) - Math.abs(iv.z);
      if (cut > -0.06 && iv.y > -1 && iv.y < 2) near++;
      if (cut > flankCut) {
        flankCut = cut;
        flankWhere = `t = ${time.toFixed(2)}, ship-local ${iv.x.toFixed(1)}, ${iv.y.toFixed(1)}, ${iv.z.toFixed(1)}`;
      }
    }
    if (time > T.impact + 0.3 && time < T.impact + 6.5 && near > 0) touching++;
  }
  t.ok(flankCut <= 0.05, `the crushed flank never passes through the plating (deepest ${flankCut.toFixed(3)} m${flankWhere ? ' at ' + flankWhere : ''})`);
  t.ok(touching >= 24, `and it lies on her plating at the waterline all through the scrape (${touching} of 24 samples)`);

  // ---- ICE NEVER INSIDE STEEL, AT ANY FRAME (the owner, 29 Nov: "it glitched into the iceberg ... suddenly the
  // iceberg goes inside the ship ... resist going inside"). Every piece of ice on the sea stage - the berg's body,
  // its crushed contact flank, its growlers and the blocks the collision throws off - is sampled against the hull's
  // VOLUME (the plating with what stands proud of it, up to the deck; the bulwark as a 0.3 m wall above it) in the
  // ship's own frame as she lies, at 30 frames a second through the collision. The berg and flank are sampled over
  // their faces, not only at their corners (a flat face spanning curved plating sags into it between corners).
  {
    const depth = (p) => {
      // > 0: metres inside her (the shortest way out: through her side, or up through the deck)
      if (Math.abs(p.x) > HALF_L + 1 || p.y < -DRAFT || p.y > topY(p.x)) return -Infinity;
      const hb = clearance(p.x, p.y);
      if (hb <= 0) return -Infinity;
      const c = hb - Math.abs(p.z);
      return p.y > deckY(p.x) ? Math.min(c, 0.3 - c) : Math.min(c, deckY(p.x) - p.y);
    };
    const near = (p) => {
      // distance outboard of her starboard plating (for the gap check; Infinity away from her side)
      if (Math.abs(p.x) > HALF_L || p.y < -DRAFT + 0.1 || p.y > topY(p.x) || p.z < 0) return Infinity;
      const hb = clearance(p.x, p.y);
      return hb > 0 ? p.z - hb : Infinity;
    };
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const s = new THREE.Vector3();
    const mi = new THREE.Matrix4();
    const inv = new THREE.Matrix4();
    const res = { deep: -Infinity, where: '', gap: Infinity };
    const consider = (p, what, time) => {
      const d = depth(p);
      if (d > res.deep) {
        res.deep = d;
        res.where = `${what}, t = ${time.toFixed(3)}, ship-local ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`;
      }
      const g = near(p);
      if (g < res.gap) res.gap = g;
    };
    // (only the faces on the ship-facing half of the berg can reach her: picked once, in the berg's own frame)
    const facing = (mesh) => {
      const pos = mesh.geometry.attributes.position;
      const keep = [];
      for (let i = 0; i < pos.count; i += 3) if (Math.min(pos.getX(i), pos.getX(i + 1), pos.getX(i + 2)) < -6) keep.push(i);
      return keep;
    };
    const bodyFaces = facing(stage.berg.body);
    const flankFaces = facing(stage.flank.mesh);
    const faces = (mesh, list, m, sub, what, time) => {
      const pos = mesh.geometry.attributes.position; // (non-indexed: three corners per face)
      for (const i of list) {
        a.fromBufferAttribute(pos, i).applyMatrix4(m);
        b.fromBufferAttribute(pos, i + 1).applyMatrix4(m);
        c.fromBufferAttribute(pos, i + 2).applyMatrix4(m);
        if (Math.min(a.z, b.z, c.z) > 12 || Math.max(a.z, b.z, c.z) < -12 || Math.min(a.x, b.x, c.x) > HALF_L + 1 || Math.max(a.x, b.x, c.x) < -HALF_L - 1) continue;
        for (let u = 0; u <= sub; u++) {
          for (let v = 0; v <= sub - u; v++) {
            s.set(0, 0, 0).addScaledVector(a, u / sub).addScaledVector(b, v / sub).addScaledVector(c, (sub - u - v) / sub);
            consider(s, what, time);
          }
        }
        // and across the rubbing strake, a band too narrow for the grid: where each edge crosses its line, and
        // along that line between the crossings
        for (const off of [-0.12, -0.06, 0, 0.06, 0.12]) {
          const xs = [];
          for (const [p, q] of [[a, b], [b, c], [c, a]]) {
            const ys = hullY(0.5 * (p.x + q.x), 8.45) + off;
            if ((p.y - ys) * (q.y - ys) < 0) xs.push(p.clone().lerp(q, (ys - p.y) / (q.y - p.y)));
          }
          for (const p of xs) consider(p, what, time);
          if (xs.length === 2) for (const f of [0.2, 0.4, 0.6, 0.8]) consider(s.copy(xs[0]).lerp(xs[1], f), what, time);
        }
      }
    };
    const corners = (mesh, m, what, time) => {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) consider(a.fromBufferAttribute(pos, i).applyMatrix4(m), what, time);
    };
    let deepest = -Infinity;
    let deepWhere = '';
    let widest = 0;
    let widestAt = 0;
    let frames = 0;
    for (let time = T.impactWide; time <= T.after + 1e-9; time += 1 / 30) {
      stage.pose(time, false); // (no jump: the particles' prewarm is not needed, the ice is a pure function of t)
      stage.berg.update(0, 120 + time); // (the growlers ride the swell of that moment)
      inv.copy(stage.ship.group.matrixWorld).invert();
      const toShip = new THREE.Matrix4().copy(inv).multiply(stage.berg.group.matrixWorld);
      res.deep = -Infinity;
      res.gap = Infinity;
      faces(stage.berg.body, bodyFaces, toShip, 2, 'the berg', time);
      faces(stage.flank.mesh, flankFaces, toShip, 3, 'the contact flank', time);
      const gm = stage.berg.growlers.mesh;
      for (let i = 0; i < gm.count; i++) {
        gm.getMatrixAt(i, mi);
        corners(gm, mi.premultiply(toShip), `growler ${i}`, time);
      }
      for (const [k, ch] of stage.ice.chunks.entries()) {
        if (!ch.mesh.visible) continue;
        ch.mesh.updateMatrix();
        corners(ch.mesh, ch.mesh.matrix, `thrown block ${k}`, time);
      }
      frames++;
      if (res.deep > deepest) {
        deepest = res.deep;
        deepWhere = res.where;
      }
      if (time >= T.impact && time <= T.impact + SCRAPE_S && res.gap > widest) {
        widest = res.gap;
        widestAt = time;
      }
    }
    t.ok(deepest <= 0.03, `no ice is ever more than 3 cm inside her, over ${frames} frames of the collision (deepest ${(Math.max(0, deepest) * 100).toFixed(1)} cm${deepest > 0.03 ? ' - ' + deepWhere : ''})`);
    t.ok(widest <= 0.05, `and ice is within 5 cm of her plating at every frame of the scrape: no open water (widest ${widest.toFixed(3)} m at t = ${widestAt.toFixed(2)})`);
    t.info(`ice against the hull, ${frames} frames: deepest ${(deepest * 100).toFixed(1)} cm inside (${deepWhere}); widest gap in the scrape ${(widest * 100).toFixed(1)} cm`);
  }

  // ---- NO POP: the berg moves against her only as fast as the ship and its shove allow, and smoothly - within a
  // shot and across every cut (one stage, posed purely from film time, whatever the shot). Its waterline centre in
  // the frame of her track (position and heading; her heel and pitch are her own motion), at 60 frames a second.
  {
    const frame = new THREE.Matrix4();
    const rel = (time) => {
      stage.pose(time, false);
      stage.shipFrame(time, frame).invert();
      return stage.berg.group.position.clone().setY(0).applyMatrix4(frame);
    };
    const cuts = SHOTS.filter((s) => s.stage === 'sea' && s.t0 >= T.turn && s.t0 <= T.after).map((s) => s.t0);
    const times = [];
    for (let time = T.turn; time <= T.flood - 0.01; time += 1 / 60) times.push(time);
    for (const c of cuts) times.push(c - 1 / 120, c, c + 1 / 120);
    times.sort((x, y) => x - y);
    let fastest = 0;
    let fastAt = 0;
    let jerk = 0;
    let jerkAt = 0;
    let prev = rel(times[0]);
    let prevV = null;
    for (let i = 1; i < times.length; i++) {
      const dt = times[i] - times[i - 1];
      if (dt < 1e-6) continue;
      const p = rel(times[i]);
      const v = p.clone().sub(prev).divideScalar(dt);
      if (v.length() > fastest) {
        fastest = v.length();
        fastAt = times[i];
      }
      if (prevV) {
        const acc = v.clone().sub(prevV).length() / dt;
        if (acc > jerk) {
          jerk = acc;
          jerkAt = times[i];
        }
      }
      prev = p;
      prevV = v;
    }
    const vmax = 11 + 6; // her full speed and the most the scrape can shove the berg about
    t.ok(fastest <= vmax, `the berg never moves against her faster than ${vmax} m/s - no jump (fastest ${fastest.toFixed(2)} m/s at t = ${fastAt.toFixed(3)})`);
    t.ok(jerk <= 25, `and never lurches: no step in its speed, the blow and every cut included (hardest ${jerk.toFixed(1)} m/s2 at t = ${jerkAt.toFixed(3)})`);
    t.info(`the berg against her track: fastest ${fastest.toFixed(2)} m/s at t = ${fastAt.toFixed(3)}, hardest change ${jerk.toFixed(1)} m/s2 at t = ${jerkAt.toFixed(3)}`);
  }
  stage.pose(T.impact - 3, true);
  const hit = stage.ship.anchors.impactPoint.getWorldPosition(new THREE.Vector3());
  const clear = Math.hypot(hit.x - stage.berg.group.position.x, hit.z - stage.berg.group.position.z) - stage.berg.waterlineRadius(Math.PI);
  t.ok(clear > 8, `three seconds before the blow the plating that will be struck is still clear of the ice (${clear.toFixed(1)} m)`);
  // the berg stays beside the starboard bow in the aftermath
  t.noThrow(() => stage.pose(T.flood - 0.1, true), 'pose the aftermath');
  const bergLocal = stage.ship.group.worldToLocal(stage.berg.group.position.clone());
  t.ok(bergLocal.x > 0 && bergLocal.z > 0, `in the aftermath the iceberg lies off the starboard bow (ship-local x ${bergLocal.x.toFixed(0)}, z ${bergLocal.z.toFixed(0)})`);
  const after = SHOTS.find((s) => s.name === 'after');
  t.ok(!/setBergAstern/.test(String(after.frame)), 'the aftermath shot no longer moves the berg astern');
  // every pose is a pure function of film time
  const snap = (time) => {
    stage.pose(time, true);
    const g = stage.ship.group;
    return [g.position.x, g.position.y, g.position.z, g.rotation.x, g.rotation.y, g.rotation.z, stage.berg.group.position.x, stage.berg.group.position.z].map((v) => v.toFixed(6)).join();
  };
  const first = snap(T.impact + 1);
  snap(T.after + 3);
  snap(2);
  t.eq(snap(T.impact + 1), first, 'seek(t) lands on the same pose as before, whatever was shown in between');
  t.noThrow(() => {
    for (const time of [0, T.deck + 1, T.sighting, T.impact, T.impact + 1, T.after + 4, T.end]) {
      stage.pose(time, true);
      stage.poseCast(time > T.deck && time < T.porthole ? 'deck' : null, time, true);
      stage.update(1 / 60, time, stage.camera);
    }
  }, 'pose and update at every stage of the film');

  // ---- the distress rocket
  t.ok(stage.rocket instanceof Rocket, 'the stage has a rocket');
  t.near(stage.rocket.at, T.after + 2.5, 1e-9, 'it is fired at about T.after + 2.5');
  t.ok(stage.rocket.burstAt > stage.rocket.at + 1 && stage.rocket.burstAt < T.flood, 'it bursts before the film cuts to the cabin');
  stage.rocket.pose(stage.rocket.at - 0.5);
  t.eq(stage.rocket.object.visible, false, 'nothing before the launch');
  stage.rocket.pose(stage.rocket.at + 0.8);
  const col = stage.rocket.object.geometry.attributes.color.array;
  const pos = stage.rocket.object.geometry.attributes.position.array;
  t.ok(stage.rocket.object.visible && col[0] > 1 && pos[1] > stage.rocket.from.y + 10, 'it climbs, the head bright');
  stage.rocket.pose(stage.rocket.burstAt + 0.4);
  const lit = [];
  for (let i = 15; i < col.length / 3; i++) if (col[i * 3] > 0.3) lit.push(i);
  t.ok(lit.length > 40, `it bursts into stars (${lit.length} lit)`);
  t.ok(lit.every((i) => Math.abs(col[i * 3] - col[i * 3 + 2]) < col[i * 3] * 0.2), 'the stars are white');
  t.ok(stage.rocket.flashAt(stage.rocket.burstAt + 0.1) > 0.6 && stage.rocket.flashAt(stage.rocket.burstAt - 0.1) === 0 && stage.rocket.flashAt(stage.rocket.burstAt + 3) === 0, 'the burst lights the scene for a moment');
  const p1 = Array.from(pos.slice(0, 60));
  stage.rocket.pose(stage.rocket.at + 0.3);
  stage.rocket.pose(stage.rocket.burstAt + 0.4);
  t.ok(p1.every((v, i) => v === pos[i]), 'the rocket is a pure function of time');
  stage.rocket.pose(stage.rocket.burstAt + 30);
  t.eq(stage.rocket.object.visible, false, 'nothing once the stars are out');
  t.noThrow(() => stage.dispose(), 'dispose the sea stage');

  // ---- the words (brief 7.6): tokens resolved when a line is shown, nothing on screen across T.impact
  t.ok(LINES.cabin.includes('{full}') && LINES.last.includes('{first}'), 'the lines that name the hero are templates');
  t.ok(LINES.cabin.includes(STORY.cabinNumber), 'the cabin number still comes from the story facts');
  t.eq(LINES.card.kicker, STORY.era, "the film's opening card shows the era");
  const cueAt = (time) => CUES.find((c) => Math.abs(c.t - time) < 1e-9 && c.dur);
  const spoken = [];
  const film = {
    say: (text, d, speaker) => spoken.push({ text, d, speaker }),
    card: () => {},
    game,
  };
  const expectLine = (time, dur, text, speaker) => {
    const cue = cueAt(time);
    t.ok(cue && Math.abs(cue.dur - dur) < 1e-9, `a line at ${time.toFixed(2)} s lasting ${dur} s`);
    if (!cue) return;
    spoken.length = 0;
    cue.run(film);
    t.ok(spoken.length === 1 && spoken[0].text === text && (spoken[0].speaker || null) === (speaker || null), `...saying "${text}"`);
  };
  expectLine(4.0, 4.6, LINES.voyage1);
  expectLine(9.0, 4.2, LINES.voyage2);
  expectLine(T.cabin + 0.4, 3.4, LINES.cabin);
  expectLine(T.sighting + 0.55, 2.6, 'Iceberg! Dead ahead!', 'Lookout');
  expectLine(T.turn + 0.6, 3.4, 'She began to turn. Far too slowly.');
  expectLine(T.after + 1.5, 4.5, 'Below the waterline, the sea was already pouring in.');
  const last = CUES.find((c) => Math.abs(c.t - (T.floodFace + 0.4)) < 1e-9 && c.dur);
  t.ok(last && Math.abs(last.t + last.dur - T.fadeOut) < 1e-9, 'the last line runs to the fade');
  const card = CUES.find((c) => Math.abs(c.t - 0.3) < 1e-9 && c.dur);
  t.ok(card && Math.abs(card.dur - 3.4) < 1e-9, 'the opening card shows at 0.3 s for 3.4 s');
  for (const c of CUES) if (c.dur) t.ok(!(c.t < T.impact && c.t + c.dur > T.impact), `no line or card is on screen across T.impact (cue at ${c.t.toFixed(2)})`);
  t.ok(CUES.every((c, i) => i === 0 || c.t >= CUES[i - 1].t), 'the cue sheet is in time order');
  t.ok(CUES.every((c) => c.t >= 0 && c.t <= T.end), 'every cue lies inside the film');

  // the film resolves the tokens with the profile of the moment
  const film2 = new IntroCinematic(game);
  setProfile({ gender: 'f', firstName: 'Ada' });
  film2.say(LINES.cabin, 3.4);
  t.eq(game.ui.state.subtitle.text, `Below decks, in cabin ${STORY.cabinNumber}, Ada Ward was fast asleep.`, 'the film names the player, as chosen');
  setProfile({ gender: 'm', firstName: 'Tom' });
  film2.say(LINES.last, 2);
  t.eq(game.ui.state.subtitle.text, `And in cabin ${STORY.cabinNumber}, Tom slept on.`, 'and follows a change of profile at once');
  t.eq(film2.duration, T.end, 'the film lasts T.end');
  game.ui.clearSubtitle();
  resetProfile();
  t.ok(THREE, 'three is available');
}
