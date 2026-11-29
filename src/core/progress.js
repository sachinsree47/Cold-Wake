// =====================================================================================================
// progress.js - where the player is in the story: the current chapter, the last checkpoint and the health
// saved there, plus the few things that carry from one chapter to the next. Plain module state, in memory only
// (every chapter can be started from the title screen, so nothing needs to be saved to disk).
//
//   beginChapter(n)                       a chapter starts from its beginning: clears its checkpoint
//   getProgress() -> { chapter, checkpoint, health }      checkpoint is null until one is saved
//   saveCheckpoint(id, health)            the level reached a checkpoint with this much health
//   clearCheckpoint()
//   retryHealth() -> number               health for a retry: HEALTH.retryMin, or the saved value if that is higher
//   A level's restoreCheckpoint(id) puts the world back; a slip in a task costs seconds, never a chapter.
//
//   setFlag(name, value = true) / getFlag(name)     story facts that later chapters read:
//       'photo'      the photograph was taken from the desk in chapter 1 (a second wind in chapter 4, and it is
//                    in the hero's hand in the last shot)
//       'cold'       the cold meter (0..1) carried from chapter 4 into chapter 5
//   recordChapter(n, { time, damage, cleanTasks, tasks })   totals for the closing screen
//   recordPart(chapter, part, { ... }) -> the chapter's total     a chapter is two parts (config.js PARTS): each
//                                         records its own figures and the chapter's total is their sum
//   beginPart(chapter, first)             a part starts (clears the checkpoint); first = the chapter starts over
//   getTotals() -> [{ chapter, time, damage, cleanTasks, tasks }]
//   resetProgress()                       a new game (Begin on the title screen)
// =====================================================================================================

import { HEALTH } from '../config.js';

export const CHAPTERS = 5;

let state = fresh();

function fresh() {
  return { chapter: 1, checkpoint: null, health: HEALTH.max, flags: {}, totals: new Map(), parts: new Map() };
}

export function resetProgress() {
  state = fresh();
}

export function beginChapter(n) {
  state.chapter = Math.min(CHAPTERS, Math.max(1, Math.round(Number(n) || 1)));
  state.checkpoint = null;
  state.health = HEALTH.max;
}

export function getProgress() {
  return { chapter: state.chapter, checkpoint: state.checkpoint, health: state.health };
}

export function saveCheckpoint(id, health) {
  state.checkpoint = id === undefined || id === null ? null : String(id);
  state.health = Number.isFinite(health) ? Math.min(HEALTH.max, Math.max(0, health)) : HEALTH.max;
}

export function clearCheckpoint() {
  state.checkpoint = null;
  state.health = HEALTH.max;
}

export function retryHealth() {
  return Math.min(HEALTH.max, Math.max(HEALTH.retryMin, state.checkpoint === null ? 0 : state.health));
}

export function setFlag(name, value = true) {
  state.flags[name] = value;
}

export function getFlag(name) {
  return state.flags[name];
}

export function recordChapter(n, { time = 0, damage = 0, cleanTasks = 0, tasks = 0 } = {}) {
  state.totals.set(n, { chapter: n, time, damage, cleanTasks, tasks });
}

/**
 * A part of a chapter is finished: its figures are kept by part, and the chapter's total is the sum of its parts
 * so far (playing a part again replaces its earlier figures). Returns the chapter's total.
 */
export function recordPart(chapter, part, { time = 0, damage = 0, cleanTasks = 0, tasks = 0 } = {}) {
  const parts = state.parts.get(chapter) || new Map();
  state.parts.set(chapter, parts);
  parts.set(part, { time, damage, cleanTasks, tasks });
  const sum = { chapter, time: 0, damage: 0, cleanTasks: 0, tasks: 0 };
  for (const p of parts.values()) {
    sum.time += p.time;
    sum.damage += p.damage;
    sum.cleanTasks += p.cleanTasks;
    sum.tasks += p.tasks;
  }
  state.totals.set(chapter, sum);
  return sum;
}

/**
 * A part starts: the chapter it belongs to becomes the current one and its checkpoint is cleared. `first`: it is
 * the chapter's first part, so the chapter's earlier figures are forgotten.
 */
export function beginPart(chapter, first = false) {
  beginChapter(chapter);
  if (first) {
    state.parts.delete(chapter);
    state.totals.delete(chapter);
  }
}

export function getTotals() {
  return [...state.totals.values()].sort((a, b) => a.chapter - b.chapter);
}
