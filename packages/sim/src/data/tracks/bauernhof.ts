import { roundEachCorner, type TrackDef } from "../../track";

const PIT_SPEED = 80 / 3.6;

/**
 * The big round of the farm, 1.7 km and 23 corners: flat out past the diesel
 * pump, around the henhouse and the duck pond, two hairpins at the maize, a
 * winding stretch right underneath the cow and a narrow way through the barn.
 * The maze in the maize is the shorter way, if you find the rhythm. The pit
 * lane on the right is the farm's own filling station.
 */
export const BAUERNHOF: TrackDef = {
  id: "bauernhof",
  version: 1,
  name: "Bauernhof",
  description: "Die große Hofrunde: unter der Riesenkuh durch, mitten durch die Scheune und als Abkürzung ins Maislabyrinth. Im Grand Prix mit Tankstopp.",
  points: roundEachCorner([
    // Past the diesel pump, then two fast lefts.
    [-195, -130, 7.6, 1.4, 26],
    [120, -130, 7.6, 1.4, 34],
    [178, -78, 7.2, 3, 34],
    // Right and left around the henhouse.
    [150, -8, 6.5, 2.5, 18],
    [205, 25, 6.5, 2.5, 16],
    [165, 98, 7, 3, 28],
    // Down to the duck pond and back up.
    [92, 86, 6.5, 2.5, 15],
    [86, 18, 6.5, 2.5, 15],
    [32, 14, 6.5, 2.5, 15],
    [28, 74, 6.5, 2.5, 20],
    [-8, 122, 7, 2.5, 28],
    // Two hairpins at the maize.
    [-88, 126, 6.5, 2.5, 15],
    [-38, 62, 6.5, 2.5, 14],
    [-112, 70, 6.5, 2.5, 20],
    [-150, 122, 6.5, 2.5, 16],
    // Wide and fast across the pasture.
    [-212, 86, 7.5, 3, 34],
    [-206, 8, 7, 2.5, 20],
    // Winding along underneath the cow.
    [-150, 16, 9, 1.5, 40],
    [-95, -6, 9, 1.5, 40],
    [-35, 2, 7.5, 2.5, 15],
    [-30, -60, 6.5, 2.5, 15],
    // Through the barn.
    [-150, -48, 5, 1, 20],
    [-212, -84, 6.5, 2.5, 16],
  ]),
  halfWidth: 7,
  runoff: 2.5,
  checkpointCount: 14,
  theme: {
    grass: 0x7fb04a,
    grassPatch: 0x6d9f3e,
    road: 0xa98d66,
    curbA: 0xd8322a,
    curbB: 0xf4f1ea,
    barrierA: 0xb98a55,
    barrierB: 0xa67843,
    roadStyle: "painted",
    // Grass grows in the middle instead.
    lineColor: null,
    edgeColor: 0xe9dcb8,
    barrierStyle: "fence",
    barrierColors: [0xc0935c, 0xb08149, 0xcda06a],
    lighting: "farm",
  },
  shortcuts: [
    {
      id: "maislabyrinth",
      from: [-60, 124.6],
      to: [-163, 114.5],
      points: [
        [-86, 129],
        [-95, 142],
        [-94, 153],
        [-107, 159],
        [-118, 151],
        [-119, 140],
        [-133, 130],
      ],
      // Any narrower and six trucks get stuck in the bends.
      halfWidth: 3.7,
      runoff: 0.7,
      surface: "dirt",
      cutCorners: 3,
    },
    {
      id: "boxengasse",
      from: [-189, -127],
      to: [104, -130],
      points: [
        // A wide mouth right after the last corner, so you get in at some speed.
        [-172, -138, 5.4],
        [-158, -143, 4.6],
        [-140, -145],
        [-100, -145],
        [-60, -145],
        [-20, -145],
        [20, -145],
        [48, -144.5],
        [70, -140],
      ],
      halfWidth: 3.5,
      pit: { speedLimit: PIT_SPEED },
    },
  ],
  zones: [
    // The cow has been milked.
    { surface: "slick", look: "milk", x: -128, y: 11, rx: 5, ry: 3.4, rot: -0.3 },
    // Where the tractor always turns, in front of the barn.
    { surface: "slick", look: "mud", x: -74, y: -52, rx: 7, ry: 3.6, rot: 3 },
    // The ducks' way over the road.
    { surface: "slick", look: "water", x: 66, y: 19, rx: 5, ry: 3.4, rot: 0.1 },
  ],
  props: [
    { kind: "cow", x: -122, y: 5, yaw: -0.38, island: true },
    { kind: "barn", x: -132, y: -49.6, yaw: 3.06 },
    { kind: "tractor", x: 2, y: 62, yaw: 2.3 },
    // Bales that fell off the trailer.
    { kind: "hayBale", t: 0.598, off: 3.2, yaw: 0.9, island: true },
    { kind: "hayBale", t: 0.622, off: -3, yaw: 2, island: true },
    { kind: "hayBale", t: 0.252, off: -2.4, yaw: 1.2, island: true },
  ],
  scatter: {
    seed: 33,
    outside: 420,
    band: 60,
    runoffObstacles: 0,
    kinds: ["tree", "tree", "bush", "hayBale"],
    margin: 3,
    scale: [0.9, 1.2],
    loose: { kinds: ["hen", "milkCan", "pumpkin"], count: 12, onRoad: true },
  },
};
