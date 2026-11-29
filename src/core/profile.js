// =====================================================================================================
// profile.js - who the player is: the chosen character (man or woman) and first name.
//
// Everything that names or describes the hero goes through here, so the film's narration, the speaker label on
// subtitles, the health bar, the results and the ending all follow the player's choice at once.
// Importable under Node (no DOM; localStorage is only touched inside try / catch).
//
// CONTRACT
//   getProfile() -> { gender: 'm' | 'f', firstName, surname, fullName, he, He, him, his, His, title, photoName }
//                                   the current profile (a frozen object; a new one after every setProfile)
//   setProfile({ gender, firstName })   choose. firstName is cleaned with sanitizeName; empty means the default
//                                       name for that character (STORY.heroDefaultNames)
//   sanitizeName(raw) -> string     a safe first name, or '' if nothing usable is left (see the rules below)
//   fill(template) -> string        replace the tokens below with the current profile's words
//   loadProfile() -> boolean        read the saved choice (localStorage 'coldwake.profile.v1'); true if one was found
//   saveProfile()                   store the current choice
//   resetProfile()                  forget the choice made in this session (tests)
//
// TOKENS                  man         woman
//   {first}               first name
//   {full}                first name, a space, then the surname
//   {surname}             Ward
//   {he} / {He}           he / He     she / She
//   {him}                 him         her
//   {his} / {His}         his / His   her / Her
//   {title}               Mr          Miss
//   {photo}               the name on the photograph in chapter 1: Clara, or Anna when the hero is called Clara
//
// Resolve tokens when a line is SHOWN, never when a module is imported: the profile can change between two films.
//
// NAME RULES (sanitizeName)
//   * trim, and collapse runs of spaces to one
//   * keep letters of any alphabet (and their combining marks), spaces, hyphens and apostrophes; drop the rest
//   * at most 14 characters after cleaning
//   * a name with no letter in it is not a name: ''
//
// URL parameters ?gender=m|f and ?name=... (core/debug.js) override the saved profile for tests and screenshots.
// They are never saved, and a later setProfile() replaces them.
// =====================================================================================================

import { STORY } from '../config.js';
import { DEBUG } from './debug.js';

const STORAGE_KEY = 'coldwake.profile.v1';
export const NAME_MAX = 14;

const WORDS = {
  m: { he: 'he', He: 'He', him: 'him', his: 'his', His: 'His', title: 'Mr' },
  f: { he: 'she', He: 'She', him: 'her', his: 'her', His: 'Her', title: 'Miss' },
};
const PHOTO = 'Clara';
const PHOTO_ALT = 'Anna';

const gender = (g) => (g === 'f' ? 'f' : 'm');
const defaults = () => STORY.heroDefaultNames || { m: 'Elias', f: 'Elise' };

export function sanitizeName(raw) {
  if (raw === null || raw === undefined) return '';
  let s = String(raw).normalize('NFC');
  s = s.replace(/[^\p{L}\p{M} '’-]/gu, ''); // letters, marks, space, apostrophes, hyphen
  s = s.replace(/’/g, "'");
  s = s.replace(/\s+/g, ' ').trim();
  s = Array.from(s).slice(0, NAME_MAX).join(''); // by code point, so no character is cut in half
  s = s.replace(/^[ '-]+|[ '-]+$/g, '');
  return /\p{L}/u.test(s) ? s : '';
}

function build(g, first) {
  g = gender(g);
  const firstName = sanitizeName(first) || defaults()[g];
  const surname = STORY.heroSurname || 'Ward';
  return Object.freeze({
    gender: g,
    firstName,
    surname,
    fullName: `${firstName} ${surname}`,
    ...WORDS[g],
    photoName: firstName.toLowerCase() === PHOTO.toLowerCase() ? PHOTO_ALT : PHOTO,
  });
}

let current = null; // the profile in use
let chosen = null; // { gender, firstName } as chosen or loaded, without the URL overrides (this is what is saved)

/** The browser's storage, or null (Node, private modes that refuse it). Callers still wrap every use in try / catch. */
function storage() {
  return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
}

function readSaved() {
  try {
    const store = storage();
    if (!store) return null;
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    return { gender: gender(data.gender), firstName: sanitizeName(data.firstName) };
  } catch {
    return null;
  }
}

function withOverrides(base) {
  const g = DEBUG.gender === 'm' || DEBUG.gender === 'f' ? DEBUG.gender : base.gender;
  const name = typeof DEBUG.name === 'string' && sanitizeName(DEBUG.name) ? DEBUG.name : g === base.gender ? base.firstName : '';
  return build(g, name);
}

export function getProfile() {
  if (!current) {
    chosen = readSaved() || { gender: 'm', firstName: '' };
    current = withOverrides(chosen);
  }
  return current;
}

export function setProfile({ gender: g, firstName } = {}) {
  chosen = { gender: gender(g), firstName: sanitizeName(firstName) };
  current = build(chosen.gender, chosen.firstName);
  return current;
}

export function loadProfile() {
  const saved = readSaved();
  if (!saved) return false;
  chosen = saved;
  current = withOverrides(saved);
  return true;
}

export function saveProfile() {
  getProfile();
  try {
    const store = storage();
    if (!store) return false;
    store.setItem(STORAGE_KEY, JSON.stringify({ gender: chosen.gender, firstName: chosen.firstName }));
    return true;
  } catch {
    return false;
  }
}

export function resetProfile() {
  current = null;
  chosen = null;
}

const TOKEN = /\{(first|full|surname|he|He|him|his|His|title|photo)\}/g;

export function fill(template) {
  if (template === null || template === undefined) return '';
  const p = getProfile();
  return String(template).replace(TOKEN, (_, key) => {
    if (key === 'first') return p.firstName;
    if (key === 'full') return p.fullName;
    if (key === 'photo') return p.photoName;
    return p[key];
  });
}
