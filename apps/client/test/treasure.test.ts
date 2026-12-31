import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildTrack, createOnlineWorld, deadEndAt, NO_TUNING, TRACKS } from "@mini-racer/sim";
import { TreasureView } from "../src/render/treasure";

const track = buildTrack(TRACKS.find((d) => d.deadEnds)!);
const [end] = track.deadEnds;

function setup() {
  const scene = new THREE.Scene();
  const view = new TreasureView(scene, track);
  const me = createOnlineWorld(track, [{ name: "A", carId: "flitzer", color: 0, tuning: NO_TUNING, treasure: true }], 1, true).racers[0];
  let now = 100;
  /** A second at one spot: long enough to come into view or to go. */
  const seenAt = (x: number, y: number) => {
    Object.assign(me.state, { x, y });
    for (let n = 0; n < 60; n++) view.update((now += 1 / 60), me);
    return scene.children[0].visible;
  };
  return { me, seenAt };
}

describe("the coin in the blind alley", () => {
  it("cannot be seen from anywhere on the track, right across the road and up to the barriers", () => {
    const { seenAt } = setup();
    for (const p of [track, ...track.shortcuts])
      for (let k = 0; k < p.count; k += 2)
        for (const side of [-1, -0.5, 0, 0.5, 1]) {
          const off = side * (p.hw[k] + p.ro[k]);
          const [x, y] = [p.xs[k] + p.nx[k] * off, p.ys[k] + p.ny[k] * off];
          expect(seenAt(x, y), `${x.toFixed(1)}/${y.toFixed(1)}`).toBe(false);
        }
  });

  it("shows once you have turned in, goes when you leave, and for good when it is found", () => {
    const { me, seenAt } = setup();
    const inside = [...Array(end.count).keys()].filter((k) => deadEndAt(track, end.xs[k], end.ys[k]));
    // The first metres still belong to the road.
    expect(inside[0] * 2).toBeGreaterThan(5);
    for (const k of inside) expect(seenAt(end.xs[k], end.ys[k]), `sample ${k}`).toBe(true);
    expect(seenAt(end.xs[0], end.ys[0])).toBe(false);
    const last = end.count - 1;
    expect(seenAt(end.xs[last], end.ys[last])).toBe(true);
    me.treasure = false;
    expect(seenAt(end.xs[last], end.ys[last])).toBe(false);
  });
});
