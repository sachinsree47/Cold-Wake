// =====================================================================================================
// Interactables - the things in a level the hero can use with F: doors, a wardrobe handle, a wedge, a locker.
// Every level keeps one list instead of special-casing each object. Plain data and plain maths (no three.js):
// positions are room-local { x, z } (a THREE.Vector3 works too).
//
//   const things = new Interactables();
//   things.add({ id, position, radius = 1.1, prompt, key = 'F', enabled = true, front = true, onInteract })
//       prompt       the text beside the key ('Open door'), or a function returning it (or null to stay silent)
//       front        the hero must be roughly facing it (within about 100 degrees), unless standing right on it
//       onInteract   called with the item when F is pressed in reach
//   things.get(id) / things.remove(id) / things.setEnabled(id, bool) / things.clear()
//   things.enabled = false       master switch: nothing can be used and no prompt shows (cutscenes, tasks)
//   things.update(player, input, ui) -> item | null
//       player: { position: { x, z }, heading }. Finds the nearest enabled item within reach and in front of the
//       hero, shows its prompt with ui.showPrompt (and clears it when there is none), and on F runs its
//       onInteract and swallows the press. Returns the item in reach.
//   things.current               the item in reach after the last update
// =====================================================================================================

const FRONT_COS = Math.cos((100 * Math.PI) / 180); // how far off the hero's facing an item may be
const TOUCHING = 0.35; // closer than this, facing does not matter

export class Interactables {
  constructor() {
    this.items = [];
    this.enabled = true;
    this.current = null;
    this._shown = null; // the prompt text this list last put on screen
  }

  add(def) {
    const item = {
      id: String(def.id),
      position: def.position,
      radius: def.radius ?? 1.1,
      prompt: def.prompt ?? null,
      key: def.key || 'F',
      enabled: def.enabled !== false,
      front: def.front !== false,
      onInteract: def.onInteract || null,
    };
    this.remove(item.id);
    this.items.push(item);
    return item;
  }

  get(id) {
    return this.items.find((i) => i.id === String(id)) || null;
  }

  remove(id) {
    const k = this.items.findIndex((i) => i.id === String(id));
    if (k < 0) return false;
    if (this.current === this.items[k]) this.current = null;
    this.items.splice(k, 1);
    return true;
  }

  setEnabled(id, enabled) {
    const item = this.get(id);
    if (item) item.enabled = !!enabled;
  }

  clear() {
    this.items.length = 0;
    this.current = null;
  }

  /** The nearest enabled item the hero can reach from where they stand and face. */
  find(player) {
    const p = player.position;
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    let best = null;
    let bestDist = Infinity;
    for (const item of this.items) {
      if (!item.enabled) continue;
      const dx = item.position.x - p.x;
      const dz = item.position.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > item.radius || dist >= bestDist) continue;
      if (item.front && dist > TOUCHING && (dx * fx + dz * fz) / dist < FRONT_COS) continue;
      best = item;
      bestDist = dist;
    }
    return best;
  }

  update(player, input, ui) {
    const item = this.enabled ? this.find(player) : null;
    this.current = item;
    const text = item ? (typeof item.prompt === 'function' ? item.prompt(item) : item.prompt) || null : null;
    // only touch the prompt this list owns: a level may show its own prompts while nothing here is in reach
    if (text !== this._shown) {
      if (text) ui?.showPrompt(text, { key: item.key });
      else if (this._shown) ui?.showPrompt(null);
      this._shown = text;
    }
    if (item && input && input.wasPressed('interact')) {
      input.consume('interact');
      item.onInteract?.(item);
    }
    return item;
  }
}
