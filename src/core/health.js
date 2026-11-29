// =====================================================================================================
// health.js - the hero's health as plain state (no rendering, no DOM), ruled by HEALTH in config.js.
//
//   const health = new Health();              starts full (HEALTH.max)
//   health.damage('knockdown')                one-off damage by cause (HEALTH.damage), returns the amount dealt
//   health.damage(7, 'debris')                ...or an explicit amount with a label
//   health.drain('breath', dt)                continuous damage while a meter is empty (HEALTH.drain, per second)
//   health.update(dt)                         recovery: after HEALTH.regenDelay seconds without damage it comes
//                                             back at HEALTH.regenPerSec. Call once a frame, before any damage.
//   health.value      0..max                  health.fraction   0..1 (for ui.setHealth)
//   health.dead       true once the value has reached 0 (it then stays there until restore / reset)
//   health.hurt       damage taken since the last update() (the level flashes the bar and pulses the red edge)
//   health.lastCause  label of the most recent damage (the game-over screen names what killed the hero)
//   health.taken      total damage taken since reset() (the results screen)
//   health.restore(saved)                     a retry: max(HEALTH.retryMin, saved) and no longer dead
//   health.reset()                            a new chapter: full again, totals cleared
// =====================================================================================================

import { HEALTH } from '../config.js';

export class Health {
  constructor(tuning = HEALTH) {
    this.tuning = tuning;
    this.reset();
  }

  get max() {
    return this.tuning.max;
  }

  get fraction() {
    return this.value / this.tuning.max;
  }

  reset() {
    this.value = this.tuning.max;
    this.dead = false;
    this.hurt = 0;
    this.taken = 0;
    this.lastCause = null;
    this._quiet = Infinity; // seconds since the last damage
  }

  /** A retry from a checkpoint: back with at least HEALTH.retryMin, or what was saved there if that is more. */
  restore(saved) {
    const s = Number.isFinite(saved) ? saved : 0;
    this.value = Math.min(this.tuning.max, Math.max(this.tuning.retryMin, s));
    this.dead = false;
    this.hurt = 0;
    this.lastCause = null;
    this._quiet = Infinity;
    return this.value;
  }

  update(dt) {
    this.hurt = 0;
    if (this.dead || !(dt > 0)) return;
    this._quiet += dt;
    if (this._quiet >= this.tuning.regenDelay && this.value < this.tuning.max) {
      this.value = Math.min(this.tuning.max, this.value + this.tuning.regenPerSec * dt);
    }
  }

  /** One-off damage: damage('knockdown') or damage(7, 'debris'). Returns the amount actually dealt. */
  damage(causeOrAmount, label) {
    let amount;
    let cause;
    if (typeof causeOrAmount === 'number') {
      amount = causeOrAmount;
      cause = label || 'damage';
    } else {
      cause = causeOrAmount;
      amount = this.tuning.damage[cause];
      if (!(amount >= 0)) {
        console.warn(`[health] unknown cause of damage "${cause}"`);
        return 0;
      }
    }
    return this._take(amount, cause);
  }

  /** Continuous damage while a meter is empty: drain('breath', dt). */
  drain(kind, dt) {
    const rate = this.tuning.drain[kind];
    if (!(rate > 0) || !(dt > 0)) return 0;
    return this._take(rate * dt, kind);
  }

  _take(amount, cause) {
    if (this.dead || !(amount > 0)) return 0;
    const dealt = Math.min(amount, this.value);
    this.value -= dealt;
    this.hurt += dealt;
    this.taken += dealt;
    this.lastCause = cause;
    this._quiet = 0;
    if (this.value <= 1e-9) {
      this.value = 0;
      this.dead = true;
    }
    return dealt;
  }
}
