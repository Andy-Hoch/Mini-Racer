import type { TrackDef } from "../../track";

/**
 * Wide and fast: the big lap in the park. A very wide sweep with an old oak
 * standing in the road, the long hairpin (or the bumpy forest path straight
 * across it) and a narrow wooden bridge over the stream.
 */
export const WALDPARK: TrackDef = {
  id: "waldpark",
  version: 4,
  name: "Waldpark",
  description: "Die große Runde: breite Kurven, eine Eiche mitten im Weg, ein Waldweg als Abkürzung und eine schmale Holzbrücke.",
  points: [
    [-30, -93, 9, 7],
    [40, -93, 9, 7],
    [100, -82, 9, 6],
    // Very wide sweep with the oak.
    [145, -45, 10.5, 5],
    [152, 12, 10.5, 5],
    [122, 62, 8, 6],
    // The long hairpin.
    [72, 72, 7, 6],
    [42, 42, 7, 6],
    [2, 32, 7.5, 6],
    [-30, 60, 8, 7],
    [-62, 100, 8, 7],
    [-112, 106, 8, 7],
    [-150, 74, 7.5, 5],
    // Narrow wooden bridge over the stream.
    [-154, 50, 4.5, 0.6],
    [-154, 26, 4.5, 0.6],
    [-154, 2, 7.5, 6],
    [-138, -48, 8, 7],
    [-95, -88, 9, 7],
  ],
  halfWidth: 8,
  runoff: 7,
  checkpointCount: 12,
  theme: {
    grass: 0x6fb04a,
    grassPatch: 0x5e9c3e,
    road: 0x55585e,
    curbA: 0xe0412f,
    curbB: 0xf4f1ea,
    barrierA: 0x9a9d96,
    barrierB: 0x7d8079,
    // Field stones with gaps between them; the invisible barrier still holds.
    barrierStyle: "stones",
    barrierColors: [0x9a9d96, 0x84877f, 0xb3b1a8, 0x6f726b, 0xa39a8a],
  },
  shortcuts: [
    {
      id: "waldweg",
      from: [72, 72],
      // Winds through the trees and joins the road at a flat angle. The detour keeps it only a little faster than the road.
      to: [-85, 107],
      points: [
        [44, 72],
        [25, 78],
        [11, 94],
        [-7, 99],
        [-23, 94.5],
        [-39, 95],
        [-59, 102],
      ],
      halfWidth: 2.8,
      runoff: 0.6,
      surface: "dirt",
      cutCorners: 3,
    },
  ],
  props: [
    { kind: "oak", t: 0.215, off: 0, island: true },
    { kind: "bridge", x: -154, y: 38, yaw: -Math.PI / 2 },
    { kind: "stream", x: -154, y: 38, scale: 0.7 },
    { kind: "tires", x: 172, y: -20 },
    { kind: "rock", x: 22, y: 50, scale: 1.2 },
    // Trees along the forest path.
    { kind: "pine", x: 28, y: 62 },
    { kind: "tree", x: 4, y: 62 },
    { kind: "pine", x: 58, y: 82 },
  ],
  scatter: {
    seed: 48,
    outside: 420,
    runoffObstacles: 26,
    kinds: ["tree", "tree", "pine", "pine", "bush", "rock"],
    margin: 2.5,
    loose: { kinds: ["tires"], count: 8 },
  },
};
