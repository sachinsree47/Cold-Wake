// Trauma-based camera shake. Camera controllers position the camera every frame, then call
// game.shake.apply(camera) to add this frame's offset on top (nothing accumulates).

export class CameraShake {
  constructor() {
    this.trauma = 0; // 0..1, decays over time
    this.rumble = 0; // 0..1 constant floor (e.g. during the long hull scrape); set directly
    this.decay = 1.3; // trauma lost per second
    this.maxOffset = 0.14; // metres at full shake
    this.maxAngle = 0.045; // radians at full shake
    this.frequency = 19;
    this.time = 0;
  }

  /** Add a jolt. 0.2 = nudge, 0.5 = heavy thump, 1 = the ship hits the iceberg. */
  add(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  reset() {
    this.trauma = 0;
    this.rumble = 0;
  }

  update(dt) {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - this.decay * dt);
  }

  /** Current intensity 0..1 (squared trauma for a punchier falloff). */
  get intensity() {
    const t = Math.max(this.trauma, this.rumble);
    return t * t;
  }

  /** Offset the camera in its own local axes. Call after the camera has been placed for this frame. */
  apply(camera) {
    const k = this.intensity;
    if (k <= 0.0001) return;
    const t = this.time * this.frequency;
    const nx = Math.sin(t * 1.0) * 0.6 + Math.sin(t * 2.37 + 1.3) * 0.4;
    const ny = Math.sin(t * 1.31 + 4.1) * 0.6 + Math.sin(t * 2.93 + 0.4) * 0.4;
    const nr = Math.sin(t * 0.83 + 2.2) * 0.6 + Math.sin(t * 1.91 + 5.0) * 0.4;
    camera.translateX(nx * this.maxOffset * k);
    camera.translateY(ny * this.maxOffset * k);
    camera.rotateZ(nr * this.maxAngle * k);
    camera.rotateX(ny * this.maxAngle * 0.5 * k);
  }
}
