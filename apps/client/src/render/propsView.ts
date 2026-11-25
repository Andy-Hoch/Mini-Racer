import * as THREE from "three";
import { mulberry32, propExtent, type PlacedProp, type PropKind, type Track } from "@mini-racer/sim";

type GeoKey = "cyl" | "hex" | "cone" | "ico" | "ball" | "dodeca" | "box" | "torus";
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
};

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
};

const WOOD = 0xc99a62;
const DARK = 0x2a2a2e;
const GOLD = 0xd4af37;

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
        P("box", "accent", [0, 1.5, 0], [3, 3, 3]),
        P("box", 0xfff4dc, [0, 3.01, 0], [2.3, 0.04, 2.3]),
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
      return [P("cyl", 0x8a5a33, [0, 11, 0], [0.9, 22, 0.9], { canopy: true })];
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
  }
}

interface FadingProp {
  x: number;
  y: number;
  radius: number;
  materials: THREE.Material[];
  opacity: number;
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
export class PropsView {
  readonly group = new THREE.Group();
  private fading: FadingProp[] = [];

  constructor(track: Track) {
    const rng = mulberry32(1234);
    const instanced = new Map<string, { geo: GeoKey; mat: MatKey; items: { m: THREE.Matrix4; c: THREE.Color }[] }>();

    for (const p of track.props) {
      const parts = partsFor(p.kind);
      const colors = resolveColors(p.kind, parts, rng);
      if (p.reachable) {
        const fadeMats: THREE.Material[] = [];
        parts.forEach((part, idx) => {
          const mat = material(part.mat ?? "matte", colors[idx]);
          const mesh = new THREE.Mesh(GEOS[part.geo], mat);
          partMatrix(p, part).decompose(mesh.position, mesh.quaternion, mesh.scale);
          mesh.castShadow = p.solid;
          mesh.receiveShadow = true;
          this.group.add(mesh);
          if (part.canopy) fadeMats.push(mat);
        });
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
    }

    for (const { geo, mat, items } of instanced.values()) {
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

  /** Fade tall parts that would hide a car. */
  update(cars: { x: number; y: number }[], dt: number): void {
    const k = 1 - Math.exp(-10 * dt);
    for (const f of this.fading) {
      let hide = false;
      for (const c of cars) {
        const dx = c.x - f.x;
        const dy = c.y - f.y;
        if (Math.abs(dx) < f.radius + 3 && Math.abs(dy) < f.radius + 3 && Math.hypot(dx, dy) < f.radius + 2.5) {
          hide = true;
          break;
        }
      }
      const target = hide ? 0.28 : 1;
      if (Math.abs(f.opacity - target) < 0.005) continue;
      f.opacity += (target - f.opacity) * k;
      for (const m of f.materials) {
        m.opacity = f.opacity;
        m.transparent = f.opacity < 0.99;
        m.depthWrite = !m.transparent;
      }
    }
  }
}
