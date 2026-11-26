import { roundCorners, type TrackDef } from "../../track";

/** Masking-tape track on kitchen tiles: square corners, a milk puddle and a heap of flour. */
export const KUECHE: TrackDef = {
  id: "kueche",
  name: "Küchenboden",
  description: "Mit Klebeband auf die Fliesen geklebt: eckige Kurven, eine Milchpfütze und ein Mehlhaufen.",
  points: roundCorners(
    [
      [-75, -50],
      [75, -50],
      [75, 5],
      [20, 5],
      [20, 50],
      [-75, 50],
    ],
    14,
  ),
  halfWidth: 7,
  runoff: 4,
  offroad: "tiles",
  checkpointCount: 10,
  defaultLaps: 4,
  theme: {
    grass: 0xf1ece1,
    grassPatch: 0xf1ece1,
    road: 0xf1ece1,
    curbA: 0xe9d9a6,
    curbB: 0xe9d9a6,
    barrierA: 0xc8935a,
    barrierB: 0xb98250,
    groundStyle: "checker",
    ground: [0xf1ece1, 0x9aa7b4],
    roadStyle: "tape",
    edgeColor: 0xe9d9a6,
    barrierStyle: "planks",
    barrierColors: [0xc8935a, 0xbd8650, 0xd1a06a],
    lighting: "indoor",
  },
  zones: [
    { surface: "slick", look: "milk", x: 75, y: -22, rx: 6.5, ry: 10, rot: 0.15 },
    { surface: "flour", look: "flour", x: -25, y: 50, rx: 5.5, ry: 4.5, rot: 0.4 },
  ],
  props: [
    // The milk came from somewhere...
    { kind: "mugTipped", x: 91, y: -21, yaw: 0.35, scale: 1.1 },
    // Kitchen table in the infield.
    { kind: "tableLeg", x: -50, y: -24 },
    { kind: "tableLeg", x: -6, y: -24 },
    { kind: "tableLeg", x: -50, y: 24 },
    { kind: "tableLeg", x: -6, y: 24 },
    // A chair in the notch outside the L.
    { kind: "chairLeg", x: 44, y: 28 },
    { kind: "chairLeg", x: 60, y: 28 },
    { kind: "chairLeg", x: 44, y: 44 },
    { kind: "chairLeg", x: 60, y: 44 },
    { kind: "spoon", x: -94, y: 4, yaw: 1.25, scale: 1.1 },
    { kind: "spoon", x: 52, y: -16, yaw: 2.6 },
  ],
  scatter: {
    seed: 11,
    outside: 30,
    runoffObstacles: 12,
    kinds: ["noodle"],
    decorKinds: ["noodle", "noodle", "noodle", "spoon", "mug"],
    margin: 1.5,
    scale: [0.9, 1.1],
  },
};
