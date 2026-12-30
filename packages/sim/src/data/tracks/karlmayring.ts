import type { TrackDef } from "../../track";

/**
 * The Sachsenring at three fifths of its real size: narrow, winding, and nearly
 * always to the left. The pit lane is on the left, too. The game is flat.
 *
 * The centreline is derived from OpenStreetMap data, © OpenStreetMap
 * contributors (https://www.openstreetmap.org/copyright). The list of points
 * below is therefore available under the Open Database License (ODbL) 1.0
 * (https://opendatacommons.org/licenses/odbl/1-0/).
 */

const PIT_SPEED = 60 / 3.6;

export const KARLMAYRING: TrackDef = {
  id: "karlmayring",
  version: 1,
  name: "Karl-May-Ring",
  description: "Links, links und noch mal links: das enge Omega, blinde Kuppen und eine Gerade steil bergab. In der Boxengasse gilt Tempo 60.",
  points: [
    // Start and finish.
    [-59.2, -15.2, 7.6, 1.2],
    [-24.7, 8.7, 7.6, 1.2],
    [9.8, 32.7, 7.6, 1.2],
    [44.3, 56.7, 7.6, 1.2],
    [79.2, 80, 7.6, 1.2],
    // The first corner, sharp right.
    [114.6, 102.6, 6.2, 2.5],
    [132.4, 111.5, 6.2, 2.5],
    [143.3, 112.5, 6.2, 2.5],
    [153.2, 108.1, 6.2, 2.5],
    [159.8, 99.5, 6.2, 2.5],
    [161.2, 88.7, 6.2, 2.5],
    [158, 78.3, 6.2, 2.5],
    [150.9, 69.9, 6.2, 2.5],
    // Into the Omega.
    [137.8, 53.6, 5.8, 2.4],
    [131.3, 34.8, 5.8, 2.4],
    [131.1, 11.9, 5.8, 2.4],
    [136.5, -3.1, 5.8, 2.4],
    [147, -15, 5.8, 2.4],
    [160.5, -21.4, 5.8, 2.4],
    [176.3, -27.5, 5.8, 2.4],
    // The Omega: right, right, right.
    [189.6, -39.6, 5, 2.6],
    [195.4, -50, 5, 2.6],
    [196.3, -60.9, 5, 2.6],
    [193.3, -71.4, 5, 2.6],
    [186.3, -79.7, 5, 2.6],
    [175.7, -85.2, 5, 2.6],
    [163.8, -85.8, 5, 2.6],
    [153.8, -81.6, 5, 2.6],
    [147.4, -72.8, 5, 2.6],
    [143.3, -58.4, 5, 2.6],
    [136.1, -35.6, 5, 2.6],
    [124, -21.1, 5, 2.6],
    // And out of it to the left.
    [100.5, -6, 6, 2.6],
    [86.2, -1.8, 6, 2.6],
    [74.3, -3.1, 6, 2.6],
    [61.9, -9.5, 6, 2.6],
    [44.1, -22.4, 6, 2.6],
    [37.4, -31, 6, 2.6],
    [34.8, -41.6, 6, 2.6],
    [36.7, -56.4, 6, 2.6],
    // Left after left, faster and faster.
    [45.9, -78.5, 6.2, 3],
    [62.1, -110.6, 6.2, 3],
    [84.3, -131.9, 6.2, 3],
    [113, -143.4, 6.2, 3],
    [140.8, -143.8, 6.2, 3],
    [165.4, -136, 6.2, 3],
    [186.1, -120.2, 6.2, 3],
    [217.8, -92.7, 6.2, 3],
    [248.5, -64.1, 6.2, 3],
    // Over the crest.
    [276.8, -33.1, 6.4, 3],
    [286.4, -21.6, 6.4, 3],
    [290.1, -11.3, 6.4, 3],
    [290, 3.7, 6.4, 3],
    [278.9, 42.9, 6.4, 3],
    [257.7, 75.6, 6.4, 3],
    // Blind to the left.
    [235, 108.5],
    [225, 118.1],
    [212.2, 123.9],
    [173.4, 139.8],
    [157.1, 144.5],
    [143.3, 143],
    [129.1, 135.8],
    // Beside the paddock.
    [92.8, 114.6, 6.4, 1.6],
    [57.7, 91.6, 6.4, 1.6],
    [40.8, 83, 6.4, 1.6],
    [21.1, 80.9, 6.4, 1.6],
    // Downhill, flat out.
    [-20.9, 81.9, 7, 2],
    [-62.9, 83.7, 7, 2],
    [-104.8, 86.3, 7, 2],
    [-146.6, 89.6, 7, 2],
    [-188.4, 93.9, 7, 2],
    [-230.1, 98.4, 7, 2],
    [-252.9, 96.4, 7, 2],
    // Sachsenkurve.
    [-272.4, 86.4, 6.6, 4],
    [-285.9, 70.6, 6.6, 4],
    [-290.1, 58.4, 6.6, 4],
    [-289.3, 41.5, 6.6, 4],
    [-280.2, 3.5, 6.6, 4],
    // Uphill again.
    [-270.2, -37.2, 6.8, 2.4],
    [-260.5, -78.1, 6.8, 2.4],
    // The last corner.
    [-253.4, -108.2, 6.6, 3.5],
    [-248.5, -118.1, 6.6, 3.5],
    [-240.2, -125.1, 6.6, 3.5],
    [-229.6, -127.7, 6.6, 3.5],
    [-219.1, -125, 6.6, 3.5],
    [-208.4, -117.5, 6.6, 3.5],
    // Back onto the home straight.
    [-173.7, -94, 7.6, 1.2],
    [-138.9, -70.4, 7.6, 1.2],
    [-104.4, -46.5, 7.6, 1.2],
    [-69.9, -22.6, 7.6, 1.2],
  ],
  halfWidth: 6.4,
  runoff: 2.6,
  checkpointCount: 14,
  theme: {
    grass: 0x74a04a,
    grassPatch: 0x638e3e,
    road: 0x575a5f,
    curbA: 0xd8322a,
    curbB: 0xf4f1ea,
    barrierA: 0xc9ced4,
    barrierB: 0xaeb4bb,
    barrierStyle: "armco",
    // Steel, steel in the shade, then the advertising boards.
    barrierColors: [0xd3d8dd, 0xbfc5cb, 0x2f8f4e, 0xf4f1ea, 0xf2b134, 0x2456a6],
    lighting: "sachsen",
  },
  shortcuts: [
    {
      id: "boxengasse",
      from: [-197.7, -110.2],
      to: [46, 57.8],
      points: [
        [-184.2, -98.1, 5],
        [-176.3, -88.3, 5.8],
        [-167.9, -79.3, 6],
        [-158, -69, 5.2],
        [-146, -58.4, 4.2],
        [-133.3, -48.7],
        [-116, -36.8],
        [-98.7, -24.8],
        [-81.5, -12.9],
        [-65, -1.5],
        [-47.8, 10.5],
        [-30.4, 22.5],
        [-13.3, 34.3],
        [-0.9, 41],
        [12.4, 46.4],
        [26.4, 50.8],
      ],
      halfWidth: 3.5,
      pit: { speedLimit: PIT_SPEED },
    },
  ],
  scatter: {
    seed: 42,
    outside: 460,
    band: 60,
    runoffObstacles: 0,
    kinds: ["tree", "tree", "bush", "pine"],
    margin: 3,
    scale: [0.9, 1.4],
    loose: { kinds: ["tires"], count: 20 },
  },
};
