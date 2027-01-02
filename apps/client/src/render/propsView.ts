import * as THREE from "three";
import { regions } from "./util";
import { isScatterDecor } from "./decorLayout";
import { inClearing } from "./themeDecor";
import { lerp, lerpAngle, mulberry32, PROP_DYNAMICS, PROP_ROOFS, PROP_SHAPES, propExtent, type DynProp, type PlacedProp, type PropKind, type Track } from "@mini-racer/sim";

type GeoKey = "cyl" | "hex" | "cone" | "ico" | "ball" | "dodeca" | "box" | "torus" | "ring" | "pail" | "taper" | "star" | "gable";
type MatKey = "matte" | "shiny" | "metal" | "glow";
type V3 = [number, number, number];

/**
 * One building block of a prop, in prop-local units: x forward (along the
 * prop's yaw), y up, z to its right. "accent" picks a colour from the
 * kind's palette.
 */
interface Part {
  geo: GeoKey;
  color: number | "accent";
  pos: V3;
  scale: V3;
  rot?: V3;
  mat?: MatKey;
  /** Tall parts fade out when a car drives close, so cars are never hidden. */
  canopy?: boolean;
  /** Roof you drive under: never faded, hides the cars below. */
  roof?: boolean;
}

const GEOS: Record<GeoKey, THREE.BufferGeometry> = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  hex: new THREE.CylinderGeometry(1, 1, 1, 6),
  cone: new THREE.ConeGeometry(1, 1, 8),
  ico: new THREE.IcosahedronGeometry(1, 0),
  ball: new THREE.IcosahedronGeometry(1, 2),
  dodeca: new THREE.DodecahedronGeometry(1, 0),
  box: new THREE.BoxGeometry(1, 1, 1),
  torus: new THREE.TorusGeometry(1, 0.3, 6, 14),
  ring: new THREE.TorusGeometry(1, 0.12, 6, 28),
  /** Wider at the top; upside down it is a sandcastle tower. */
  pail: new THREE.CylinderGeometry(1, 0.78, 1, 16),
  /** A limb: much thinner at the bottom. */
  taper: new THREE.CylinderGeometry(1, 0.6, 1, 14),
  star: starGeometry(),
  /** A triangle across z, as long as one unit of x: the end of a pitched roof. */
  gable: new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-1, 0), new THREE.Vector2(1, 0), new THREE.Vector2(0, 1)]), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2),
};

/** A five-pointed star lying flat, radius and height 1. */
function starGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? 0.55 : 1;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(r, 0);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateX(-Math.PI / 2);
}

function material(key: MatKey, color: number): THREE.Material {
  switch (key) {
    case "matte":
      return new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
    case "shiny":
      return new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.05 });
    case "metal":
      return new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.7 });
    case "glow":
      return new THREE.MeshBasicMaterial({ color });
  }
}

const TOY = [0xe8452c, 0xf2b134, 0x2d6cdf, 0x3f9b4b, 0xf28c28, 0x9b59d0];
const PALETTES: Partial<Record<PropKind, number[]>> = {
  tree: [0x3f8f3a, 0x4fa043, 0x5aa83c, 0x37803a],
  pine: [0x2f6e3b, 0x2a6334, 0x357a40],
  marble: [0x2fb3c0, 0xe8452c, 0x3f9b4b, 0xf2b134, 0x9b59d0, 0x2d6cdf],
  mug: [0xf4f1ea, 0x2d6cdf, 0xe8452c, 0xf2b134, 0x3f9b4b],
  mugTipped: [0xf4f1ea, 0x2d6cdf],
  shampoo: [0x2fb3c0, 0xf28fa6, 0x9b59d0, 0x3f9b4b],
  ornament: [0xc0392b, 0xd4af37, 0x2d6cdf, 0xc8c8d0, 0x27ae60],
  books: [0xc0392b, 0x2d6cdf, 0x27ae60, 0xf2b134, 0x8e44ad, 0x34495e],
  present: [0xc0392b, 0x27ae60, 0x2d6cdf, 0xf2b134, 0xf4f1ea, 0x8e44ad],
  bucket: [0xe8452c, 0x2d6cdf, 0xf2b134, 0x3f9b4b],
  shovel: [0xe8452c, 0x2d6cdf, 0xf2b134],
  sandMould: [0xe8452c, 0x2fb3c0, 0xf2b134, 0x9b59d0, 0xf28fa6, 0x3f9b4b],
  wateringCan: [0x3f9b4b],
  hen: [0xfaf6ec, 0xfaf6ec, 0xb5693a, 0x4a3a32],
  pumpkin: [0xe8822a, 0xdd7420, 0xf0963a],
  tractor: [0x3f8f3a],
};

const WOOD = 0xc99a62;
const DARK = 0x2a2a2e;
const GOLD = 0xd4af37;
const SAND = 0xe0bd78;
const SAND_DARK = 0xc99f5c;

/** Position, size and turn of a limb from joint `a` down to joint `b`, `r` thick at the top. */
function limb(a: V3, b: V3, r: number): { pos: V3; scale: V3; rot: V3 } {
  const up = new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const len = up.length();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up.normalize()));
  return { pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], scale: [r, len, r], rot: [e.x, e.y, e.z] };
}

function partsFor(kind: PropKind): Part[] {
  const P = (geo: GeoKey, color: Part["color"], pos: V3, scale: V3, extra: Partial<Part> = {}): Part => ({
    geo,
    color,
    pos,
    scale,
    ...extra,
  });
  const HALF_PI = Math.PI / 2;
  switch (kind) {
    case "tree":
      return [
        P("cyl", 0x7a5232, [0, 1.1, 0], [0.35, 2.2, 0.35]),
        P("ico", "accent", [0, 3.6, 0], [2.5, 2.2, 2.5], { canopy: true }),
        P("ico", "accent", [0.6, 4.9, 0.3], [1.6, 1.4, 1.6], { canopy: true }),
      ];
    case "pine":
      return [
        P("cyl", 0x6b4529, [0, 0.7, 0], [0.3, 1.4, 0.3]),
        P("cone", "accent", [0, 2.6, 0], [2.3, 3, 2.3], { canopy: true }),
        P("cone", "accent", [0, 4.2, 0], [1.8, 2.6, 1.8], { canopy: true }),
        P("cone", "accent", [0, 5.6, 0], [1.2, 2.2, 1.2], { canopy: true }),
      ];
    case "rock":
      return [P("dodeca", 0x8d8a85, [0, 0.5, 0], [1.7, 1.1, 1.4])];
    case "bush":
      return [P("ico", 0x58a347, [0, 0.8, 0], [1.3, 1, 1.3]), P("ico", 0x4c9440, [0.7, 0.6, 0.4], [0.9, 0.8, 0.9])];
    case "tires":
      return [0, 1, 2].flatMap((k) => [
        P("cyl", 0x222222, [0, 0.22 + k * 0.44, 0], [1.05, 0.42, 1.05]),
        P("cyl", k === 1 ? 0xe0412f : 0xf4f1ea, [0, 0.22 + k * 0.44, 0], [0.55, 0.44, 0.55]),
      ]);

    case "lego": {
      const parts = [P("box", "accent", [0, 0.95, 0], [3.2, 1.9, 1.6], { mat: "shiny" })];
      for (const x of [-1.2, -0.4, 0.4, 1.2])
        for (const z of [-0.4, 0.4]) parts.push(P("cyl", "accent", [x, 2.05, z], [0.32, 0.3, 0.32], { mat: "shiny" }));
      // Studs share the brick's colour: resolved by "sameAccent" below.
      return parts;
    }
    case "block":
      return [
        // As wide as its round collision shape (radius 1.7), give or take the corners.
        P("box", "accent", [0, 1.5, 0], [2.7, 3, 2.7]),
        P("box", 0xfff4dc, [0, 3.01, 0], [2.05, 0.04, 2.05]),
        P("cyl", "accent", [0, 3.04, 0], [0.75, 0.04, 0.75]),
      ];
    case "teddy": {
      const fur = 0xa8703e;
      const light = 0xe6c79c;
      return [
        P("ball", fur, [0, 5, 0], [4.8, 5.5, 4.4], { canopy: true }),
        P("ball", light, [2.6, 4.8, 0], [2.4, 3.2, 3.2], { canopy: true }),
        P("ball", fur, [0.8, 11.5, 0], [3.6, 3.4, 3.6], { canopy: true }),
        P("ball", fur, [0.3, 14.3, 2.6], [1.3, 1.3, 0.8], { canopy: true }),
        P("ball", fur, [0.3, 14.3, -2.6], [1.3, 1.3, 0.8], { canopy: true }),
        P("ball", light, [3.6, 11, 0], [1.4, 1.1, 1.5], { canopy: true }),
        P("ico", DARK, [4.9, 11.4, 0], [0.5, 0.4, 0.5], { canopy: true }),
        P("ico", DARK, [3.6, 12.6, 1.2], [0.35, 0.35, 0.35], { canopy: true }),
        P("ico", DARK, [3.6, 12.6, -1.2], [0.35, 0.35, 0.35], { canopy: true }),
        P("ball", fur, [1.6, 6.5, 4.6], [1.6, 3.2, 1.6], { canopy: true }),
        P("ball", fur, [1.6, 6.5, -4.6], [1.6, 3.2, 1.6], { canopy: true }),
        P("ball", fur, [4.2, 1.6, 2.6], [3, 1.7, 1.9]),
        P("ball", fur, [4.2, 1.6, -2.6], [3, 1.7, 1.9]),
        P("ball", light, [6.6, 1.8, 2.6], [0.6, 1.2, 1.3]),
        P("ball", light, [6.6, 1.8, -2.6], [0.6, 1.2, 1.3]),
      ];
    }
    case "marble":
      return [P("ball", "accent", [0, 0.6, 0], [0.6, 0.6, 0.6], { mat: "shiny" })];
    case "toybox":
      return [
        P("box", "accent", [0, 4, 0], [14, 8, 10]),
        P("box", 0x6b4a2b, [0, 8.1, 0], [14.2, 0.4, 10.2]),
        P("box", 0x3a2a1a, [0, 8.2, 0], [13, 0.1, 9]),
        P("ball", 0xe8452c, [3, 8.6, 2], [1.6, 1.6, 1.6], { mat: "shiny" }),
        P("box", 0xf2b134, [-3, 8.8, -1], [2.4, 2.4, 2.4], { rot: [0, 0.5, 0.2] }),
        P("box", 0x2d6cdf, [-0.5, 8.5, 2.5], [3.2, 1.9, 1.6], { rot: [0, -0.3, 0], mat: "shiny" }),
      ];

    case "tableLeg":
      return [P("box", 0xb98250, [0, 15, 0], [2.6, 30, 2.6], { canopy: true })];
    case "chairLeg":
      // Short enough to stand under the table top.
      return [P("cyl", 0x8a5a33, [0, 3.8, 0], [0.9, 7.6, 0.9]), P("cyl", 0x6b4529, [0, 7.7, 0], [1.1, 0.3, 1.1])];
    case "mug":
      return [
        P("cyl", "accent", [0, 2.5, 0], [2.6, 5, 2.6], { mat: "shiny" }),
        P("cyl", 0x5a3a22, [0, 4.98, 0], [2.25, 0.06, 2.25], { mat: "shiny" }),
        P("torus", "accent", [2.9, 2.6, 0], [1.2, 1.2, 1.2], { mat: "shiny" }),
      ];
    case "mugTipped":
      return [
        P("cyl", "accent", [0, 2.6, 0], [2.6, 5, 2.6], { rot: [0, 0, HALF_PI], mat: "shiny" }),
        P("cyl", 0xfbf8f0, [2.52, 2.6, 0], [2.25, 0.06, 2.25], { rot: [0, 0, HALF_PI], mat: "shiny" }),
        P("torus", "accent", [0, 5.3, 0], [1.2, 1.2, 1.2], { rot: [HALF_PI, 0, 0], mat: "shiny" }),
      ];
    case "spoon":
      return [P("box", WOOD, [-1.8, 0.35, 0], [10, 0.6, 1.0]), P("ball", WOOD, [3.9, 0.55, 0], [2.4, 0.6, 1.7])];
    case "noodle":
      return [P("cyl", 0xf0c060, [0, 0.45, 0], [0.45, 2, 0.45], { rot: [0, 0, HALF_PI] })];

    case "pencil":
      return [
        P("hex", 0xf4c430, [-0.3, 0.4, 0], [0.42, 7.6, 0.42], { rot: [0, 0, HALF_PI] }),
        P("cone", 0xe8c595, [4.1, 0.4, 0], [0.42, 1.2, 0.42], { rot: [0, 0, -HALF_PI] }),
        P("cone", DARK, [4.6, 0.4, 0], [0.15, 0.35, 0.15], { rot: [0, 0, -HALF_PI] }),
        P("cyl", 0xb8b8b8, [-4.3, 0.4, 0], [0.44, 0.5, 0.44], { rot: [0, 0, HALF_PI], mat: "metal" }),
        P("cyl", 0xf28fa6, [-4.85, 0.4, 0], [0.42, 0.6, 0.42], { rot: [0, 0, HALF_PI] }),
      ];
    case "eraser":
      return [P("box", 0xf28fa6, [-0.6, 0.6, 0], [3.8, 1.2, 2.4]), P("box", 0x3b6fd1, [1.9, 0.6, 0], [1.2, 1.22, 2.42])];
    case "tapeRoll":
      return [
        P("torus", 0xe8dfc4, [0, 0.7, 0], [2, 2, 2.4], { rot: [HALF_PI, 0, 0], mat: "shiny" }),
        P("torus", 0x9b7b55, [0, 0.7, 0], [1.3, 1.3, 2.4], { rot: [HALF_PI, 0, 0] }),
      ];
    case "paperclip":
      return [
        P("torus", 0xb0b6c0, [0, 0.08, 0], [1.6, 0.55, 0.3], { rot: [HALF_PI, 0, 0], mat: "metal" }),
        P("torus", 0xb0b6c0, [0.25, 0.1, 0], [1.1, 0.35, 0.3], { rot: [HALF_PI, 0, 0], mat: "metal" }),
      ];
    case "books":
      return [
        P("box", "accent", [0, 0.75, 0], [12, 1.5, 9]),
        P("box", 0xf4efe0, [0.3, 0.75, 0], [11.6, 1.3, 8.4]),
        P("box", "accent", [0.4, 2.25, 0.3], [11, 1.5, 8.5], { rot: [0, 0.15, 0] }),
        P("box", "accent", [-0.3, 3.75, -0.2], [11.5, 1.5, 8.8], { rot: [0, -0.1, 0] }),
      ];
    case "ruler": {
      const parts = [P("box", 0xe9e2c8, [0, 0.15, 0], [40, 0.3, 3], { mat: "shiny" })];
      for (let x = -19; x <= 19; x += 1) {
        const long = x % 5 === 0;
        parts.push(P("box", DARK, [x, 0.31, 1.5 - (long ? 0.6 : 0.3)], [0.12, 0.02, long ? 1.2 : 0.6]));
      }
      return parts;
    }

    case "duck":
      return [
        P("ball", 0xffd23f, [0, 1.7, 0], [2.3, 1.6, 1.8], { mat: "shiny" }),
        P("ball", 0xffd23f, [-2, 2.3, 0], [0.8, 0.6, 0.6], { mat: "shiny" }),
        P("ball", 0xffd23f, [1.3, 3.4, 0], [1.15, 1.15, 1.15], { mat: "shiny" }),
        P("box", 0xf28c28, [2.5, 3.2, 0], [1, 0.35, 0.8], { mat: "shiny" }),
        P("ico", DARK, [2.1, 3.8, 0.55], [0.18, 0.18, 0.18]),
        P("ico", DARK, [2.1, 3.8, -0.55], [0.18, 0.18, 0.18]),
      ];
    case "soap":
      return [
        P("box", 0xf6c6d6, [0, 0.65, 0], [4, 1.3, 2.6], { mat: "shiny" }),
        P("ball", 0xffffff, [1, 1.5, 0.5], [0.4, 0.4, 0.4], { mat: "shiny" }),
        P("ball", 0xffffff, [0.3, 1.45, -0.6], [0.3, 0.3, 0.3], { mat: "shiny" }),
      ];
    case "shampoo":
      return [
        P("cyl", "accent", [0, 4, 0], [1.5, 8, 1.5], { mat: "shiny", canopy: true }),
        P("cyl", 0xf4f1ea, [0, 8.7, 0], [0.8, 1.4, 0.8], { mat: "shiny", canopy: true }),
      ];
    case "tubFoot":
      return [
        P("cyl", 0xf4f1ea, [0, 5, 0], [1.1, 9, 1.1], { mat: "shiny", canopy: true }),
        P("ball", GOLD, [0, 1.4, 0], [1.9, 1.9, 1.9], { mat: "metal" }),
      ];

    case "ornament":
      return [
        P("ball", "accent", [0, 2, 0], [2, 2, 2], { mat: "metal" }),
        P("cyl", GOLD, [2.1, 2, 0], [0.55, 0.6, 0.55], { rot: [0, 0, HALF_PI], mat: "metal" }),
        P("torus", GOLD, [2.6, 2, 0], [0.3, 0.3, 0.3], { mat: "metal" }),
      ];
    case "present":
      return [
        P("box", "accent", [0, 2, 0], [5, 4, 5]),
        P("box", 0xf2c94c, [0, 2, 0], [5.06, 4.06, 0.7], { mat: "metal" }),
        P("box", 0xf2c94c, [0, 2, 0], [0.7, 4.06, 5.06], { mat: "metal" }),
        P("ball", 0xf2c94c, [0.8, 4.3, 0], [0.8, 0.5, 0.6], { mat: "metal" }),
        P("ball", 0xf2c94c, [-0.8, 4.3, 0], [0.8, 0.5, 0.6], { mat: "metal" }),
      ];
    case "xmasTree": {
      const parts = [
        P("cyl", 0x7a1f1f, [0, 2, 0], [7.5, 4, 7.5], { mat: "shiny" }),
        P("cyl", 0x3a3a3a, [0, 4.1, 0], [6, 0.4, 6], { mat: "metal" }),
        P("cyl", 0x6b4529, [0, 25, 0], [1.8, 42, 1.8]),
      ];
      const n = 9;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const h = 20 + (k % 3) * 3;
        const r = 9.5;
        parts.push(P("cone", 0x2f6e3b, [Math.cos(a) * r, h, -Math.sin(a) * r], [3.4, 18, 3.4], { rot: [0, a, -HALF_PI] }));
        parts.push(P("ball", PALETTES.ornament![k % 5], [Math.cos(a) * 15, h - 1.6, -Math.sin(a) * 15], [1.1, 1.1, 1.1], { mat: "metal" }));
        parts.push(P("ball", [0xff5a4f, 0xffd23f, 0x5ab4ff][k % 3], [Math.cos(a + 0.3) * 11, h + 1.3, -Math.sin(a + 0.3) * 11], [0.4, 0.4, 0.4], { mat: "glow" }));
      }
      return parts;
    }
    case "trainTrack":
      return [
        P("box", 0xd9b27c, [0, 0.3, 0], [8.4, 0.6, 3]),
        P("box", 0x9b7b55, [0, 0.62, 0.7], [8.4, 0.05, 0.35]),
        P("box", 0x9b7b55, [0, 0.62, -0.7], [8.4, 0.05, 0.35]),
      ];

    case "dollhouse": {
      const wall = 0xf6c3d0;
      const trim = 0xffffff;
      const parts = [
        // Side walls (the side road runs along x through the house).
        P("box", wall, [0, 3.6, 7], [16, 7.2, 0.6]),
        P("box", wall, [0, 3.6, -7], [16, 7.2, 0.6]),
        // Front and back with a big door each.
        ...[8, -8].flatMap((x) => [
          P("box", wall, [x, 3.6, 5.1], [0.6, 7.2, 3.8]),
          P("box", wall, [x, 3.6, -5.1], [0.6, 7.2, 3.8]),
          P("box", wall, [x, 6.3, 0], [0.6, 1.8, 6.4]),
          P("box", trim, [x + Math.sign(x) * 0.35, 5.3, 0], [0.12, 0.3, 6.6]),
        ]),
        // Ceiling and gable roof hide whatever drives inside.
        P("box", trim, [0, 7.35, 0], [16.6, 0.3, 14.6], { roof: true }),
        P("box", 0xc0392b, [0, 9.6, 3.9], [17.6, 0.6, 8.6], { rot: [-0.55, 0, 0], roof: true }),
        P("box", 0xc0392b, [0, 9.6, -3.9], [17.6, 0.6, 8.6], { rot: [0.55, 0, 0], roof: true }),
        P("box", 0xf6c3d0, [8.4, 9.4, 0], [0.4, 3.6, 12], { roof: true }),
        P("box", 0xf6c3d0, [-8.4, 9.4, 0], [0.4, 3.6, 12], { roof: true }),
        P("box", 0x8e5b3a, [-4, 12.5, 3], [1.8, 3, 1.8], { roof: true }),
      ];
      for (const x of [-4.5, 0, 4.5])
        for (const z of [7.35, -7.35]) {
          parts.push(P("box", 0xfff2b0, [x, 4.2, z], [2, 2, 0.08], { mat: "glow" }));
          parts.push(P("box", trim, [x, 4.2, z * 1.002], [2.3, 0.25, 0.1]));
        }
      return parts;
    }
    case "toyCar":
      return [
        P("box", "accent", [0, 1, 0], [3.8, 1.1, 2.1], { mat: "shiny" }),
        P("box", "accent", [-0.3, 1.9, 0], [2, 0.9, 1.8], { mat: "shiny" }),
        P("box", 0x26334a, [0.75, 1.9, 0], [0.1, 0.7, 1.6], { mat: "shiny" }),
        ...[1.2, -1.2].flatMap((x) => [1.1, -1.1].map((z) => P("cyl", DARK, [x, 0.5, z], [0.5, 0.35, 0.5], { rot: [HALF_PI, 0, 0] }))),
      ];

    case "kitchenTable": {
      const top = 0xd8b07a;
      const parts = [
        P("box", top, [0, 9.6, 0], [40, 1.2, 22], { roof: true }),
        P("box", 0xb98250, [0, 8.6, 9.6], [37, 1, 0.8], { roof: true }),
        P("box", 0xb98250, [0, 8.6, -9.6], [37, 1, 0.8], { roof: true }),
        P("box", 0xb98250, [18.4, 8.6, 0], [0.8, 1, 18], { roof: true }),
        P("box", 0xb98250, [-18.4, 8.6, 0], [0.8, 1, 18], { roof: true }),
        // Table cloth corner and a plate on top.
        P("box", 0xe8452c, [9, 10.25, 3], [12, 0.1, 12], { rot: [0, 0.2, 0], roof: true }),
        P("cyl", 0xf4f1ea, [-6, 10.4, -3], [3, 0.3, 3], { mat: "shiny", roof: true }),
      ];
      for (const x of [17, -17]) for (const z of [8, -8]) parts.push(P("cyl", 0xb98250, [x, 4.5, z], [1.2, 9, 1.2]));
      return parts;
    }
    case "catBowl":
      return [
        P("cyl", 0x2d6cdf, [0, 0.6, 0], [2.4, 1.2, 2.4], { mat: "shiny" }),
        P("cyl", 0x7a4f2a, [0, 1.15, 0], [1.9, 0.2, 1.9]),
        P("dodeca", 0x8a5a33, [0.5, 1.4, 0.3], [0.5, 0.4, 0.5]),
        P("dodeca", 0x8a5a33, [-0.6, 1.4, -0.2], [0.45, 0.35, 0.45]),
      ];
    case "fridge":
      return [
        P("box", 0xf2f4f5, [0, 9, 0], [12, 18, 12], { mat: "shiny" }),
        P("box", 0xc8cdd2, [6.1, 13, 3.5], [0.4, 5, 0.8], { mat: "metal" }),
        P("box", 0xc8cdd2, [6.1, 5, 3.5], [0.4, 3.5, 0.8], { mat: "metal" }),
        P("box", 0xd8dde2, [6.05, 8.5, 0], [0.1, 0.2, 12]),
      ];

    case "tapeTunnel":
      // A huge roll of tape standing on its edge, half sunk into the desk: drive through the hole.
      return [
        P("torus", 0xe8dfc4, [0, 3, 0], [7.5, 7.5, 18], { rot: [0, HALF_PI, 0], mat: "shiny", roof: true }),
        P("ring", 0x9b7b55, [0, 3, 0], [5.6, 5.6, 46], { rot: [0, HALF_PI, 0], roof: true }),
      ];
    case "pencilCup": {
      const parts = [
        P("cyl", 0x34495e, [0, 4, 0], [3, 8, 3], { mat: "metal", canopy: true }),
        P("cyl", 0x2a2a2e, [0, 7.98, 0], [2.7, 0.06, 2.7], { canopy: true }),
      ];
      const cols = [0xf4c430, 0xe8452c, 0x2d6cdf, 0x3f9b4b, 0x9b59d0];
      cols.forEach((c, k) => {
        const a = (k / cols.length) * Math.PI * 2;
        parts.push(P("hex", c, [Math.cos(a) * 1.3, 9.5, Math.sin(a) * 1.3], [0.42, 9, 0.42], { rot: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25], canopy: true }));
      });
      return parts;
    }

    case "bathtub": {
      const enamel = 0xf7f8f6;
      const parts = [
        P("box", enamel, [0, 8.5, 0], [30, 6, 15], { mat: "shiny", roof: true }),
        P("cyl", enamel, [15, 8.5, 0], [7.5, 6, 7.5], { mat: "shiny", roof: true }),
        P("cyl", enamel, [-15, 8.5, 0], [7.5, 6, 7.5], { mat: "shiny", roof: true }),
        P("box", 0xbfe6f0, [0, 11.55, 0], [28, 0.1, 12], { mat: "shiny", roof: true }),
        P("cyl", 0xbfe6f0, [13.5, 11.55, 0], [6, 0.1, 6], { mat: "shiny", roof: true }),
        P("cyl", 0xbfe6f0, [-13.5, 11.55, 0], [6, 0.1, 6], { mat: "shiny", roof: true }),
        P("cyl", 0xc8cdd2, [-19, 13.5, 0], [0.5, 4, 0.5], { mat: "metal", roof: true }),
        P("box", 0xc8cdd2, [-17.6, 15.3, 0], [3, 0.6, 0.6], { mat: "metal", roof: true }),
      ];
      for (const x of [15, -15])
        for (const z of [6.5, -6.5]) {
          parts.push(P("cyl", GOLD, [x, 3.3, z], [0.7, 5.2, 0.7], { mat: "metal" }));
          parts.push(P("ball", GOLD, [x, 1, z], [1.5, 1, 1.5], { mat: "metal" }));
        }
      return parts;
    }
    case "toilet":
      return [
        P("ball", 0xf7f8f6, [0.8, 2.2, 0], [3.2, 2.2, 2.5], { mat: "shiny" }),
        P("ball", 0xe6eef0, [0.9, 4.25, 0], [3, 0.25, 2.3], { mat: "shiny" }),
        P("box", 0xf7f8f6, [-2.3, 4.5, 0], [2, 7, 4.6], { mat: "shiny", canopy: true }),
        P("box", 0xc8cdd2, [-2.3, 8.1, 1.5], [0.8, 0.2, 0.8], { mat: "metal", canopy: true }),
      ];
    case "toiletBrush":
      return [
        P("cyl", 0xf7f8f6, [0, 1.2, 0], [1, 2.4, 1], { mat: "shiny" }),
        P("cyl", 0x2fb3c0, [0, 5, 0], [0.18, 5.5, 0.18], { canopy: true }),
        P("ball", 0x2fb3c0, [0, 7.9, 0], [0.4, 0.4, 0.4], { canopy: true }),
      ];

    case "pineBranches": {
      const parts: Part[] = [];
      const greens = [0x2f6e3b, 0x2a6334, 0x357a40];
      for (let k = 0; k < 7; k++) {
        const x = -14 + k * 4.6;
        const z = Math.sin(k * 1.7) * 3;
        parts.push(P("cone", greens[k % 3], [x, 7 + (k % 2) * 0.8, z], [7.5, 2.2, 7.5], { roof: true }));
        parts.push(P("ball", [0xff5a4f, 0xffd23f, 0x5ab4ff, 0x5cff7a][k % 4], [x + 1.5, 6.6, z - 3], [0.45, 0.45, 0.45], { mat: "glow", roof: true }));
        parts.push(P("ball", PALETTES.ornament![k % 5], [x - 2, 5.6, z + 2.4], [0.9, 0.9, 0.9], { mat: "metal", roof: true }));
      }
      return parts;
    }
    case "nutcracker":
      return [
        P("cyl", 0x1d2a5a, [0, 1.6, 0], [1.3, 3.2, 1.3]),
        P("cyl", 0xc0392b, [0, 4.6, 0], [1.4, 3, 1.4], { canopy: true }),
        P("ball", 0xf3d2b0, [0, 7.1, 0], [1.2, 1.3, 1.2], { canopy: true }),
        P("cyl", DARK, [0, 9, 0], [1.15, 2.6, 1.15], { canopy: true }),
        P("box", GOLD, [1.2, 4.8, 0], [0.2, 2.4, 1.6], { mat: "metal", canopy: true }),
        P("box", 0xffffff, [1.05, 6.6, 0], [0.4, 0.5, 1.4], { canopy: true }),
      ];

    case "bucket":
      return [
        P("pail", "accent", [0, 1.45, 0], [1.6, 2.9, 1.6], { mat: "shiny" }),
        P("torus", "accent", [0, 2.85, 0], [1.56, 1.56, 0.5], { rot: [HALF_PI, 0, 0], mat: "shiny" }),
        P("cyl", SAND, [0, 2.78, 0], [1.42, 0.3, 1.42]),
        P("ball", SAND, [0.2, 2.8, 0.1], [1.15, 0.55, 1.15]),
        // The handle has folded down to one side.
        P("ring", 0xf4f1ea, [0, 2.95, 0.55], [1.62, 1.62, 0.9], { rot: [1.15, 0, 0], mat: "shiny" }),
        P("star", 0xf4f1ea, [1.42, 1.6, 0], [0.55, 0.12, 0.55], { rot: [0, 0, -1.43], mat: "shiny" }),
      ];
    case "shovel":
      return [
        P("cyl", "accent", [-2.4, 0.75, 0], [0.42, 6.4, 0.42], { rot: [0, 0, HALF_PI - 0.05], mat: "shiny" }),
        P("torus", "accent", [-6.1, 0.9, 0], [1, 1, 0.9], { rot: [HALF_PI, 0, 0], mat: "shiny" }),
        P("box", "accent", [2.7, 0.62, 0], [3.6, 0.3, 3], { rot: [0, 0, -0.06], mat: "shiny" }),
        P("box", "accent", [2.5, 0.95, 1.5], [3.4, 0.7, 0.25], { rot: [0, 0, -0.06], mat: "shiny" }),
        P("box", "accent", [2.5, 0.95, -1.5], [3.4, 0.7, 0.25], { rot: [0, 0, -0.06], mat: "shiny" }),
        P("cyl", "accent", [4.5, 0.52, 0], [1.5, 0.3, 1.5], { mat: "shiny" }),
        P("ball", SAND, [3.4, 0.8, 0.2], [2, 0.9, 1.25]),
        P("ball", SAND, [5.6, 0.1, -0.4], [1.6, 0.6, 1.9]),
      ];
    case "sandMould":
      return [
        P("star", "accent", [0, 0.45, 0], [1.35, 0.9, 1.35], { mat: "shiny" }),
        P("star", "accent", [0, 0.95, 0], [0.95, 0.35, 0.95], { mat: "shiny" }),
        P("ball", 0xf4f1ea, [0, 1.15, 0], [0.34, 0.2, 0.34], { mat: "shiny" }),
      ];
    case "sandTower": {
      const parts = [
        P("ball", SAND_DARK, [0, 0.1, 0], [2.7, 0.8, 2.7]),
        P("pail", SAND, [0, 1.7, 0], [1.85, 3.2, 1.85], { rot: [Math.PI, 0.3, 0] }),
        // One side has slid down.
        P("ball", SAND, [1.5, 0.5, 1.2], [1.1, 0.8, 1.2]),
        P("ball", SAND_DARK, [2.3, 0.2, 0.3], [0.7, 0.5, 0.7]),
        P("cyl", 0xc99a62, [0.1, 4.2, 0], [0.09, 2.4, 0.09]),
        P("box", 0xe8452c, [0.65, 5, 0], [1.1, 0.75, 0.06]),
      ];
      for (let i = 0; i < 5; i++) parts.push(P("box", SAND, [Math.cos(i * 1.05) * 1.1, 3.5, Math.sin(i * 1.05) * 1.1], [0.6, 0.6, 0.6], { rot: [0, -i * 1.05, 0] }));
      return parts;
    }
    case "wateringCan": {
      const tin = { mat: "metal" as const };
      return [
        P("cyl", "accent", [-0.6, 2, 0], [2.4, 4, 2.4], tin),
        P("torus", "accent", [-0.6, 4, 0], [2.35, 2.35, 0.6], { ...tin, rot: [HALF_PI, 0, 0] }),
        P("cyl", 0x2f5a78, [-0.6, 3.85, 0], [2.1, 0.1, 2.1], { mat: "shiny" }),
        P("cyl", "accent", [3.1, 2.6, 0], [0.42, 4.6, 0.42], { ...tin, rot: [0, 0, -0.85] }),
        P("cyl", 0xd9a441, [5, 4.3, 0], [1.15, 0.5, 1.15], { ...tin, rot: [0, 0, -0.85] }),
        P("ring", "accent", [-2.9, 2.6, 0], [1.5, 1.7, 2], tin),
      ];
    }
    case "sandGate": {
      const parts: Part[] = [];
      for (const z of [6, -6]) {
        for (const x of [5, -5]) {
          parts.push(P("ball", SAND_DARK, [x, 0, z], [2.5, 0.7, 2.5]));
          parts.push(P("pail", SAND, [x, 4, z], [2, 8, 2], { rot: [Math.PI, 0, 0] }));
          for (let i = 0; i < 6; i++) parts.push(P("box", SAND, [x + Math.cos(i * 1.05) * 1.25, 8.35, z + Math.sin(i * 1.05) * 1.25], [0.7, 0.8, 0.6], { rot: [0, -i * 1.05, 0] }));
          parts.push(P("box", 0x8a6636, [x + Math.sign(x) * 1.72, 5.4, z], [0.12, 1.3, 0.55]));
        }
        // The walls beside the passage, decorated with shells.
        parts.push(P("box", SAND, [0, 2.9, z], [8, 5.8, 1.7]));
        for (const x of [-2.4, -0.2, 2]) parts.push(P("ball", x < -1 ? 0xf6cdb8 : 0xfdf6e8, [x, 3.4, z + Math.sign(z) * 0.9], [0.55, 0.5, 0.2]));
      }
      // The deck over it: this is what gives way.
      parts.push(P("box", SAND, [0, 6.3, 0], [9.2, 1.2, 10.6], { roof: true }));
      for (const x of [4.3, -4.3]) for (const z of [-3.2, -1.1, 1.1, 3.2]) parts.push(P("box", SAND, [x, 7.3, z], [0.8, 0.9, 1], { roof: true }));
      parts.push(P("cyl", 0xc99a62, [0, 9.4, 0], [0.12, 5.2, 0.12], { roof: true }));
      parts.push(P("box", 0x2d6cdf, [1.15, 11.2, 0], [2.2, 1.4, 0.08], { roof: true }));
      return parts;
    }

    case "cow": {
      const white = 0xfaf7f0;
      const black = 0x2b2828;
      const pink = 0xf0a9a6;
      const R = { roof: true };
      const parts = [
        P("ball", white, [0, 11.6, 0], [13.2, 5.6, 7], R),
        P("ball", white, [8.6, 12, 0], [5.4, 5.3, 6.6], R),
        P("ball", white, [-8.6, 12, 0], [5.4, 5.3, 6.6], R),
        // Her patches.
        P("ball", black, [2.6, 12.6, 2.1], [5.2, 4.85, 5.2], R),
        P("ball", black, [-6.4, 12.5, -2], [4.6, 4.95, 4.9], R),
        P("ball", black, [-10.4, 12.3, 2.1], [3.9, 4.3, 4.4], R),
        P("ball", black, [9, 12.6, -2.4], [3.9, 4.85, 4.4], R),
        // The udder, high enough for a truck.
        P("ball", pink, [-5.6, 6.4, 0], [3, 1.5, 2.5], R),
        ...[[-6.6, 1], [-6.6, -1], [-4.6, 1], [-4.6, -1]].map(([x, z]) => P("cyl", 0xe58f8c, [x, 5, z], [0.32, 1, 0.32], R)),
        // Neck and head: she has turned round to see who is tickling her.
        P("ball", white, [14.2, 13.6, 1.6], [4, 3.6, 3.2], { ...R, rot: [0, -0.5, 0.35] }),
        P("ball", black, [17.2, 15.4, 4.2], [2.9, 2.6, 2.5], { ...R, rot: [0, -0.7, 0] }),
        P("ball", white, [18, 15.2, 5], [2.4, 2.1, 1.6], { ...R, rot: [0, -0.7, 0] }),
        P("ball", pink, [18.9, 14.2, 6.4], [1.8, 1.45, 1.6], { ...R, rot: [0, -0.7, 0] }),
        ...[-0.55, 0.55].map((o) => P("ball", 0x8a4a4a, [19.9 + o * 0.6, 14.5, 7.4 - o * 0.7], [0.28, 0.28, 0.28], R)),
        // Eyes, ears, horns.
        ...[[19.2, 4.2], [17, 6.4]].flatMap(([x, z]) => [
          P("ball", 0xffffff, [x, 16.4, z], [0.75, 0.85, 0.75], R),
          P("ball", 0x1e1f24, [x + 0.35, 16.45, z + 0.35], [0.5, 0.58, 0.5], R),
        ]),
        P("ball", black, [18.6, 17, 1.2], [1.1, 0.6, 1.9], { ...R, rot: [0, -0.5, 0] }),
        P("ball", black, [14.6, 17, 5.6], [1.9, 0.6, 1.1], { ...R, rot: [0, -0.9, 0] }),
        P("cone", 0xe8dcc0, [17.9, 18.4, 2.8], [0.55, 2.2, 0.55], { ...R, rot: [0.3, 0, -0.2] }),
        P("cone", 0xe8dcc0, [15.9, 18.4, 4.8], [0.55, 2.2, 0.55], { ...R, rot: [0.5, 0, 0.2] }),
        // Her bell.
        P("torus", 0xb5382c, [14.6, 13.2, 2], [3.5, 3.5, 1.4], { ...R, rot: [0.2, 1.1, 0] }),
        P("pail", 0xf0bd3c, [14, 9.2, 2.5], [1.1, 1.6, 1.1], { ...R, mat: "shiny", rot: [Math.PI, 0, 0] }),
        // The tail swishes to one side.
        P("cyl", white, [-14.4, 10.6, -0.8], [0.4, 7, 0.4], { ...R, rot: [0.15, 0, -0.18] }),
        P("ball", black, [-15.1, 6.8, -1.4], [0.9, 1.7, 0.9], R),
      ];
      const bone = (geo: GeoKey, color: number, a: V3, b: V3, r: number, extra: Partial<Part> = {}) => {
        const l = limb(a, b, r);
        parts.push(P(geo, color, l.pos, l.scale, { ...extra, rot: l.rot }));
      };
      for (const s of [1, -1]) {
        // Front legs: shoulder, forearm, knee, and a slim shin straight down.
        parts.push(P("ball", s > 0 ? white : black, [8.9, 11, s * 4.3], [3.1, 4.4, 2.4], { ...R, rot: [0, 0, -0.15] }));
        bone("taper", s > 0 ? white : black, [8.7, 11.4, s * 4.5], [9.5, 5.3, s * 5.9], 2.05, R);
        parts.push(P("ball", white, [9.58, 5.35, s * 5.92], [1.2, 1.5, 1.14]));
        bone("pail", white, [9.55, 5.2, s * 5.95], [9.35, 1.9, s * 6], 0.96);
        // Hind legs: a heavy haunch, the hock bent backwards, the shin slanting forward again.
        parts.push(P("ball", s > 0 ? black : white, [-8.9, 10.9, s * 4.1], [3.9, 5, 2.8], { ...R, rot: [0, 0, 0.2] }));
        bone("taper", s > 0 ? black : white, [-7.9, 11.2, s * 4.2], [-10.8, 5.5, s * 5.8], 2.5, R);
        parts.push(P("ball", white, [-10.75, 5.55, s * 5.82], [1.28, 1.6, 1.08]));
        parts.push(P("ball", white, [-11.5, 6.2, s * 5.8], [0.55, 1.15, 0.55], { rot: [0, 0, 0.35] }));
        bone("pail", white, [-10.75, 5.4, s * 5.85], [-9.85, 1.9, s * 6], 1);
        for (const x of [9.35, -9.85]) {
          // Fetlock, pastern, the two dewclaws behind, and a cloven hoof.
          parts.push(P("ball", white, [x, 1.95, s * 6], [0.92, 0.95, 0.9]));
          bone("cyl", white, [x, 1.9, s * 6], [x + 0.4, 1, s * 6], 0.8);
          for (const o of [0.52, -0.52]) {
            parts.push(P("ball", black, [x - 0.85, 1.5, s * 6 + o * 0.75], [0.24, 0.34, 0.22]));
            parts.push(P("pail", black, [x + 0.42, 0.55, s * 6 + o], [0.98, 1.1, 0.5], { rot: [Math.PI, o * 0.16, 0] }));
            parts.push(P("ball", black, [x + 1.1, 0.34, s * 6 + o * 0.9], [0.66, 0.34, 0.42]));
          }
        }
      }
      return parts;
    }
    case "barn": {
      const red = 0xc4402f;
      const dark = 0x9c3226;
      const trim = 0xf7f2e6;
      const slate = 0x59606a;
      const parts: Part[] = [];
      for (const z of [9, -9]) {
        parts.push(P("box", red, [0, 3.6, z], [22, 7.2, 0.5]));
        for (let x = -10; x <= 10; x += 2.5) parts.push(P("box", dark, [x, 3.6, z * 1.032], [0.14, 7.2, 0.1]));
        parts.push(P("box", trim, [0, 7, z * 1.035], [22.4, 0.4, 0.2]));
        for (const x of [-6, 0, 6]) {
          parts.push(P("box", 0xfff2b0, [x, 4.4, z * 1.03], [2.2, 2, 0.1], { mat: "glow" }));
          for (const y of [3.3, 5.5]) parts.push(P("box", trim, [x, y, z * 1.04], [2.7, 0.3, 0.14]));
          for (const o of [-1.2, 0, 1.2]) parts.push(P("box", trim, [x + o, 4.4, z * 1.04], [0.24, 2.4, 0.14]));
        }
      }
      for (const x of [11, -11]) {
        const out = Math.sign(x);
        for (const z of [9, -9]) {
          parts.push(P("box", trim, [x, 3.6, z], [1, 7.2, 1]));
          parts.push(P("box", red, [x, 3.6, z * 0.915], [0.5, 7.2, 1.1]));
          // The doors are wide open, with the white cross every barn has.
          parts.push(P("box", dark, [x + out * 2.6, 3, z * 1.01], [4.2, 5.8, 0.3]));
          for (const a of [0.94, -0.94]) parts.push(P("box", trim, [x + out * 2.6, 3, z * 1.035], [6.6, 0.35, 0.12], { rot: [0, 0, a] }));
          for (const y of [0.3, 5.8]) parts.push(P("box", trim, [x + out * 2.6, y, z * 1.035], [4.2, 0.35, 0.14]));
        }
        // Above the door: the lintel, the gable, the hatch of the hayloft.
        parts.push(P("box", red, [x, 7.1, 0], [0.5, 1.6, 17], { roof: true }));
        parts.push(P("gable", red, [x, 7.8, 0], [0.5, 6.4, 9], { roof: true }));
        parts.push(P("box", trim, [x + out * 0.3, 6.4, 0], [0.2, 0.4, 16.4], { roof: true }));
        parts.push(P("box", DARK, [x + out * 0.3, 9.9, 0], [0.16, 2.2, 2.2], { roof: true }));
        parts.push(P("box", 0xe0b84c, [x + out * 0.42, 9.3, 0], [0.2, 1, 2], { roof: true }));
        parts.push(P("box", trim, [x + out * 0.4, 11.2, 0], [0.2, 0.35, 2.7], { roof: true }));
      }
      // Two slopes of slate and a weathercock.
      for (const s of [1, -1]) parts.push(P("box", slate, [0, 10.9, s * 5], [25.5, 0.6, 12.4], { rot: [s * 0.62, 0, 0], roof: true }));
      parts.push(P("box", 0x454b54, [0, 14.45, 0], [25.7, 0.5, 1], { roof: true }));
      parts.push(P("cyl", DARK, [8, 15.8, 0], [0.12, 2.6, 0.12], { roof: true }));
      parts.push(P("ball", GOLD, [8, 17.3, 0], [0.9, 0.7, 0.2], { roof: true, mat: "metal" }));
      parts.push(P("cone", GOLD, [7, 17.8, 0], [0.5, 1, 0.2], { roof: true, mat: "metal", rot: [0, 0, 0.7] }));
      parts.push(P("ball", GOLD, [8.8, 17.9, 0], [0.4, 0.45, 0.2], { roof: true, mat: "metal" }));
      return parts;
    }
    case "hen":
      return [
        P("ball", "accent", [0, 1.55, 0], [1.4, 1.15, 1.05]),
        P("cone", "accent", [-1.35, 2.2, 0], [0.8, 1.5, 0.6], { rot: [0, 0, 0.75] }),
        P("ball", "accent", [0.95, 2.4, 0], [0.6, 0.95, 0.55]),
        P("ball", "accent", [1.15, 3.1, 0], [0.55, 0.55, 0.5]),
        ...[0.85, 1.15, 1.45].map((x, i) => P("ball", 0xd8322a, [x, 3.68 - Math.abs(i - 1) * 0.1, 0], [0.22, 0.3, 0.14])),
        P("ball", 0xd8322a, [1.55, 2.65, 0], [0.18, 0.32, 0.16]),
        P("cone", 0xf2a62e, [1.85, 3.05, 0], [0.2, 0.6, 0.2], { rot: [0, 0, -HALF_PI] }),
        ...[0.4, -0.4].map((z) => P("ball", 0x1e1f24, [1.4, 3.25, z], [0.11, 0.13, 0.11])),
        ...[1, -1].map((s) => P("ball", "accent", [-0.1, 1.65, s * 0.95], [0.85, 0.6, 0.25], { rot: [0, 0, 0.25] })),
        ...[0.45, -0.45].flatMap((z) => [P("cyl", 0xf2a62e, [0.1, 0.3, z], [0.1, 0.7, 0.1]), P("box", 0xf2a62e, [0.3, 0.06, z], [0.7, 0.1, 0.45])]),
      ];
    case "hayBale":
      return [
        P("cyl", 0xdcb552, [0, 1.3, 0], [1.3, 3, 1.3], { rot: [0, 0, HALF_PI] }),
        ...[1.52, -1.52].flatMap((x) => [
          P("cyl", 0xe9cb76, [x, 1.3, 0], [1.1, 0.06, 1.1], { rot: [0, 0, HALF_PI] }),
          P("cyl", 0xc79c3c, [x * 1.02, 1.3, 0], [0.72, 0.06, 0.72], { rot: [0, 0, HALF_PI] }),
          P("cyl", 0xe9cb76, [x * 1.04, 1.3, 0], [0.36, 0.06, 0.36], { rot: [0, 0, HALF_PI] }),
        ]),
        ...[0.8, -0.8].map((x) => P("cyl", 0xb58a32, [x, 1.3, 0], [1.33, 0.12, 1.33], { rot: [0, 0, HALF_PI] })),
      ];
    case "milkCan":
      return [
        P("cyl", 0xc9d0d6, [0, 0.95, 0], [0.85, 1.9, 0.85], { mat: "metal" }),
        P("cone", 0xc9d0d6, [0, 2.3, 0], [0.85, 1.1, 0.85], { mat: "metal" }),
        P("cyl", 0xc9d0d6, [0, 2.45, 0], [0.45, 0.7, 0.45], { mat: "metal" }),
        P("cyl", 0xe3e8ec, [0, 2.85, 0], [0.62, 0.22, 0.62], { mat: "metal" }),
        P("cyl", 0x2d6cdf, [0, 1.1, 0], [0.87, 0.3, 0.87], { mat: "shiny" }),
        ...[0.95, -0.95].map((z) => P("torus", 0xaab2ba, [0, 1.75, z], [0.3, 0.4, 0.3], { mat: "metal", rot: [0, HALF_PI, 0] })),
      ];
    case "tractor":
      return [
        P("box", "accent", [1.7, 2.5, 0], [4.2, 1.7, 1.9], { mat: "shiny" }),
        P("box", 0x26262b, [3.85, 2.4, 0], [0.16, 1.3, 1.5]),
        ...[0.55, -0.55].map((z) => P("ball", 0xfff2b0, [3.9, 2.9, z], [0.2, 0.28, 0.28], { mat: "glow" })),
        P("box", 0x34383f, [0.2, 1.5, 0], [6.4, 0.6, 1.2]),
        P("box", "accent", [-1.7, 2.4, 0], [2.6, 1.3, 2.3], { mat: "shiny" }),
        P("box", 0xbfe0ee, [-1.5, 4.1, 0], [2.3, 2.1, 2.1], { mat: "shiny" }),
        P("box", "accent", [-1.5, 5.3, 0], [2.9, 0.35, 2.7], { mat: "shiny" }),
        P("cyl", 0x3a4048, [2.4, 4.2, 0.55], [0.16, 2, 0.16]),
        ...[1, -1].flatMap((s) => [
          P("cyl", 0x26262b, [-1.8, 2, s * 1.9], [2, 1, 2], { rot: [HALF_PI, 0, 0] }),
          P("cyl", 0xf2c230, [-1.8, 2, s * 2.2], [1.1, 0.5, 1.1], { rot: [HALF_PI, 0, 0] }),
          P("cyl", 0x26262b, [2.9, 1.2, s * 1.5], [1.2, 0.7, 1.2], { rot: [HALF_PI, 0, 0] }),
          P("cyl", 0xf2c230, [2.9, 1.2, s * 1.7], [0.65, 0.4, 0.65], { rot: [HALF_PI, 0, 0] }),
        ]),
      ];
    case "pumpkin":
      return [
        P("ball", "accent", [0, 1, 0], [1.1, 1, 1.1]),
        ...[0, 1, 2, 3, 4, 5].map((i) => P("ball", "accent", [Math.cos(i * 1.047) * 0.55, 1, Math.sin(i * 1.047) * 0.55], [0.68, 0.96, 0.68])),
        P("cyl", 0x5d7a34, [0.05, 2.1, 0], [0.17, 0.6, 0.17], { rot: [0, 0, -0.25] }),
        P("ball", 0x5a8f3a, [0.5, 1.95, 0.35], [0.6, 0.1, 0.45]),
      ];

    case "bridge": {
      // Wooden deck lying on the road, planks across, posts and rails at the barrier line.
      const parts = [P("box", 0xa8794a, [0, 0.022, 0], [30, 0.02, 10.4])];
      for (let x = -14; x <= 14; x += 2) parts.push(P("box", 0x7a5232, [x, 0.033, 0], [0.18, 0.004, 10.4]));
      for (const z of [5.6, -5.6]) {
        parts.push(P("box", 0x8a5a33, [0, 1.5, z], [30.5, 0.4, 0.4]));
        for (let x = -15; x <= 15; x += 5) parts.push(P("cyl", 0x6b4529, [x, 0.9, z], [0.3, 1.8, 0.3]));
      }
      return parts;
    }
    case "stream":
      // Painted by the ground shader (it winds, and it flows).
      return [];
    case "oak":
      return [
        P("cyl", 0x6b4529, [0, 2.4, 0], [1.7, 4.8, 1.7]),
        P("ico", 0x3f7f35, [0, 7.5, 0], [6.5, 4.5, 6.5], { canopy: true }),
        P("ico", 0x4f9043, [2, 9.4, 1.4], [4, 3.2, 4], { canopy: true }),
        P("ico", 0x37702f, [-2.4, 8.8, -1.6], [4.2, 3, 4.2], { canopy: true }),
      ];
  }
}

interface FadingProp {
  x: number;
  y: number;
  radius: number;
  materials: THREE.Material[];
  opacity: number;
  /** A roof fades only while a car is under this (rotated) rectangle. */
  roof?: { cos: number; sin: number; halfL: number; halfW: number; under: number };
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

/** Part placement: prop position + yaw (from the sim) applied to the part's local transform. */
function partMatrix(p: PlacedProp, part: Part): THREE.Matrix4 {
  tmpQ.setFromAxisAngle(Y, p.yaw);
  const off = new THREE.Vector3(...part.pos).multiplyScalar(p.scale).applyQuaternion(tmpQ);
  tmpP.set(p.x + off.x, off.y, -p.y + off.z);
  if (part.rot) {
    tmpE.set(part.rot[0], part.rot[1], part.rot[2]);
    tmpQ2.setFromEuler(tmpE);
    tmpQ.multiply(tmpQ2);
  }
  tmpS.set(part.scale[0] * p.scale, part.scale[1] * p.scale, part.scale[2] * p.scale);
  return tmpM.compose(tmpP, tmpQ, tmpS);
}

/** Resolve "accent" colours: one pick per prop, so a Lego brick and its studs match. */
function resolveColors(kind: PropKind, parts: Part[], rng: () => number): number[] {
  const pal = PALETTES[kind] ?? TOY;
  const main = pal[Math.floor(rng() * pal.length)];
  // Book stacks get a different colour per book.
  const perPart = kind === "books";
  return parts.map((pt) => (pt.color === "accent" ? (perPart ? pal[Math.floor(rng() * pal.length)] : main) : pt.color));
}

/**
 * Props a car can reach are separate meshes so their tall parts can fade
 * when a car is close. Decoration outside the barriers is instanced.
 */
/** A loose object's scene nodes: position/yaw, fall direction, tipping, rolling. */
interface LooseView {
  outer: THREE.Group;
  aim: THREE.Group;
  tip: THREE.Group;
  restore: THREE.Group;
  roll: THREE.Group;
  /** Half the object's height and how far it sinks once lying on its side. */
  half: number;
  drop: number;
  ball: boolean;
  /** Alive: waddles while it walks. */
  walks: boolean;
  /** 0 = standing, 1 = lying. */
  fall: number;
  rolled: number;
  radius: number;
}

const tmpAxis = new THREE.Vector3();
const tmpRoll = new THREE.Quaternion();

/** Waddling: steps per metre (radians) and how far it leans (radians) at a brisk pace. */
const STEPS = 5;
const LEAN = 0.13;

export class PropsView {
  readonly group = new THREE.Group();
  private fading: FadingProp[] = [];
  /** Loose objects by their index in `track.props`. */
  private loose = new Map<number, LooseView>();

  constructor(track: Track) {
    const rng = mulberry32(1234);
    const instanced = new Map<string, { geo: GeoKey; mat: MatKey; items: { m: THREE.Matrix4; c: THREE.Color }[] }>();

    track.props.forEach((p, index) => {
      const parts = partsFor(p.kind);
      const colors = resolveColors(p.kind, parts, rng);
      // Random decoration makes way for the theme motif and scenes.
      if (isScatterDecor(track, index) && inClearing(track, p.x, p.y, propExtent(p.kind, p.scale))) return;
      if (p.dynamic) {
        this.addLoose(p, index, parts, colors);
      } else if (p.reachable) {
        const fadeMats: THREE.Material[] = [];
        const roofOpacity = PROP_ROOFS[p.kind]?.opacity ?? 1;
        const under = PROP_ROOFS[p.kind]?.under;
        const roofMats: THREE.Material[] = [];
        parts.forEach((part, idx) => {
          const mat = material(part.mat ?? "matte", colors[idx]);
          const mesh = new THREE.Mesh(GEOS[part.geo], mat);
          partMatrix(p, part).decompose(mesh.position, mesh.quaternion, mesh.scale);
          mesh.castShadow = p.solid || !!part.roof;
          mesh.receiveShadow = true;
          if (part.roof) {
            // Drawn after the cars; see-through roofs let them shimmer through.
            mesh.renderOrder = 4;
            if (roofOpacity < 1) {
              mat.transparent = true;
              mat.opacity = roofOpacity;
              mat.depthWrite = false;
            }
            if (under !== undefined) {
              // Top parts first: each pixel shows only the uppermost layer, so no seams where parts overlap.
              mesh.renderOrder = 4 + (20 - part.pos[1] - part.scale[1] / 2) / 100;
              mat.depthFunc = THREE.LessDepth;
              mat.transparent = true;
              roofMats.push(mat);
            }
          }
          this.group.add(mesh);
          if (part.canopy) fadeMats.push(mat);
        });
        if (roofMats.length) {
          const legs = PROP_SHAPES[p.kind];
          this.fading.push({
            x: p.x,
            y: p.y,
            radius: 0,
            materials: roofMats,
            opacity: 1,
            // The roof reaches over its legs: 7 m at the ends, 1 m at the sides.
            roof: {
              cos: Math.cos(p.yaw),
              sin: Math.sin(p.yaw),
              halfL: (Math.max(...legs.map((l) => l[0])) + 7) * p.scale,
              halfW: (Math.max(...legs.map((l) => l[1])) + 1) * p.scale,
              under: under!,
            },
          });
        }
        if (fadeMats.length) {
          const radius = p.kind === "tree" || p.kind === "pine" ? 3.2 * p.scale : propExtent(p.kind, p.scale) + 1;
          this.fading.push({ x: p.x, y: p.y, radius, materials: fadeMats, opacity: 1 });
        }
      } else {
        parts.forEach((part, idx) => {
          const mat = part.mat ?? "matte";
          const key = `${part.geo}|${mat}`;
          let entry = instanced.get(key);
          if (!entry) instanced.set(key, (entry = { geo: part.geo, mat, items: [] }));
          const c = new THREE.Color(colors[idx]);
          if (mat === "matte") c.offsetHSL(0, 0, (rng() - 0.5) * 0.05);
          entry.items.push({ m: partMatrix(p, part).clone(), c });
        });
      }
    });

    for (const { geo, mat, items: all } of instanced.values())
      for (const items of regions(track, all, ({ m }) => ({ x: m.elements[12], y: -m.elements[14] }))) {
        const mesh = new THREE.InstancedMesh(GEOS[geo], material(mat, 0xffffff), items.length);
        items.forEach((it, i) => {
          mesh.setMatrixAt(i, it.m);
          mesh.setColorAt(i, it.c);
        });
        mesh.castShadow = mat !== "glow";
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
  }

  /**
   * A loose object as nested groups, so it can slide and spin (outer), fall
   * over the way it was pushed (aim + tip) and roll like a ball (roll).
   */
  private addLoose(p: PlacedProp, index: number, parts: Part[], colors: number[]): void {
    const outer = new THREE.Group();
    const aim = new THREE.Group();
    const tip = new THREE.Group();
    const restore = new THREE.Group();
    const roll = new THREE.Group();
    const body = new THREE.Group();
    outer.add(aim);
    aim.add(tip);
    tip.add(restore);
    restore.add(roll);
    roll.add(body);
    const local = { ...p, x: 0, y: 0, yaw: 0 };
    parts.forEach((part, idx) => {
      const mesh = new THREE.Mesh(GEOS[part.geo], material(part.mat ?? "matte", colors[idx]));
      partMatrix(local, part).decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      body.add(mesh);
    });
    const box = new THREE.Box3().setFromObject(body);
    const height = Math.max(0.1, box.max.y - Math.max(0, box.min.y));
    const half = height / 2;
    const radius = propExtent(p.kind, p.scale);
    const ball = PROP_DYNAMICS[p.kind]?.rolls === "ball";
    // Spin and fall around the middle of the object, not its foot.
    tip.position.y = half;
    body.position.y = -half;
    outer.position.set(p.x, 0, -p.y);
    outer.rotation.y = p.yaw;
    this.group.add(outer);
    this.loose.set(index, {
      outer,
      aim,
      tip,
      restore,
      roll,
      half,
      drop: Math.max(0, half - Math.min(radius, half)),
      ball,
      walks: PROP_DYNAMICS[p.kind]?.walks !== undefined,
      fall: 0,
      rolled: 0,
      radius: Math.max(0.2, radius),
    });
  }

  /** Puts loose objects where the sim has them (interpolated between ticks). */
  sync(props: DynProp[], alpha: number, dt: number): void {
    for (const d of props) {
      const v = this.loose.get(d.index);
      if (!v) continue;
      const x = lerp(d.prev.x, d.x, alpha);
      const y = lerp(d.prev.y, d.y, alpha);
      v.outer.position.set(x, 0, -y);
      if (v.ball) {
        // Balls roll: turn around the axis across the direction of travel.
        const dist = d.rolled - v.rolled;
        v.rolled = d.rolled;
        const sp = Math.hypot(d.vx, d.vy);
        if (dist > 1e-4 && sp > 1e-4) {
          tmpAxis.set(-d.vy / sp, 0, -d.vx / sp);
          tmpRoll.setFromAxisAngle(tmpAxis, dist / v.radius);
          v.roll.quaternion.premultiply(tmpRoll);
        }
      } else {
        v.outer.rotation.y = lerpAngle(d.prev.yaw, d.yaw, alpha);
        if (v.walks) {
          const way = d.rolled - Math.hypot(d.x - d.prev.x, d.y - d.prev.y) * (1 - alpha);
          v.roll.rotation.x = Math.sin(way * STEPS) * LEAN * Math.min(1, Math.hypot(d.vx, d.vy) / 2);
        }
      }
      if (d.tipped && v.fall < 1) {
        if (v.fall === 0) {
          // Fall direction relative to the object, fixed at the moment it tipped.
          const a = d.tipDir - (v.ball ? 0 : d.yaw);
          v.aim.rotation.y = a;
          v.restore.rotation.y = -a;
        }
        v.fall = Math.min(1, v.fall + dt / 0.3);
        // Ease in like something heavy falling over.
        const e = v.fall * v.fall;
        v.tip.rotation.z = (-Math.PI / 2) * e;
        v.tip.position.y = v.half - v.drop * e;
      } else if (!d.tipped && v.fall > 0) {
        v.fall = 0;
        v.tip.rotation.z = 0;
        v.tip.position.y = v.half;
      }
    }
  }

  /** Fade tall parts that would hide a car. */
  update(cars: { x: number; y: number }[], dt: number): void {
    const k = 1 - Math.exp(-10 * dt);
    for (const f of this.fading) {
      let hide = false;
      for (const c of cars) {
        const dx = c.x - f.x;
        const dy = c.y - f.y;
        if (f.roof) {
          // Fades a moment before the car's nose dives under it.
          const { cos, sin, halfL, halfW } = f.roof;
          if (Math.abs(dx * cos + dy * sin) < halfL + 5 && Math.abs(dy * cos - dx * sin) < halfW + 1) {
            hide = true;
            break;
          }
          continue;
        }
        if (Math.abs(dx) < f.radius + 3 && Math.abs(dy) < f.radius + 3 && Math.hypot(dx, dy) < f.radius + 2.5) {
          hide = true;
          break;
        }
      }
      const target = hide ? (f.roof?.under ?? 0.28) : 1;
      if (Math.abs(f.opacity - target) < 0.005) continue;
      f.opacity += (target - f.opacity) * k;
      for (const m of f.materials) {
        m.opacity = f.opacity;
        const seeThrough = !!f.roof || f.opacity < 0.99;
        // Three.js bakes "opaque" into the shader: without this the opacity has no effect.
        if (m.transparent !== seeThrough) m.needsUpdate = true;
        m.transparent = seeThrough;
        m.depthWrite = !!f.roof || !m.transparent;
      }
    }
  }
}
