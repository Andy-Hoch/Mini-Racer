import * as THREE from "three";
import { Kit, pickOf, TOY, type Rng } from "./kit";

/** More little still lifes around the tracks (see themeDecor for the first ones). */
const PI = Math.PI;
type Scene = (rng: Rng) => THREE.Group;

// ---------- Kids' room ----------

const kidsDrawing: Scene = (rng) => {
  const k = new Kit();
  k.sheet(6.4, 4.8, 256, (c, w, h) => {
    c.fillStyle = "#fffdf4";
    c.fillRect(0, 0, w, h);
    c.lineWidth = 6;
    c.lineCap = "round";
    c.strokeStyle = "#f2b134";
    c.beginPath();
    c.arc(w * 0.82, h * 0.2, 18, 0, PI * 2);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * PI * 2;
      c.moveTo(w * 0.82 + Math.cos(a) * 26, h * 0.2 + Math.sin(a) * 26);
      c.lineTo(w * 0.82 + Math.cos(a) * 38, h * 0.2 + Math.sin(a) * 38);
    }
    c.stroke();
    c.strokeStyle = "#e8452c";
    c.strokeRect(w * 0.2, h * 0.48, w * 0.26, h * 0.32);
    c.beginPath();
    c.moveTo(w * 0.16, h * 0.48);
    c.lineTo(w * 0.33, h * 0.22);
    c.lineTo(w * 0.5, h * 0.48);
    c.stroke();
    c.strokeStyle = "#3f9b4b";
    c.beginPath();
    for (let x = 0; x <= w; x += 12) c.lineTo(x, h * (0.84 + 0.03 * Math.sin(x * 0.4)));
    c.stroke();
    c.strokeStyle = "#2d6cdf";
    c.beginPath();
    c.arc(w * 0.64, h * 0.52, 11, 0, PI * 2);
    c.moveTo(w * 0.64, h * 0.58);
    c.lineTo(w * 0.64, h * 0.74);
    c.lineTo(w * 0.6, h * 0.83);
    c.moveTo(w * 0.64, h * 0.74);
    c.lineTo(w * 0.68, h * 0.83);
    c.moveTo(w * 0.57, h * 0.6);
    c.lineTo(w * 0.71, h * 0.66);
    c.stroke();
  });
  for (let i = 0; i < 4; i++) {
    const a = rng() * PI;
    const col = pickOf(rng, TOY);
    k.log(0.24, 2.3, col, -2 + i * 1.7, 3.1 + rng() * 0.8, a, 6);
  }
  return k.g;
};

const ringStacker: Scene = () => {
  const k = new Kit();
  k.cyl(1.9, 0.4, 0xf2b134, 0, 0, 0, {}, 16);
  k.cyl(0.28, 4.4, 0xfff4dc, 0, 0);
  [0xe8452c, 0xf28c28, 0xffd23f, 0x3f9b4b, 0x2d6cdf].forEach((c, i) => k.ring(1.55 - i * 0.2, 0.42, c, 0, 0, 0.85 + i * 0.72, 18));
  k.ball(0.5, 0xe8452c, 0, 4.7, 0);
  k.ring(1.1, 0.4, 0x9b59d0, 3.4, 1.2, 0.4, 18);
  return k.g;
};

const xylophone: Scene = () => {
  const k = new Kit();
  k.box(6.4, 0.3, 0.4, 0xc99a62, 0, 0.9, 0, 0.06);
  k.box(6.4, 0.3, 0.4, 0xc99a62, 0, -0.9, 0, -0.06);
  [0xe8452c, 0xf28c28, 0xffd23f, 0x3f9b4b, 0x2fb7b0, 0x2d6cdf, 0x9b59d0].forEach((c, i) => k.box(0.72, 0.22, 3.6 - i * 0.28, c, -2.7 + i * 0.9, 0, 0.3));
  k.log(0.1, 3, 0xc99a62, 1, 2.9, 0.4, 6);
  k.ball(0.32, 0xe8452c, 2.4, 0.32, 2.3);
  return k.g;
};

// ---------- Kitchen ----------

const cuttingBoard: Scene = (rng) => {
  const k = new Kit();
  k.box(6, 0.35, 4, 0xc99a62, 0, 0);
  k.cyl(0.7, 0.36, 0xc99a62, 3.3, 0);
  for (let i = 0; i < 4; i++) {
    const x = -2.1 + i * 0.9;
    k.cyl(0.65, 0.2, 0xd8402c, x, -0.9 + rng() * 0.3, 0.36, {}, 12);
    k.cyl(0.45, 0.03, 0xf08a6a, x, -0.9, 0.57, {}, 10);
  }
  for (let i = 0; i < 6; i++) k.cyl(0.42, 0.16, 0x8fc46a, -2.2 + i * 0.6, 0.9 + (i % 2) * 0.35, 0.36, {}, 10);
  k.box(3, 0.1, 0.6, 0xdfe5ea, 0.9, 0.1, 0.36, 0.25);
  k.box(1.6, 0.25, 0.45, 0x2a2a2e, 3.1, -0.5, 0.36, 0.25);
  return k.g;
};

const eggCarton: Scene = (rng) => {
  const k = new Kit();
  k.box(5, 0.9, 3.4, 0x9fb0a4, 0, 0);
  for (let x = 0; x < 3; x++)
    for (let z = 0; z < 2; z++) {
      if (rng() < 0.2) continue;
      k.ball(0.68, pickOf(rng, [0xf6ead6, 0xe0b48c, 0xf2dcc0]), -1.6 + x * 1.6, 1.15, -0.8 + z * 1.6).scale.y = 1.2;
    }
  // One did not make it.
  k.add(new THREE.CircleGeometry(1.5, 14).rotateX(-PI / 2), 0xfbf8f0, 4.3, 0.03, 0.8);
  k.ball(0.55, 0xf6b52e, 4.3, 0.1, 0.8).scale.y = 0.5;
  return k.g;
};

const doughAndCutters: Scene = (rng) => {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(3, 3.2, 0.25, 18), 0xecd2a0, 0, 0.13, 0).scale.x = 1.25;
  k.log(0.62, 4.6, 0xc99a62, 0.4, 2.9, 0.12, 12);
  k.log(0.25, 6.6, 0xa8703a, 0.4, 2.9, 0.12, 8).position.y = 0.62;
  for (let i = 0; i < 4; i++) {
    const c = k.cyl(0.62, 0.12, 0xe0bb7c, -2 + i * 1.3, -0.5 + rng() * 1.4, 0.25, {}, i % 2 ? 5 : 12);
    c.rotation.y = rng() * 3;
  }
  k.add(new THREE.TorusGeometry(0.75, 0.1, 5, 5), 0xc9ced6, 3.4, 0.35, -1.6, 0, { metalness: 0.6, roughness: 0.3 }, PI / 2);
  return k.g;
};

// ---------- Desk ----------

const graphSheets: Scene = (rng) => {
  const k = new Kit();
  k.sheet(5.2, 7, 220, (c, w, h) => {
    c.fillStyle = "#fbfaf4";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#b9d3ee";
    for (let i = 0; i < w; i += 11) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i, h);
      c.stroke();
    }
    for (let i = 0; i < h; i += 11) {
      c.beginPath();
      c.moveTo(0, i);
      c.lineTo(w, i);
      c.stroke();
    }
    c.lineWidth = 5;
    c.strokeStyle = "#e8452c";
    c.beginPath();
    for (let x = 22; x < w - 20; x += 6) c.lineTo(x, h * 0.45 - Math.sin(x * 0.05) * 50);
    c.stroke();
    c.strokeStyle = "#26334a";
    c.beginPath();
    c.moveTo(22, 30);
    c.lineTo(22, h * 0.45);
    c.lineTo(w - 12, h * 0.45);
    c.stroke();
    c.fillStyle = "#26334a";
    c.font = "bold 26px sans-serif";
    c.fillText("2 + 2 = 5", 40, h * 0.75);
    c.strokeStyle = "#e8452c";
    c.beginPath();
    c.ellipse(142, h * 0.735, 26, 20, 0, 0, PI * 2);
    c.stroke();
  }, 0, 0, rng() * 0.5);
  k.log(0.2, 4.4, pickOf(rng, TOY), 1.4, 0.4, 0.7, 6);
  return k.g;
};

const calculator: Scene = () => {
  const k = new Kit();
  k.box(6, 0.7, 4, 0x39424f, 0, 0);
  k.box(1.3, 0.1, 3.2, 0xa9c4a4, -2, 0, 0.7);
  for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) k.box(0.7, 0.24, 0.7, x === 3 && z === 0 ? 0xf28c28 : z === 3 ? 0x8fa3b8 : 0xe9edf2, -0.6 + x * 0.95, 1.4 - z * 0.92, 0.7);
  return k.g;
};

const glasses: Scene = () => {
  const k = new Kit();
  for (const z of [-1.5, 1.5]) {
    k.add(new THREE.TorusGeometry(1.2, 0.16, 6, 20), 0x7a2f2f, 0, 0.2, z, 0, {}, PI / 2);
    k.add(new THREE.CircleGeometry(1.15, 18).rotateX(-PI / 2), 0xcfe8f2, 0, 0.18, z, 0, { transparent: true, opacity: 0.4 });
    k.box(3.6, 0.2, 0.22, 0x7a2f2f, 2, z * 1.7, 0.1, z > 0 ? -0.12 : 0.12);
  }
  k.box(0.22, 0.22, 0.8, 0x7a2f2f, 0, 0, 0.12);
  return k.g;
};

// ---------- Bathroom ----------

const towelStack: Scene = (rng) => {
  const k = new Kit();
  const cols = [0xf28fa6, 0xfff6e8, 0x7fc4d6, 0xf6c453, 0x9bd3a8];
  for (let i = 0; i < 3; i++) {
    const c = pickOf(rng, cols);
    k.log(0.85, 4, c, 0, (i - 1) * 1.75, 0, 14);
    k.add(new THREE.TorusGeometry(0.45, 0.12, 5, 12), 0xffffff, 2.02, 0.85, (i - 1) * 1.75, PI / 2);
  }
  for (let i = 0; i < 2; i++) k.log(0.85, 4, pickOf(rng, cols), 0, (i - 0.5) * 1.75, 0, 14).position.y = 2.3;
  return k.g;
};

const spongeAndBrush: Scene = () => {
  const k = new Kit();
  k.box(3, 1.2, 2, 0xf6d04a, -1.6, 0, 0, 0.3);
  k.box(3, 0.4, 2, 0x3f9b4b, -1.6, 0, 1.2, 0.3);
  for (const [x, z] of [[-2.3, 0.4], [-1.2, -0.4], [-0.9, 0.4], [-2, -0.5]]) k.ball(0.2, 0xd9a92e, x, 1.6, z);
  k.box(4.4, 0.4, 1, 0xc99a62, 2.8, 1.6, 0.6, -0.5);
  k.box(2.2, 0.6, 1.3, 0xf4f1ea, 1.9, 1.1, 0, -0.5);
  return k.g;
};

const bucketAndMop: Scene = () => {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(1.9, 1.5, 2.8, 16), 0xe8452c, 0, 1.4, 0);
  k.cyl(1.7, 0.06, 0x7fd0e6, 0, 0, 2.6, {}, 16);
  k.ball(0.5, 0xffffff, 0.5, 2.8, 0.3);
  k.ball(0.35, 0xffffff, -0.3, 2.8, -0.5);
  k.log(0.16, 7, 0xc99a62, 4, 1.6, 0.35, 6);
  for (let i = 0; i < 9; i++) k.log(0.13, 2, 0xf4f1ea, 7.6, 0.3 + (i - 4) * 0.2, 0.35 + (i - 4) * 0.2, 5);
  return k.g;
};

// ---------- Christmas ----------

const adventWreath: Scene = (rng) => {
  const k = new Kit();
  k.ring(2.6, 0.7, 0x2f6e3b, 0, 0, 0.6, 22);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2 + rng() * 0.2;
    k.ball(0.26, i % 2 ? 0xd8322a : 0xf2c94c, Math.cos(a) * 2.6, 1.2, Math.sin(a) * 2.6);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + 0.4;
    k.cyl(0.5, 1.8, 0xc0392b, Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0.9);
    k.cone(0.2, 0.6, 0xffc845, Math.cos(a) * 2.6, Math.sin(a) * 2.6, 2.75, 6);
  }
  return k.g;
};

const gingerbreadHouse: Scene = () => {
  const k = new Kit();
  k.box(5.6, 0.2, 5, 0xffffff, 0, 0);
  k.box(3.2, 2.2, 2.8, 0xa8642f, 0, 0, 0.2);
  for (const s of [1, -1]) {
    k.add(new THREE.BoxGeometry(3.8, 0.3, 2.3), 0x7d4720, 0, 3.05, s * 0.85, 0, {}, s * 0.75);
    for (let i = 0; i < 4; i++) k.ball(0.24, [0xe8452c, 0xf2c94c, 0x3f9b4b, 0xffffff][i], -1.4 + i * 0.95, 3.2, s * 1);
  }
  k.box(3.9, 0.25, 0.4, 0xffffff, 0, 0, 3.75);
  k.box(0.1, 1.3, 0.9, 0xfff4dc, 1.62, 0, 0.2);
  for (const z of [-1.9, 1.9]) k.cone(0.7, 1.7, 0x3f8f4e, 1.7, z, 0.2, 7);
  return k.g;
};

const candyCanes: Scene = (rng) => {
  const k = new Kit();
  for (let c = 0; c < 3; c++) {
    const g = new Kit();
    for (let i = 0; i < 7; i++) g.log(0.3, 0.62, i % 2 ? 0xffffff : 0xd8322a, i * 0.6, 0, 0, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 4) * PI;
      g.ball(0.32, i % 2 ? 0xd8322a : 0xffffff, 4 + Math.sin(a) * 0.85, 0.3, 0.85 - Math.cos(a) * 0.85);
    }
    g.g.position.set(-1.8 + c * 0.6, 0, -1.8 + c * 1.9);
    g.g.rotation.y = rng() * 0.8 - 0.4;
    k.g.add(g.g);
  }
  return k.g;
};

// ---------- Park ----------

const camp: Scene = () => {
  const k = new Kit();
  // Tent.
  const s = new THREE.Shape();
  s.moveTo(-2.2, 0);
  s.lineTo(0, 2.8);
  s.lineTo(2.2, 0);
  k.add(new THREE.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false }), 0xf28c28, -4.2, 0, 0, PI / 2);
  k.box(0.1, 1.6, 0.9, 0x5a3417, 0.45, 0);
  // Camp fire.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * PI * 2;
    k.ball(0.35, 0x8d8a85, 3.4 + Math.cos(a) * 1.1, 0.2, 1.6 + Math.sin(a) * 1.1);
  }
  for (let i = 0; i < 3; i++) k.log(0.18, 1.7, 0x6b4529, 3.4, 1.6, i * 1.05, 6);
  k.cone(0.5, 1.2, 0xff8a2a, 3.4, 1.6, 0.2, 6);
  k.cone(0.28, 1.5, 0xffd23f, 3.4, 1.6, 0.2, 6);
  return k.g;
};

const flowerBed: Scene = (rng) => {
  const k = new Kit();
  const bed = k.cyl(3.1, 0.3, 0x6b4a2b, 0, 0, 0, {}, 14);
  bed.scale.z = 0.7;
  for (let i = 0; i < 22; i++) {
    const a = rng() * PI * 2;
    const r = Math.sqrt(rng()) * 2.7;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r * 0.68;
    const h = 0.8 + rng() * 0.7;
    k.cyl(0.07, h, 0x4c8f35, x, z, 0.2, {}, 5);
    k.ball(0.34, pickOf(rng, [0xe8452c, 0xf6d04a, 0xe88fb4, 0xffffff, 0x9d8be0]), x, h + 0.3, z).scale.y = 0.6;
  }
  return k.g;
};

const benchAndHive: Scene = () => {
  const k = new Kit();
  for (const x of [-1.8, 1.8]) k.box(0.3, 1, 1.4, 0x4a4f57, x, 0);
  for (let i = 0; i < 3; i++) k.box(5, 0.18, 0.4, 0xb07a45, 0, -0.5 + i * 0.5, 1);
  k.box(5, 0.5, 0.15, 0xb07a45, 0, -0.95, 1.7);
  [1.2, 1.35, 1.2, 0.9].forEach((r, i) => k.cyl(r, 0.62, i % 2 ? 0xe3b95a : 0xd9a441, 4.6, 1.6, i * 0.6, {}, 12));
  k.cyl(0.35, 0.05, 0x3a2a1a, 4.6, 2.75, 0.8);
  return k.g;
};

// ---------- Eifel ----------

/** Two small tents, a flag, folding chairs. They have been here since Thursday. */
export const fanCamp: Scene = (rng) => {
  const k = new Kit();
  for (const [z, c] of [[-1.9, pickOf(rng, [0x2d6cdf, 0x3f9b4b, 0xf28c28])], [1.9, pickOf(rng, [0xe8452c, 0xf2b134, 0x2fb7b0])]] as const) {
    const s = new THREE.Shape();
    s.moveTo(-1.4, 0);
    s.quadraticCurveTo(-1.1, 1.7, 0, 1.8);
    s.quadraticCurveTo(1.1, 1.7, 1.4, 0);
    k.add(new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false, curveSegments: 5 }), c, -3.6, 0, z, PI / 2);
    k.box(0.06, 1.1, 1, 0x2a2e35, -0.58, z);
  }
  k.cyl(0.06, 4.6, 0xe6e8ea, 0.8, 0, 0, {}, 5);
  [0x26262b, 0xd8322a, 0xf2c94c].forEach((c, i) => k.box(1.7, 0.36, 0.05, c, 1.7, 0, 4.15 - i * 0.36));
  for (const [x, z, ry] of [[1.9, -1.9, 0.5], [2.6, 0.7, -0.3], [1.7, 2.3, -0.8]]) {
    const c = pickOf(rng, [0x2456a6, 0x3f9b4b, 0xd8322a]);
    k.box(0.7, 0.08, 0.7, c, x, z, 0.5, ry);
    k.box(0.08, 0.7, 0.7, c, x - 0.35 * Math.cos(ry), z + 0.35 * Math.sin(ry), 0.55, ry);
    k.box(0.5, 0.5, 0.5, 0x9aa1aa, x, z, 0, ry);
  }
  return k.g;
};

/** Sausages for everybody. */
export const grill: Scene = (rng) => {
  const k = new Kit();
  k.box(1.8, 0.35, 0.9, 0x2a2e35, 0, 0, 0.75);
  for (const x of [-0.75, 0.75]) for (const z of [-0.35, 0.35]) k.box(0.08, 0.75, 0.08, 0x4a4f57, x, z);
  k.box(1.6, 0.04, 0.75, 0xff7a2a, 0, 0, 1.1);
  for (let i = 0; i < 7; i++) k.box(0.1, 0.1, 0.55, i % 3 ? 0xa4532c : 0xc9764a, -0.66 + i * 0.22, 0, 1.14);
  // Beer table and benches.
  k.box(4, 0.1, 0.9, 0xd9a35b, 0.4, 2.6, 0.95);
  for (const z of [1.7, 3.5]) k.box(4, 0.1, 0.4, 0xc98f4e, 0.4, z, 0.55);
  for (const x of [-1.2, 2]) k.box(0.12, 0.95, 2, 0x3f7a4b, x, 2.6);
  for (let i = 0; i < 6; i++) k.cyl(0.12, 0.3, i % 2 ? 0xf2c94c : 0xf4f1ea, -1.2 + i * 0.62, 2.45 + rng() * 0.3, 1.05, {}, 7);
  // Somebody has to turn them.
  k.box(0.35, 0.8, 0.45, 0x35608f, 0, -1.1);
  k.box(0.4, 0.75, 0.6, pickOf(rng, [0xd8322a, 0xf2c94c, 0xf4f1ea]), 0, -1.1, 0.8);
  k.ball(0.25, 0xf0c39c, 0, 1.8, -1.1);
  k.cyl(0.2, 0.3, 0xffffff, 0, -1.1, 1.95, {}, 8);
  return k.g;
};

// ---------- Karl-May-Ring ----------

/** Two tents of poles and hides around a camp fire, the kettle is on. */
export const tipis: Scene = (rng) => {
  const k = new Kit();
  for (const [x, z, r, stripe] of [[-2.6, -1.6, 2, 0xc8502e], [1.9, -2.6, 1.6, 0x2f7f86]] as const) {
    const h = r * 2.1;
    k.cone(r, h, 0xf0e2c2, x, z, 0, 9);
    // Painted bands, a little wider than the cone at their height.
    for (const [at, c] of [[0.16, stripe], [0.52, 0xe0a93a]] as const) {
      const top = r * (1 - at - 0.09) + 0.03;
      k.add(new THREE.CylinderGeometry(top, r * (1 - at) + 0.03, h * 0.09, 9), c, x, h * (at + 0.045), z);
    }
    // The poles stick out at the top.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2 + 0.3;
      k.add(new THREE.CylinderGeometry(0.045, 0.045, 1.3, 4), 0x7a5533, x + Math.cos(a) * 0.2, h + 0.25, z + Math.sin(a) * 0.2, 0, {}, Math.sin(a) * 0.36, -Math.cos(a) * 0.36);
    }
    // The way in faces the fire.
    const door = k.add(new THREE.ConeGeometry(r * 0.3, h * 0.42, 3), 0x5a4030, x, h * 0.21, z + r * 0.78, 0);
    door.scale.z = 0.35;
  }
  // Fire: stones, crossed logs, flames, the kettle on its three legs.
  for (let i = 0; i < 9; i++) k.ball(0.2 + rng() * 0.08, 0x8d9096, Math.cos((i / 9) * PI * 2) * 0.95, 0.12, 2 + Math.sin((i / 9) * PI * 2) * 0.95);
  for (let i = 0; i < 3; i++) k.log(0.11, 1.3, 0x6b4a2c, 0, 2, (i * PI) / 3, 6);
  k.cone(0.42, 0.95, 0xff8a2a, 0, 2, 0.15, 6);
  k.cone(0.24, 0.7, 0xffd23f, 0.1, 2.1, 0.2, 5);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2;
    k.add(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 4), 0x4a4f57, Math.cos(a) * 0.5, 1.08, 2 + Math.sin(a) * 0.5, 0, {}, -Math.sin(a) * 0.42, Math.cos(a) * 0.42);
  }
  k.ball(0.27, 0x2a2e35, 0, 1.35, 2);
  // Logs to sit on.
  for (const [x, z, ry] of [[-2.1, 2.5, 1.3], [2.1, 2.3, -1.2], [0.2, 4.1, 0.1]]) k.log(0.28, 2, pickOf(rng, [0x7a5533, 0x8a6238]), x, z, ry, 7);
  return k.g;
};

export const MORE_SCENES: Record<string, Scene[]> = {
  kinderzimmer: [kidsDrawing, ringStacker, xylophone],
  kueche: [cuttingBoard, eggCarton, doughAndCutters],
  schreibtisch: [graphSheets, calculator, glasses],
  bad: [towelStack, spongeAndBrush, bucketAndMop],
  weihnachten: [adventWreath, gingerbreadHouse, candyCanes],
  waldpark: [camp, flowerBed, benchAndHive],
  eifelschleife: [camp, benchAndHive],
  deutschlandring: [camp, benchAndHive],
  karlmayring: [benchAndHive],
  schumiring: [benchAndHive],
};
