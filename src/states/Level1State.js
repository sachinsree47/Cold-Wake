// Runs Part 1, "The Cabin" (chapter 1). Restart and quit are funnelled through here so the level never has to know
// about other states. A restart (pause menu, Retry after drowning) begins the part again from the moment of
// waking, without the wake-up cutscene, and fades in quickly. This part has no checkpoint (the owner's rule: run
// out of time and it is the cabin again). When the door gives way the chapter runs straight on into Part 2, the
// corridor: there is no results screen between the two.
//   enter({ skipIntro })

import { Level1Cabin } from '../level/Level1Cabin.js';
import { DEBUG } from '../core/debug.js';
import { beginPart } from '../core/progress.js';

export class Level1State {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter(params = {}) {
    const { game } = this;
    this._leaving = false;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.level = new Level1Cabin(game);
    await this.level.build();
    game.ui.hideLoading();
    this.level.onRestart = () => this._leave('level1', { skipIntro: true });
    this.level.onQuit = () => this._leave('title', {});
    // the chapter's second part, once it is in the game (the screen is already black when the cabin hands over)
    if (game.hasState('level2')) this.level.onNextPart = () => this._leave('level2', { carry: true }, 0.2);
    beginPart(1, true);
    const skipIntro = DEBUG.nointro || !!params.skipIntro;
    this.level.start({ skipIntro });
    this.level.update(0);
    game.ui.fade(0, skipIntro ? 0.7 : 2.2);
  }

  get scene() {
    return this.level.scene;
  }

  get camera() {
    return this.level.camera;
  }

  async _leave(next, params, fade = 0.6) {
    if (this._leaving) return;
    this._leaving = true;
    const { game } = this;
    game.ui.hidePause();
    game.ui.hideLevelComplete();
    game.ui.hideGameOver();
    game.setPaused(false);
    game.audio.stopAll({ fade });
    await game.ui.fade(1, fade);
    game.setState(next, params);
  }

  // While fading out to the next state the level holds still, so no scripted beat can start under the fade.
  update(dt) {
    if (!this._leaving) this.level.update(dt);
  }

  exit() {
    const { ui } = this.game;
    ui.hidePause();
    ui.hideLevelComplete();
    ui.hideGameOver();
    ui.setLetterbox(false, 0);
    this.level.dispose();
  }
}
