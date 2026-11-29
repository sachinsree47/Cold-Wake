// Plays the opening film, then hands over to Level 1. Enter skips; Esc or P pauses, as everywhere else.
// The film drives its own fades.

import { IntroCinematic } from '../cinematic/IntroCinematic.js';

export class CinematicState {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter() {
    const { game } = this;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.film = new IntroCinematic(game);
    await this.film.build();
    game.ui.hideLoading();
    game.ui.showHUD(false);
    this.film.start();
    this.film.update(0);
  }

  get scene() {
    return this.film.scene;
  }

  get camera() {
    return this.film.camera;
  }

  update(dt) {
    const { game } = this;
    const { input, ui } = game;
    // Leaving (film over, or Restart / Quit chosen in the pause menu) and paused both hold the film still, so no
    // cue can fire under a fade or behind the menu.
    if (this._leaving || game.paused) return;
    if (!ui.modal && input.wasPressed('pause')) {
      input.consume('pause');
      this._pause();
      return;
    }
    if (input.wasPressed('skip')) {
      input.consume('skip');
      input.consume('confirm');
      this.film.skip();
    }
    this.film.update(dt);
    if (this.film.finished) {
      this._leaving = true;
      ui.fade(1, 0);
      game.setState('level1', { fromCinematic: true });
    }
  }

  _pause() {
    const { game } = this;
    const { ui } = game;
    game.setPaused(true);
    ui.showPause({
      onResume: () => {
        ui.hidePause();
        game.setPaused(false);
      },
      onRestart: () => this._leave('cinematic'),
      onQuit: () => this._leave('title'),
    });
  }

  async _leave(next) {
    if (this._leaving) return;
    this._leaving = true;
    const { game } = this;
    game.ui.hidePause();
    game.setPaused(false);
    game.audio.stopAll({ fade: 0.5 });
    await game.ui.fade(1, 0.5);
    game.setState(next, {});
  }

  exit() {
    const { ui } = this.game;
    this.film.dispose();
    ui.hidePause();
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    ui.showSkipHint(null);
  }
}
