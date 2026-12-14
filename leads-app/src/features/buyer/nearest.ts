import type { FoundPlace } from "./types";

const START_KM = 1.5;
const FAR_KM = 5;
const MAX_STEPS = 3;
const ENOUGH = 8;

type Found = { places: FoundPlace[]; full: boolean };

/**
 * The places around a point. The map service returns a limited number in no useful order, so one
 * wide search can miss the closest ones: the box shrinks while an answer is cut off and widens
 * once when there is too little close by.
 */
export async function nearestPlaces(find: (km: number) => Promise<Found>): Promise<FoundPlace[]> {
  const found = new Map<string, FoundPlace>();
  let km = START_KM;
  let cut = false;
  for (let step = 0; step < MAX_STEPS; step++) {
    const { places, full } = await find(km);
    for (const p of places) found.set(p.id, p);
    if (full) {
      cut = true;
      km /= 2;
    } else if (!cut && found.size < ENOUGH && km < FAR_KM) km = FAR_KM;
    else break;
  }
  return [...found.values()];
}
