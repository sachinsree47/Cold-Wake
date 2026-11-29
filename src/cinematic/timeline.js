// The opening film's clock: when each shot starts and when the key moments happen (seconds of film time).
// About 58 seconds: the voyage, the iceberg, a clear and violent collision, the ship stopped and going down by
// the bow. She is still afloat when the film cuts to the cabin; chapters 1 to 3 take place aboard her.

export const T = {
  voyage: 3.5, // the Meridian at speed under the moon (the picture fades in over the title card)
  deck: 9.5, // the starboard promenade
  porthole: 15.5, // push in on the lit porthole of C-47
  cabin: 18.5, // inside: the hero asleep
  nest: 22.5, // the crow's nest, the fog bank
  sighting: 26.5, // the lookout sees the berg
  turnOrder: 29.7, // the helm goes over
  turn: 30.6, // wide: turning too slowly
  impactWide: 35.1, // wide, ahead of the bow: ship and ice in one frame as they meet
  impact: 35.7, // ice meets steel
  strike: 37.7, // low on the water at the contact line, two seconds into the scrape
  deckIce: 40.3, // over the forecastle rail, down at the ice grinding along her side; blocks crash onto the deck
  jolt: 42.5, // the promenade: passengers thrown off balance
  after: 45.0, // aftermath, wide: stopped, listing, down by the bow; a distress rocket
  flood: 52.0, // back in C-47, flooding
  floodFace: 55.0, // the last picture: the water across the floor and the hero asleep beyond it
  fadeOut: 57.4,
  end: 58.6,
};
