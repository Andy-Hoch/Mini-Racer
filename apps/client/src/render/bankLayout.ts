import { closestSample, corridorClearance, type Track } from "@mini-racer/sim";
import type { Circle } from "./plots";

/** Where the banked corners (TrackDef.banks) go uphill behind the barrier. Pure data, so others can keep clear of it. */

/** How far the bank reaches at most. */
const REACH = 5.5;
/** The bank starts this far behind the barrier line. */
export const BEHIND = 1;
/** Free ground left between the bank and the next road. */
const GAP = 1;

/** Main-road samples of each banked corner, in driving direction, and which side is the outside (1 = left). */
function bankSamples(t: Track): { list: number[]; outside: 1 | -1 }[] {
  return (t.def.banks ?? []).map(({ from, to }) => {
    const a = closestSample(t, ...from);
    const n = (closestSample(t, ...to) - a + t.count) % t.count;
    const list = Array.from({ length: n + 1 }, (_, k) => (a + k) % t.count);
    let turn = 0;
    for (let k = 1; k < list.length; k++) turn += t.tx[list[k - 1]] * t.ty[list[k]] - t.ty[list[k - 1]] * t.tx[list[k]];
    return { list, outside: turn > 0 ? -1 : 1 };
  });
}

/** How far the bank reaches behind the barrier at a sample without touching another road. */
function bankReach(t: Track, i: number, outside: number): number {
  let reach = 0;
  for (let w = 0.5; w <= REACH; w += 0.5) {
    const off = (t.hw[i] + t.ro[i] + BEHIND + w) * outside;
    if (corridorClearance(t, t.xs[i] + t.nx[i] * off, t.ys[i] + t.ny[i] * off) < Math.min(GAP, BEHIND + w - 0.6)) break;
    reach = w;
  }
  return reach;
}

export interface Bank {
  /** Main-road samples in driving direction. */
  list: number[];
  outside: 1 | -1;
  /** Per sample: metres the bank reaches from its start behind the barrier. */
  reach: number[];
}

export function bankProfile(t: Track): Bank[] {
  return bankSamples(t).map(({ list, outside }) => {
    const reach = list.map((i) => bankReach(t, i, outside));
    // No jumps: a bank never reaches further than its neighbours allow.
    for (let k = 1; k < reach.length; k++) reach[k] = Math.min(reach[k], reach[k - 1] + 0.5);
    for (let k = reach.length - 2; k >= 0; k--) reach[k] = Math.min(reach[k], reach[k + 1] + 0.5);
    return { list, outside, reach };
  });
}

/** Circles covering the banks: nothing is built or grows on them. */
export function bankCircles(t: Track): Circle[] {
  return bankProfile(t).flatMap(({ list, outside, reach }) =>
    list.flatMap((i, k) => {
      if (reach[k] < 1) return [];
      const off = (t.hw[i] + t.ro[i] + BEHIND + reach[k] / 2) * outside;
      return [{ x: t.xs[i] + t.nx[i] * off, y: t.ys[i] + t.ny[i] * off, r: reach[k] / 2 }];
    }),
  );
}
