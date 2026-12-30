import type { TrackDef } from "../../track";

/**
 * The Erftlandring in Kerpen, the kart track where Michael Schumacher learned
 * to drive. The only circuit in its real size: 1.1 km, driven anticlockwise,
 * and by far the narrowest road in the game, down to 4 m in the wood. So only
 * karts are allowed, and there is no pit lane.
 *
 * The centreline is derived from OpenStreetMap data, © OpenStreetMap
 * contributors (https://www.openstreetmap.org/copyright). The list of points
 * below is therefore available under the Open Database License (ODbL) 1.0
 * (https://opendatacommons.org/licenses/odbl/1-0/).
 */
export const SCHUMIRING: TrackDef = {
  id: "schumiring",
  version: 1,
  name: "Schumi-Ring",
  description: "Nur für Karts! Hier fing alles an: eine echte Kartbahn, kurvig und so schmal, dass kein anderes Auto draufpasst.",
  car: "kart",
  points: [
    // Start and finish.
    [52.4, 73, 4.6, 1.2],
    [58, 49.8, 4, 1.2],
    [63.7, 26.5, 3.2, 1.3],
    // The fast right.
    [65.4, 2.7, 3.1, 1.6],
    [57.7, -18.2, 3.1, 1.6],
    [47.7, -30.8, 2.9, 1.3],
    [32.1, -49, 3, 1.2],
    [16, -66.8, 3, 1.2],
    [-0.5, -84.3, 3.1, 1.3],
    // The hairpin.
    [-19.6, -92.2, 3.3, 1.4],
    [-23.4, -87.4, 3.3, 1.4],
    [-23.9, -81.7, 3.3, 1.4],
    [-21.6, -76.4, 3.3, 1.4],
    [-15.8, -69.7, 3, 1.3],
    [1.6, -53.5, 2.8, 1.2],
    // The fast left.
    [19.3, -37.5, 3.1, 1.5],
    [22.7, -29.3, 3.1, 1.5],
    [21.6, -20.1, 3.1, 1.5],
    [17.7, -15.4, 3.1, 1.5],
    [10.3, -11.4, 3, 1.5],
    [-5.4, -6.3, 2.8, 1.4],
    [-27.1, 3.2, 2.8, 1.4],
    [-43.5, 20, 2.8, 1.4],
    // A tight left beside the hire karts.
    [-59.4, 37.2, 3.1, 1.6],
    [-69.6, 39.1, 3.3, 1.6],
    [-76.4, 36.4, 3.3, 1.6],
    [-79.3, 31.5, 3.3, 1.6],
    [-79, 25.5, 2.9, 1.4],
    // Winding through the wood.
    [-76.9, 9.3, 2.2, 1.2],
    [-81.1, -0.3, 2.1, 1.2],
    [-86, -23.1, 2, 1.2],
    [-79, -46, 2, 1.2],
    [-82.2, -68.4, 2.2, 1.2],
    // The long left.
    [-93.4, -89.3, 2.9, 1.6],
    [-91.4, -107.2, 3.3, 1.8],
    [-84.9, -113.2, 3.3, 1.8],
    [-77.1, -115.3, 3.3, 1.8],
    [-63.5, -114.6, 3, 1.6],
    [-40.1, -116.4, 2.8, 1.6],
    [-31.9, -124.5, 2.8, 1.6],
    [-23.8, -137.9, 3, 1.6],
    // And another one, tighter, onto the way back.
    [-14.2, -142.5, 3.3, 1.6],
    [-9.5, -140, 3.3, 1.6],
    [-7.2, -134.7, 3.3, 1.6],
    [-5.3, -124.3, 3, 1.4],
    [0, -114, 2.9, 1.2],
    [14.8, -95.5, 3, 1.2],
    [29.4, -76.3, 3, 1.2],
    // Flat out, for the brave.
    [44, -57.2, 2.9, 1.2],
    [60.9, -40.1, 2.8, 1.4],
    [76.8, -22.1, 2.8, 1.5],
    [88.5, -13.3, 3, 1.5],
    [91.7, 8.4, 3, 1.4],
    [83.3, 31, 2.9, 1.3],
    // The chicane.
    [74.6, 53.6, 2.5, 1.3],
    [73.9, 76.9, 2.5, 1.4],
    [79.2, 88.8, 2.5, 1.4],
    [74.5, 110.3, 2.8, 1.4],
    // The last corner, around the paddock.
    [65.3, 131, 3.1, 1.6],
    [60, 140.4, 3.4, 1.6],
    [53.6, 142.8, 3.4, 1.6],
    [47, 142, 3.4, 1.6],
    [41.6, 138.2, 3.4, 1.6],
    [39.5, 132.8, 3.4, 1.6],
    [39.7, 125.9, 3.7, 1.4],
    // Onto the home straight.
    [44, 107.5, 4.6, 1.2],
    [49.7, 84.2, 4.6, 1.2],
  ],
  halfWidth: 3,
  runoff: 1.4,
  checkpointCount: 12,
  theme: {
    grass: 0x74a046,
    grassPatch: 0x648f3b,
    road: 0x54575d,
    curbA: 0xd8322a,
    curbB: 0xf4f1ea,
    barrierA: 0xd8322a,
    barrierB: 0xf4f1ea,
    lighting: "erft",
  },
  props: [
    // Stacks of tyres that guard the inside of the corners, as on any kart track.
    { kind: "tires", t: 0.194, off: -2.8, scale: 0.6, island: true },
    { kind: "tires", t: 0.2699, off: 2.6, scale: 0.6, island: true },
    { kind: "tires", t: 0.3891, off: 2.8, scale: 0.6, island: true },
    { kind: "tires", t: 0.5368, off: 2.8, scale: 0.6, island: true },
    { kind: "tires", t: 0.6189, off: 2.8, scale: 0.6, island: true },
    { kind: "tires", t: 0.9319, off: 2.9, scale: 0.6, island: true },
  ],
  scatter: {
    seed: 7,
    outside: 520,
    band: 60,
    runoffObstacles: 0,
    kinds: ["tree", "tree", "bush", "pine"],
    margin: 3,
    scale: [0.85, 1.3],
  },
};
