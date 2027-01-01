import { corridorClearance, type Track } from "@mini-racer/sim";
import type { Block, Circle } from "./plots";
import { blockCircles } from "./plots";

/**
 * Where things stand in the sandpit: the wooden frame around it and the castle
 * in its middle. Pure data (no Three.js), so it can be tested. Nothing here
 * collides, and nothing reaches into the drivable corridor.
 */

/** The inside of the frame: sand here, lawn beyond. */
export const FRAME = { x0: -119, y0: -83, x1: 109, y1: 101 };
/** How wide and high its beams are. */
export const BEAM = { w: 4.4, h: 2.6 };

/** The beams: bottom, top, left, right. */
export const BEAMS: Block[] = (() => {
  const { x0, y0, x1, y1 } = FRAME;
  const half = BEAM.w / 2;
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const along = { w: x1 - x0 + BEAM.w * 2, d: BEAM.w, h: BEAM.h, yaw: 0 };
  const up = { w: y1 - y0, d: BEAM.w, h: BEAM.h, yaw: Math.PI / 2 };
  return [
    { ...along, x: cx, y: y0 - half },
    { ...along, x: cx, y: y1 + half },
    { ...up, x: x0 - half, y: cy },
    { ...up, x: x1 + half, y: cy },
  ];
})();

export interface Tower {
  x: number;
  y: number;
  r: number;
  h: number;
  flag?: number;
}

/** The castle: the keep inside its four corner towers, and a lookout on the other side of the gateway. */
export const TOWERS: Tower[] = [
  { x: 20, y: 40, r: 4.6, h: 12, flag: 0xe8452c },
  { x: 12.5, y: 46.5, r: 2.3, h: 6.6 },
  { x: 27.5, y: 46.5, r: 2.3, h: 6.6, flag: 0xf2b134 },
  { x: 14, y: 33, r: 2.3, h: 6.6, flag: 0xf2b134 },
  { x: 27, y: 34, r: 2.3, h: 6.6 },
  { x: 56, y: 54, r: 3.6, h: 9, flag: 0x2d6cdf },
];

/** Walls from tower to tower (indices), and the one that joins the castle to the gateway. */
export const WALLS: [[number, number], [number, number]][] = [
  [[12.5, 46.5], [27.5, 46.5]],
  [[14, 33], [27, 34]],
  [[12.5, 46.5], [14, 33]],
  [[27.5, 46.5], [27, 34]],
];

/** Circles around the frame and the castle: scenes, moving things and scattered toys keep out of them. */
export function builtCircles(_t: Track): Circle[] {
  return [
    ...blockCircles(BEAMS),
    ...TOWERS.map(({ x, y, r }) => ({ x, y, r: r + 1.5 })),
    { x: 20, y: 40, r: 11.5 },
  ];
}

/** How much room the castle leaves to the corridor (for tests). */
export function castleRoom(t: Track): number {
  const walls = WALLS.flatMap(([a, b]) => Array.from({ length: 9 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8]));
  return Math.min(...TOWERS.map((o) => corridorClearance(t, o.x, o.y) - o.r * 1.35), ...walls.map(([x, y]) => corridorClearance(t, x, y) - 1));
}
