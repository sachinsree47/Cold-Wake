// Runs Part 7, "The Last Boat" (the first half of chapter 4, "The Last Boat"). Restart and quit are funnelled through
// here so the level never has to know about other states. A retry after a loss (or Restart from the pause menu)
// takes the part up again at its checkpoint - the davit - with the health saved there. Part 7 ends Chapter 4: its
// results screen; Continue goes on to Chapter 5 (Part 9, `level9`) when that is in the build.
//   enter({ checkpoint })   checkpoint: null (the beginning, inside at the door) | 'davit'

import { Level7Boat } from '../level/Level7Boat.js';
import { beginPart } from '../core/progress.js';

export class Level7State {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter(params = {}) {
    const { game } = this;
    this._leaving = false;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.level = new Level7Boat(game);
    await this.level.build();
    game.ui.hideLoading();
    this.level.onRestart = () => this._leave('level7', {});
    this.level.onQuit = () => this._leave('title', {});
    // (the end of Chapter 4 since 29 Nov: the results screen; Continue leads to Chapter 5, Part 9, when it is in)
    // Since the evening of 29 Nov this state plays ONLY the boarding: the short scene between the wireless room and
    // the ice (Ward lifts the boy into the last boat and gets in; she is lowered away). It has no results screen:
    // it runs straight on into Part 9. The rest of the boat-deck part is still in Level7Boat.js, unplayed.
    if (game.hasState('level9')) this.level.onNextPart = () => this._leave('level9', {});
    const checkpoint = 'board';
    void beginPart;
    void params;
    this.level.start({ checkpoint });
    this.level.update(0);
    game.ui.fade(0, checkpoint ? 0.7 : 1.8);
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
