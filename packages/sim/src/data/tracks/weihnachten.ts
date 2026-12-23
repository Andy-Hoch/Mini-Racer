import { dcos, dsin } from "../../dmath";
import type { PropDef, TrackDef } from "../../track";

/** A ring of wooden toy-train track around a point. */
function trainRing(cx: number, cy: number, r: number, pieces: number): PropDef[] {
  const out: PropDef[] = [];
  for (let i = 0; i < pieces; i++) {
    const a = (i / pieces) * Math.PI * 2;
    out.push({ kind: "trainTrack", x: cx + dcos(a) * r, y: cy + dsin(a) * r, yaw: a + Math.PI / 2 });
  }
  return out;
}

/**
 * Wide and glittering: a long fast sweep around the Christmas tree, half of
 * it under the low, see-through branches with fairy lights. A tight gap
 * between presents at the top and a very narrow lane through the present
 * pile on the left that cuts off the big bulge.
 */
export const WEIHNACHTEN: TrackDef = {
  id: "weihnachten",
  version: 4,
  name: "Unterm Weihnachtsbaum",
  description: "Lange schnelle Kurve unter den Tannenzweigen, eine enge Geschenke-Lücke und die Geschenke-Gasse als Abkürzung.",
  points: [
    [-30, -62, 8, 3],
    [30, -64, 9, 3],
    // The long sweep around the tree, under the low branches.
    [74, -50, 10, 3],
    [100, -12, 10, 3],
    [94, 32, 10, 3],
    [62, 60, 9, 3],
    [24, 68, 7, 3],
    // Tight gap between two present piles.
    [-8, 62, 5, 0.6],
    [-32, 56, 5, 0.6],
    [-62, 50, 7, 3],
    // Bulge around the big present pile (or straight down the present lane).
    [-100, 46, 7, 3],
    [-124, 22, 7, 3],
    [-124, -12, 7, 3],
    [-100, -34, 7, 3],
    [-66, -48, 7.5, 3],
  ],
  halfWidth: 8,
  runoff: 3,
  offroad: "carpet",
  checkpointCount: 10,
  theme: {
    grass: 0x9e2a2b,
    grassPatch: 0x9e2a2b,
    road: 0x2f5d3a,
    curbA: 0xf2c94c,
    curbB: 0xf2c94c,
    barrierA: 0xc0392b,
    barrierB: 0x27ae60,
    groundStyle: "parquet",
    ground: [0xc1915f, 0xb08052],
    runoff: 0x9e2a2b,
    roadStyle: "painted",
    lineColor: 0xf2c94c,
    edgeColor: 0xf2c94c,
    barrierStyle: "presents",
    barrierColors: [0xc0392b, 0x27ae60, 0x2d6cdf, 0xf2b134, 0xf4f1ea, 0x8e44ad],
    lighting: "cozy",
    fairyLights: true,
  },
  shortcuts: [
    {
      id: "geschenkegasse",
      from: [-62, 50],
      to: [-66, -48],
      points: [
        [-88, 34],
        [-100, 14],
        [-102, -2],
        [-96, -22],
      ],
      halfWidth: 2.6,
      cutCorners: 3,
    },
  ],
  props: [
    { kind: "xmasTree", x: 20, y: 0 },
    ...trainRing(20, 0, 21, 16),
    // Low branches hanging over the sweep.
    { kind: "pineBranches", t: 0.19, off: 1 },
    { kind: "pineBranches", t: 0.26, off: 0 },
    { kind: "pineBranches", t: 0.33, off: 1 },
    // Baubles that rolled onto the road.
    { kind: "ornament", t: 0.15, off: 4.5, island: true },
    { kind: "ornament", t: 0.29, off: -4.5, scale: 0.9, island: true },
    // Train track across the start straight (flat).
    { kind: "trainTrack", x: 8, y: -55, yaw: Math.PI / 2 },
    { kind: "trainTrack", x: 8, y: -63.4, yaw: Math.PI / 2 },
    { kind: "trainTrack", x: 8, y: -71.8, yaw: Math.PI / 2 },
    // Present piles left and right of the lane.
    { kind: "present", x: -111, y: 6, yaw: 0.3 },
    { kind: "present", x: -110, y: -9, yaw: -0.2, scale: 0.9 },
    { kind: "present", x: -90, y: 6, yaw: 0.6, scale: 1.2 },
    { kind: "present", x: -88, y: -10, yaw: 0.1 },
    { kind: "nutcracker", x: -20, y: 70 },
    { kind: "present", x: 46, y: 22, yaw: 0.6, scale: 1.2 },
  ],
  scatter: {
    seed: 24,
    outside: 80,
    runoffObstacles: 8,
    kinds: ["ornament"],
    decorKinds: ["present", "present", "ornament", "nutcracker"],
    margin: 1.5,
    scale: [0.8, 0.95],
    loose: { kinds: ["ornament", "present", "nutcracker"], count: 5, onRoad: true },
  },
};
