import { roundCornersW, type TrackDef } from "../../track";

/**
 * Square and tight: a masking-tape track on kitchen tiles. A very narrow
 * alley along the fridge, a hairpin around the dishwasher corner, and a
 * slalom between table and chair legs in the half-dark under the kitchen
 * table. Milk behind the table, flour in the hairpin.
 */
export const KUECHE: TrackDef = {
  id: "kueche",
  version: 4,
  name: "Küchenboden",
  description: "Eckige Kurven, eine enge Kühlschrank-Gasse und ein Slalom im Halbdunkel unter dem Küchentisch.",
  points: roundCornersW(
    [
      [-75, -50, 7, 2.5],
      [-20, -50, 8.5, 3],
      [34, -50, 8, 3],
      [75, -50, 6, 2],
      // Fridge alley: barely wider than two cars.
      [75, -22, 4.2, 0.8],
      [75, 2, 4, 0.8],
      [75, 18, 6, 2],
      // Hairpin around the dishwasher corner.
      [38, 18, 6.5, 2],
      [38, -20, 6.5, 2],
      [8, -20, 6.5, 2],
      [8, 50, 7, 2],
      // Under the kitchen table: wide, but full of legs.
      [-19, 50, 10, 1.2],
      [-54, 50, 10, 1.2],
      [-78, 50, 7, 2.5],
    ],
    11,
    7,
    2.5,
    // Two gentler bends: into the fridge alley and before the kitchen table.
    { 3: 18, 10: 18 },
  ),
  halfWidth: 7,
  runoff: 2.5,
  offroad: "tiles",
  checkpointCount: 10,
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
    // Milk right behind the table exit, flour in the hairpin.
    { surface: "slick", look: "milk", x: -78, y: 26, rx: 6, ry: 9, rot: 0.1 },
    { surface: "flour", look: "flour", x: 28, y: -20, rx: 4.5, ry: 4, rot: 0.4 },
  ],
  props: [
    // Kitchen table over the top straight: its legs stand on the road.
    { kind: "kitchenTable", x: -32, y: 50, island: true },
    // The milk came from somewhere...
    { kind: "mugTipped", x: -94, y: 27, yaw: 0.35, scale: 1.1 },
    // Fridge and cupboard form the alley.
    { kind: "fridge", x: 90, y: -17 },
    { kind: "fridge", x: 90, y: -5, yaw: 0.02 },
    { kind: "catBowl", x: 23, y: -3 },
    { kind: "spoon", x: -40, y: -60, yaw: 0, scale: 1.1 },
    { kind: "mug", x: 23, y: 8 },
  ],
  scatter: {
    seed: 45,
    outside: 80,
    runoffObstacles: 6,
    kinds: ["noodle"],
    decorKinds: ["noodle", "noodle", "noodle", "noodle", "spoon", "mug", "catBowl", "block"],
    margin: 1.5,
    scale: [0.9, 1.1],
    loose: [
      { kinds: ["spoon", "mugTipped", "catBowl"], count: 5, onRoad: true },
      // A few building blocks somebody left lying about.
      { kinds: ["block"], count: 4, onRoad: true },
    ],
  },
};
