import { Game } from './core/Game.js';
import { DEBUG } from './core/debug.js';
import { TitleState } from './states/TitleState.js';
import { CinematicState } from './states/CinematicState.js';
import { Level1State } from './states/Level1State.js';
import { Level2State } from './states/Level2State.js';
import { Level3State } from './states/Level3State.js';
import { Level4State } from './states/Level4State.js';
import { Level5State } from './states/Level5State.js';
import { Level6State } from './states/Level6State.js';
import { Level7State } from './states/Level7State.js';
import { Level9State } from './states/Level9State.js';

const game = new Game({
  canvas: document.getElementById('game-canvas'),
  uiRoot: document.getElementById('ui-root'),
});

game.registerState('title', TitleState);
game.registerState('cinematic', CinematicState);
game.registerState('level1', Level1State);
game.registerState('level2', Level2State);
game.registerState('level3', Level3State);
game.registerState('level4', Level4State);
game.registerState('level5', Level5State);
game.registerState('level6', Level6State);
// Parts 7 and 8 (the boat deck, the sea) were cut from the story on 29 November 2026: their code stays in the
// repository but they are not registered, so nothing in the game leads to them.
// 'level7' is registered only as the short boarding scene between the wireless room and the ice (see Level7State).
game.registerState('level7', Level7State);
game.registerState('level9', Level9State);

// Exposed for the automated tests (tools/e2e.mjs) and for poking around in the console.
window.__game = game;

game.start();

// ?start=<state> begins anywhere that exists (cinematic, level1, level2 ...)
const first = DEBUG.start && game.hasState(DEBUG.start) ? DEBUG.start : 'title';
game
  .setState(first, {})
  .then(() => {
    window.__ready = true;
  })
  .catch((err) => {
    console.error('[boot] failed to start', err);
    window.__bootError = String(err && err.stack ? err.stack : err);
  });
