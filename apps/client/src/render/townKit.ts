import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Track } from "@mini-racer/sim";
import { BOATS } from "./boats";
import { bakeGeometry, Kit, pickOf, type Rng } from "./kit";
import type { Block, Boat } from "./plots";

/**
 * Building parts shared by the towns around the race tracks: walls, roofs,
 * garages, grandstands with people, the start lights, boats.
 */
const TEAMS = [0xd8322a, 0x2456a6, 0x2fb7b0, 0xf28c28, 0x3f9b4b, 0xf4f1ea];
/** One floor and one window axis, in metres. */
const FLOOR = 3;
const BAY = 3;

/** Two floors with two windows each: shutters, balconies. White walls, so the house colour shows. */
export function facadeTexture(): THREE.CanvasTexture {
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
export function tinted(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const n = src.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(col, i * 3);
  src.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return src;
}

/** Moves something built around the origin (x along the block, z away from its front) to its block. */
export function placed(g: THREE.BufferGeometry, b: Block): THREE.BufferGeometry {
  return g.applyMatrix4(new THREE.Matrix4().makeRotationY(b.yaw).setPosition(b.x, 0, -b.y));
}

/** Four walls with window axes and floors in real size. */
export function wallsOf(b: Block, h = b.h): THREE.BufferGeometry {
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
export function hipRoof(b: Block, h: number, rise: number): THREE.BufferGeometry {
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

export function boxAt(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute("uv");
  return g.translate(x, y + h / 2, z);
}

/** Houses with window fronts, tiled or flat roofs and shop awnings, as two merged meshes. */
export function houses(list: Block[], rng: Rng, wallColors: number[], tiles: number[]): THREE.Object3D[] {
  const walls: THREE.BufferGeometry[] = [];
  const rest: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();
  const part = (b: Block, g: THREE.BufferGeometry, hex: number) => rest.push(tinted(placed(g, b), color.setHex(hex)));
  for (const b of list) {
    walls.push(tinted(placed(wallsOf(b), b), color.setHex(pickOf(rng, wallColors)).offsetHSL(0, 0, (rng() - 0.5) * 0.05)));
    if (b.h <= 15 && rng() < 0.75) part(b, hipRoof(b, b.h, 1.6 + rng() * 1.2), pickOf(rng, tiles));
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

/** A garage box; the door faces the pit lane. `i` picks the team colour. */
export function garage(b: Block, i: number): THREE.Group {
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
/** One section of a grandstand. */
export function stand(b: Block): THREE.Group {
  const k = new Kit();
  const deep = b.d / STEPS;
  for (let s = 0; s < STEPS; s++) k.box(b.w, 1.1 + s * 0.95, deep, s % 2 ? 0x9fb1c4 : 0xb4c3d2, 0, -b.d / 2 + deep * (s + 0.5));
  k.box(b.w, 5.4, 0.25, 0x2456a6, 0, b.d / 2);
  return k.g;
}

/** Everybody on the grandstands: a body and a head each, in one instanced mesh. */
export function crowd(stands: Block[], rng: Rng, shirtColors: number[]): THREE.InstancedMesh {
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
  const shirts = shirtColors.map((c) => new THREE.Color(c));
  spots.forEach((s, i) => {
    mesh.setMatrixAt(i, s);
    mesh.setColorAt(i, pickOf(rng, shirts));
  });
  mesh.receiveShadow = true;
  return mesh;
}

/** All boats of a harbour, one instanced mesh per model. */
export function boats(plan: Boat[], models = BOATS): THREE.Object3D[] {
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  return models.map((model, kind) => {
    const mine = plan.filter((b) => b.kind === kind);
    const mesh = new THREE.InstancedMesh(bakeGeometry(model()), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, flatShading: true }), mine.length);
    mine.forEach((b, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(b.x, 0, -b.y), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.s, b.s, b.s))));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

/** Start lights on a gantry across the start line. */
export function gantry(t: Track): THREE.Group {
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

const PI = Math.PI;
const UP = new THREE.Vector3(0, 1, 0);

/** One model at many spots; `tints` colour its white parts. */
export function many(model: THREE.BufferGeometry, spots: { x: number; y: number; z: number; rot: number; s: number }[], tints?: number[], shadow = true): THREE.InstancedMesh {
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

/** Somebody standing around; the shirt takes the tint. */
export const person = () => {
  const k = new Kit();
  k.box(0.26, 0.75, 0.36, 0x4a5a72, 0, 0);
  k.box(0.32, 0.68, 0.5, 0xffffff, 0, 0, 0.72);
  k.ball(0.2, 0xe6b68e, 0, 1.6, 0);
  return k.g;
};

/** A team's truck with its trailer. */
export function truck(b: Block, rng: Rng): THREE.Group {
  const k = new Kit();
  const c = pickOf(rng, [0xd8322a, 0x2456a6, 0x2fb7b0, 0xf47a1c, 0x3f9b4b]);
  k.box(b.w - 2.6, 2.9, 2.5, 0xf4f1ea, -1.3, 0, 0.8);
  k.box(b.w - 2.5, 0.8, 2.55, c, -1.3, 0, 1.5);
  k.box(2, 2.6, 2.4, c, b.w / 2 - 1, 0, 0.6);
  k.box(0.1, 0.9, 2, 0x2f4555, b.w / 2 + 0.02, 0, 1.9);
  for (const x of [-4, -2.8, 1.4, 4.2]) for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10), 0x26262b, x, 0.5, s * 1.15, 0, {}, PI / 2);
  return k.g;
}
