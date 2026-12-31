import * as THREE from "three";
import type { CarShape, CarTuning } from "@mini-racer/sim";
import { carLook, type CarLook, type Layout, type Part, type PartMat, type WheelSpec } from "@mini-racer/sim";
import { std } from "./util";

/**
 * Builds a car from its look (see carLook.ts in the sim) in two levels of detail:
 * "race" is the simple toy model for the track, "showroom" the detailed
 * low-poly model for the workshop. Both use the same parts table.
 */

export type Detail = "race" | "showroom";

export interface CarModel {
  readonly group: THREE.Group;
  /** Tips and bounces in corners (race) or wobbles on the turntable. */
  readonly body: THREE.Group;
  readonly frontWheels: THREE.Object3D[];
  readonly flames: THREE.Mesh[];
  /** Tuning parts and wheels by id (for the pop-in animation in the workshop). */
  readonly parts: Map<string, THREE.Object3D>;
  readonly look: CarLook;
  setColor(color: number): void;
  getColor(): number;
  dispose(): void;
}

// ---------- Shared geometry and materials ----------

const GEO = {
  race: {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
    cone: new THREE.ConeGeometry(1, 1, 8),
    sphere: new THREE.IcosahedronGeometry(1, 1),
    tyre: new THREE.CylinderGeometry(1, 1, 1, 10),
  },
  showroom: {
    box: chamferBox(1, 1, 1, 0.12),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    cone: new THREE.ConeGeometry(1, 1, 10),
    sphere: new THREE.IcosahedronGeometry(1, 1),
    tyre: new THREE.CylinderGeometry(1, 1, 1, 14),
  },
};

/** A box with chamfered edges, centred on the origin (the low-poly "detailed" look). */
function chamferBox(w: number, h: number, d: number, b: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hw = w / 2 - b;
  const hh = h / 2 - b;
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, hh);
  s.lineTo(-hw, hh);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return g;
}

/** A side profile (x, y points) extruded across the car, with chamfered edges. */
function profile(points: [number, number][], width: number, bevel = 0.06): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  g.translate(0, 0, -(width - 2 * bevel) / 2);
  return g;
}

const MATS: Record<Exclude<PartMat, "body">, THREE.MeshStandardMaterial> = {
  dark: std(0x1e1f24),
  carbon: std(0x2a2c33, { roughness: 0.5 }),
  chrome: std(0xd7dce2, { roughness: 0.25, metalness: 0.6 }),
  accent: std(0xf2c94c, { roughness: 0.45 }),
  red: std(0xd8322a),
  white: std(0xf5f3ee),
  flame: std(0xff8a1f, { emissive: 0xff6a00, emissiveIntensity: 1.2 }),
  wood: std(0xb07a45),
  card: std(0xc9a46a),
  waffle: std(0xd9a35b),
  pink: std(0xf6a6c8),
  sprinkle: std(0x2fb7b0),
};
const SPRINKLES = [std(0xe8452c), std(0x2fb7b0), std(0xf2c94c), std(0x9b59d0), std(0xf5f3ee)];
const GLASS = std(0x26334a, { roughness: 0.3, metalness: 0.2 });
const GLASS_SEE = std(0x3a5070, { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 });
const HEAD = std(0xfff2b0, { emissive: 0xfff2b0, emissiveIntensity: 0.4 });
const TAIL = std(0xd8322a, { emissive: 0xd8322a, emissiveIntensity: 0.3 });
const SEAT = std(0x3b3530);
const TYRE = std(0x1e1f24, { roughness: 0.9 });
const RIM_SILVER = 0xc9ced6;
const rimMats = new Map<number, THREE.MeshStandardMaterial>();
function rimMat(c: number): THREE.MeshStandardMaterial {
  let m = rimMats.get(c);
  if (!m) rimMats.set(c, (m = std(c, { roughness: 0.35, metalness: 0.4 })));
  return m;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], size: [number, number, number], rot?: [number, number, number]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.scale.set(...size);
  if (rot) m.rotation.set(...rot);
  return m;
}

// ---------- Body ----------

interface Kit {
  box(mat: THREE.Material, pos: [number, number, number], size: [number, number, number], rot?: [number, number, number]): THREE.Mesh;
  cyl(mat: THREE.Material, pos: [number, number, number], size: [number, number, number], rot?: [number, number, number]): THREE.Mesh;
  cone(mat: THREE.Material, pos: [number, number, number], size: [number, number, number], rot?: [number, number, number]): THREE.Mesh;
  sphere(mat: THREE.Material, pos: [number, number, number], size: [number, number, number]): THREE.Mesh;
}

function kit(detail: Detail): Kit {
  const g = GEO[detail];
  return {
    box: (m, p, s, r) => mesh(g.box, m, p, s, r),
    cyl: (m, p, s, r) => mesh(g.cyl, m, p, s, r),
    cone: (m, p, s, r) => mesh(g.cone, m, p, s, r),
    sphere: (m, p, s) => mesh(g.sphere, m, p, s),
  };
}

/** The simple race body (the classic toy look). `b` tips in corners, `frame` stays level with the wheels. */
function raceBody(shape: CarShape, A: Layout, mat: THREE.Material, b: THREE.Group, frame: THREE.Group): void {
  const k = kit("race");
  const { L, W, H, y0 } = A;
  switch (shape) {
    case "hatch":
      b.add(k.box(mat, [0, y0 + H / 2, 0], [L, H, W]));
      b.add(k.box(GLASS, [-0.35, y0 + H + 0.3, 0], [2.0, 0.6, W - 0.2]));
      b.add(k.box(mat, [-0.35, y0 + H + 0.62, 0], [1.8, 0.08, W - 0.3]));
      break;
    case "soapbox":
      b.add(k.box(MATS.wood, [0, y0 + H / 2, 0], [L, H, W]));
      b.add(k.box(mat, [L / 2 - 0.3, y0 + H / 2 + 0.05, 0], [0.6, H + 0.1, W + 0.05]));
      b.add(k.sphere(mat, [-0.3, y0 + H + 0.35, 0], [0.38, 0.38, 0.38]));
      b.add(k.cyl(MATS.white, [0.4, y0 + H + 0.01, 0], [0.35, 0.02, 0.35]));
      break;
    case "muscle":
      b.add(k.box(mat, [0, y0 + H / 2, 0], [L, H, W]));
      b.add(k.box(GLASS, [-0.55, y0 + H + 0.25, 0], [1.7, 0.5, W - 0.25]));
      b.add(k.box(MATS.white, [0.9, y0 + H + 0.005, 0.28], [2.2, 0.02, 0.22]));
      b.add(k.box(MATS.white, [0.9, y0 + H + 0.005, -0.28], [2.2, 0.02, 0.22]));
      break;
    case "truck":
      b.add(k.box(MATS.dark, [0, y0 + 0.2, 0], [L, 0.4, W - 0.2]));
      b.add(k.box(mat, [L / 2 - 0.8, y0 + 0.4 + 0.6, 0], [1.6, 1.2, W]));
      b.add(k.box(GLASS, [L / 2 - 0.05, y0 + 1.25, 0], [0.12, 0.5, W - 0.3]));
      b.add(k.box(MATS.white, [-0.75, y0 + 0.4 + 0.75, 0], [3.0, 1.5, W]));
      b.add(k.box(mat, [-0.75, y0 + 1.15, W / 2 + 0.01], [2.6, 0.3, 0.02]));
      b.add(k.box(mat, [-0.75, y0 + 1.15, -W / 2 - 0.01], [2.6, 0.3, 0.02]));
      break;
    case "icecream":
      b.add(k.box(MATS.white, [0, y0 + H / 2, 0], [L, H, W]));
      b.add(k.box(mat, [0, y0 + 0.3, 0], [L + 0.02, 0.35, W + 0.02]));
      b.add(k.box(GLASS, [L / 2 - 0.02, y0 + H * 0.7, 0], [0.06, 0.5, W - 0.3]));
      b.add(k.cone(MATS.waffle, [-0.4, y0 + H + 0.55, 0], [0.45, 1.1, 0.45], [0, 0, Math.PI]));
      b.add(k.sphere(mat, [-0.4, y0 + H + 1.25, 0], [0.6, 0.6, 0.6]));
      break;
    case "rocket":
      rocketCommon(k, A, mat, b);
      break;
    case "kart":
      kartFrame(k, A, mat, frame);
      kartDriver(k, A, mat, b);
      break;
  }
  if (shape !== "rocket" && shape !== "kart") lights(k, A, b, false);
}

function rocketCommon(k: Kit, A: Layout, mat: THREE.Material, b: THREE.Group): void {
  const { L, W, H, y0 } = A;
  b.add(k.box(mat, [-0.3, y0 + H / 2, 0], [L - 1.2, H, W]));
  b.add(k.cone(mat, [L / 2 - 0.6, y0 + H / 2, 0], [W / 2, 1.4, H * 0.9], [0, 0, -Math.PI / 2]));
  b.add(k.box(GLASS, [0.2, y0 + H + 0.15, 0], [1.0, 0.3, 0.8]));
  b.add(k.box(MATS.dark, [-L / 2 + 0.6, y0 + H + 0.45, 0], [0.7, 0.9, 0.08]));
  b.add(k.box(MATS.dark, [-L / 2 + 0.6, y0 + H / 2, W / 2 + 0.25], [0.7, 0.08, 0.5]));
  b.add(k.box(MATS.dark, [-L / 2 + 0.6, y0 + H / 2, -W / 2 - 0.25], [0.7, 0.08, 0.5]));
  b.add(k.cone(MATS.flame, [-L / 2 - 0.25, y0 + H / 2, 0], [0.3, 0.7, 0.3], [0, 0, Math.PI / 2]));
}

/** Everything of a kart is out in the open: floor, bumpers and engine. It has no springs, see kartDriver. */
function kartFrame(k: Kit, A: Layout, mat: THREE.Material, b: THREE.Group): void {
  const { L, W, y0, front, rear } = A;
  b.add(k.box(MATS.dark, [0, y0 + 0.03, 0], [L - 0.3, 0.06, 0.62]));
  // Nose, side boxes and the shield in front of the steering wheel.
  b.add(k.box(mat, [front - 0.14, y0 + 0.08, 0], [0.28, 0.14, W + 0.06]));
  b.add(k.box(mat, [0.5, y0 + 0.26, 0], [0.4, 0.06, 0.34], [0, 0, -0.75]));
  for (const s of [-1, 1]) b.add(k.box(mat, [-0.02, y0 + 0.11, s * (W / 2 - 0.13)], [0.88, 0.2, 0.26]));
  b.add(k.box(MATS.dark, [rear + 0.05, y0 + 0.14, 0], [0.1, 0.12, W]));
  // Axles.
  for (const s of [-1, 1]) b.add(k.cyl(MATS.chrome, [s * A.axle, A.wheel, 0], [0.035, W, 0.035], [Math.PI / 2, 0, 0]));
  // Engine on the right.
  b.add(k.box(MATS.dark, [-0.5, y0 + 0.32, 0.45], [0.36, 0.3, 0.26]));
  b.add(k.cyl(MATS.dark, [0.17, y0 + 0.44, 0], [0.16, 0.035, 0.16], [0, 0, 0.95]));
}

/** Seat, driver and helmet: all of a kart that leans in the corners. */
function kartDriver(k: Kit, { y0 }: Layout, mat: THREE.Material, b: THREE.Group): void {
  b.add(k.box(SEAT, [-0.32, y0 + 0.12, 0], [0.5, 0.12, 0.46]));
  b.add(k.box(SEAT, [-0.58, y0 + 0.36, 0], [0.09, 0.5, 0.46], [0, 0, 0.2]));
  b.add(k.box(MATS.white, [-0.38, y0 + 0.42, 0], [0.28, 0.5, 0.4], [0, 0, 0.15]));
  for (const s of [-1, 1]) {
    b.add(k.box(MATS.white, [-0.08, y0 + 0.5, s * 0.21], [0.46, 0.1, 0.1], [0, 0, -0.25]));
    b.add(k.box(MATS.white, [0.15, y0 + 0.17, s * 0.13], [0.7, 0.13, 0.14], [0, 0, 0.08]));
  }
  b.add(k.sphere(mat, [-0.42, y0 + 0.84, 0], [0.21, 0.22, 0.2]));
  b.add(k.box(GLASS, [-0.26, y0 + 0.86, 0], [0.12, 0.1, 0.28]));
}

function lights(k: Kit, A: Layout, b: THREE.Group, framed: boolean): void {
  for (const sz of [1, -1]) {
    const z = sz * (A.W / 2 - 0.3);
    b.add(k.box(HEAD, [A.front + 0.01, A.y0 + 0.35, z], [0.05, 0.18, 0.32]));
    b.add(k.box(TAIL, [A.rear - 0.01, A.y0 + 0.35, z], [0.05, 0.16, 0.32]));
    if (framed) {
      b.add(k.box(MATS.chrome, [A.front, A.y0 + 0.35, z], [0.04, 0.24, 0.4]));
      b.add(k.box(MATS.dark, [A.rear, A.y0 + 0.35, z], [0.04, 0.22, 0.4]));
    }
  }
}

/** Seats and a steering wheel, seen through the glass. */
function cockpit(k: Kit, b: THREE.Group, x: number, y: number, W: number, seats = 2): void {
  for (let i = 0; i < seats; i++) {
    const z = seats === 1 ? 0 : (i === 0 ? 1 : -1) * W * 0.22;
    b.add(k.box(SEAT, [x - 0.15, y + 0.12, z], [0.35, 0.22, 0.42]));
    b.add(k.box(SEAT, [x - 0.32, y + 0.4, z], [0.1, 0.5, 0.4], [0, 0, 0.15]));
  }
  b.add(k.cyl(MATS.dark, [x + 0.35, y + 0.38, seats === 1 ? 0 : W * 0.22], [0.15, 0.04, 0.15], [0, 0, 1.1]));
}

/** The detailed workshop body: chamfered panels, glass you can see through, trim. */
function showroomBody(shape: CarShape, A: Layout, mat: THREE.Material, b: THREE.Group, frame: THREE.Group): void {
  const k = kit("showroom");
  const { L, W, H, y0, top } = A;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, 0);
    b.add(o);
    return o;
  };
  switch (shape) {
    case "hatch": {
      add(profile([[-1.95, y0 + 0.05], [1.95, y0 + 0.05], [1.98, y0 + 0.42], [1.7, top], [-1.9, top], [-1.98, y0 + 0.4]], W, 0.07), mat);
      add(profile([[-1.5, top], [0.95, top], [0.3, top + 0.62], [-1.35, top + 0.62]], W - 0.24, 0.04), GLASS_SEE);
      b.add(k.box(mat, [-0.5, top + 0.66, 0], [1.85, 0.09, W - 0.28]));
      for (const s of [-1, 1]) b.add(k.box(mat, [0.62, top + 0.3, s * (W / 2 - 0.13)], [0.08, 0.64, 0.06], [0, 0, 0.75]));
      cockpit(k, b, -0.3, top - 0.1, W);
      b.add(k.box(MATS.dark, [1.98, y0 + 0.3, 0], [0.05, 0.18, 0.8]));
      b.add(k.box(MATS.white, [-1.98, y0 + 0.2, 0], [0.04, 0.14, 0.5]));
      for (const s of [-1, 1]) {
        b.add(k.box(mat, [0.75, top + 0.1, s * (W / 2 + 0.1)], [0.15, 0.1, 0.18]));
        b.add(k.box(MATS.dark, [-0.25, y0 + H * 0.55, s * (W / 2 + 0.005)], [0.04, H * 0.7, 0.01]));
      }
      lights(k, A, b, true);
      break;
    }
    case "soapbox": {
      b.add(k.box(MATS.wood, [0, y0 + H / 2, 0], [L, H, W]));
      for (let i = 0; i < 4; i++) b.add(k.box(MATS.dark, [-1.1 + i * 0.75, y0 + H + 0.005, 0], [0.02, 0.01, W - 0.1]));
      b.add(k.box(mat, [L / 2 - 0.3, y0 + H / 2 + 0.05, 0], [0.6, H + 0.1, W + 0.05]));
      b.add(k.box(MATS.accent, [-0.3, y0 + H + 0.2, 0], [0.45, 0.4, 0.55]));
      b.add(k.sphere(mat, [-0.3, y0 + H + 0.62, 0], [0.38, 0.38, 0.38]));
      b.add(k.box(GLASS, [-0.05, y0 + H + 0.62, 0], [0.12, 0.16, 0.5]));
      b.add(k.cyl(MATS.white, [0.55, y0 + H + 0.01, 0], [0.3, 0.02, 0.3]));
      b.add(k.cyl(MATS.dark, [0.2, y0 + H + 0.35, 0], [0.16, 0.04, 0.16], [0, 0, 1.2]));
      for (const s of [-1, 1]) b.add(k.box(MATS.accent, [-0.1, y0 + H + 0.3, s * 0.28], [0.4, 0.1, 0.1]));
      break;
    }
    case "muscle": {
      add(profile([[-2.2, y0 + 0.05], [2.2, y0 + 0.05], [2.23, y0 + 0.4], [2.05, top], [-2.12, top], [-2.23, y0 + 0.38]], W, 0.07), mat);
      add(profile([[-1.55, top], [0.35, top], [-0.2, top + 0.5], [-1.3, top + 0.5]], W - 0.26, 0.04), GLASS_SEE);
      b.add(k.box(mat, [-0.75, top + 0.53, 0], [1.15, 0.08, W - 0.3]));
      for (const s of [-1, 1]) {
        b.add(k.box(MATS.white, [0.9, top + 0.01, s * 0.28], [2.3, 0.02, 0.22]));
        b.add(k.box(MATS.white, [-0.75, top + 0.58, s * 0.28], [1.1, 0.02, 0.22]));
        b.add(k.box(mat, [0.15, top + 0.1, s * (W / 2 + 0.1)], [0.15, 0.1, 0.18]));
      }
      for (let i = 0; i < 4; i++) b.add(k.box(MATS.chrome, [2.22, y0 + 0.18 + i * 0.07, 0], [0.04, 0.03, 0.9]));
      cockpit(k, b, -0.6, top - 0.15, W);
      lights(k, A, b, true);
      break;
    }
    case "truck": {
      b.add(k.box(MATS.dark, [0, y0 + 0.2, 0], [L, 0.4, W - 0.2]));
      b.add(k.box(mat, [L / 2 - 0.8, y0 + 1.0, 0], [1.6, 1.2, W]));
      b.add(k.box(GLASS_SEE, [L / 2 - 0.02, y0 + 1.25, 0], [0.1, 0.55, W - 0.25]));
      for (const s of [-1, 1]) {
        b.add(k.box(GLASS_SEE, [1.6, y0 + 1.28, s * (W / 2)], [0.7, 0.45, 0.05]));
        b.add(k.box(MATS.dark, [L / 2 + 0.05, y0 + 1.3, s * (W / 2 + 0.15)], [0.06, 0.35, 0.12]));
      }
      cockpit(k, b, 1.6, y0 + 0.75, W);
      b.add(k.box(MATS.white, [-0.75, y0 + 1.15, 0], [3.0, 1.5, W]));
      for (const s of [-1, 1]) b.add(k.box(mat, [-0.75, y0 + 1.15, s * (W / 2 + 0.01)], [2.6, 0.3, 0.02]));
      b.add(k.box(MATS.accent, [L / 2 - 0.8, y0 + 1.63, 0], [0.2, 0.06, W - 0.4]));
      b.add(k.box(MATS.dark, [L / 2 + 0.01, y0 + 0.65, 0], [0.04, 0.35, 1.1]));
      lights(k, A, b, true);
      break;
    }
    case "icecream": {
      b.add(k.box(MATS.white, [0, y0 + H / 2, 0], [L, H, W]));
      b.add(k.box(mat, [0, y0 + 0.3, 0], [L + 0.02, 0.35, W + 0.02]));
      b.add(k.box(GLASS_SEE, [L / 2 - 0.02, y0 + H * 0.7, 0], [0.06, 0.55, W - 0.3]));
      cockpit(k, b, 1.5, y0 + 0.5, W);
      // Serving hatch with a striped awning.
      b.add(k.box(MATS.dark, [-0.6, y0 + H * 0.68, W / 2 + 0.005], [1.4, 0.55, 0.02]));
      for (let i = 0; i < 6; i++)
        b.add(k.box(i % 2 ? MATS.white : MATS.pink, [-1.2 + i * 0.24, y0 + H + 0.02 - 0.1, W / 2 + 0.2], [0.24, 0.05, 0.4], [0.35, 0, 0]));
      b.add(k.cone(MATS.waffle, [-0.4, top + 0.55, 0], [0.45, 1.1, 0.45], [0, 0, Math.PI]));
      b.add(k.sphere(mat, [-0.4, top + 1.25, 0], [0.6, 0.6, 0.6]));
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        b.add(k.box(SPRINKLES[i % SPRINKLES.length], [-0.4 + Math.cos(a) * 0.42, top + 1.4 + (i % 3) * 0.08, Math.sin(a) * 0.42], [0.12, 0.03, 0.04], [0, a, 0.4]));
      }
      b.add(k.sphere(MATS.accent, [0.9, top + 0.12, 0], [0.12, 0.12, 0.12]));
      lights(k, A, b, true);
      break;
    }
    case "rocket": {
      const tube = new THREE.Mesh(GEO.showroom.cyl, mat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(-0.3, y0 + H / 2, 0);
      tube.scale.set(H * 0.62, L - 1.2, W / 2);
      b.add(tube);
      b.add(k.cone(mat, [L / 2 - 0.6, y0 + H / 2, 0], [W / 2, 1.4, H * 0.62], [0, 0, -Math.PI / 2]));
      b.add(k.sphere(GLASS_SEE, [0.2, y0 + H, 0], [0.55, 0.3, 0.38]));
      b.add(k.box(SEAT, [0.05, y0 + H - 0.02, 0], [0.3, 0.18, 0.3]));
      b.add(k.box(MATS.dark, [-L / 2 + 0.6, y0 + H + 0.45, 0], [0.7, 0.9, 0.08]));
      for (const s of [-1, 1]) b.add(k.box(MATS.dark, [-L / 2 + 0.6, y0 + H / 2, s * (W / 2 + 0.25)], [0.7, 0.08, 0.5]));
      b.add(k.cone(MATS.flame, [-L / 2 - 0.25, y0 + H / 2, 0], [0.3, 0.7, 0.3], [0, 0, Math.PI / 2]));
      for (let i = 0; i < 3; i++) b.add(k.cyl(MATS.white, [-1.2 + i * 0.6, y0 + H / 2, 0], [H * 0.64, 0.05, W / 2 + 0.01], [0, 0, Math.PI / 2]));
      break;
    }
    case "kart": {
      kartFrame(k, A, mat, frame);
      kartDriver(k, A, mat, b);
      b.add(k.box(MATS.accent, [-0.42, y0 + 1.05, 0], [0.2, 0.02, 0.06]));
      // Steering column, race number, pedals, gloves, cooling fins and the frame around it all.
      frame.add(k.cyl(MATS.chrome, [0.36, y0 + 0.26, 0], [0.02, 0.5, 0.02], [0, 0, 0.95]));
      frame.add(k.box(MATS.white, [0.52, y0 + 0.29, 0], [0.24, 0.05, 0.22], [0, 0, -0.75]));
      for (const s of [-1, 1]) {
        frame.add(k.box(MATS.chrome, [0.72, y0 + 0.14, s * 0.14], [0.03, 0.16, 0.08], [0, 0, 0.3]));
        frame.add(k.box(MATS.dark, [-0.38, y0 + 0.36, s * 0.25], [0.4, 0.05, 0.03]));
        frame.add(k.cyl(MATS.chrome, [A.front - 0.24, y0 + 0.2, s * 0.36], [0.02, 0.3, 0.02], [0, 0, Math.PI / 2]));
        frame.add(k.box(MATS.white, [-0.02, y0 + 0.215, s * (W / 2 - 0.13)], [0.6, 0.01, 0.1]));
        frame.add(k.sphere(MATS.dark, [0.13, y0 + 0.46, s * 0.17], [0.06, 0.06, 0.06]));
      }
      for (let i = 0; i < 4; i++) frame.add(k.box(MATS.chrome, [-0.62 + i * 0.08, y0 + 0.49, 0.45], [0.02, 0.05, 0.24]));
      break;
    }
  }
}

// ---------- Wheels and parts ----------

function buildWheel(w: WheelSpec, detail: Detail): THREE.Group {
  const g = new THREE.Group();
  const geo = GEO[detail];
  const tyre = new THREE.Mesh(geo.tyre, TYRE);
  tyre.rotation.x = Math.PI / 2;
  tyre.scale.set(w.r, w.w, w.r);
  g.add(tyre);
  const side = Math.sign(w.z) || 1;
  const face = (r: number, mat: THREE.Material, out: number, depth = 0.02) => {
    const d = new THREE.Mesh(geo.cyl, mat);
    d.rotation.x = Math.PI / 2;
    d.scale.set(r, depth, r);
    d.position.z = side * (w.w / 2 + out);
    g.add(d);
    return d;
  };
  if (w.whitewall) face(w.r * 0.86, MATS.white, 0.004);
  if (w.stripe) {
    // A thin red ring on the sidewall, not a red wheel.
    face(w.r * 0.92, MATS.red, 0.004);
    face(w.r * 0.84, TYRE, 0.006);
  }
  if (w.spokes) {
    face(w.r * 0.94, rimMat(w.rim ?? RIM_SILVER), 0.006, 0.01);
    face(w.r * 0.82, TYRE, 0.009, 0.01);
    const n = detail === "showroom" ? 8 : 4;
    for (let i = 0; i < n; i++) {
      const s = new THREE.Mesh(geo.box, rimMat(w.rim ?? RIM_SILVER));
      s.position.z = side * (w.w / 2 + 0.012);
      s.rotation.z = (i / n) * Math.PI;
      s.scale.set(w.r * 1.7, 0.03, 0.01);
      g.add(s);
    }
    return g;
  }
  const rimColor = w.rim ?? (detail === "showroom" ? RIM_SILVER : null);
  if (rimColor !== null) {
    face(w.r * 0.58, rimMat(rimColor), 0.008, 0.02);
    if (detail === "showroom") {
      face(w.r * 0.42, TYRE, 0.02, 0.01);
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(geo.box, rimMat(rimColor));
        s.position.z = side * (w.w / 2 + 0.027);
        s.rotation.z = (i / 5) * Math.PI * 2;
        s.position.x = Math.cos(s.rotation.z) * w.r * 0.22;
        s.position.y = Math.sin(s.rotation.z) * w.r * 0.22;
        s.scale.set(w.r * 0.44, 0.07, 0.015);
        g.add(s);
      }
      face(w.r * 0.12, MATS.chrome, 0.035, 0.02);
    }
  }
  return g;
}

function partMaterial(p: Part, body: THREE.Material): THREE.Material {
  if (p.mat === "body") return body;
  if (p.mat === "sprinkle") return SPRINKLES[p.id.length % SPRINKLES.length];
  return MATS[p.mat];
}

function buildPart(p: Part, detail: Detail, body: THREE.Material): THREE.Mesh {
  return mesh(GEO[detail][p.shape], partMaterial(p, body), p.pos, p.size, p.rot);
}

// ---------- Assembly ----------

export function buildCarModel(shape: CarShape, color: number, tuning: CarTuning, detail: Detail): CarModel {
  const look = carLook(shape, tuning);
  const A = look.layout;
  const bodyMat = std(color, detail === "showroom" ? { roughness: 0.4, metalness: 0.1 } : { roughness: 0.55 });
  const group = new THREE.Group();
  const body = new THREE.Group();
  // Bigger rear tyres tilt the body nose-down around the front axle.
  const lifted = (parent: THREE.Group): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.x = A.axle;
    pivot.rotation.z = -Math.atan2(look.rearLift, 2 * A.axle);
    const inner = new THREE.Group();
    inner.position.x = -A.axle;
    pivot.add(inner);
    parent.add(pivot);
    return inner;
  };
  const inner = lifted(body);
  // Mud flaps hang next to the wheels: they stay put when the body tips, or they would dip into the ground. So does all of a kart but its driver.
  const chassis = lifted(group);

  if (detail === "showroom") showroomBody(shape, A, bodyMat, inner, chassis);
  else raceBody(shape, A, bodyMat, inner, chassis);

  const parts = new Map<string, THREE.Object3D>();
  const flames: THREE.Mesh[] = [];
  for (const p of look.parts) {
    if (p.showroom && detail !== "showroom") continue;
    const m = buildPart(p, detail, bodyMat);
    (p.id.startsWith("flap") || shape === "kart" ? chassis : inner).add(m);
    parts.set(p.id, m);
    if (p.flame) flames.push(m);
  }

  const frontWheels: THREE.Object3D[] = [];
  for (const w of look.wheels) {
    const pivotW = new THREE.Group();
    pivotW.position.set(w.x, w.r, w.z);
    pivotW.add(buildWheel(w, detail));
    group.add(pivotW);
    parts.set(`wheel:${w.id}`, pivotW);
    if (w.front) frontWheels.push(pivotW);
  }
  group.add(body);
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  for (const f of flames) f.castShadow = false;

  return {
    group,
    body,
    frontWheels,
    flames,
    parts,
    look,
    setColor: (c) => bodyMat.color.setHex(c),
    getColor: () => bodyMat.color.getHex(),
    dispose: () => bodyMat.dispose(),
  };
}

/** Disposes geometry created just for one model (shared geometry stays). */
export function disposeProfiles(model: CarModel): void {
  const shared = new Set<THREE.BufferGeometry>([...Object.values(GEO.race), ...Object.values(GEO.showroom)]);
  model.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !shared.has(m.geometry)) m.geometry.dispose();
  });
}
