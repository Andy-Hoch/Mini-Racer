import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { planBeach, type BeachLandmarkKind, type Dune, type Spot } from "./beachLayout";
import { SAILS } from "./boats";
import { bakeGeometry, bakeStill, Kit, pickOf, type Rng } from "./kit";
import type { Block } from "./plots";
import { decorPlan } from "./themeDecor";
import { boats, crowd, gantry, garage, houses, stand } from "./townKit";

/**
 * The beach, the dunes and the resort around Beach-City, purely visual (see
 * beachLayout for where everything stands), in a handful of draw calls.
 */
const PI = Math.PI;
const WALLS = [0xffffff, 0xfdf6e8, 0xe4eff5, 0xfbe6d0, 0xf3f0ea, 0xd9e8e6];
const ROOFS = [0xb9553a, 0x5a6672, 0xc4694a, 0x6f7a84];
/** Everybody comes in orange. */
const SHIRTS = [0xf47a1c, 0xf47a1c, 0xff8f2e, 0xf47a1c, 0xe86a10, 0xf4f1ea, 0x2456a6];
const HOLIDAY = [0xf47a1c, 0xf4f1ea, 0x2fb7b0, 0xf2d06a, 0xe8452c, 0x4f8fd0, 0xf6a6c8];
const CLOTH = [0xe8452c, 0xf47a1c, 0x2f8fc0, 0xf2c94c, 0x2fb7b0, 0xf4f1ea];

const UP = new THREE.Vector3(0, 1, 0);

/** One model at many spots; `tints` colour its white parts. */
function many(model: THREE.BufferGeometry, spots: Spot[], tints?: number[], shadow = true): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(model, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach((p, i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.z, -p.y), q.setFromAxisAngle(UP, p.rot), new THREE.Vector3(p.s, p.s, p.s)));
    if (tints) mesh.setColorAt(i, new THREE.Color(tints[(i * 5) % tints.length]));
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** A dune of radius and height 1 with the profile of duneHeight; sand at the foot, grass on top. */
function duneModel(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const RINGS = 7;
  const SEG = 18;
  const pos: number[] = [0, 1, 0];
  const col: number[] = [];
  const idx: number[] = [];
  const sand = new THREE.Color(0xdfca97);
  const grass = new THREE.Color(0x9ba863);
  const c = new THREE.Color();
  const paint = (u: number) => c.copy(sand).lerp(grass, Math.min(1, Math.max(0, (0.8 - u) * 1.7 + (rng() - 0.5) * 0.9)) * 0.8).toArray(col, col.length);
  paint(0.2);
  for (let r = 1; r <= RINGS; r++)
    for (let s = 0; s < SEG; s++) {
      const u = r / RINGS;
      const a = ((s + (r % 2) * 0.5) / SEG) * PI * 2;
      pos.push(Math.cos(a) * u, (1 - u * u) ** 2, Math.sin(a) * u);
      if (r === RINGS) sand.toArray(col, col.length);
      else paint(u);
    }
  const at = (r: number, s: number) => (r === 0 ? 0 : 1 + (r - 1) * SEG + (s % SEG));
  for (let s = 0; s < SEG; s++) idx.push(0, at(1, s + 1), at(1, s));
  for (let r = 1; r < RINGS; r++)
    for (let s = 0; s < SEG; s++) {
      // Every other ring is turned by half a step.
      const [a, b, d, e] = [at(r, s), at(r, s + 1), at(r + 1, s), at(r + 1, s + 1)];
      if (r % 2) idx.push(a, b, e, a, e, d);
      else idx.push(a, b, d, b, e, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function dunes(list: Dune[]): THREE.Object3D[] {
  const kinds = 3;
  return Array.from({ length: kinds }, (_, kind) => {
    const mine = list.filter((_d, i) => i % kinds === kind);
    const mesh = new THREE.InstancedMesh(duneModel(kind * 13 + 5), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), mine.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    mine.forEach((d, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(d.x, -0.04, -d.y), q.setFromAxisAngle(UP, d.rot), new THREE.Vector3(d.rx, d.h, d.ry))));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  });
}

// ---------- Small things (x forward, z sideways) ----------

const tuft = (rng: Rng) => {
  const k = new Kit();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2 + rng();
    const lean = 0.25 + rng() * 0.35;
    k.add(new THREE.ConeGeometry(0.07, 0.8 + rng() * 0.5, 3, 1, true), pickOf(rng, [0x8f9e52, 0xa9b36a, 0x7c8d49, 0xc3bd7c]), Math.cos(a) * 0.24, 0.42, -Math.sin(a) * 0.24, a, {}, 0, -lean);
  }
  return k.g;
};

const shrub = (rng: Rng) => {
  const k = new Kit();
  for (const [x, z, r] of [[0, 0, 0.85], [0.75, 0.3, 0.6], [-0.6, 0.45, 0.65], [0.1, -0.7, 0.55]]) k.add(new THREE.IcosahedronGeometry(r, 0), pickOf(rng, [0x5f7f4a, 0x6d8c55, 0x7b9660]), x, r * 0.62, z, rng() * 3);
  // Sea buckthorn: orange berries.
  for (let i = 0; i < 12; i++) {
    const a = rng() * PI * 2;
    k.add(new THREE.OctahedronGeometry(0.1, 0), 0xf28a1c, Math.cos(a) * 0.75, 0.75 + rng() * 0.45, Math.sin(a) * 0.65);
  }
  return k.g;
};

/** Hooded wicker chair; looks along x. The striped cloth takes the tint. */
const beachChair = () => {
  const k = new Kit();
  k.box(1.1, 0.55, 1.5, 0xf6f1e4, 0, 0);
  k.box(0.35, 1.9, 1.6, 0xf6f1e4, -0.55, 0);
  k.box(1.1, 0.14, 1.6, 0xf6f1e4, -0.15, 0, 1.85);
  for (const s of [-1, 1]) k.box(0.95, 1.1, 0.1, 0xf6f1e4, -0.15, s * 0.76, 0.8);
  k.box(0.85, 0.16, 1.3, 0xffffff, 0.05, 0, 0.55);
  k.box(0.14, 1.1, 1.3, 0xffffff, -0.34, 0, 0.7);
  for (const z of [-0.45, 0, 0.45]) k.box(1.12, 0.03, 0.2, 0xffffff, -0.15, z, 1.99);
  return k.g;
};

/** A parasol with two towels, somebody lying on one of them. */
const parasol = () => {
  const k = new Kit();
  k.cyl(0.05, 2.2, 0xf4f1ea, 0, 0, 0, {}, 5);
  for (let i = 0; i < 8; i++) {
    const wedge = new THREE.ConeGeometry(1.5, 0.55, 2, 1, true, (i / 8) * PI * 2, PI / 4);
    k.add(wedge, i % 2 ? 0xffffff : 0xf6f1e4, 0, 2.2, 0);
  }
  k.add(new THREE.ConeGeometry(1.46, 0.5, 8), 0xffffff, 0, 2.17, 0);
  for (const s of [-1, 1]) k.box(1.9, 0.05, 0.85, s > 0 ? 0xffffff : 0xf4f1ea, 0.7, s * 0.8);
  k.box(0.75, 0.2, 0.36, 0x2f6f9f, 0.75, 0.8, 0.05);
  k.box(0.75, 0.16, 0.34, 0xe0a87e, 1.3, 0.8, 0.05);
  k.ball(0.17, 0x7a4a2a, 0.2, 0.2, 0.8);
  return k.g;
};

const person = () => {
  const k = new Kit();
  k.box(0.26, 0.75, 0.36, 0x4a5a72, 0, 0);
  k.box(0.32, 0.68, 0.5, 0xffffff, 0, 0, 0.72);
  k.ball(0.2, 0xe6b68e, 0, 1.6, 0);
  return k.g;
};

// ---------- Landmarks (x along the block, z towards its back) ----------

const LANDMARKS: Record<BeachLandmarkKind, (b: Block, rng: Rng) => THREE.Group> = {
  lighthouse() {
    const k = new Kit();
    k.cyl(4.2, 1.2, 0xd8d0bf, 0, 0, 0, {}, 12);
    for (let i = 0; i < 6; i++) k.add(new THREE.CylinderGeometry(2.45 - i * 0.2, 2.65 - i * 0.2, 3.4, 14), i % 2 ? 0xf7f5ef : 0xd8322a, 0, 2.9 + i * 3.4, 0);
    k.cyl(2.2, 0.4, 0x3a4048, 0, 0, 21.6, {}, 14);
    k.cyl(1.1, 2, 0xffe9a0, 0, 0, 22, {}, 10);
    k.cone(1.7, 1.6, 0xd8322a, 0, 0, 24, 12);
    k.box(6, 3, 4.4, 0xf7f5ef, 5, 1.4);
    k.box(6.5, 0.4, 5, 0xb9553a, 5, 1.4, 3);
    return k.g;
  },
  watertower() {
    const k = new Kit();
    k.add(new THREE.CylinderGeometry(2.6, 3.4, 15, 10), 0xb06a4a, 0, 7.5, 0);
    for (let i = 0; i < 4; i++) k.box(0.7, 2, 0.4, 0x3f5a6b, 0, 2.75, 3 + i * 3);
    k.add(new THREE.CylinderGeometry(4.6, 3.2, 2, 10), 0xe9e0cf, 0, 16, 0);
    k.cyl(4.6, 5, 0xc27c58, 0, 0, 17, {}, 10);
    k.cone(5.2, 3.6, 0x55616c, 0, 0, 22, 10);
    return k.g;
  },
  /** From the beach out to sea (along x). */
  pier(b, rng) {
    const k = new Kit();
    const deck = 1.8;
    k.box(b.w, 0.35, b.d - 1.6, 0xb98a5c, 0, 0, deck);
    for (let x = -b.w / 2 + 2; x < b.w / 2; x += 6) for (const s of [-1, 1]) k.cyl(0.22, deck + 1.4, 0x7a5c3e, x, s * (b.d / 2 - 1.2), -1.2, {}, 6);
    for (const s of [-1, 1]) {
      k.box(b.w, 0.1, 0.1, 0xf4f1ea, 0, s * (b.d / 2 - 0.9), deck + 1.3);
      for (let x = -b.w / 2; x <= b.w / 2; x += 3) k.box(0.1, 1, 0.1, 0xf4f1ea, x, s * (b.d / 2 - 0.9), deck + 0.35);
    }
    // The pavilion at the far end: glass, a round roof, flags.
    const x = b.w / 2 - 9;
    k.cyl(9, 0.5, 0xb98a5c, x, 0, deck - 0.1, {}, 16);
    k.cyl(6.4, 3.2, 0xbfe0ea, x, 0, deck + 0.4, {}, 12);
    for (let i = 0; i < 12; i++) k.box(0.25, 3.2, 0.25, 0xf4f1ea, x + Math.cos((i / 6) * PI) * 6.4, Math.sin((i / 6) * PI) * 6.4, deck + 0.4);
    k.cone(7.8, 2.6, 0xf47a1c, x, 0, deck + 3.6, 12);
    k.cyl(1.6, 1.4, 0xf4f1ea, x, 0, deck + 5.4, {}, 8);
    k.cone(2.1, 1.4, 0xf47a1c, x, 0, deck + 6.8, 8);
    for (let i = 0; i < 7; i++) {
      const px = -b.w / 2 + 8 + i * 9;
      k.cyl(0.06, 3.4, 0xe6e8ea, px, (i % 2 ? 1 : -1) * (b.d / 2 - 0.9), deck + 0.3, {}, 5);
      k.box(1.1, 0.6, 0.05, pickOf(rng, CLOTH), px + 0.55, (i % 2 ? 1 : -1) * (b.d / 2 - 0.9), deck + 3);
    }
    return k.g;
  },
  /** Beach bar on stilts with a terrace towards the sea. */
  bar(b, rng) {
    const k = new Kit();
    const roof = pickOf(rng, [0x2f8fc0, 0xf47a1c, 0x2fb7b0]);
    k.box(b.w, 0.5, b.d, 0xc49a6c, 0, 0);
    k.box(b.w * 0.6, 2.8, b.d * 0.5, 0xf7f5ef, 0, b.d * 0.2, 0.5);
    k.box(b.w * 0.5, 1.2, 0.2, 0x3f5a6b, 0, -b.d * 0.06, 1.5);
    k.box(b.w * 0.66, 0.3, b.d * 0.62, roof, 0, b.d * 0.18, 3.3);
    k.box(b.w * 0.5, 0.7, 0.15, roof, 0, -b.d * 0.12, 3.6);
    for (const x of [-6, -3.6, -1.2, 1.2, 3.6, 6]) {
      k.cyl(0.42, 0.06, 0xf4f1ea, x, -b.d * 0.33, 1.25, {}, 8);
      k.cyl(0.05, 2.2, 0xf4f1ea, x, -b.d * 0.33, 0.5, {}, 5);
      k.cone(1.15, 0.5, x % 2.4 === 0 ? 0xf4f1ea : roof, x, -b.d * 0.33, 2.6, 8);
    }
    return k.g;
  },
  volleyball(b) {
    const k = new Kit();
    for (const s of [-1, 1]) {
      k.box(b.w - 1, 0.04, 0.12, 0x2456a6, 0, s * (b.d / 2 - 0.6));
      k.box(0.12, 0.04, b.d - 1.2, 0x2456a6, s * (b.w / 2 - 0.5), 0);
      k.cyl(0.09, 2.6, 0xf47a1c, 0, s * (b.d / 2 - 0.4), 0, {}, 6);
    }
    k.box(0.05, 0.8, b.d - 0.8, 0xf4f1ea, 0, 0, 1.7);
    for (const [x, z, c] of [[-4, -1.6, 0xf47a1c], [-5.6, 1.8, 0xf47a1c], [3.6, 1.2, 0x2f8fc0], [5.8, -1.8, 0x2f8fc0]]) {
      k.box(0.26, 0.75, 0.36, 0xe0a87e, x, z);
      k.box(0.32, 0.68, 0.5, c, x, z, 0.72);
      k.ball(0.2, 0xe6b68e, x, 1.6, z);
    }
    k.ball(0.17, 0xf2d06a, 1.2, 3, 0.4);
    return k.g;
  },
  lifeguard() {
    const k = new Kit();
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.18, 2, 0.18, 0xf4f1ea, x, z);
    k.box(2.6, 0.2, 2.6, 0xc49a6c, 0, 0, 1.9);
    k.box(1.9, 1.7, 1.8, 0xf2c94c, 0, 0.2, 2.1);
    k.box(1.3, 0.7, 0.1, 0x3f5a6b, 0, -0.72, 2.8);
    k.box(2.5, 0.2, 2.5, 0xd8322a, 0, 0, 3.8);
    k.box(0.7, 0.08, 2.8, 0xc49a6c, 0, 2.2, 0.9).rotation.x = 0.75;
    k.cyl(0.05, 2, 0xe6e8ea, 1, 1, 4, {}, 5);
    k.box(0.9, 0.5, 0.05, 0xd8322a, 1.45, 1, 5.4);
    return k.g;
  },
  truck(b, rng) {
    const k = new Kit();
    const c = pickOf(rng, [0xd8322a, 0x2456a6, 0x2fb7b0, 0xf47a1c, 0x3f9b4b]);
    k.box(b.w - 2.6, 2.9, 2.5, 0xf4f1ea, -1.3, 0, 0.8);
    k.box(b.w - 2.5, 0.8, 2.55, c, -1.3, 0, 1.5);
    k.box(2, 2.6, 2.4, c, b.w / 2 - 1, 0, 0.6);
    k.box(0.1, 0.9, 2, 0x2f4555, b.w / 2 + 0.02, 0, 1.9);
    for (const x of [-4, -2.8, 1.4, 4.2]) for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10), 0x26262b, x, 0.5, s * 1.15, 0, {}, PI / 2);
    return k.g;
  },
};

export function buildBeach(t: Track): THREE.Group {
  const rng = mulberry32(78);
  const plan = planBeach(t, decorPlan(t).clearings);
  const at = (g: THREE.Group, b: Block) => {
    g.position.set(b.x, 0, -b.y);
    g.rotation.y = b.yaw;
    return g;
  };
  const still = [
    ...plan.landmarks.map((l) => at(LANDMARKS[l.kind](l, rng), l)),
    ...plan.garages.map((b, i) => at(garage(b, i), b)),
    ...plan.stands.map((b) => at(stand(b), b)),
    gantry(t),
  ];
  const g = new THREE.Group();
  g.add(
    ...dunes(plan.dunes),
    ...houses(plan.hotels, rng, WALLS, ROOFS),
    bakeStill(still),
    crowd(plan.stands, rng, SHIRTS),
    many(bakeGeometry(tuft(rng)), plan.tufts, undefined, false),
    many(bakeGeometry(shrub(rng)), plan.shrubs),
    many(bakeGeometry(beachChair()), plan.chairs, CLOTH),
    many(bakeGeometry(parasol()), plan.parasols, CLOTH),
    many(bakeGeometry(person()), plan.people, HOLIDAY),
    ...boats(plan.boats, SAILS),
  );
  return g;
}
