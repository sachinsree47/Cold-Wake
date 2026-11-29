// Sandbox scene for the interface (ui/UI.js): a moody night-sea backdrop, so the translucency of every panel can be
// judged, plus one URL parameter that puts the UI into a given state with realistic content.
//
//   /sandbox.html?scene=ui&screen=<name>
//     title | pause | complete | gameover | loading | cinematic | card | hud | prompt | mash | breath | danger |
//     underwater | toast | everything
//   extra parameters
//     p=0.8        mash: hold the progress at this value (otherwise it is driven by simulated hammering, see t=)
//     b=0.2        breath: hold the breath value (otherwise it drains and refills on a loop)
//     pos=lower    card: lower-left card instead of the centred one
//     black=1      card / cinematic: over a fully black fade
//     muted=1      start with the sound muted (title / pause sound toggles)
//   e.g. /sandbox.html?scene=ui&screen=mash&t=2.4&freeze=1
//
// window.__sandbox = { ui, events, setScreen(name) }; `events` lists the menu callbacks that fired ('start', 'resume',
// 'restart', 'quit', 'replay', 'menu', 'retry') so keyboard tests can assert on them.

import * as THREE from 'three';
import { RNG } from '../../core/mathx.js';
import { makeCanvasTexture, paintNoise, spriteTexture } from '../../core/textures.js';
import { disposeObject } from '../../core/dispose.js';
import { GAME, STORY, DOOR_MASH, PALETTE } from '../../config.js';

const OBJECTIVES = [
  { id: 'move', text: 'Move around with W A S D or the arrow keys', done: true, active: false },
  { id: 'run', text: 'Hold SHIFT to run', done: false, active: true, hint: 'The water is slowing you down.' },
  { id: 'door', text: 'Open the cabin door with F', done: false, active: false },
  { id: 'force', text: 'Hammer F to force the jammed door', done: false, active: false },
];

const LINES = [
  { text: `${STORY.era}. Four days out of ${STORY.departure}, the ${STORY.shipName} steams north through a sea as still as glass.` },
  { speaker: 'Lookout', text: 'Ice! Ice dead ahead!' },
  { speaker: 'Elias', text: "It's jammed. The frame must have buckled!" },
];

// ------------------------------------------------------------------------------------------- backdrop

function buildBackdrop(scene) {
  const rng = new RNG(1913);
  scene.background = new THREE.Color(PALETTE.nightSky);
  scene.fog = new THREE.FogExp2(PALETTE.fogSea, 0.0034);

  // Sky dome: vertex-coloured from a glowing horizon to the night.
  const skyGeo = new THREE.SphereGeometry(420, 24, 12);
  const pos = skyGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0x02050c);
  const horizon = new THREE.Color(0x1b3350);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = Math.max(0, pos.getY(i) / 420);
    c.copy(horizon).lerp(top, Math.pow(h, 0.45));
    c.toArray(colors, i * 3);
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(sky);

  // Painted swell on the sea.
  const seaTex = makeCanvasTexture(
    'ui-sandbox-sea',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#0d2233';
      ctx.fillRect(0, 0, w, h);
      const r = new RNG(7);
      for (let i = 0; i < 260; i++) {
        const x = r.range(0, w);
        const y = r.range(0, h);
        const len = r.range(8, 34);
        ctx.strokeStyle = `rgba(${r.int(70, 120)}, ${r.int(130, 170)}, ${r.int(170, 210)}, ${r.range(0.08, 0.3).toFixed(2)})`;
        ctx.lineWidth = r.range(0.8, 2);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + len / 2, y - r.range(1, 3), x + len, y);
        ctx.stroke();
      }
      paintNoise(ctx, w, h, { seed: 3, strength: 0.05 });
    },
    { repeat: [40, 40] },
  );
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ map: seaTex, color: 0x8fb4cc }));
  sea.rotation.x = -Math.PI / 2;
  scene.add(sea);

  scene.add(new THREE.HemisphereLight(0x3a5878, 0x050a12, 1.1));
  const moonLight = new THREE.DirectionalLight(PALETTE.moon, 1.3);
  moonLight.position.set(-80, 70, 60);
  scene.add(moonLight);

  // Moon and its glow (bright enough to bloom) and the broken reflection track on the water.
  const glow = spriteTexture('soft');
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xf2f6ff, fog: false, depthWrite: false }));
  moon.position.set(-190, 120, -330);
  moon.scale.setScalar(26);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x3c5b84, fog: false, depthWrite: false, opacity: 0.55, blending: THREE.AdditiveBlending }));
  halo.position.copy(moon.position);
  halo.scale.setScalar(150);
  scene.add(halo, moon);
  // Broken glints, densest in the middle of the track and thinning towards its edges.
  const glints = makeCanvasTexture('ui-sandbox-glints', 64, 256, (ctx, w, h) => {
    const r = new RNG(5);
    for (let i = 0; i < 420; i++) {
      const y = r.range(0, h);
      const spread = (1 - Math.abs(r.range(-1, 1)) ** 0.5) * w * 0.5;
      const x = w / 2 + r.sign() * r.range(0, spread);
      const fade = Math.sin((y / h) * Math.PI);
      ctx.fillStyle = `rgba(205, 222, 255, ${(r.range(0.25, 0.8) * fade).toFixed(2)})`;
      ctx.fillRect(x, y, r.range(2, 9), 1);
    }
  });
  const track = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 260),
    new THREE.MeshBasicMaterial({ map: glints, color: 0xb8c8e8, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  // Lay the track on the water along the line from below the moon towards the camera.
  const from = new THREE.Vector3(moon.position.x, 0.05, moon.position.z);
  const to = new THREE.Vector3(0, 0.05, 30);
  track.geometry.dispose();
  track.geometry = new THREE.PlaneGeometry(26, from.distanceTo(to));
  track.position.copy(from).add(to).multiplyScalar(0.5);
  track.rotation.set(-Math.PI / 2, Math.atan2(to.x - from.x, to.z - from.z), 0, 'YXZ');
  scene.add(track);

  // A distant liner, lit from within, and the iceberg ahead of it.
  const liner = new THREE.Group();
  const windows = makeCanvasTexture('ui-sandbox-windows', 256, 32, (ctx, w, h) => {
    ctx.fillStyle = '#4a4c50';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2a2d33';
    ctx.fillRect(0, h - 4, w, 4);
    const r = new RNG(11);
    for (let row = 0; row < 3; row++) {
      for (let x = 3; x < w - 3; x += 6) {
        if (r.next() < 0.28) continue;
        ctx.fillStyle = r.next() < 0.8 ? '#ffd48a' : '#ffefc4';
        ctx.fillRect(x, 6 + row * 9, 3, 4);
      }
    }
  });
  const hullMat = new THREE.MeshLambertMaterial({ color: PALETTE.hull });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(120, 10, 14), hullMat);
  hull.position.y = 4;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(120.2, 0.5, 14.2), new THREE.MeshLambertMaterial({ color: PALETTE.hullStripe }));
  stripe.position.y = 8.6;
  const lit = new THREE.MeshBasicMaterial({ map: windows, color: 0xffffff, fog: true });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(86, 6, 11), [
    new THREE.MeshLambertMaterial({ color: PALETTE.superstructure }),
    new THREE.MeshLambertMaterial({ color: PALETTE.superstructure }),
    new THREE.MeshLambertMaterial({ color: PALETTE.superstructure }),
    new THREE.MeshLambertMaterial({ color: PALETTE.superstructure }),
    lit,
    lit,
  ]);
  deck.position.set(-4, 12, 0);
  const funnelMat = new THREE.MeshLambertMaterial({ color: PALETTE.funnel });
  for (let i = 0; i < 3; i++) {
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 16, 10), funnelMat);
    funnel.position.set(-30 + i * 24, 22, 0);
    funnel.rotation.z = 0.12;
    liner.add(funnel);
  }
  liner.add(hull, stripe, deck);
  liner.position.set(40, 0, -210);
  liner.rotation.y = 0.55;
  scene.add(liner);

  const iceGeo = new THREE.IcosahedronGeometry(1, 1);
  const ip = iceGeo.attributes.position;
  for (let i = 0; i < ip.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(ip, i);
    const k = 1 + rng.range(-0.18, 0.18);
    ip.setXYZ(i, v.x * 34 * k, Math.max(-0.4, v.y) * 28 * k, v.z * 26 * k);
  }
  iceGeo.computeVertexNormals();
  const ice = new THREE.Mesh(iceGeo, new THREE.MeshLambertMaterial({ color: PALETTE.ice, flatShading: true }));
  ice.position.set(-110, 0, -260);
  scene.add(ice);

  return { liner };
}

// ------------------------------------------------------------------------------------------- screens

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const { liner } = buildBackdrop(scene);
  game.setBloom({ strength: 0.6, radius: 0.55, threshold: 0.82 });

  const camera = game.makeCamera(52, 0.5, 1200);
  camera.position.set(0, 14, 40);
  camera.lookAt(-10, 12, -200);

  const ui = game.ui;
  const events = [];
  const screen = DEBUG.str('screen', 'title');
  if (DEBUG.flag('muted')) game.audio.setMuted(true);

  // Simulated hammering for the mash screen: presses every 0.13 s, the door's real progress / stage rules,
  // a short breather after it bursts, then again.
  const fixedP = DEBUG.num('p', null);
  const fixedB = DEBUG.num('b', null);
  const mash = { progress: 0, stage: 0, clock: 0, since: 99, rest: 0 };
  let mashOn = false;
  let breathOn = false;
  let breath = 1;
  let lineIndex = -1;
  let subtitlesOn = false;

  const hud = ({ controls = true, objectives = OBJECTIVES } = {}) => {
    ui.showHUD(true);
    ui.showControls(controls);
    ui.setObjectives(objectives, { title: GAME.levelName });
  };

  const menus = {
    onResume: () => {
      events.push('resume');
      ui.hidePause();
    },
    onRestart: () => {
      events.push('restart');
      ui.hidePause();
    },
    onQuit: () => {
      events.push('quit');
      ui.hidePause();
    },
  };

  function reset() {
    mashOn = breathOn = subtitlesOn = false;
    lineIndex = -1;
    ui.hideTitle();
    ui.hidePause();
    ui.hideLevelComplete();
    ui.hideGameOver();
    ui.hideLoading();
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setBreath(null);
    ui.setDanger(0);
    ui.setUnderwater(false);
    ui.clearSubtitle();
    ui.showSkipHint(null);
    ui.setLetterbox(false, 0);
    ui.showHUD(false);
    ui.fade(0, 0);
  }

  function setScreen(name) {
    reset();
    switch (name) {
      case 'title':
        ui.showTitle({
          onStart: () => {
            events.push('start');
            ui.fade(1, 1).then(() => {
              ui.hideTitle();
              ui.fade(0, 0.6);
            });
          },
        });
        break;
      case 'pause':
        hud();
        ui.setBreath(0.62);
        ui.showPause(menus);
        break;
      case 'complete':
        ui.fade(0.86, 0);
        ui.showLevelComplete({
          chapter: GAME.chapter,
          title: GAME.levelName,
          stats: [
            { label: 'Time', value: '3:07' },
            { label: 'Blows to the door', value: '27' },
            { label: 'Water at the door', value: '1.1 m' },
          ],
          nextTitle: GAME.nextLevelName,
          onReplay: () => events.push('replay'),
          onMenu: () => events.push('menu'),
        });
        break;
      case 'gameover':
        ui.fade(0.86, 0);
        ui.showGameOver({
          title: `Lost with the ${STORY.shipShortName}`,
          reason: 'The cabin filled before you could force the door.',
          onRetry: () => events.push('retry'),
          onMenu: () => events.push('menu'),
        });
        break;
      case 'loading':
        ui.fade(1, 0);
        ui.showLoading('Loading');
        break;
      case 'cinematic':
        if (DEBUG.flag('black')) ui.fade(1, 0);
        ui.setLetterbox(true, 0);
        ui.showSkipHint('ENTER  Skip');
        subtitlesOn = true;
        break;
      case 'card':
        if (DEBUG.flag('black')) ui.fade(1, 0);
        ui.setLetterbox(true, 0);
        if (DEBUG.str('pos') === 'lower') {
          ui.showCard({ kicker: STORY.era, title: STORY.sea, subtitle: `Four days out of ${STORY.departure}`, duration: 3600, position: 'lower' });
        } else {
          ui.showCard({ kicker: GAME.chapter, title: GAME.levelName, subtitle: `Cabin ${STORY.cabinNumber}, ${STORY.shipName}`, duration: 3600 });
        }
        break;
      case 'hud':
        hud();
        ui.setKeyState({ forward: true, run: true });
        ui.setMarker({ x: game.viewport.width * 0.36, y: game.viewport.height * 0.46 }, { label: 'Door' });
        break;
      case 'prompt':
        hud({ objectives: OBJECTIVES.map((o) => ({ ...o, done: o.id !== 'door' && o.id !== 'force', active: o.id === 'door', hint: null })) });
        ui.showPrompt('Open door');
        ui.setMarker({ x: game.viewport.width * 0.5, y: game.viewport.height * 0.42 }, { label: 'Door' });
        break;
      case 'mash':
        hud({ objectives: OBJECTIVES.map((o) => ({ ...o, done: o.id !== 'force', active: o.id === 'force', hint: null })) });
        mashOn = true;
        break;
      case 'breath':
        hud({ controls: false });
        breathOn = true;
        break;
      case 'danger':
        hud({ controls: false });
        ui.setBreath(0.22);
        ui.setDanger(0.85);
        break;
      case 'underwater':
        hud({ controls: false });
        ui.setUnderwater(true);
        ui.setBreath(0.45);
        ui.setDanger(0.4);
        break;
      case 'toast':
        hud({ controls: false });
        ui.toast('The water is rising faster.', { duration: 3600, tone: 'warn' });
        ui.toast('Objective complete', { duration: 3600, tone: 'good' });
        ui.toast('Press M to toggle the sound', { duration: 3600, tone: 'info' });
        break;
      case 'everything':
        hud({ objectives: OBJECTIVES.map((o) => ({ ...o, done: o.id !== 'force', active: o.id === 'force', hint: null })) });
        ui.setKeyState({ interact: true });
        ui.setDanger(0.55);
        ui.setBreath(0.35);
        ui.toast('The water is rising faster.', { duration: 3600, tone: 'warn' });
        ui.showSubtitle("It's jammed. The frame must have buckled!", { speaker: 'Elias' });
        ui.setMarker({ x: game.viewport.width * 0.5, y: game.viewport.height * 0.38 }, { label: 'Door' });
        mashOn = true;
        break;
      default:
        ui.toast(`Unknown screen "${name}"`, { duration: 3600, tone: 'warn' });
    }
  }

  function updateMash(dt) {
    if (fixedP !== null) {
      const p = Math.min(1, Math.max(0, fixedP));
      let stage = 0;
      while (stage < DOOR_MASH.stages.length && p >= DOOR_MASH.stages[stage]) stage++;
      mash.clock += dt;
      if (mash.clock >= 0.14) {
        mash.clock = 0;
        ui.pulseMash(1);
      }
      ui.showMash({ label: 'Force the door!', progress: p, stage, stages: DOOR_MASH.stages.length });
      return;
    }
    if (mash.rest > 0) {
      mash.rest -= dt;
      if (mash.rest <= 0) Object.assign(mash, { progress: 0, stage: 0, clock: 0, since: 99 });
      else return;
    }
    mash.clock += dt;
    mash.since += dt;
    if (mash.clock >= 0.13) {
      mash.clock -= 0.13;
      mash.since = 0;
      mash.progress = Math.min(1, mash.progress + DOOR_MASH.perPress);
      ui.pulseMash(1);
    } else if (mash.since > DOOR_MASH.decayDelay) {
      const floor = mash.stage > 0 ? DOOR_MASH.stages[mash.stage - 1] : 0;
      mash.progress = Math.max(floor, mash.progress - DOOR_MASH.decayPerSec * dt);
    }
    while (mash.stage < DOOR_MASH.stages.length && mash.progress >= DOOR_MASH.stages[mash.stage]) mash.stage++;
    ui.showMash({ label: 'Force the door!', progress: mash.progress, stage: mash.stage, stages: DOOR_MASH.stages.length });
    if (mash.progress >= 1) {
      ui.hideMash();
      ui.toast('The door gives way!', { duration: 1.6, tone: 'good' });
      mash.rest = 1.8;
    }
  }

  setScreen(screen);

  return {
    scene,
    camera,
    update(dt, t) {
      liner.position.y = Math.sin(t * 0.4) * 0.15;
      camera.position.y = 14 + Math.sin(t * 0.5) * 0.3;
      camera.lookAt(-10, 12, -200);
      if (mashOn) updateMash(dt);
      if (breathOn) {
        breath = fixedB !== null ? fixedB : 0.5 + 0.5 * Math.cos(t * 0.45);
        ui.setBreath(breath);
      }
      if (subtitlesOn) {
        const i = Math.floor(t / 4) % LINES.length;
        if (i !== lineIndex) {
          lineIndex = i;
          ui.showSubtitle(LINES[i].text, { speaker: LINES[i].speaker });
        }
      }
    },
    dispose() {
      reset();
      disposeObject(scene);
    },
    api: { ui, events, setScreen },
  };
}
