/**
 * A grand prix: several online races in a row, points for each of them. Pure
 * functions; the server keeps the scores.
 */

export const CUP_MIN_RACES = 3;
export const CUP_MAX_RACES = 5;

/** Points by place, first to sixth. */
export const CUP_POINTS = [10, 7, 5, 3, 2, 1];
/** The last race counts more, so the cup is seldom decided before it. */
export const FINAL_FACTOR = 2;

/** Points for one race. `place` null: not there or not in the finish. */
export function cupPoints(place: number | null, final: boolean): number {
  return place === null ? 0 : (CUP_POINTS[place - 1] ?? 0) * (final ? FINAL_FACTOR : 1);
}

export interface CupScore {
  points: number;
  /** Place in every race so far; null: not there or not in the finish. */
  places: (number | null)[];
}

/** Sorts the better score first: by points, then by the better single places (wins, then second places ...), then by the last race. */
export function compareScores(a: CupScore, b: CupScore): number {
  if (a.points !== b.points) return b.points - a.points;
  const count = (s: CupScore, place: number) => s.places.filter((p) => p === place).length;
  for (let place = 1; place <= CUP_POINTS.length; place++) {
    const d = count(b, place) - count(a, place);
    if (d) return d;
  }
  // Same single places: 99 stands for no place at all.
  return (a.places.at(-1) ?? 99) - (b.places.at(-1) ?? 99);
}

/** Draws `count` tracks. None comes twice before every one of them was there, and never twice in a row if that can be helped. */
export function drawTracks(open: readonly string[], count: number, rng: () => number = Math.random): string[] {
  const out: string[] = [];
  let bag: string[] = [];
  while (out.length < count && open.length) {
    if (!bag.length) bag = [...open];
    const pick = bag.length > 1 ? bag.filter((id) => id !== out.at(-1)) : bag;
    const id = pick[Math.min(pick.length - 1, Math.floor(rng() * pick.length))];
    bag.splice(bag.indexOf(id), 1);
    out.push(id);
  }
  return out;
}
