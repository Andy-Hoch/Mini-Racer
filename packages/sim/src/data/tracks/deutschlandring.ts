import type { TrackDef } from "../../track";

/**
 * The Hockenheimring at half its real size: today's course, and as a side road
 * the old one through the forest, which was given up in 2002. The hairpin is a
 * little wider than the real one. The game is flat.
 *
 * The centreline is based on "f1-circuits" by Tomislav Bacinger
 * (https://github.com/bacinger/f1-circuits), MIT License,
 * Copyright (c) 2019-2025 Tomislav Bacinger.
 *
 * The old forest course is derived from OpenStreetMap data, © OpenStreetMap
 * contributors (https://www.openstreetmap.org/copyright). Its list of points
 * (the side road "waldkurs") is therefore available under the Open Database
 * License (ODbL) 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).
 */

const PIT_SPEED = 80 / 3.6;

export const DEUTSCHLANDRING: TrackDef = {
  id: "deutschlandring",
  version: 1,
  name: "Deutschlandring",
  description:
    "Parabolika, Spitzkehre und ein Motodrom voller Fans. Geradeaus geht es auf den alten Waldkurs: viel länger, aber herrlich leer. Im Grand Prix mit Tankstopp.",
  points: [
    // Start and finish.
    [-305, -107, 7.6, 1.2],
    [-323.5, -69.3, 7.6, 1.2],
    [-342.6, -31.9, 7.6, 1.2],
    // Nordkurve.
    [-361, 2.5, 7, 3],
    [-363.4, 13, 7, 3],
    [-359.8, 23.4, 7, 3],
    // The straight towards the forest.
    [-342.4, 61.6, 7.4, 2],
    [-318.7, 96.2, 7.4, 2],
    [-290.1, 126.9, 7.4, 2],
    [-260.9, 157.1, 7.4, 2],
    [-231.9, 187.5, 7.4, 2],
    // Right, where the old course went straight on.
    [-202.9, 217.9, 6.4, 3.5],
    [-194.8, 225.1, 6.4, 3.5],
    [-185.2, 227, 6.4, 3.5],
    [-176.5, 221.8, 6.4, 3.5],
    [-171.1, 212.4, 6.4, 3.5],
    [-168.4, 195.7, 6.4, 3.5],
    [-166.8, 178.9, 6.4, 3.5],
    [-160.6, 166.5, 6.4, 3.5],
    [-150.7, 158, 6.4, 3.5],
    // Parabolika: flat out in one endless bend.
    [-115.5, 137.1, 7.2, 2.5],
    [-78, 118.2, 7.2, 2.5],
    [-39.3, 101.9, 7.2, 2.5],
    [1.1, 90.4, 7.2, 2.5],
    [42.4, 82.9, 7.2, 2.5],
    [84.2, 80.2, 7.2, 2.5],
    [126.1, 83.4, 7.2, 2.5],
    [167, 92.7, 7.2, 2.5],
    [206.9, 106, 7.2, 2.5],
    [245.8, 121.6, 7.2, 2.5],
    // The hairpin.
    [284.5, 138.2, 6.4, 4],
    [312.9, 150.3, 6.4, 4],
    [320.9, 151.8, 6.4, 4],
    [326.1, 150.5, 6.4, 4],
    [329.7, 147.9, 6.4, 4],
    [332.1, 144.5, 6.4, 4],
    [333.3, 140.5, 6.4, 4],
    [333.2, 135.9, 6.4, 4],
    [330.9, 130.7, 6.4, 4],
    [324.2, 124.8, 6.4, 4],
    // Where the old course comes back.
    [292.4, 103.9, 7, 2],
    [257.4, 80.8, 7, 2],
    [222.3, 57.7, 7, 2],
    // A kink, then hard on the brakes.
    [195.5, 40.2, 6.6, 3],
    [182.5, 35.4, 6.6, 3],
    [167.5, 35.9, 6.6, 3],
    [125.8, 41.1, 6.6, 3],
    [84.2, 46.3, 6.6, 3],
    // Around the arena.
    [59.4, 49.2, 6.2, 4],
    [49.3, 47.6, 6.2, 4],
    [43, 40.5, 6.2, 4],
    [41.3, 29.9, 6.2, 4],
    [44.3, 8.2, 6.2, 4],
    [55.4, -11.8, 6.2, 4],
    [61.1, -22.3, 6.2, 4],
    [61.9, -33.2, 6.2, 4],
    [58.2, -43.5, 6.2, 4],
    [46.3, -58.1, 6.2, 4],
    // Back to the stadium.
    [16.2, -79.6, 7, 2],
    [-18.8, -102.9, 7, 2],
    [-53.9, -125.9, 7, 2],
    // Into the Motodrom.
    [-89.1, -148.8, 6.6, 3.5],
    [-104.2, -156.5, 6.6, 3.5],
    [-118, -157.9, 6.6, 3.5],
    [-133.4, -153.7, 6.6, 3.5],
    [-146.8, -143.3, 6.6, 3.5],
    // Between the grandstands.
    [-165.5, -121.2, 6.6, 2.5],
    [-192.7, -89.2, 6.6, 2.5],
    // Sachskurve.
    [-216, -61.8, 6.2, 4],
    [-224.5, -54.9, 6.2, 4],
    [-235.2, -52.7, 6.2, 4],
    [-245.3, -56.5, 6.2, 4],
    [-251.7, -65.3, 6.2, 4],
    [-253.1, -76.1, 6.2, 4],
    [-249.9, -89.7, 6.2, 4],
    // The narrow bit behind the paddock.
    [-241.6, -114.3, 5, 3],
    [-234.5, -125.1, 5, 3],
    [-223.6, -132, 5, 3],
    [-207.2, -139.4, 5, 3],
    [-196.4, -149.7, 5, 3],
    // Südkurve, two rights.
    [-180.2, -172.6, 6.4, 3.5],
    [-176, -182.7, 6.4, 3.5],
    [-177.3, -193.4, 6.4, 3.5],
    [-184.1, -201.9, 6.4, 3.5],
    [-201.8, -215, 6.4, 3.5],
    [-216.1, -224.2, 6.4, 3.5],
    [-226.7, -226.9, 6.4, 3.5],
    [-237.5, -225.2, 6.4, 3.5],
    [-246.7, -219.4, 6.4, 3.5],
    [-257.2, -206, 6.4, 3.5],
    // Back onto the home straight.
    [-275.3, -169.3, 7.6, 1.2],
    [-293.4, -131.4, 7.6, 1.2],
  ],
  halfWidth: 6.5,
  runoff: 2.5,
  checkpointCount: 14,
  theme: {
    grass: 0x6f9a48,
    grassPatch: 0x5f883c,
    road: 0x565a60,
    curbA: 0xd8322a,
    curbB: 0xf4f1ea,
    barrierA: 0xc9ced4,
    barrierB: 0xaeb4bb,
    barrierStyle: "armco",
    // Steel, steel in the shade, then the advertising boards.
    barrierColors: [0xd3d8dd, 0xbfc5cb, 0x1f2329, 0xd8322a, 0xf2c230, 0xf4f1ea],
    lighting: "kurpfalz",
  },
  shortcuts: [
    {
      id: "boxengasse",
      from: [-250.2, -215.8],
      to: [-336, 72.9],
      points: [
        [-257.9, -199.6, 5],
        [-259.9, -187.4, 5.8],
        [-262.5, -175.4, 6],
        [-265.8, -161.4, 5.2],
        [-271, -146.2, 4.2],
        [-277.2, -131.4],
        [-285.4, -114.3],
        [-293.7, -97],
        [-302, -79.9],
        [-310.4, -62.9],
        [-319.3, -44.9],
        // Out again only behind the Nordkurve, on the inside of it.
        [-332, -12],
        [-340.5, 16],
        [-343.5, 38],
        [-341.5, 55],
      ],
      halfWidth: 3.5,
      pit: { speedLimit: PIT_SPEED },
    },
    {
      // The old Grand Prix course: straight on where today's turns right, out to
      // the Ostkurve and back behind the hairpin. Nearly three times as long as
      // what it skips, so it is only for those who love it.
      id: "waldkurs",
      from: [-220.2, 199.8],
      to: [300, 108.9],
      points: [
        [-132, 294.8],
        [-99.3, 330],
        [-66, 364.4],
        [-31.8, 398.1],
        [3.9, 430.2],
        [42.3, 458.9],
        [82.4, 485.2],
        [124.4, 508.5],
        [168, 528.5],
        [212.8, 545.8],
        [244.8, 557.2],
        [254.6, 558.4],
        [263.4, 553.9],
        [272.7, 551.5],
        [281, 557],
        [295.7, 567.1],
        [323.2, 576.4],
        [353.9, 580.5],
        [401.7, 583.6],
        [449.7, 583.1],
        [497.6, 579.9],
        [545.1, 573.1],
        [591.9, 562.7],
        [638.1, 549.8],
        [683.8, 534.9],
        [728.5, 517.7],
        [772.6, 498.6],
        [813.5, 475.4],
        [838.8, 454.3],
        [846.4, 446.5],
        [849.3, 437.1],
        [850.4, 427.4],
        [857.4, 420.3],
        [862, 411.6],
        [863.7, 397.7],
        [859.5, 377.3],
        [841.9, 348.3],
        [814.4, 325.4],
        [783.9, 308.4],
        [739.2, 290.8],
        [694.5, 273.4],
        [649.8, 255.9],
        [605.1, 238.3],
        [560.4, 220.9],
        [515.7, 203.4],
        [471.1, 185.8],
        [426.9, 167.2],
        [384.2, 145.2],
        [342.4, 121.6],
      ],
      halfWidth: 5,
      runoff: 1.4,
      detour: true,
      oldFence: true,
    },
  ],
  // For those who look closely.
  deadEnds: [
    {
      side: "waldkurs",
      from: [859, 376.2],
      points: [
        // Just wide enough for a car, then it opens up.
        [850.5, 379.5, 2],
        [844, 386, 3],
        [839.5, 396],
        [838, 407],
        [840, 417],
      ],
      halfWidth: 3.5,
      treasure: [840, 416.5],
      screen: [
        // Their crowns reach over the way in.
        { kind: "tree", x: 852.2, y: 384.2, yaw: 2.6, scale: 1.45 },
        { kind: "tree", x: 848.5, y: 375.1, yaw: 0.8, scale: 1.5 },
        // Between the alley and the road.
        { kind: "tree", x: 847.6, y: 396.6, yaw: 1, scale: 1.6 },
        { kind: "pine", x: 846, y: 404, scale: 1.7 },
        { kind: "tree", x: 846.2, y: 412.4, yaw: 2, scale: 1.4 },
        // Around its end and on the far side.
        { kind: "pine", x: 839, y: 429.6, scale: 1.25 },
        { kind: "pine", x: 837.4, y: 425, scale: 1.4 },
        { kind: "tree", x: 832.6, y: 417, yaw: 4, scale: 1.5 },
        { kind: "pine", x: 831, y: 407.4, scale: 1.7 },
        { kind: "pine", x: 835, y: 389, scale: 1.5 },
      ],
    },
  ],
  scatter: {
    seed: 32,
    outside: 3100,
    band: 40,
    runoffObstacles: 0,
    kinds: ["pine", "pine", "pine", "tree", "bush"],
    margin: 3,
    scale: [0.9, 1.45],
    loose: { kinds: ["tires"], count: 22 },
  },
};
