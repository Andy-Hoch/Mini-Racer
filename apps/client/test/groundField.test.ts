import { expect, it } from "vitest";
import { buildTrack, mulberry32, TRACKS } from "@mini-racer/sim";
import { barrierLayout } from "../src/render/barrierLayout";
import { buildGroundField, sampleField } from "../src/render/groundField";

it("nothing gives a blind alley away: the ground in it is that of the woods, and its walls are not drawn", () => {
  const t = buildTrack(TRACKS.find((d) => d.deadEnds)!);
  const hidden = t.wallRuns.filter((r) => r.hidden);
  expect(hidden).toHaveLength(1);
  expect(barrierLayout(hidden, "armco", 5, mulberry32(1))).toEqual([]);
  const field = buildGroundField(t, 2);
  const [end] = t.deadEnds;
  for (let k = 6; k < end.count; k += 3) {
    const at = sampleField(field, end.xs[k], end.ys[k]);
    expect(at.wall, `sample ${k}`).toBeGreaterThan(0);
    expect(Math.min(at.road, at.side), `sample ${k}`).toBeGreaterThan(0.5);
  }
});
