import type { TrackDef } from "../../track";

/**
 * Toy chaos: a play-mat road between building blocks. Wide start straight,
 * a narrow block alley, a block tower standing in the middle of the road,
 * a loop around the doll's house (or straight through it, if you dare)
 * and a hairpin around the giant teddy.
 */
export const KINDERZIMMER: TrackDef = {
  id: "kinderzimmer",
  version: 4,
  name: "Kinderzimmer",
  description: "Enge Bauklotz-Gasse, ein Turm mitten auf der Straße und eine Abkürzung quer durchs Puppenhaus.",
  points: [
    [-10, -55, 9],
    [30, -55, 9],
    [60, -46, 8],
    // Block alley: narrow, blocks right next to the road.
    [76, -22, 4.8, 1],
    [78, 4, 4.5, 1],
    [74, 24, 6, 3],
    // Wide bend with the block tower in the middle.
    [56, 42, 11, 3],
    [34, 48, 8, 4],
    // Loop around the doll's house.
    [22, 66, 7, 4],
    [2, 75, 7, 5],
    [-18, 67, 7, 4],
    [-28, 50, 7, 4],
    // Down the left side, then an S: east into the room, hairpin around the teddy, back west.
    [-52, 46, 7, 4],
    [-74, 36, 7, 3],
    [-80, 18, 6.5, 2],
    [-66, 7, 6.5, 2],
    [-46, 7, 6.5, 1],
    [-31, 1, 6, 0.6],
    [-31, -14, 6, 0.6],
    [-46, -20, 6.5, 1],
    [-62, -21, 6.5, 2],
    [-80, -30, 6.5, 2],
    [-80, -48, 7, 3],
    [-60, -56, 8, 4],
  ],
  halfWidth: 7,
  runoff: 5,
  offroad: "carpet",
  checkpointCount: 10,
  theme: {
    grass: 0x7fbf5a,
    grassPatch: 0x6fae4c,
    road: 0x5d6470,
    curbA: 0xe8452c,
    curbB: 0xf4f1ea,
    barrierA: 0xe8452c,
    barrierB: 0xf2b134,
    groundStyle: "carpet",
    ground: [0xd9c6a2, 0xc9b38c],
    runoff: 0x86c45f,
    roadStyle: "painted",
    lineColor: 0xffd23f,
    edgeColor: 0xf4f1ea,
    barrierStyle: "blocks",
    barrierColors: [0xe8452c, 0xf2b134, 0x2d6cdf, 0x3f9b4b, 0xf28c28],
    lighting: "indoor",
  },
  shortcuts: [
    {
      id: "puppenhaus",
      from: [34, 48],
      to: [-28, 50],
      points: [
        [18, 50],
        [3, 50],
        [-12, 50],
      ],
      halfWidth: 2.7,
      cutCorners: 3,
    },
  ],
  props: [
    // The doll's house sits over the shortcut.
    { kind: "dollhouse", x: 3, y: 50, yaw: 0 },
    // Block tower in the middle of the wide bend.
    { kind: "block", t: 0.288, off: -0.8, island: true },
    { kind: "block", t: 0.292, off: 2.2, yaw: 0.3, island: true },
    { kind: "block", t: 0.298, off: 0.2, yaw: -0.4, island: true },
    // Marbles rolled onto the start straight.
    { kind: "marble", x: 28, y: -52, island: true },
    { kind: "marble", x: 31, y: -58.5, island: true },
    { kind: "marble", x: 45, y: -54, island: true },
    // Teddy watches the hairpin, legs stretched into the runoff.
    { kind: "teddy", x: -57, y: -7, yaw: 3.14, scale: 0.85 },
    { kind: "toyCar", x: 64, y: -6, yaw: 1.6 },
    { kind: "toybox", x: 40, y: -10, yaw: -0.25 },
    { kind: "lego", x: -30, y: 26, yaw: 0.8, scale: 1.2 },
  ],
  scatter: {
    seed: 7,
    outside: 90,
    runoffObstacles: 14,
    kinds: ["lego", "lego", "marble", "marble", "block", "toyCar"],
    decorKinds: ["block", "block", "lego", "lego", "toybox", "marble", "books", "toyCar"],
    margin: 1.5,
    scale: [0.9, 1.15],
    loose: { kinds: ["block", "lego", "lego"], count: 4 },
  },
};
