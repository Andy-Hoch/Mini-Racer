import type { TrackDef } from "../../track";

/**
 * The slippery one. A wide soapy bend with a duck family in the middle, a
 * long stretch under the bathtub (with a puddle you can't see), a narrow
 * gap between tub and wall, a hairpin around the toilet and a long, wide,
 * slippery diagonal back across the tiles.
 */
export const BAD: TrackDef = {
  id: "bad",
  version: 3,
  name: "Badezimmer",
  description: "Rutschpartie: Enten in der Seifenpfütze, unter der Badewanne durch und eine Haarnadel ums Klo.",
  points: [
    [-5, -58, 7, 3],
    [45, -58, 7.5, 3],
    // Wide soapy bend with the duck family.
    [82, -42, 10, 2],
    [96, -10, 8, 3],
    [86, 24, 7, 3],
    // Under the bathtub: the feet stand at the road edge.
    [58, 42, 7.5, 1.5],
    [35, 42, 7.5, 1.5],
    [12, 42, 7.5, 1.5],
    // Squeezed between tub and wall.
    [-8, 42, 4.5, 0.8],
    [-30, 40, 4.6, 0.8],
    [-58, 36, 6.5, 2],
    // Hairpin around the toilet.
    [-82, 27, 6.5, 1],
    [-104, 22, 6, 0.8],
    [-113, 10, 6, 0.8],
    [-104, -2, 6, 0.8],
    [-82, -6, 6.5, 1],
    // Long, wide, slippery diagonal back to the start.
    [-58, -20, 9, 3],
    [-32, -40, 9, 3],
  ],
  halfWidth: 7,
  runoff: 3,
  offroad: "mat",
  checkpointCount: 10,
  defaultLaps: 4,
  theme: {
    grass: 0xf3b6c9,
    grassPatch: 0xf3b6c9,
    road: 0xf2f6f7,
    curbA: 0x2fb3c0,
    curbB: 0x2fb3c0,
    barrierA: 0xffffff,
    barrierB: 0xe6f3f5,
    groundStyle: "smallTiles",
    ground: [0xf2f6f7, 0x7fd0d6],
    runoff: 0xf3b6c9,
    roadStyle: "tape",
    edgeColor: 0x2fb3c0,
    barrierStyle: "tileEdge",
    barrierColors: [0xffffff, 0xeaf5f6],
    lighting: "indoor",
  },
  zones: [
    // Soap around the ducks.
    { surface: "slick", look: "soap", x: 84, y: -38, rx: 10, ry: 9, rot: 0.6 },
    // Hidden under the tub.
    { surface: "slick", look: "water", x: 30, y: 42, rx: 6, ry: 5 },
    // Soap streaks on the diagonal.
    { surface: "slick", look: "soap", x: -52, y: -25, rx: 7, ry: 4.5, rot: -0.65 },
    { surface: "slick", look: "water", x: -24, y: -46, rx: 6, ry: 4, rot: -0.5 },
  ],
  props: [
    { kind: "bathtub", x: 35, y: 42, island: true },
    // Duck family in the soap: mum in the middle, the little ones behind her.
    { kind: "duck", t: 0.188, off: 0.5, scale: 2.2, island: true },
    { kind: "duck", t: 0.176, off: 0.5, scale: 0.9, island: true },
    { kind: "duck", t: 0.169, off: 0.5, scale: 0.9, island: true },
    { kind: "toilet", x: -97, y: 10, yaw: 0 },
    { kind: "toiletBrush", x: -88, y: 14 },
    { kind: "soap", x: 108, y: -6, yaw: 1.3, scale: 1.2 },
    { kind: "shampoo", x: -128, y: 14 },
    { kind: "shampoo", x: -129, y: 6, scale: 0.85 },
  ],
  scatter: {
    seed: 5,
    outside: 30,
    runoffObstacles: 6,
    kinds: ["soap", "shampoo", "duck"],
    decorKinds: ["duck", "duck", "shampoo", "soap"],
    margin: 1.5,
    scale: [0.75, 0.9],
    loose: { kinds: ["duck", "soap", "shampoo"], count: 4, onRoad: true },
  },
};
