import { roundEachCorner, type TrackDef } from "../../track";

/**
 * Fifteen corners in a sandpit, and no two alike: a wide left around the giant
 * bucket, a hairpin around the moulds, a sharp kink in front of the
 * sandcastle, an S down into the hollow and up again between two shovels.
 * Whoever dares takes the gateway straight through the castle. Somebody has
 * left the watering can running, so there is mud about.
 */
export const SANDKASTEN: TrackDef = {
  id: "sandkasten",
  version: 1,
  name: "Sandkasten",
  description: "Kurven in jede Richtung zwischen Rieseneimer und Schaufeln, Matsch von der Gießkanne und eine Abkürzung mitten durch die Sandburg.",
  points: roundEachCorner([
    [-68, -58, 7.5, 2.5, 16],
    // Wide, around the giant bucket.
    [74, -58, 7.5, 2.5, 30],
    [75, -8, 6.5, 2, 13],
    // Hairpin around the moulds.
    [26, -26, 6, 2, 12],
    [37, 28, 6.5, 2, 22],
    [81, 43, 6.5, 2, 14],
    // Wide enough for the tower that crumbled onto the road.
    [59, 77, 9, 1.5, 18],
    // Down into the hollow and up again.
    [5, 70, 6.5, 2, 13],
    [-8, 14, 6, 2, 13],
    // Squeezed between two shovels.
    [-43, 26, 4.6, 1, 14],
    [-48, 67, 6, 2, 13],
    [-91, 65, 7, 2, 20],
    [-96, 10, 7, 2, 20],
    [-63, -13, 6, 2, 13],
    [-99, -44, 6, 2, 13],
  ]),
  halfWidth: 6.5,
  runoff: 2,
  offroad: "sand",
  checkpointCount: 10,
  theme: {
    grass: 0xe9cf96,
    grassPatch: 0xdcbd7d,
    road: 0xc79f62,
    curbA: 0xe8452c,
    curbB: 0xf4f1ea,
    barrierA: 0xe3c487,
    barrierB: 0xd8b573,
    runoff: 0xe9cf96,
    roadStyle: "painted",
    lineColor: 0xf6e7c1,
    edgeColor: 0xf6e7c1,
    barrierStyle: "sandWall",
    barrierColors: [0xdfbe7e, 0xd6b370, 0xe6c88c],
    lighting: "sandpit",
  },
  shortcuts: [
    {
      id: "burgtor",
      from: [32, 0],
      to: [18, 73],
      points: [
        [37, 20],
        [43, 34],
        [40, 49],
        [34, 62],
      ],
      halfWidth: 2.8,
      surface: "dirt",
      cutCorners: 3,
    },
  ],
  zones: [
    // What ran out of the watering can.
    { surface: "slick", look: "mud", x: 63, y: -49, rx: 6.5, ry: 4, rot: 0.5 },
    { surface: "slick", look: "mud", x: -4, y: 24, rx: 5.5, ry: 4, rot: 1.3 },
    // The crumbled tower.
    { surface: "flour", look: "sand", x: 56, y: 75.5, rx: 5.2, ry: 3.8, rot: -0.4 },
  ],
  props: [
    { kind: "sandGate", x: 40.2, y: 48.4, yaw: 1.89 },
    { kind: "sandTower", x: 56, y: 75.5, island: true },
    // The giant bucket inside the first corner, the watering can that made the mud.
    { kind: "bucket", x: 51, y: -38, scale: 2.7 },
    { kind: "wateringCan", x: 99, y: -62, yaw: 2.6, scale: 1.3 },
    { kind: "wateringCan", x: -18, y: 7, yaw: 0.6, scale: 0.7 },
    // Inside the hairpin.
    { kind: "sandMould", x: 46, y: -3, scale: 1.5 },
    // The two shovels beside the narrow bit.
    { kind: "shovel", x: -53, y: 23, yaw: 2.2, scale: 1.25 },
    { kind: "shovel", x: -31, y: 40, yaw: 1.9, scale: 1.25 },
  ],
  scatter: {
    seed: 21,
    outside: 60,
    runoffObstacles: 0,
    kinds: ["sandMould"],
    decorKinds: ["sandMould", "sandMould", "bucket", "rock", "marble"],
    margin: 1.8,
    scale: [0.85, 1.05],
    loose: { kinds: ["sandMould", "bucket", "sandMould"], count: 6, onRoad: true },
  },
};
