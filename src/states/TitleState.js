// Title screen: the 3D backdrop plus the UI's title modal. Begin asks for the player's profile (character and first
// name) and then runs the film from the start of the story; Chapters lists the film and every chapter that exists
// and starts the one picked directly (with the saved profile, or the default one). The UI owns the keyboard and
// mouse handling of all three screens.

import { TitleBackdrop } from '../cinematic/TitleBackdrop.js';
import { CHAPTERS } from '../config.js';
import { resetProgress } from '../core/progress.js';
import { renderPortraits } from './portraits.js';

export class TitleState {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter() {
    const { game } = this;
    this.backdrop = new TitleBackdrop(game);
    await this.backdrop.build();
    this.backdrop.update(0);
    // the two avatars as they really look, for the "Who are you?" cards (null = the UI draws its own)
    this._portraits = renderPortraits(game);
    game.ui.showHUD(false);
    game.ui.setLetterbox(false, 0);
    game.ui.clearSubtitle();
    this._showTitle();
    game.audio.setAmbience('title', { fade: 1.5 });
    game.audio.playMusic('title', { fade: 2 });
    game.ui.fade(0, 1.4);
  }

  get scene() {
    return this.backdrop.scene;
  }

  get camera() {
    return this.backdrop.camera;
  }

  _showTitle() {
    this.game.ui.showTitle({ onStart: () => this._begin(), onChapters: () => this._chapters() });
  }

  /** The chapter list: the film, then each chapter; only those that have been built can be started. */
  async _chapters() {
    if (this._leaving) return;
    const { game } = this;
    await game.audio.unlock();
    if (this._leaving) return;
    game.audio.play('uiConfirm');
    game.ui.showChapters({
      chapters: [
        { id: 'cinematic', kicker: 'Prologue', title: 'The Crossing', available: true },
        ...CHAPTERS.filter((c) => !c.hidden).map((c) => ({ id: c.state, kicker: c.kicker, title: c.title, available: game.hasState(c.state) })),
      ],
      onPick: (id) => this._startAt(id),
      onBack: () => {
        game.audio.play('uiBack');
        this._showTitle();
      },
    });
  }

  async _startAt(state) {
    if (this._leaving) return;
    this._leaving = true;
    const { game } = this;
    game.audio.play('uiConfirm');
    game.audio.stopMusic({ fade: 1.2 });
    await game.ui.fade(1, 1.0);
    game.ui.hideChapters();
    game.setState(state);
  }

  /** Begin: ask who the player is. The film starts once a character and a name are confirmed. */
  async _begin() {
    if (this._leaving) return;
    const { game } = this;
    await game.audio.unlock();
    if (this._leaving) return;
    game.audio.play('uiConfirm');
    game.ui.showProfile({
      portraits: this._portraits,
      onDone: () => this._startFilm(),
      onBack: () => {
        game.audio.play('uiBack');
        this._showTitle();
      },
    });
  }

  async _startFilm() {
    if (this._leaving) return;
    this._leaving = true;
    const { game } = this;
    resetProgress(); // a new game: nothing carried over from an earlier one
    game.audio.play('uiConfirm');
    game.audio.stopMusic({ fade: 1.2 });
    await game.ui.fade(1, 1.0);
    game.ui.hideProfile();
    game.setState('cinematic');
  }

  update(dt) {
    this.backdrop.update(dt);
  }

  exit() {
    this.game.ui.hideTitle();
    this.game.ui.hideChapters();
    this.game.ui.hideProfile();
    this.backdrop.dispose();
  }
}
