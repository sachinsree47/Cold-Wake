// The words of the opening film, built from the story facts in config.js so names and numbers never drift.
// Lines that name the hero are TEMPLATES with tokens ({full}, {first} ...; see core/profile.js). The film resolves
// them at the moment a line is shown (IntroCinematic.say / card), never here: the player chooses a character and a
// name after this module has been imported.

import { STORY } from '../config.js';

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']; // prettier-ignore
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 4 -> 'four', 1200 -> 'twelve hundred', 2300 -> 'twenty-three hundred' (the way a narrator says them). */
export function numberWords(n) {
  if (n < 20) return SMALL[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${SMALL[n % 10]}` : '');
  if (n % 100 === 0 && n < 10000) return `${numberWords(n / 100)} hundred`;
  return n.toLocaleString('en-US');
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** '11:52 PM' minus 12 minutes -> '11:40 PM'. */
export function clockBefore(time, minutes) {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if (!m) return time;
  let total = ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]) - minutes;
  total = ((total % 1440) + 1440) % 1440;
  const h24 = Math.floor(total / 60);
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(total % 60).padStart(2, '0')} ${h24 >= 12 ? 'PM' : 'AM'}`;
}

export const LINES = {
  card: { kicker: STORY.era, title: STORY.sea, subtitle: clockBefore(STORY.timeOfImpact, 12) },
  voyage1: `The ${STORY.shipName}. ${cap(numberWords(STORY.daysAtSea))} days out of ${STORY.departure}, bound for ${STORY.destination}.`,
  voyage2: `${cap(numberWords(STORY.passengers))} souls, crossing a sea as calm as glass.`,
  cabin: `Below decks, in cabin ${STORY.cabinNumber}, {full} was fast asleep.`,
  lookout: 'Iceberg! Dead ahead!',
  turn: 'She began to turn. Far too slowly.',
  after: 'Below the waterline, the sea was already pouring in.',
  last: `And in cabin ${STORY.cabinNumber}, {first} slept on.`,
};
