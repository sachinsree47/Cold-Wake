// Contract tests for level/Interactables.js and level/marker.js (brief 5.7).

import { Interactables } from '../../src/level/Interactables.js';
import { markerPosition } from '../../src/level/marker.js';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const { input, ui } = game;
  const player = { position: { x: 0, z: 0 }, heading: 0 }; // facing +Z

  // ---- Interactables
  const things = new Interactables();
  const used = [];
  things.add({ id: 'door', position: { x: 0, z: 1 }, radius: 1.2, prompt: 'Open door', onInteract: (i) => used.push(i.id) });
  things.add({ id: 'wardrobe', position: { x: 3, z: 0 }, radius: 1.0, prompt: () => 'Pull the handle', onInteract: (i) => used.push(i.id) });
  t.eq(things.update(player, input, ui)?.id, 'door', 'the item in reach and in front is found');
  t.eq(ui.state.prompt, 'Open door', 'its prompt is shown');
  t.eq(things.current.id, 'door', 'current is the item in reach');
  input.simulate('KeyF', true);
  things.update(player, input, ui);
  t.eq(used.join(), 'door', 'F runs onInteract');
  t.ok(!input.wasPressed('interact'), 'the press is swallowed');
  input.simulate('KeyF', false);
  input.endFrame();

  player.heading = Math.PI; // back to the door
  t.eq(things.update(player, input, ui), null, 'an item behind the hero is not in reach');
  t.eq(ui.state.prompt, null, 'the prompt goes away');
  player.position.z = 0.8; // standing right on it
  t.eq(things.update(player, input, ui)?.id, 'door', 'standing right on an item, facing does not matter');
  player.position.z = 0;
  player.heading = Math.PI / 2; // side-on is still "in front" (within about 100 degrees)
  t.eq(things.update(player, input, ui)?.id, 'door', 'side-on still counts');
  player.heading = 0;
  player.position.z = -0.5;
  t.eq(things.update(player, input, ui), null, 'out of its radius nothing is in reach');

  // the nearest of two wins; functions as prompts; disabling
  player.position.x = 2.3;
  player.position.z = 0.4;
  player.heading = Math.PI / 2;
  t.eq(things.update(player, input, ui)?.id, 'wardrobe', 'the nearer item wins');
  t.eq(ui.state.prompt, 'Pull the handle', 'a prompt may be a function');
  things.setEnabled('wardrobe', false);
  t.eq(things.update(player, input, ui), null, 'a disabled item is ignored');
  things.setEnabled('wardrobe', true);
  things.enabled = false;
  input.simulate('KeyF', true);
  t.eq(things.update(player, input, ui), null, 'the master switch turns everything off');
  t.eq(ui.state.prompt, null, 'and hides the prompt');
  t.eq(used.length, 1, 'F does nothing while switched off');
  input.simulate('KeyF', false);
  input.endFrame();
  things.enabled = true;

  // a level's own prompt is left alone while nothing here is in reach
  player.position.x = -5;
  things.update(player, input, ui);
  ui.showPrompt('Something else');
  things.update(player, input, ui);
  t.eq(ui.state.prompt, 'Something else', "another system's prompt is not cleared");
  ui.showPrompt(null);

  t.ok(things.get('door') && !things.get('nope'), 'get by id');
  things.add({ id: 'door', position: { x: 9, z: 9 }, prompt: 'Replaced' });
  t.eq(things.items.filter((i) => i.id === 'door').length, 1, 'adding an id again replaces it');
  t.ok(things.remove('door') && !things.get('door'), 'remove');
  things.clear();
  t.eq(things.items.length, 0, 'clear');
  t.noThrow(() => things.update(player, null, null), 'update without input or ui does not throw');

  // ---- markerPosition
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 100);
  camera.position.set(0, 1.6, 0);
  camera.lookAt(0, 1.6, -5);
  camera.updateMatrixWorld(true);
  const view = { width: 1280, height: 720 };
  let m = markerPosition(camera, new THREE.Vector3(0, 1.6, -5), view);
  t.ok(m.onScreen && Math.abs(m.x - 640) < 1 && Math.abs(m.y - 360) < 1, 'a target dead ahead is at the centre of the screen');
  m = markerPosition(camera, new THREE.Vector3(1, 2.2, -5), view);
  t.ok(m.onScreen && m.x > 640 && m.y < 360, 'right and above appears right and above');
  m = markerPosition(camera, new THREE.Vector3(40, 1.6, -5), view);
  t.ok(!m.onScreen && m.x > 1280 + 50, 'a target out of frame to the right lies well past the right edge');
  m = markerPosition(camera, new THREE.Vector3(-3, 1.6, 4), view);
  t.ok(!m.onScreen && m.x < -50, 'a target behind and to the left points left');
  m = markerPosition(camera, new THREE.Vector3(3, 1.6, 4), view);
  t.ok(!m.onScreen && m.x > 1280 + 50, 'a target behind and to the right points right');
  m = markerPosition(camera, new THREE.Vector3(0, 1.6, 6), view);
  t.ok(!m.onScreen && m.y > 720 + 50 && Number.isFinite(m.x), 'a target dead astern points down: turn around');
  m = markerPosition(camera, new THREE.Vector3(0, -30, -5), view);
  t.ok(!m.onScreen && m.y > 720 + 50, 'a target far below the frame points down');
  for (const p of [[0, 1.6, 0], [0, 1.6, -0.01], [1e6, 1e6, -1]]) {
    m = markerPosition(camera, new THREE.Vector3(...p), view);
    t.ok(Number.isFinite(m.x) && Number.isFinite(m.y), `the position is always finite (${p.join(', ')})`);
  }

  // ---- the HUD accepts off-screen marker positions and the new widgets without a DOM
  t.noThrow(() => {
    ui.setMarker({ x: -900, y: 300 }, { label: 'Door' });
    ui.setMarker({ x: 5000, y: -200 });
    ui.setMarker(null);
  }, 'ui.setMarker takes off-screen positions');
}
