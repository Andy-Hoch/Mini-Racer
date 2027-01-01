import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { BUILDINGS, ORCHARD, planMaize, planTufts, type FarmBuilding, type FarmBuildingKind } from "./farmLayout";
import { bakeGeometry, bakeStill, Kit, pickOf, type Rng } from "./kit";
import { many } from "./townKit";
import { regions } from "./util";

/**
 * The farm around the track, purely visual (see farmLayout for where everything
 * stands): buildings, maize, apple trees and the grass between the ruts.
 * Models have their front at -z, which is left of their direction.
 */
const PI = Math.PI;
const TRIM = 0xf7f2e6;
const GLASS: THREE.MeshStandardMaterialParameters = { transparent: true, opacity: 0.5, roughness: 0.1 };

/** A pitched roof along x over a house of width `w` and depth `d`, its eaves at height `h`. */
function roof(k: Kit, w: number, d: number, h: number, rise: number, color: number, wallColor: number): void {
  const half = d / 2 + 0.7;
  const a = Math.atan2(rise, half);
  for (const s of [1, -1]) k.add(new THREE.BoxGeometry(w + 1.4, 0.4, Math.hypot(half, rise) + 0.3), color, 0, h + rise / 2, (s * half) / 2, 0, {}, s * a);
  k.box(w + 1.5, 0.3, 0.7, color, 0, 0, h + rise);
  // The ends, a triangle each.
  const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise * 0.94)]);
  for (const s of [1, -1]) k.add(new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false }).rotateY(PI / 2), wallColor, s * (w / 2 - 0.2) - 0.15, h, 0);
}

function windowAt(k: Kit, x: number, y: number, z: number, shutters?: number): void {
  k.box(1.5, 1.7, 0.12, TRIM, x, z, y);
  k.box(1.15, 1.35, 0.16, 0x8fb9cc, x, z, y + 0.17);
  k.box(0.12, 1.4, 0.2, TRIM, x, z, y + 0.15);
  if (shutters !== undefined) for (const s of [1, -1]) k.box(0.7, 1.7, 0.16, shutters, x + s * 1.15, z, y);
}

const MODELS: Record<FarmBuildingKind, (b: FarmBuilding, rng: Rng) => THREE.Group> = {
  stable: (b) => {
    const k = new Kit();
    const front = -b.d / 2;
    k.box(b.w, b.h, b.d, 0xf1e3c6, 0, 0);
    k.box(b.w + 0.2, 1.3, b.d + 0.2, 0xb9a88c, 0, 0);
    roof(k, b.w, b.d, b.h, 5.5, 0xb8553a, 0x9a6c3e);
    // Six boxes, a horse looking out of every second one.
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 5.6;
      k.box(3.4, 4.8, 0.2, 0x7a4e2b, x, front - 0.05);
      k.box(2.8, 2, 0.24, 0x2b2320, x, front - 0.06, 2.5);
      k.box(3, 2.1, 0.3, 0x9a6234, x, front - 0.1, 0.3);
      k.box(3.3, 0.24, 0.36, TRIM, x, front - 0.12, 1.2);
      if (i % 2) continue;
      const coat = [0x8a5a34, 0xd9c6a4, 0x5a3a26][i / 2];
      k.ball(0.7, coat, x, 3.5, front - 0.3).scale.set(0.8, 1.3, 1);
      k.ball(0.6, coat, x, 3.9, front - 1.1).scale.set(0.75, 0.8, 1.5);
      k.ball(0.4, 0xf0d9c4, x, 3.65, front - 1.9);
      for (const s of [1, -1]) {
        k.cone(0.16, 0.6, coat, x + s * 0.3, front - 0.7, 4.3, 5);
        k.ball(0.11, 0x1e1f24, x + s * 0.44, 4.1, front - 1.2);
      }
    }
    return k.g;
  },
  // Open to the front, full of machines.
  shed: (b, rng) => {
    const k = new Kit();
    k.box(b.w, b.h, 0.3, 0x8a6138, 0, b.d / 2 - 0.15);
    for (const s of [1, -1]) k.box(0.3, b.h, b.d, 0x94693e, s * (b.w / 2 - 0.15), 0);
    for (let i = 0; i <= 4; i++) k.box(0.5, b.h + 0.8, 0.5, 0x6b4a2c, (i / 4 - 0.5) * (b.w - 0.5), -b.d / 2 + 0.3);
    k.add(new THREE.BoxGeometry(b.w + 1.4, 0.35, b.d + 1.8), 0x6d7780, 0, b.h + 0.5, -0.2, 0, { metalness: 0.3 }, 0.09);
    // A little tractor, a trailer with pumpkins, a stack of bales.
    k.box(3.6, 1.3, 1.6, 0xd8322a, -8.4, 0, 1.2);
    k.box(1.7, 1.9, 1.8, 0xbfe0ee, -9.4, 0, 2.3);
    k.box(2.1, 0.25, 2.1, 0xd8322a, -9.4, 0, 4.2);
    for (const s of [1, -1]) {
      k.add(new THREE.CylinderGeometry(1.4, 1.4, 0.7, 14), 0x26262b, -9.6, 1.4, s * 1.3, 0, {}, PI / 2);
      k.add(new THREE.CylinderGeometry(0.8, 0.8, 0.5, 12), 0x26262b, -7.2, 0.8, s * 1.1, 0, {}, PI / 2);
    }
    k.box(5, 0.9, 2.6, 0x3f7f4a, -0.6, 0, 1);
    for (const x of [-2, 0.8]) for (const s of [1, -1]) k.add(new THREE.CylinderGeometry(0.7, 0.7, 0.4, 12), 0x26262b, x, 0.7, s * 1.3, 0, {}, PI / 2);
    for (let i = 0; i < 9; i++) k.ball(0.55, pickOf(rng, [0xe8822a, 0xdd7420, 0xf0963a]), -2.6 + (i % 5), 2.1 + Math.floor(i / 5) * 0.5, (i % 2) * 1 - 0.5);
    for (const [x, y] of [[6, 0], [9, 0], [7.5, 2.1]]) k.log(1.1, 2.6, 0xdcb552, x, 0.4, PI / 2, 12).position.y = y + 1.1;
    return k.g;
  },
  // The farm's filling station: two pumps under a little roof, and a sign you can read from the car.
  pump: (b) => {
    const k = new Kit();
    k.box(b.w, 0.18, b.d, 0xa9a49a, 0, 0);
    for (const x of [-5.5, 5.5]) k.cyl(0.28, 5, 0xe9e6df, x, 0.6, 0, {}, 10);
    k.box(b.w, 0.9, b.d, 0xf4f1ea, 0, 0, 5);
    k.box(b.w + 0.1, 0.35, b.d + 0.1, 0xd8322a, 0, 0, 5.25);
    for (const x of [-2.6, 2.6]) {
      k.box(1.5, 2.7, 1.1, 0xd8322a, x, 0, 0.18);
      k.box(1.15, 0.8, 0.1, 0xf4f1ea, x, -0.58, 1.8);
      k.box(1.5, 0.3, 1.1, 0xf4f1ea, x, 0, 2.9);
      k.ring(0.6, 0.09, 0x26262b, x + 1, 0, 1.2).rotation.set(0, PI / 2, 0);
      k.box(0.2, 0.7, 0.3, 0x26262b, x + 0.85, -0.3, 1.6);
    }
    const board = k.sheet(9, 1.9, 1024, (c, w, h) => {
      c.fillStyle = "#f2c230";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#1d2230";
      c.font = '900 150px "Arial Black", Arial, sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("HOF-TANKE", w / 2, h * 0.54, w * 0.94);
    });
    // Upright on the roof, facing the pit lane.
    board.geometry = new THREE.PlaneGeometry(9, 1.9).rotateY(PI);
    board.position.set(0, 6.9, -b.d / 2 + 0.3);
    k.box(9.3, 2.1, 0.2, 0x26262b, 0, -b.d / 2 + 0.5, 5.85);
    return k.g;
  },
  tank: () => {
    const k = new Kit();
    for (const x of [-3.2, 3.2]) k.box(0.9, 1.4, 4, 0x8b9299, x, 0);
    k.add(new THREE.CylinderGeometry(2.3, 2.3, 9, 18), 0x3f8f5a, 0, 3.4, 0, 0, {}, 0, PI / 2);
    for (const x of [-4.5, 4.5]) k.ball(2.3, 0x3f8f5a, x, 3.4, 0).scale.x = 0.35;
    k.add(new THREE.CylinderGeometry(2.34, 2.34, 0.9, 18), 0xf2c230, 0, 3.4, 0, 0, {}, 0, PI / 2);
    k.cyl(0.4, 0.8, 0x8b9299, 1.5, 0, 5.5);
    return k.g;
  },
  silo: (b) => {
    const k = new Kit();
    const r = b.w / 2 - 0.5;
    k.cyl(r, b.h - r * 0.7, 0xc3cbd1, 0, 0, 0, { metalness: 0.5 }, 22);
    k.add(new THREE.SphereGeometry(r, 20, 8, 0, PI * 2, 0, PI / 2), 0xd8322a, 0, b.h - r * 0.7, 0).scale.y = 0.7;
    for (let y = 2; y < b.h - r * 0.7; y += 2.4) k.ring(r + 0.02, 0.1, 0x99a3ab, 0, 0, y);
    for (const s of [-0.5, 0.5]) k.cyl(0.07, b.h - 4, 0x5a626a, s, -r - 0.25, 0.5, {}, 5);
    for (let y = 1; y < b.h - 4; y += 1) k.box(1, 0.1, 0.1, 0x5a626a, 0, -r - 0.25, y);
    return k.g;
  },
  house: (b) => {
    const k = new Kit();
    const front = -b.d / 2;
    k.box(b.w, b.h, b.d, 0xfbf4e2, 0, 0);
    k.box(b.w + 0.2, 1, b.d + 0.2, 0x9b9488, 0, 0);
    // Half-timbered.
    for (let i = 0; i <= 6; i++) for (const s of [1, -1]) k.box(0.4, b.h, 0.2, 0x5b3d28, (i / 6 - 0.5) * (b.w - 0.4), s * (b.d / 2 + 0.03));
    for (const y of [b.h * 0.52, b.h - 0.4]) k.box(b.w + 0.1, 0.4, b.d + 0.14, 0x5b3d28, 0, 0, y);
    roof(k, b.w, b.d, b.h, 6.5, 0xa8452f, 0xe9d9b8);
    k.box(1.6, 4, 1.6, 0x9c5a44, 6, 2.4, b.h + 3.4);
    k.box(2.4, 3.6, 0.3, 0x3f7f4a, 0, front - 0.1);
    k.box(3.6, 0.4, 1.4, 0x9b9488, 0, front - 0.7);
    for (const x of [-9, -5.2, 5.2, 9]) {
      windowAt(k, x, 1.6, front - 0.1, 0x3f7f4a);
      windowAt(k, x, 5.2, front - 0.1, 0x3f7f4a);
      // Geraniums.
      k.box(1.9, 0.35, 0.5, 0x7a4e2b, x, front - 0.4, 1.2);
      for (let i = -2; i <= 2; i++) k.ball(0.24, i % 2 ? 0xe8452c : 0xf28fa6, x + i * 0.36, 1.75, front - 0.45);
    }
    return k.g;
  },
  henhouse: (b) => {
    const k = new Kit();
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.5, 1.6, 0.5, 0x6b4a2c, x * (b.w / 2 - 1), z * (b.d / 2 - 1));
    k.box(b.w - 1, 3.6, b.d - 1, 0xb5473a, 0, 0, 1.5);
    for (let x = -4; x <= 4; x += 1.3) k.box(0.12, 3.6, b.d - 0.85, 0x94372d, x, 0, 1.5);
    roof(k, b.w - 1, b.d - 1, 5.1, 2.6, 0x59606a, 0xb5473a);
    k.box(1.7, 2, 0.2, 0x2b2320, -2, -b.d / 2 + 0.45, 1.7);
    k.add(new THREE.BoxGeometry(1.6, 0.2, 3.6), 0xa9794a, -2, 0.9, -b.d / 2 - 0.8, 0, {}, -0.48);
    windowAt(k, 2, 2.3, -b.d / 2 + 0.45);
    return k.g;
  },
  // A wind pump on a lattice tower, as on the prairie.
  windpump: (b) => {
    const k = new Kit();
    const top = b.h - 4;
    for (const x of [1, -1])
      for (const z of [1, -1]) {
        const leg = k.add(new THREE.CylinderGeometry(0.14, 0.2, top, 6), 0x8b9299, x * 1.45, top / 2, z * 1.45);
        leg.rotation.set(-z * 0.12, 0, x * 0.12);
      }
    for (let i = 1; i < 5; i++) {
      const y = (i / 5) * top;
      const w = 5.2 - (i / 5) * 4;
      for (const s of [1, -1]) {
        k.box(w, 0.14, 0.14, 0x8b9299, 0, (s * w) / 2, y);
        k.box(0.14, 0.14, w, 0x8b9299, (s * w) / 2, 0, y);
      }
    }
    k.ball(0.5, 0x59606a, 0, top, 0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      k.add(new THREE.BoxGeometry(0.12, 2.6, 0.9), i % 2 ? 0xf4f1ea : 0xd8322a, 1, top + Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0, {}, a);
    }
    k.box(3.4, 0.14, 0.14, 0x59606a, -1.5, 0, top);
    k.box(1.6, 1.5, 0.1, 0xd8322a, -3.4, 0, top - 0.7);
    return k.g;
  },
  greenhouse: (b) => {
    const k = new Kit();
    k.box(b.w, 0.5, b.d, 0x9b9488, 0, 0);
    for (const z of [-2.8, 0, 2.8])
      for (let x = -b.w / 2 + 1.5; x < b.w / 2 - 1; x += 1.9) {
        k.ball(0.75, 0x4f9a43, x, 1.3, z).scale.y = 1.3;
        k.ball(0.24, 0xe23a2c, x + 0.5, 1.6, z + 0.45);
        k.ball(0.24, 0xe23a2c, x - 0.3, 2, z - 0.5);
      }
    for (const s of [1, -1]) {
      k.add(new THREE.BoxGeometry(b.w, 3, 0.12), 0xd7eef2, 0, 2, (s * b.d) / 2, 0, GLASS);
      k.add(new THREE.BoxGeometry(0.12, 3, b.d), 0xd7eef2, (s * b.w) / 2, 2, 0, 0, GLASS);
      k.add(new THREE.BoxGeometry(b.w, 0.12, b.d / 2 + 0.7), 0xd7eef2, 0, 4.5, (s * b.d) / 4, 0, GLASS, s * 0.4);
    }
    for (let i = 0; i <= 6; i++) {
      const x = (i / 6 - 0.5) * b.w;
      for (const s of [1, -1]) {
        k.box(0.18, 3.5, 0.18, TRIM, x, (s * b.d) / 2);
        k.add(new THREE.BoxGeometry(0.18, 0.18, b.d / 2 + 0.7), TRIM, x, 4.55, (s * b.d) / 4, 0, {}, s * 0.4);
      }
    }
    k.box(b.w, 0.2, 0.2, TRIM, 0, 0, 5.5);
    return k.g;
  },
};

const maizePlant = () => {
  const k = new Kit();
  k.cyl(0.11, 4.2, 0x6f9a3c, 0, 0, 0, {}, 5);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.3;
    const leaf = k.add(new THREE.BoxGeometry(1.7, 0.05, 0.3), i % 2 ? 0x5d8f34 : 0x78a944, Math.cos(a) * 0.65, 1 + i * 0.5, -Math.sin(a) * 0.65, a);
    leaf.rotation.z = 0.5;
  }
  k.cyl(0.24, 0.8, 0xf0c53c, 0.22, 0, 2.1, {}, 6);
  k.cone(0.22, 0.9, 0xd9bd72, 0, 0, 4.1, 5);
  return k.g;
};

const appleTree = () => {
  const k = new Kit();
  k.cyl(0.4, 2.4, 0x7a5636, 0, 0, 0, {}, 7);
  k.ball(2.1, 0x5c9f43, 0, 3.7, 0).scale.y = 0.85;
  k.ball(1.4, 0x6bb04e, 0.9, 4.5, 0.5);
  k.ball(1.3, 0x528f3b, -0.9, 4.2, -0.6);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const h = 2.9 + (i % 4) * 0.7;
    const r = 2 - Math.abs(h - 3.7) * 0.5;
    k.ball(0.24, 0xe23a2c, Math.cos(a) * r, h, Math.sin(a) * r);
  }
  return k.g;
};

const tuft = () => {
  const k = new Kit();
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    const blade = k.add(new THREE.ConeGeometry(0.1, 0.42, 3), i % 2 ? 0x7fae45 : 0x6b9a39, Math.cos(a) * 0.16, 0.16, Math.sin(a) * 0.16);
    blade.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
  }
  return k.g;
};

export function buildFarm(t: Track): THREE.Group {
  const rng = mulberry32(1871);
  const g = new THREE.Group();
  g.add(
    bakeStill(
      BUILDINGS.map((b) => {
        const m = MODELS[b.kind](b, rng);
        m.position.set(b.x, 0, -b.y);
        m.rotation.y = b.yaw;
        return m;
      }),
    ),
    many(bakeGeometry(appleTree()), ORCHARD),
    many(bakeGeometry(tuft()), planTufts(t), undefined, false),
  );
  const plant = bakeGeometry(maizePlant());
  for (const part of regions(t, planMaize(t), (p) => p)) g.add(many(plant, part));
  return g;
}
