import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { bakeGeometry, bakeStill, Kit, pickOf, type Rng } from "./kit";
import { planCity, type CityPlan } from "./monacoLayout";
import type { Block } from "./plots";
import { inClearing, decorPlan } from "./themeDecor";
import { boats, crowd, gantry, garage, houses, stand } from "./townKit";

/**
 * The town around the Monaco track, purely visual (see monacoLayout for where
 * everything stands): houses, casino, hotel, chapel, pool, garages,
 * grandstands, palms and boats, merged into a handful of draw calls.
 */
const PI = Math.PI;
const WALLS = [0xfff4de, 0xffe6bd, 0xffd6ae, 0xffe0d2, 0xffcdb6, 0xfffaf0, 0xffedb8, 0xf8d6c8];
const TILES = [0xc8683f, 0xb95a38, 0xd07a4c, 0xc06a4a];
const SHIRTS = [0xe8452c, 0xf4f1ea, 0xf4f1ea, 0xf2b134, 0x2d6cdf, 0x3f9b4b, 0xf6a6c8];

// ---------- Landmarks (x along the block, z towards its back) ----------

const CREAM = 0xf3e6c8;
const COPPER = 0x6fae9a;
const GOLD = 0xe0b64a;

function casino(b: Block): THREE.Group {
  const k = new Kit();
  k.box(b.w, 8, b.d, CREAM, 0, 0);
  k.box(b.w + 0.8, 0.6, b.d + 0.8, 0xfff6e0, 0, 0, 8);
  k.box(b.w * 0.7, 2.4, b.d * 0.6, COPPER, 0, 1, 8.6);
  for (let i = -5; i <= 5; i++) k.box(1.5, 4.6, 0.3, 0x5c7280, (i * b.w) / 12, -b.d / 2, 1.6);
  k.box(13, 10.5, 4, CREAM, 0, -b.d / 2);
  k.box(5, 6, 0.4, 0x6b4a2a, 0, -b.d / 2 - 2);
  for (const s of [-1, 1]) {
    k.box(4.6, 14.5, 4.6, CREAM, s * 8.6, -b.d / 2 + 0.6);
    k.box(5.4, 0.5, 5.4, 0xfff6e0, s * 8.6, -b.d / 2 + 0.6, 14.5);
    k.cone(3, 4, COPPER, s * 8.6, -b.d / 2 + 0.6, 15, 4).rotation.y = PI / 4;
    k.ball(0.5, GOLD, s * 8.6, 19.3, -b.d / 2 + 0.6, { metalness: 0.5, roughness: 0.3 });
  }
  k.cyl(2, 0.4, GOLD, 0, -b.d / 2 - 0.2, 10.5, { metalness: 0.5, roughness: 0.3 }, 20);
  k.ball(4.6, COPPER, 0, 10.4, 2).scale.y = 0.8;
  // Forecourt: steps, a round flower bed with a fountain.
  k.box(16, 0.3, 3, 0xe5dcc8, 0, -b.d / 2 - 3.4);
  return k.g;
}

function hotel(b: Block): THREE.Group {
  const k = new Kit();
  for (let f = 0; f < 5; f++) {
    const y = f * 3.2;
    k.box(b.w - f * 1.6, 2.7, b.d - f * 0.7, 0xfbf6ea, 0, f * 0.35, y);
    k.box(b.w - f * 1.6 + 1, 0.4, b.d - f * 0.7 + 1.4, 0xe3d6bd, 0, f * 0.35, y + 2.7);
    for (let x = -b.w / 2 + 2.5 + f * 0.8; x < b.w / 2 - 1.5 - f * 0.8; x += 3) k.box(1.7, 1.7, 0.2, 0x4a7186, x, -b.d / 2 + f * 0.7 - 0.05, y + 0.6);
  }
  k.box(14, 0.2, 5, 0x4fc3dc, -6, 1.6, 16.1);
  for (const x of [6, 10, 14]) k.cone(1.6, 0.8, 0xf4f1ea, x, 1.4, 17.4, 8);
  return k.g;
}

function chapel(b: Block): THREE.Group {
  const k = new Kit();
  k.box(b.w, 6, b.d, 0xf4e2bd, 0, 0);
  const roof = k.add(new THREE.CylinderGeometry(0.01, b.d * 0.62, 3, 4, 1), 0xb95a38, 0, 7.5, 0, PI / 4);
  roof.scale.x = 1.45;
  k.box(3.2, 11, 3.2, 0xf8ecd0, -b.w / 2 + 1, 0);
  k.cone(2.5, 3, 0xb95a38, -b.w / 2 + 1, 0, 11, 4).rotation.y = PI / 4;
  k.box(0.2, 1.6, 0.2, GOLD, -b.w / 2 + 1, 0, 14);
  k.box(0.2, 0.2, 1, GOLD, -b.w / 2 + 1, 0, 14.9);
  k.box(0.3, 3, 1.8, 0x6b4a2a, -b.w / 2 - 0.65, 0);
  k.cyl(1, 0.2, 0x4a7186, 0, -b.d / 2, 3, {}, 12).rotation.x = PI / 2;
  return k.g;
}

function pool(b: Block, rng: Rng): THREE.Group {
  const k = new Kit();
  k.box(b.w, 0.25, b.d, 0xefe5d0, 0, 0);
  k.box(b.w - 14, 0.08, b.d - 13, 0x3fc0dd, -2, 0, 0.25);
  for (let i = -3; i <= 3; i++) k.box(b.w - 14, 0.03, 0.16, 0x1f86ad, -2, i * 1.7, 0.33);
  k.cyl(3.2, 0.08, 0x3fc0dd, b.w / 2 - 5, 0, 0.25, {}, 18);
  for (const x of [-1.2, 1.2]) k.cyl(0.14, 6, 0xf4f1ea, -b.w / 2 + 3 + x * 0.6, 0, 0.2);
  k.box(4.2, 0.2, 1.2, 0x2456a6, -b.w / 2 + 4.4, 0, 6);
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const x = -b.w / 2 + 6 + rng() * (b.w - 12);
    const z = s * (b.d / 2 - 1.8 - rng() * 1.6);
    if (i % 3) k.box(1.7, 0.3, 0.6, pickOf(rng, [0xf4f1ea, 0xf2b134, 0x2fb7b0]), x, z, 0.25, rng() * 0.4);
    else k.cone(1.4, 0.7, pickOf(rng, [0xd8322a, 0xf4f1ea, 0x2456a6, 0xf2b134]), x, z, 2, 8);
  }
  return k.g;
}

function palms(plan: CityPlan["palms"]): THREE.InstancedMesh {
  const k = new Kit();
  for (let i = 0; i < 5; i++) k.cyl(0.24 - i * 0.015, 1.15, i % 2 ? 0x8a6a48 : 0x9a7a55, 0.03 * i * i, 0, i * 1.1, {}, 6);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2;
    // Two pieces per frond: out, then drooping.
    const c = i % 2 ? 0x3f8a3c : 0x57a04a;
    k.add(new THREE.BoxGeometry(1.5, 0.09, 0.5), c, 0.5 + Math.cos(a) * 0.75, 5.75, -Math.sin(a) * 0.75, a, {}, 0, 0.25);
    k.add(new THREE.BoxGeometry(1.3, 0.08, 0.38), c, 0.5 + Math.cos(a) * 1.95, 5.5, -Math.sin(a) * 1.95, a, {}, 0, -0.5);
  }
  k.ball(0.4, 0x8a6a48, 0.5, 5.6, 0);
  const mesh = new THREE.InstancedMesh(bakeGeometry(k.g), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }), plan.length);
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  plan.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, -p.y), q.setFromAxisAngle(up, p.rot), new THREE.Vector3(p.s, p.s, p.s))));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function buildMonaco(t: Track): THREE.Group {
  const rng = mulberry32(77);
  const plan = planCity(t, decorPlan(t).clearings);
  const at = (g: THREE.Group, b: Block) => {
    g.position.set(b.x, 0, -b.y);
    g.rotation.y = b.yaw;
    return g;
  };
  const still = [
    ...plan.landmarks.map((l) => at(l.kind === "casino" ? casino(l) : l.kind === "hotel" ? hotel(l) : l.kind === "chapel" ? chapel(l) : pool(l, rng), l)),
    ...plan.garages.map((b, i) => at(garage(b, i), b)),
    ...plan.stands.map((b) => at(stand(b), b)),
    gantry(t),
  ];
  const g = new THREE.Group();
  g.add(...houses(plan.houses, rng, WALLS, TILES), bakeStill(still), crowd(plan.stands, rng, SHIRTS), palms(plan.palms.filter((p) => !inClearing(t, p.x, p.y, 2))), ...boats(plan.boats));
  return g;
}
