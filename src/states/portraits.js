// Portraits of the two hero avatars, rendered once from the real 3D figures, for the "Who are you?" cards of the
// profile screen (ui.showProfile({ portraits })): head, shoulders and chest, turned three-quarters with the face
// toward the viewer, lit like a studio photograph (a warm key, a soft fill, a cool rim that picks out the hair and
// the shoulder line). The background is TRANSPARENT: the card paints its own backdrop behind the figure.
//
//   renderPortraits(game, { width = 520, height = 680 }) -> { m: dataURL, f: dataURL } | null
//
// Returns null where there is no renderer or no document (Node, tests) or if anything fails: the UI then falls
// back to its drawn portraits. Nothing is left behind: the figures, the render target and the lights are disposed.

import * as THREE from 'three';
import { Humanoid } from '../characters/Humanoid.js';
import { HERO } from '../config.js';

const TURN = 0.4; // the body's three-quarter turn (radians), toward the key light
const SETTLE = 45; // frames given to the figure to come to rest with its head turned to the viewer

export function renderPortraits(game, { width = 520, height = 680 } = {}) {
  const renderer = game?.renderer;
  if (!renderer || typeof document === 'undefined') return null;

  const scene = new THREE.Scene(); // no background: the pixels behind the figure stay transparent
  const fill = new THREE.HemisphereLight(0xeef0f6, 0x6a5648, 1.3);
  const key = new THREE.DirectionalLight(0xffe9cc, 2.0); // warm, a little above the eyes, from the viewer's left
  key.position.set(-1.3, 1.5, 2.8);
  const soft = new THREE.DirectionalLight(0xfff4e6, 0.9); // opens the shadow side of the face
  soft.position.set(1.6, 0.9, 2.6);
  const rim = new THREE.DirectionalLight(0xa9c4ea, 1.7); // cool edge from behind: hair, cheek, shoulder
  rim.position.set(1.9, 2.4, -2.1);
  scene.add(fill, key, soft, rim);

  const eye = HERO.eyeY;
  const camera = new THREE.PerspectiveCamera(15.5, width / height, 0.1, 10);
  // head and shoulders: close enough for the face to carry the card, the eyes a third of the way down it
  camera.position.set(0.4, eye - 0.01, 1.95);
  camera.lookAt(0.01, eye - 0.085, 0);
  camera.updateMatrixWorld();
  const viewer = camera.position.clone();

  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true, samples: 4 });
  target.texture.colorSpace = THREE.SRGBColorSpace; // the pixels read back are then ready for a canvas
  const pixels = new Uint8Array(width * height * 4);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(width, height);

  const previousTarget = renderer.getRenderTarget();
  const previousColor = renderer.getClearColor(new THREE.Color());
  const previousAlpha = renderer.getClearAlpha();
  const out = {};
  let hero = null;
  try {
    renderer.setClearColor(0x000000, 0);
    for (const gender of ['m', 'f']) {
      hero = new Humanoid({ preset: 'hero', female: gender === 'f', groundShadow: false });
      hero.group.rotation.y = TURN;
      hero.setEyesClosed(false);
      scene.add(hero.group);
      scene.updateMatrixWorld(true);
      hero.setLookTarget(viewer); // the head comes round to face whoever is choosing
      for (let i = 0; i < SETTLE; i++) hero.update(1 / 30);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      // WebGL rows run bottom-up; a canvas runs top-down
      const row = width * 4;
      for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row);
      ctx.putImageData(image, 0, 0);
      out[gender] = canvas.toDataURL('image/png');
      hero.dispose();
      hero = null;
    }
    return out;
  } catch (err) {
    console.warn('[portraits] could not render the avatar portraits; using the drawn ones', err);
    return null;
  } finally {
    hero?.dispose();
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousColor, previousAlpha);
    target.dispose();
    fill.dispose();
    key.dispose();
    soft.dispose();
    rim.dispose();
  }
}
