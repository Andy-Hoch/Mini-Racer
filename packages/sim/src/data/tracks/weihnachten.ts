import type { PropDef, TrackDef } from "../../track";

/** A ring of wooden toy-train track around a point. */
function trainRing(cx: number, cy: number, r: number, pieces: number): PropDef[] {
  const out: PropDef[] = [];
  for (let i = 0; i < pieces; i++) {
    const a = (i / pieces) * Math.PI * 2;
    out.push({ kind: "trainTrack", x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, yaw: a + Math.PI / 2 });
  }
  return out;
}

/** Under the Christmas tree: presents as barriers, baubles on the floor, fairy lights. */
export const WEIHNACHTEN: TrackDef = {
  id: "weihnachten",
  name: "Unterm Weihnachtsbaum",
  description: "Eine lange Kurve um den Christbaum, Geschenke als Banden, Kugeln auf dem Parkett.",
  points: [
    [-11.5, -66.7],
    [46, -69],
    [89.7, -48.3],
    [109, -5.75],
    [97.7, 36.8],
    [63, 63],
    [17, 71],
    [-23, 57.5],
    [-40, 28.75],
    [-69, 17.25],
    [-95, 26],
    [-112, 15],
    [-117, -8],
    [-97.7, -43.7],
    [-57.5, -63.25],
  ],
  halfWidth: 7,
  runoff: 6,
  offroad: "carpet",
  checkpointCount: 10,
  defaultLaps: 4,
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
  props: [
    { kind: "xmasTree", x: 20, y: 0 },
    ...trainRing(20, 0, 21, 16),
    { kind: "present", x: 2, y: -26, yaw: 0.3, scale: 1.6 },
    { kind: "present", x: 9, y: -31, yaw: -0.2, scale: 1.1 },
    { kind: "present", x: 46, y: 22, yaw: 0.6, scale: 1.4 },
    { kind: "present", x: -12, y: 12, yaw: 0.1, scale: 1.2 },
    { kind: "ornament", x: 54, y: -20 },
    { kind: "ornament", x: -20, y: -20, scale: 0.8 },
    { kind: "ornament", x: 70, y: 10, scale: 1.1 },
  ],
  scatter: {
    seed: 24,
    outside: 50,
    runoffObstacles: 12,
    kinds: ["ornament"],
    decorKinds: ["present", "present", "ornament"],
    margin: 1.5,
    scale: [0.8, 0.95],
  },
};
