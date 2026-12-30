import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { CARS, type BadgeId } from "@mini-racer/sim";
import { arc, band, cut, digits, ellipse, gear, loop, place, poly, rect, star, type Pt } from "./medalShapes";

/** The medals behind "Pokale": every badge has its own shape and picture, struck in metal and filled with enamel. */

export type MedalId = BadgeId | "cup";
export type Metal = "bronze" | "silver" | "gold";

export interface MedalLook {
  id: MedalId;
  metal: Metal;
  /** Not won yet: only its imprint in the felt. */
  locked: boolean;
  /** The number on it (Seriensieger, places in a grand prix). */
  number?: number;
}

const METALS: Record<Metal, number> = { bronze: 0xc9773f, silver: 0xdde3ea, gold: 0xffc63d };
/** Same green as the felt in style.css, a little lighter so that the light finds the edges. */
const FELT = 0x214c3b;
const INK = 0x1d2230;
const WHITE = 0xfffaf0;
const RED = 0xd63a24;

/** One level of the relief. `fill`: "metal" or an enamel colour. */
interface Layer {
  shapes: THREE.Shape[];
  z: number;
  h: number;
  fill: "metal" | number;
}

interface Design {
  /** The silhouette. */
  outline: THREE.Shape;
  /** The enamelled field inside the raised rim. */
  field: THREE.Shape;
  color: number;
  relief: Layer[];
}

/** Thickness of the body; the front face lies at z = BODY. */
const BODY = 9;
const RIM = 5;
const up = (shapes: THREE.Shape | THREE.Shape[], fill: Layer["fill"], z = 2, h = 3): Layer => ({ shapes: [shapes].flat(), z: BODY + z, h, fill });

const mirror = (pts: Pt[]): Pt[] => [...pts, ...pts.map(([x, y]): Pt => [-x, y]).reverse()];
const curve = (pts: Pt[], steps = 40): Pt[] => new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(steps).map((p): Pt => [p.x, p.y]);

/** A little car from above, nose up. */
function toyCar(x: number, y: number, turn: number, size: number, color: number, z = 3): Layer[] {
  const at = (s: THREE.Shape, dx = 0, dy = 0) => place(place(s, dx, dy), x, y, turn, size);
  return [
    up([at(rect(5, 8, 2), -9, 9), at(rect(5, 8, 2), 9, 9), at(rect(5, 8, 2), -9, -9), at(rect(5, 8, 2), 9, -9)], INK, z, 2),
    up(at(rect(17, 32, 6)), color, z + 0.5, 3.5),
    up([at(poly([[-6, 0], [6, 0], [5, 6], [-5, 6]], 1.5), 0, 2), at(rect(10, 4, 1), 0, -9)], INK, z + 4, 0.6),
  ];
}

const DESIGNS: Record<MedalId, (number: number) => Design> = {
  /** The globe with a race track around it, like a planet with its ring. */
  weltenbummler: () => {
    const ring = (outer: number, inner: number, a: number, b: number) => place(arc(outer, inner, a, b, 0.34), 0, 0, 0.36);
    const land: Pt[][] = [
      [[-44, 40], [-20, 56], [4, 50], [-4, 34], [-20, 28], [-24, 10], [-40, 6], [-54, 20]],
      [[14, 56], [38, 44], [54, 22], [38, 14], [26, 26], [10, 30]],
      [[-6, -30], [16, -24], [34, -34], [26, -50], [4, -60], [-14, -50]],
    ];
    return {
      outline: ellipse(80),
      field: ellipse(70),
      color: 0x2478b8,
      relief: [
        up([cut(ellipse(48, 69.5), ellipse(46, 68)), cut(ellipse(20, 69.5), ellipse(18.4, 68)), rect(139, 1.8)], "metal", 1.6, 1.2),
        up(land.map((p) => poly(p, 9)), 0x4fa64a, 1.6, 3),
        { ...up(ring(99, 72, 0.12, Math.PI - 0.12), "metal"), z: 1, h: 5 },
        up(ring(99, 72, Math.PI, Math.PI * 2), "metal", 5, 3),
        up(ring(95, 76, Math.PI + 0.04, Math.PI * 2 - 0.04), INK, 8, 1),
        up(Array.from({ length: 9 }, (_, i) => ring(87, 84.5, Math.PI + 0.22 + i * 0.31, Math.PI + 0.38 + i * 0.31)), WHITE, 9, 0.5),
        ...toyCar(12, -24, -1.25, 0.72, RED, 9),
      ],
    };
  },

  /** A coat of arms that grows into a crown. */
  streckenkoenig: () => {
    const shield = (k: number, top: number) => poly(mirror([[0, -96 * k], [34 * k, -78 * k], [66 * k, -44 * k], [76 * k, 0], [76 * k, top]]), 9);
    const crown = poly([[-76, 22], [-86, 86], [-44, 54], [0, 98], [44, 54], [86, 86], [76, 22]], 5);
    // Counter-clockwise: two hairpins at the top, the finish line on the way up on the right.
    const track = new THREE.CatmullRomCurve3([[-2, -68], [24, -54], [46, -26], [40, -2], [20, -6], [4, -30], [-10, -34], [-20, -8], [-38, -2], [-48, -22], [-32, -52]].map(([x, y]) => new THREE.Vector3(x, y, 0)), true)
      .getSpacedPoints(110)
      .slice(0, -1)
      .map((p): Pt => [p.x, p.y]);
    const [x, y] = track[19];
    const heading = Math.atan2(track[20][1] - track[18][1], track[20][0] - track[18][0]);
    return {
      outline: shield(1, 34),
      field: shield(0.87, 14),
      color: 0x9c1f2e,
      relief: [
        { ...up(crown, "metal"), z: 0, h: BODY + 7 },
        up(place(rect(132, 9, 4), 0, 32), 0x6d1220, 7, 1.4),
        up(place(rect(15, 15, 2), 0, 58, Math.PI / 4), 0x2f9fe0, 7, 4),
        up([ellipse(6.5, 6.5, -48, 47), ellipse(6.5, 6.5, 48, 47)], 0x37b46a, 7, 4),
        up(loop(track, 17), INK, 2, 2),
        up(loop(track, 1.8), WHITE, 4, 0.5),
        up(place(rect(7, 17), x, y, heading), INK, 4, 0.7),
        up(Array.from({ length: 6 }, (_, i) => place(place(rect(3.4, 5.6), i % 2 ? 1.7 : -1.7, (Math.floor(i / 2) - 1) * 5.6 + (i % 2 ? 1.4 : -1.4), 0, 1, 0.5), x, y, heading)), WHITE, 4.6, 0.5),
      ],
    };
  },

  /** A laurel wreath around a chequered ring with the number of wins. */
  seriensieger: (number) => {
    const leaves: THREE.Shape[] = [];
    for (const side of [-1, 1])
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + side * (0.24 + i * 0.29);
        const leaf = poly([[0, -17], [9, -4], [7, 9], [0, 19], [-7, 9], [-9, -4]], 7);
        leaves.push(place(leaf, Math.cos(a) * 81, Math.sin(a) * 81, a - Math.PI / 2 + side * 1.05, 1));
        leaves.push(place(leaf, Math.cos(a + side * 0.14) * 70, Math.sin(a + side * 0.14) * 70, a - Math.PI / 2 + side * 1.75, 0.8));
      }
    const checks = (row: number) => Array.from({ length: 12 }, (_, i) => arc(62 - row * 8, 54 - row * 8, ((i * 2 + row) / 24) * Math.PI * 2, ((i * 2 + row + 1) / 24) * Math.PI * 2, 1, 6));
    return {
      outline: ellipse(74),
      field: ellipse(64),
      color: WHITE,
      relief: [
        { ...up(leaves, "metal"), z: 2, h: BODY + 1 },
        up([...checks(0), ...checks(1)], INK, 1.6, 0.8),
        up(ellipse(45), "metal", 1.6, 2.4),
        up(ellipse(41), 0x17457e, 4, 0.8),
        up(digits(String(number), number > 9 ? 40 : 52), "metal", 4.8, 4),
        up(place(poly([[-26, 12], [0, 3], [26, 12], [20, 0], [26, -12], [0, -4], [-26, -12], [-20, 0]], 2), 0, -84), RED, 3, 5),
      ],
    };
  },

  /** All six cars parked in a circle, each in its own paint. */
  sammler: () => {
    const hexagon = (r: number) => poly(Array.from({ length: 6 }, (_, i): Pt => [r * Math.sin((i * Math.PI) / 3), r * Math.cos((i * Math.PI) / 3)]), 16);
    const spots = CARS.map((c, i) => ({ color: c.defaultColor, a: (i / CARS.length) * Math.PI * 2 + Math.PI / 6 }));
    return {
      outline: hexagon(98),
      field: hexagon(86),
      color: 0x394150,
      relief: [
        up(spots.map(({ a }) => place(rect(2, 40, 0.5), Math.sin(a + Math.PI / 6) * 52, Math.cos(a + Math.PI / 6) * 52, -(a + Math.PI / 6))), WHITE, 1.6, 0.6),
        ...spots.flatMap(({ color, a }) => toyCar(Math.sin(a) * 51, Math.cos(a) * 51, -a, 1.05, color, 2)),
        // A steering wheel in the middle.
        up([cut(ellipse(21), ellipse(15.5)), rect(34, 6, 2), place(rect(6, 17, 2), 0, -8), ellipse(7)], "metal", 2, 5),
      ],
    };
  },

  /** A gear wheel with a spanner on its nut. */
  schrauber: () => {
    const jaw = (r: number): THREE.Shape => {
      // Open towards the top.
      const pts: Pt[] = [];
      for (let i = 0; i <= 28; i++) {
        const a = Math.PI / 2 + 0.52 + (i / 28) * (Math.PI * 2 - 1.04);
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      return poly([...pts, [r * 0.46, r * 0.05], [0, -r * 0.24], [-r * 0.46, r * 0.05]], 1.5);
    };
    const nut = (r: number) => poly(Array.from({ length: 6 }, (_, i): Pt => [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)]), 2);
    const turn = -0.72;
    const along = (d: number): Pt => [-Math.sin(turn) * d, Math.cos(turn) * d];
    return {
      outline: gear(12, 98, 82),
      field: ellipse(69),
      color: 0xef7d22,
      relief: [
        up(cut(ellipse(63), ellipse(60)), WHITE, 1.6, 0.8),
        up(place(rect(17, 64, 3), 0, 0, turn), "metal", 2, 5),
        up(place(rect(7, 48, 3), 0, 0, turn), INK, 7, 0.8),
        up(place(jaw(24), ...along(42), turn), "metal", 2, 6),
        up(place(jaw(20), ...along(-42), turn + Math.PI), "metal", 2, 6),
        up(cut(place(nut(13), ...along(50), turn), place(ellipse(6), ...along(50))), INK, 2, 4),
      ],
    };
  },

  /** Like the sign at the gate of a national park: sun, hills, pines and the road through. */
  champion: () => {
    const gate = (k: number): THREE.Shape => {
      const w = 78 * k;
      const top = Array.from({ length: 25 }, (_, i): Pt => [w * Math.cos((i / 24) * Math.PI), 18 + w * Math.sin((i / 24) * Math.PI)]);
      return poly([[-w, -92 * k], [w, -92 * k], ...top], 7);
    };
    /** What of a hill lies inside the field. */
    const hill = (line: Pt[]): THREE.Shape => {
      const w = 78 * 0.86 - 0.5;
      const top = curve(line, 30).filter(([x]) => Math.abs(x) <= w);
      return poly([[-w, -76], [w, -76], ...top.sort((a, b) => b[0] - a[0])], 1);
    };
    const pine = (x: number, y: number, k: number) => place(poly(mirror([[0, 40], [11, 20], [6, 20], [17, 2], [9, 2], [22, -16], [3.5, -16], [3.5, -26]])), x, y, 0, k);
    return {
      outline: gate(1),
      field: gate(0.86),
      color: 0xf39a3d,
      relief: [
        up(Array.from({ length: 9 }, (_, i) => place(poly([[-2, 30], [2, 30], [5, 52], [-5, 52]]), 0, 14, -Math.PI / 2 + ((i + 0.5) / 9) * Math.PI)), 0xffd36b, 1.6, 0.8),
        up(ellipse(25, 25, 0, 14), "metal", 1.8, 3),
        up(hill([[-90, 0], [-46, 22], [-10, 2], [30, 18], [90, -4]]), 0x3f7f5c, 2.4, 1.4),
        up(hill([[-90, -30], [-40, -12], [10, -30], [50, -14], [90, -22]]), 0x235a3c, 3.8, 1.4),
        up(band(curve([[14, -76], [-20, -60], [14, -44], [6, -34], [-2, -27]], 30), (t) => 26 - 21 * t), WHITE, 5.2, 0.8),
        up([pine(-45, -12, 1.25), pine(46, -6, 1.45)], 0x123f29, 5.2, 3),
        up([pine(-22, -14, 0.7), pine(26, -20, 0.62)], 0x2f7a4c, 5.2, 2),
      ],
    };
  },

  /** A computer chip that met its match. */
  maschinenstuermer: () => {
    const pins = [-42, -14, 14, 42].flatMap((d) => [0, 1, 2, 3].map((side) => place(place(rect(13, 24, 3), d, 86), 0, 0, (side * Math.PI) / 2)));
    const cross = (x: number) => [Math.PI / 4, -Math.PI / 4].map((a) => place(rect(6.5, 30, 1), x, 24, a));
    const traces = [-1, 1].flatMap((s) => [
      band([[s * 60, 58], [s * 46, 58], [s * 40, 50], [s * 14, 50]], 2.4),
      band([[s * 60, -56], [s * 48, -56], [s * 42, -50], [s * 26, -50]], 2.4),
      ellipse(3.6, 3.6, s * 14, 50, 20),
      ellipse(3.6, 3.6, s * 26, -50, 20),
    ]);
    return {
      outline: rect(158, 158, 16),
      field: rect(136, 136, 10),
      color: 0x0f5c5a,
      relief: [
        { ...up(pins, "metal"), z: 1.5, h: BODY - 2 },
        up(traces, "metal", 1.6, 1),
        up([...cross(-33), ...cross(33)], 0xff5a3c, 2, 4),
        up(band([[-34, -24], [-23, -14], [-12, -24], [0, -14], [12, -24], [23, -14], [34, -24]], 5.5), WHITE, 2, 2.4),
        up(poly([[8, 84], [-20, 6], [-2, 6], [-16, -84], [30, 20], [10, 20], [34, 84]], 2), INK, 3, 3),
        up(place(poly([[8, 84], [-20, 6], [-2, 6], [-16, -84], [30, 20], [10, 20], [34, 84]], 2), 1.4, 0.8, 0, 0.88), "metal", 6, 4),
      ],
    };
  },

  /** A bursting sun, and one win marching after the other. */
  durchmarsch: () => ({
    outline: star(16, 99, 80, 5),
    field: ellipse(68),
    color: 0xc2257c,
    relief: [
      up(Array.from({ length: 16 }, (_, i) => place(poly([[-1.2, 20], [1.2, 20], [7, 67], [-7, 67]]), 0, 0, (i / 16) * Math.PI * 2)), 0xe0559f, 1.6, 0.8),
      ...[-40, 0, 40].flatMap((x, i) => {
        const h = 16 + i * 15;
        return [
          up(place(rect(34, h, 3), x, -46 + h / 2), INK, 2.4, 2.6 + i),
          up(digits("1", 40, x - 1, -46 + h + 24), "metal", 2.4, 4 + i),
        ];
      }),
    ],
  }),

  /** The cup of a grand prix with the place on it. */
  cup: (number) => {
    const bowl = (k: number, top: number) => poly(mirror([[0, -34 * k], [24 * k, -24 * k], [46 * k, 6 * k], [55 * k, 44 * k], [58 * k, top]]), 6);
    const handle = (side: number) => place(cut(ellipse(30, 34), ellipse(17, 21)), side * 62, 38);
    return {
      outline: bowl(1, 88),
      field: bowl(0.82, 70),
      color: number === 1 ? RED : number === 2 ? 0x17457e : 0x235a3c,
      relief: [
        { ...up([handle(-1), handle(1)], "metal"), z: 1, h: BODY - 1 },
        { ...up(place(rect(14, 40, 3), 0, -46), "metal"), z: 0, h: BODY },
        { ...up(place(ellipse(15, 7), 0, -44), "metal"), z: 0, h: BODY + 5 },
        { ...up(poly([[-42, -96], [42, -96], [34, -66], [-34, -66]], 5), "metal"), z: -2, h: BODY + 5 },
        up(place(rect(48, 14, 2), 0, -81), INK, 3, 1),
        { ...up(place(rect(126, 13, 6), 0, 86), "metal"), z: -2, h: BODY + 9 },
        up(digits(String(number), 56, 0, 26), "metal", 1.6, 5),
      ],
    };
  },
};

function extrude(shapes: THREE.Shape[], z: number, h: number, bevel: number): THREE.BufferGeometry {
  const b = Math.min(bevel, h * 0.45);
  const g = new THREE.ExtrudeGeometry(shapes, { depth: h - b * 2, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, z + b);
  // Round edges shine evenly, real corners stay sharp.
  const smooth = toCreasedNormals(g, 0.5);
  if (smooth !== g) g.dispose();
  // The faces themselves are plane; only the edges around them are round.
  const at = smooth.getAttribute("position");
  const normal = smooth.getAttribute("normal");
  for (let i = 0; i < at.count; i += 3) {
    if (Math.abs(at.getZ(i) - at.getZ(i + 1)) > 1e-4 || Math.abs(at.getZ(i) - at.getZ(i + 2)) > 1e-4) continue;
    const side = at.getZ(i) > z + h / 2 ? 1 : -1;
    for (let k = i; k < i + 3; k++) normal.setXYZ(k, 0, 0, side);
  }
  return smooth;
}

/** What is engraved on the back. */
function engraving(lines: string[]): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d")!;
  c.textAlign = "center";
  c.textBaseline = "middle";
  const size = (i: number) => (i === 0 ? 62 : 46);
  const total = lines.reduce((sum, _, i) => sum + size(i) * 1.45, 0);
  let y = 256 - total / 2;
  lines.forEach((text, i) => {
    y += size(i) * 0.72;
    let px = size(i);
    const font = () => (c.font = `${i === 0 ? "italic 900" : "700"} ${px}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`);
    for (font(); c.measureText(text).width > 470 && px > 20; font()) px -= 2;
    c.fillStyle = "rgba(255, 255, 255, 0.55)";
    c.fillText(text, 257, y + 3);
    c.fillStyle = "rgba(20, 14, 6, 0.86)";
    c.fillText(text, 256, y);
    y += size(i) * 0.73;
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The medal in 3D: 200 across, facing +z, centred. `back`: lines to engrave. */
export function buildMedal(look: MedalLook, back: string[] = []): { group: THREE.Group; dispose(): void } {
  const design = DESIGNS[look.id](look.number ?? 1);
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (trash.push(x), x);
  const materials = new Map<Layer["fill"], THREE.Material>();
  const material = (fill: Layer["fill"]): THREE.Material => {
    const key = look.locked ? "metal" : fill;
    let m = materials.get(key);
    if (!m) {
      m = look.locked
        ? new THREE.MeshStandardMaterial({ color: FELT, roughness: 0.95, metalness: 0 })
        : fill === "metal"
          ? new THREE.MeshStandardMaterial({ color: METALS[look.metal], roughness: 0.24, metalness: 1 })
          : new THREE.MeshPhysicalMaterial({ color: new THREE.Color(fill).multiplyScalar(0.75), roughness: 0.55, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.15 });
      materials.set(key, keep(m));
    }
    return m;
  };
  const add = ({ shapes, z, h, fill }: Layer, bevel: number) => group.add(new THREE.Mesh(keep(extrude(shapes, z, h, bevel)), material(fill)));

  add({ shapes: [design.outline], z: 0, h: BODY, fill: "metal" }, 1.5);
  add({ shapes: [cut(design.outline, design.field)], z: BODY - 1, h: RIM, fill: "metal" }, 1.6);
  add({ shapes: [design.field], z: BODY - 0.5, h: 2, fill: design.color }, 0);
  for (const l of design.relief) add(l, l.fill === "metal" ? 1.2 : 0.7);

  if (back.length && !look.locked) {
    const map = keep(engraving(back));
    const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(108, 108)), keep(new THREE.MeshBasicMaterial({ map, transparent: true })));
    // The cup has no room lower down.
    plate.position.set(0, look.id === "cup" ? 34 : 0, -0.4);
    if (look.id === "cup") plate.scale.setScalar(0.72);
    plate.rotation.y = Math.PI;
    group.add(plate);
  }
  // Pressed flat into the felt.
  if (look.locked) group.scale.z = 0.8;
  for (const m of group.children) m.position.z -= BODY / 2;
  return { group, dispose: () => trash.forEach((x) => x.dispose()) };
}

/** Light, surroundings to be mirrored in the metal, and a camera that fits one medal. */
function studio(renderer: THREE.WebGLRenderer): { scene: THREE.Scene; camera: THREE.PerspectiveCamera; dispose(): void } {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const surroundings = pmrem.fromScene(room, 0.03);
  room.dispose();
  pmrem.dispose();
  scene.environment = surroundings.texture;
  scene.environmentIntensity = 0.95;
  // Seen straight on, the metal must not mirror the lamp behind the camera.
  scene.environmentRotation.set(0.35, -0.75, 0);
  const key = new THREE.DirectionalLight(0xfff4e0, 1.3);
  key.position.set(-120, 220, 260);
  const rim = new THREE.DirectionalLight(0xbfe0ff, 0.7);
  rim.position.set(220, -80, 120);
  scene.add(key, rim);
  const camera = new THREE.PerspectiveCamera(24, 1, 10, 2000);
  camera.position.z = 520;
  return { scene, camera, dispose: () => surroundings.dispose() };
}

const SIZE = 320;
const cache = new Map<string, string>();
const keyOf = ({ id, metal, locked, number }: MedalLook) => (locked ? `${id}:locked:${number}` : `${id}:${metal}:${number}`);

/** Pictures of the medals. One short-lived renderer does all of them, like the car pictures. */
export async function renderMedals(list: MedalLook[]): Promise<string[]> {
  const todo = list.filter((l) => !cache.has(keyOf(l)));
  if (todo.length) {
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const canvas = document.createElement("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    const { scene, camera, dispose } = studio(renderer);
    for (const look of todo) {
      const medal = buildMedal(look);
      if (!look.locked) medal.group.rotation.set(-0.1, 0.22, 0);
      scene.add(medal.group);
      renderer.render(scene, camera);
      cache.set(keyOf(look), canvas.toDataURL("image/png"));
      scene.remove(medal.group);
      medal.dispose();
    }
    dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return list.map((l) => cache.get(keyOf(l)) ?? "");
}

const HALF = Math.PI;

/** One medal to take in the hand: dragging turns it, a tap turns it over. It draws only while something moves. */
export class MedalView {
  readonly canvas = document.createElement("canvas");
  private renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
  private set = studio(this.renderer);
  private medal: ReturnType<typeof buildMedal> | null = null;
  private turn = 0;
  private tilt = 0;
  private speed = 0;
  /** Where it comes to rest: a multiple of half a turn. */
  private rest = 0;
  private held: { id: number; x: number; y: number; moved: number } | null = null;
  private frame = 0;
  private last = 0;
  private resizing = new ResizeObserver(() => this.resize());

  constructor(private calm = matchMedia("(prefers-reduced-motion: reduce)").matches) {
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.canvas.className = "medal-view";
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("role", "img");
    this.canvas.onpointerdown = (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.held = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      this.speed = 0;
    };
    this.canvas.onpointermove = (e) => {
      if (this.held?.id !== e.pointerId) return;
      const dx = e.clientX - this.held.x;
      const dy = e.clientY - this.held.y;
      this.held = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: this.held.moved + Math.abs(dx) + Math.abs(dy) };
      const k = Math.PI / Math.max(160, this.canvas.clientWidth);
      this.turn += dx * k;
      this.tilt = Math.max(-0.6, Math.min(0.6, this.tilt + dy * k));
      this.speed = this.speed * 0.6 + dx * k * 60 * 0.4;
      this.wake();
    };
    const release = (e: PointerEvent) => {
      if (this.held?.id !== e.pointerId) return;
      const tap = this.held.moved < 6 && e.type === "pointerup";
      this.held = null;
      if (tap) return this.flip();
      // Thrown, it goes on for a while and then settles on a side.
      this.rest = Math.round((this.turn + this.speed * 0.35) / HALF) * HALF;
      this.wake();
    };
    this.canvas.onpointerup = release;
    this.canvas.onpointercancel = release;
    this.canvas.onkeydown = (e) => {
      const dir = { ArrowLeft: -1, ArrowRight: 1, Space: 1, Enter: 1 }[e.code];
      if (!dir) return;
      e.preventDefault();
      e.stopPropagation();
      this.flip(dir);
    };
    this.resizing.observe(this.canvas);
  }

  /** Lays another medal on the table; `spin`: it arrives turning. */
  show(look: MedalLook, back: string[], spin: boolean): void {
    if (this.medal) {
      this.set.scene.remove(this.medal.group);
      this.medal.dispose();
    }
    this.medal = buildMedal(look, back);
    this.set.scene.add(this.medal.group);
    this.rest = this.tilt = this.speed = 0;
    this.turn = spin && !this.calm ? -Math.PI * 3 : 0;
    this.wake();
  }

  flip(dir = 1): void {
    this.rest = Math.round(this.rest / HALF + dir) * HALF;
    if (this.calm) this.turn = this.rest;
    this.wake();
  }

  private resize(): void {
    const size = this.canvas.clientWidth;
    if (!size) return;
    this.renderer.setSize(size, size, false);
    this.wake();
  }

  private wake(): void {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.draw);
  }

  private draw = (now: number): void => {
    const dt = Math.min(0.04, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (!this.held) {
      // A spring just short of overshooting.
      this.speed += ((this.rest - this.turn) * 26 - this.speed * 8.6) * dt;
      this.turn += this.speed * dt;
      this.tilt *= Math.exp(-dt * 6);
    }
    if (this.medal) this.medal.group.rotation.set(this.tilt, this.turn, 0);
    this.renderer.render(this.set.scene, this.set.camera);
    const still = !this.held && Math.abs(this.rest - this.turn) < 0.001 && Math.abs(this.speed) < 0.004 && Math.abs(this.tilt) < 0.001;
    this.frame = still || this.held ? 0 : requestAnimationFrame(this.draw);
  };

  close(): void {
    cancelAnimationFrame(this.frame);
    this.resizing.disconnect();
    this.medal?.dispose();
    this.set.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
