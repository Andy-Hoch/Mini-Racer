import { expect, it } from "vitest";
import { buildTrack, TRACKS } from "@mini-racer/sim";
import { buildGroundField, sampleField } from "../src/render/groundField";

it("a blind alley has a barrier, but no road that would give it away", () => {
  const t = buildTrack(TRACKS.find((d) => d.deadEnds)!);
  const field = buildGroundField(t, 2);
  const [end] = t.deadEnds;
  for (let k = 6; k < end.count; k += 3) {
    const at = sampleField(field, end.xs[k], end.ys[k]);
    expect(at.wall, `sample ${k}`).toBeLessThan(0);
    expect(Math.min(at.road, at.side), `sample ${k}`).toBeGreaterThan(0.5);
  }
});
