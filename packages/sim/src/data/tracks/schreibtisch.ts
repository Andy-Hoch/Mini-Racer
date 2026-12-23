import type { TrackDef } from "../../track";

/**
 * Fast and precise: a paper road on a wooden desk. The ruler straight is the
 * narrowest and fastest part, with books right next to the road. Then a wide
 * sheet of paper with the pencil cup in the middle, an S-bend you can cut
 * straight through a giant roll of tape, and a coffee spill at its exit.
 */
export const SCHREIBTISCH: TrackDef = {
  id: "schreibtisch",
  version: 4,
  name: "Schreibtisch-Chaos",
  description: "Schmale Lineal-Gerade zwischen Büchern, ein Stiftebecher im Weg und ein Tunnel durch die Tesafilm-Rolle.",
  points: [
    [-40, -50, 7, 3],
    [-5, -50, 6, 2],
    // Ruler straight: narrow and fast, books right at the edge.
    [18, -50, 4.5, 0.8],
    [80, -50, 4.5, 0.8],
    [104, -40, 6, 3],
    [117, -15, 7, 3],
    // Wide sheet of paper with the pencil cup.
    [110, 14, 10, 2],
    [86, 28, 10, 2],
    // S-bend (or straight through the tape roll).
    [62, 22, 6.5, 1.5],
    [44, 40, 7, 2],
    [24, 42, 7, 3],
    [6, 26, 7, 3],
    [-20, 34, 7, 3],
    [-58, 44, 7, 3],
    [-92, 26, 6.5, 3],
    [-100, -8, 7, 3],
    [-80, -40, 7, 3],
  ],
  halfWidth: 7,
  runoff: 3,
  offroad: "wood",
  checkpointCount: 10,
  theme: {
    grass: 0xc9965e,
    grassPatch: 0xc9965e,
    road: 0xf7f3e8,
    curbA: 0x3b6fd1,
    curbB: 0x3b6fd1,
    barrierA: 0xc0392b,
    barrierB: 0x2d6cdf,
    groundStyle: "wood",
    ground: [0xc9965e, 0xb27f49],
    roadStyle: "painted",
    lineColor: 0x8a8f99,
    edgeColor: 0x3b6fd1,
    barrierStyle: "books",
    barrierColors: [0xc0392b, 0x2d6cdf, 0x27ae60, 0xf2b134, 0x8e44ad, 0x34495e, 0xe67e22],
    lighting: "indoor",
  },
  shortcuts: [
    {
      id: "tesatunnel",
      from: [62, 22],
      to: [6, 26],
      points: [
        [46, 21],
        [32, 21],
        [18, 22],
      ],
      halfWidth: 2.6,
      cutCorners: 3,
    },
  ],
  zones: [{ surface: "slick", look: "coffee", x: 0, y: 25, rx: 7, ry: 5, rot: 0.2 }],
  props: [
    { kind: "tapeTunnel", x: 32, y: 21, yaw: 0 },
    { kind: "pencilCup", t: 0.373, off: 0.5, island: true },
    // The ruler lies along the straight (flat, you drive on it).
    { kind: "ruler", x: 49, y: -50 },
    // A pencil lying across half the road.
    { kind: "pencil", x: -58, y: 47.5, yaw: 1.45, island: true },
    { kind: "mug", x: 40, y: -20, scale: 1.15 },
    { kind: "books", x: -40, y: 0, yaw: 0.2, scale: 1.3 },
    // Paper clips lie flat on the road: you just drive over them.
    { kind: "paperclip", t: 0.08, off: 2, yaw: 0.7 },
    { kind: "paperclip", t: 0.6, off: -3, yaw: -0.4 },
    { kind: "paperclip", t: 0.9, off: 0.5, yaw: 1.3 },
  ],
  scatter: {
    seed: 23,
    outside: 75,
    runoffObstacles: 8,
    kinds: ["eraser", "paperclip", "tapeRoll"],
    decorKinds: ["books", "pencil", "pencil", "eraser", "tapeRoll", "paperclip", "mug"],
    margin: 1.5,
    scale: [0.85, 1.1],
    loose: { kinds: ["eraser", "tapeRoll", "pencil"], count: 5, onRoad: true },
  },
};
