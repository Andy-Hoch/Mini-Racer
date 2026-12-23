import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, type Track } from "@mini-racer/sim";
import { BOATS } from "./monacoBoats";
import { bakeGeometry, bakeStill, Kit, pickOf, type Rng } from "./kit";
import { planCity, type Block, type CityPlan } from "./monacoLayout";
import { inClearing, decorPlan } from "./themeDecor";

/**
 * The town around the Monaco track, purely visual (see monacoLayout for where
 * everything stands): houses, casino, hotel, chapel, pool, garages,
 * grandstands, palms and boats, merged into a handful of draw calls.
 */
const PI = Math.PI;
const WALLS = [0xfff4de, 0xffe6bd, 0xffd6ae, 0xffe0d2, 0xffcdb6, 0xfffaf0, 0xffedb8, 0xf8d6c8];
const TILES = [0xc8683f, 0xb95a38, 0xd07a4c, 0xc06a4a];
const TEAMS = [0xd8322a, 0x2456a6, 0x2fb7b0, 0xf28c28, 0x3f9b4b, 0xf4f1ea];
/** One floor and one window axis, in metres. */
const FLOOR = 3;
const BAY = 3;

/** Two floors with two windows each: shutters, balconies. White walls, so the house colour shows. */
function facadeTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, S, S);
  const cell = S / 2;
  for (let fy = 0; fy < 2; fy++)
    for (let fx = 0; fx < 2; fx++) {
      const x = fx * cell;
      const y = fy * cell;
      g.fillStyle = "rgba(120,90,60,0.28)";
      g.fillRect(x, y + cell - 5, cell, 5);
      // Frame, glass with a bit of sky in it.
      g.fillStyle = "#fffdf6";
      g.fillRect(x + 42, y + 24, 44, 74);
      const sky = g.createLinearGradient(0, y + 28, 0, y + 94);
      sky.addColorStop(0, "#7fa9bf");
      sky.addColorStop(1, "#2f4a5c");
      g.fillStyle = sky;
      g.fillRect(x + 47, y + 29, 15, 64);
      g.fillRect(x + 66, y + 29, 15, 64);
      // Shutters.
      g.fillStyle = (fx + fy) % 2 ? "#6f9484" : "#7ea292";
      g.fillRect(x + 24, y + 24, 16, 74);
      g.fillRect(x + 88, y + 24, 16, 74);
      g.fillStyle = "rgba(0,0,0,0.16)";
      for (let k = 0; k < 9; k++) {
        g.fillRect(x + 24, y + 28 + k * 8, 16, 2);
        g.fillRect(x + 88, y + 28 + k * 8, 16, 2);
      }
      if (fy === 0) {
        // Balcony with a railing.
        g.fillStyle = "#efe6d6";
        g.fillRect(x + 16, y + 98, 96, 6);
        g.fillStyle = "#3d4148";
        g.fillRect(x + 16, y + 74, 96, 3);
        for (let k = 0; k <= 12; k++) g.fillRect(x + 16 + k * 7.8, y + 74, 2, 25);
      }
    }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Paints a geometry in one colour and drops everything the merged mesh does not need. */
function tinted(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const n = src.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(col, i * 3);
  src.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return src;
}

/** Moves something built around the origin (x along the block, z away from its front) to its block. */
function placed(g: THREE.BufferGeometry, b: Block): THREE.BufferGeometry {
  return g.applyMatrix4(new THREE.Matrix4().makeRotationY(b.yaw).setPosition(b.x, 0, -b.y));
}

/** Four walls with window axes and floors in real size. */
function wallsOf(b: Block, h = b.h): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const x = b.w / 2;
  const z = b.d / 2;
  const sides: [number, number, number, number, number, number][] = [
    [-x, z, x, z, 0, 1], [x, z, x, -z, 1, 0], [x, -z, -x, -z, 0, -1], [-x, -z, -x, z, -1, 0],
  ];
  for (const [ax, az, bx, bz, nx, nz] of sides) {
    const u = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / BAY)) / 2;
    const v = h / FLOOR / 2;
    for (const [px, py, pz, pu, pv] of [[ax, 0, az, 0, 0], [bx, 0, bz, u, 0], [bx, h, bz, u, v], [ax, 0, az, 0, 0], [bx, h, bz, u, v], [ax, h, az, 0, v]]) {
      pos.push(px, py, pz);
      uv.push(pu, pv);
      nor.push(nx, 0, nz);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** A hipped tile roof with a little overhang. */
function hipRoof(b: Block, h: number, rise: number): THREE.BufferGeometry {
  const x = b.w / 2 + 0.5;
  const z = b.d / 2 + 0.5;
  const r = Math.max(0.2, x - z);
  const t = h + rise;
  const p: number[][] = [[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], [-r, t, 0], [r, t, 0]];
  const pos = [[0, 1, 5], [0, 5, 4], [1, 2, 5], [2, 3, 4], [2, 4, 5], [3, 0, 4]].flat().flatMap((i) => p[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function boxAt(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute("uv");
  return g.translate(x, y + h / 2, z);
}

function houses(list: Block[], rng: Rng): THREE.Object3D[] {
  const walls: THREE.BufferGeometry[] = [];
  const rest: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();
  const part = (b: Block, g: THREE.BufferGeometry, hex: number) => rest.push(tinted(placed(g, b), color.setHex(hex)));
  for (const b of list) {
    walls.push(tinted(placed(wallsOf(b), b), color.setHex(pickOf(rng, WALLS)).offsetHSL(0, 0, (rng() - 0.5) * 0.05)));
    if (b.h <= 15 && rng() < 0.75) part(b, hipRoof(b, b.h, 1.6 + rng() * 1.2), pickOf(rng, TILES));
    else {
      // Flat roof: a terrace with a parapet, the stairwell, sometimes a pool or an awning.
      part(b, boxAt(b.w + 0.5, 0.5, b.d + 0.5, 0, b.h, 0), 0xe9e0cf);
      part(b, boxAt(b.w - 0.8, 0.06, b.d - 0.8, 0, b.h + 0.5, 0), pickOf(rng, [0xcdb89a, 0xd8cbb4, 0xbfae94]));
      part(b, boxAt(2.6, 2, 2.4, b.w * (rng() - 0.5) * 0.5, b.h + 0.5, b.d * 0.2), 0xf6efe2);
      if (rng() < 0.3) part(b, boxAt(4.4, 0.12, 2.2, -b.w * 0.18, b.h + 0.52, -b.d * 0.2), 0x4fc3dc);
      else if (rng() < 0.5) part(b, boxAt(3.2, 0.12, 2.6, b.w * 0.2, b.h + 2.3, -b.d * 0.2), pickOf(rng, [0xf4f1ea, 0xd8322a, 0x2f8f6a]));
    }
    // Awnings of the shops on the street front.
    if (rng() < 0.55)
      for (let x = -b.w / 2 + 2.2; x < b.w / 2 - 1; x += 3.6) part(b, boxAt(2.8, 0.16, 1.3, x, 2.5, -b.d / 2 - 0.6), pickOf(rng, [0xd8322a, 0x2f8f6a, 0x2456a6, 0xf2b134]));
  }
  const facade = new THREE.Mesh(mergeGeometries(walls), new THREE.MeshStandardMaterial({ map: facadeTexture(), vertexColors: true, roughness: 0.9 }));
  const parts = new THREE.Mesh(mergeGeometries(rest), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
  for (const m of [facade, parts]) m.castShadow = m.receiveShadow = true;
  return [facade, parts];
}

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

function garage(b: Block, i: number): THREE.Group {
  const k = new Kit();
  const team = TEAMS[Math.floor(i / 2) % TEAMS.length];
  k.box(b.w + 0.1, 4, b.d, 0xe9ecef, 0, 0);
  // The door faces the pit lane, i.e. away from the block's back (−z is left of its direction).
  k.box(b.w - 1, 3, 0.2, 0x2a2e35, 0, -b.d / 2, 0.1);
  k.box(b.w + 0.1, 0.9, 0.35, team, 0, -b.d / 2 - 0.05, 3.1);
  k.box(b.w + 0.1, 0.3, b.d + 1.4, 0xcfd4da, 0, -0.5, 4);
  k.box(b.w + 0.1, 0.1, 1.1, team, 0, -b.d / 2 - 0.5, 4.3);
  if (i % 3 === 1) k.box(2.2, 1, 1.6, 0x9aa1aa, 0.5, 1, 4.3);
  return k.g;
}

const STEPS = 4;
function stand(b: Block): THREE.Group {
  const k = new Kit();
  const deep = b.d / STEPS;
  for (let s = 0; s < STEPS; s++) k.box(b.w, 1.1 + s * 0.95, deep, s % 2 ? 0x9fb1c4 : 0xb4c3d2, 0, -b.d / 2 + deep * (s + 0.5));
  k.box(b.w, 5.4, 0.25, 0x2456a6, 0, b.d / 2);
  return k.g;
}

/** Everybody on the grandstands: a body and a head each, in one instanced mesh. */
function crowd(stands: Block[], rng: Rng): THREE.InstancedMesh {
  const k = new Kit();
  k.box(0.42, 0.62, 0.36, 0xffffff, 0, 0);
  k.ball(0.2, 0xf0c39c, 0, 0.82, 0);
  const spots: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4();
  for (const b of stands) {
    const base = new THREE.Matrix4().makeRotationY(b.yaw).setPosition(b.x, 0, -b.y);
    for (let s = 0; s < STEPS; s++)
      for (let x = -b.w / 2 + 0.5; x < b.w / 2 - 0.3; x += 0.78) {
        if (rng() < 0.2) continue;
        spots.push(base.clone().multiply(m.makeTranslation(x + (rng() - 0.5) * 0.2, 1.1 + s * 0.95, -b.d / 2 + (b.d / STEPS) * (s + 0.55))));
      }
  }
  const mesh = new THREE.InstancedMesh(bakeGeometry(k.g), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), spots.length);
  const shirts = [0xe8452c, 0xf4f1ea, 0xf4f1ea, 0xf2b134, 0x2d6cdf, 0x3f9b4b, 0xf6a6c8].map((c) => new THREE.Color(c));
  spots.forEach((s, i) => {
    mesh.setMatrixAt(i, s);
    mesh.setColorAt(i, pickOf(rng, shirts));
  });
  mesh.receiveShadow = true;
  return mesh;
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

function boats(plan: CityPlan["boats"]): THREE.Object3D[] {
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  return BOATS.map((model, kind) => {
    const mine = plan.filter((b) => b.kind === kind);
    const mesh = new THREE.InstancedMesh(bakeGeometry(model()), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, flatShading: true }), mine.length);
    mine.forEach((b, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(b.x, 0, -b.y), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.s, b.s, b.s))));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

/** Start lights on a gantry across the start line. */
function gantry(t: Track): THREE.Group {
  const k = new Kit();
  const i = 3;
  const half = t.hw[i] + t.ro[i] + 1.1;
  for (const s of [-1, 1]) k.box(0.4, 7.6, 0.4, 0x3a4048, 0, s * half);
  k.box(0.7, 1, half * 2 + 0.4, 0x2a2e35, 0, 0, 7);
  for (let l = -2; l <= 2; l++) k.box(0.2, 0.5, 0.5, 0xd8322a, -0.4, l * 1.1, 7.2);
  k.g.position.set(t.xs[i], 0, -t.ys[i]);
  k.g.rotation.y = Math.atan2(t.ty[i], t.tx[i]);
  return k.g;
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
  g.add(...houses(plan.houses, rng), bakeStill(still), crowd(plan.stands, rng), palms(plan.palms.filter((p) => !inClearing(t, p.x, p.y, 2))), ...boats(plan.boats));
  return g;
}
