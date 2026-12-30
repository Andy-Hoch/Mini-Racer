import { expect, it } from "vitest";
import { BREAK_MS, Cup, RESUME_MS, TV_BREAK_MS } from "../src/cup";

const TRACKS = ["a", "b", "c"];
const [ANNA, BEN, CLARA] = [1, 2, 3];
const finish = (...ids: (number | null)[]) => ids.flatMap((id, i) => (id === null ? [] : [{ id, place: i + 1 }]));

/** Drives one race that ends at `now`. */
function race(cup: Cup, now: number, ...ids: number[]): void {
  cup.start();
  cup.score(finish(...ids), now);
}

it("three races: points, tracks in order, the final counts double", () => {
  const cup = new Cup("x", TRACKS);
  expect([cup.open, cup.trackId, cup.state([ANNA, BEN], 0).table]).toEqual([true, "a", []]);
  race(cup, 1000, ANNA, BEN);
  expect(cup.state([ANNA, BEN], 1000)).toEqual({
    tracks: TRACKS, race: 1, phase: "break", startsIn: BREAK_MS, complete: false,
    table: [{ id: ANNA, points: 10, gained: 10, places: [1] }, { id: BEN, points: 7, gained: 7, places: [2] }],
  });
  race(cup, 2000, BEN, ANNA);
  expect([cup.trackId, cup.final]).toEqual(["c", true]);
  race(cup, 3000, BEN, ANNA);
  const end = cup.state([ANNA, BEN], 3000);
  expect(end).toMatchObject({ phase: "over", startsIn: null, complete: true });
  expect(end.table.map((r) => [r.id, r.points, r.gained])).toEqual([[BEN, 37, 20], [ANNA, 31, 14]]);
});

it("the break: 30 seconds, shorter when all are ready, with a TV not under 20", () => {
  const cup = new Cup("x", TRACKS);
  race(cup, 0, ANNA, BEN);
  cup.drivers([true, false], false, 10);
  expect([cup.due(BREAK_MS - 1), cup.due(BREAK_MS)]).toEqual([false, true]);
  cup.drivers([true, true], true, 10);
  expect([cup.due(TV_BREAK_MS - 1), cup.due(TV_BREAK_MS)]).toEqual([false, true]);
  // All ready only late in the break: at once.
  race(cup, 100_000, ANNA, BEN);
  cup.drivers([true, true], true, 100_000 + TV_BREAK_MS + 5);
  expect(cup.due(100_000 + TV_BREAK_MS + 5)).toBe(true);
  cup.start();
  expect(cup.due(1e9)).toBe(false);
});

it("without a TV it goes on as soon as all are ready", () => {
  const cup = new Cup("x", TRACKS);
  race(cup, 0, ANNA, BEN);
  cup.drivers([true, true], false, 10);
  expect(cup.due(10)).toBe(true);
});

it("stopped by the host or for lack of drivers", () => {
  const cup = new Cup("x", TRACKS);
  race(cup, 0, ANNA, BEN);
  cup.pause();
  // Coming and going does not start the clock again.
  cup.drivers([true], false, 0);
  cup.drivers([true, true], false, 0);
  expect(cup.due(1e9)).toBe(false);
  cup.resume(50_000);
  expect(cup.state([ANNA, BEN], 50_000).startsIn).toBe(RESUME_MS);
  cup.drivers([true], false, 51_000);
  expect(cup.due(1e9)).toBe(false);
  cup.drivers([true, false], false, 60_000);
  cup.drivers([true, false, false], false, 65_000);
  expect(cup.state([ANNA, BEN], 65_000).startsIn).toBe(RESUME_MS - 5000);
  cup.end();
  expect(cup.state([ANNA, BEN], 65_000)).toMatchObject({ phase: "over", complete: false });
});

it("late comers start at 0, whoever left comes back to their points, a race broken off is driven again", () => {
  const cup = new Cup("x", TRACKS);
  race(cup, 0, ANNA, BEN);
  cup.start();
  cup.repeat(100);
  expect([cup.race, cup.trackId, cup.phase]).toEqual([1, "b", "break"]);
  race(cup, 200, CLARA, BEN);
  expect(cup.state([BEN, CLARA], 200).table).toEqual([
    { id: BEN, points: 14, gained: 7, places: [2, 2] },
    { id: CLARA, points: 10, gained: 10, places: [null, 1] },
  ]);
  // Ben has more points, Anna and Clara are even: Clara won the later race.
  expect(cup.state([ANNA, BEN, CLARA], 200).table.map((r) => r.id)).toEqual([BEN, CLARA, ANNA]);
  // Somebody who has only been watching so far comes last.
  expect(cup.ranking([99, ANNA])).toEqual([ANNA, 99]);
});

it("nobody in the finish: no points, and it goes on", () => {
  const cup = new Cup("x", TRACKS);
  cup.start();
  cup.score([{ id: ANNA, place: null }, { id: BEN, place: null }], 0);
  expect(cup.state([ANNA, BEN], 0)).toMatchObject({ race: 1, phase: "break", table: [{ points: 0, places: [null] }, { points: 0 }] });
});
