import * as THREE from "three";
import { actorPose, type ActorSpot, type Motion, type Pose } from "./ambientLayout";
import { bakeGeometry, Kit, type Rng } from "./kit";
import { BOATS, SAILS } from "./boats";

/**
 * The life around the tracks: what moves there, per theme. Each model is one
 * instanced mesh (vertex-coloured), however many of it are on the track, so
 * the whole lot costs a handful of draw calls. Purely visual.
 */
const PI = Math.PI;

interface ActorDef {
  /** Room it needs (radius). */
  r: number;
  motion: Motion;
  /** Members moving together; the first uses `models[0]`, the rest take turns with the others. */
  count: number;
  models: (() => THREE.Group)[];
  /** Whole-model tints, one per actor (models then use white where the tint should show). */
  tints?: number[];
  /** Only on the water (true) or only on dry land (false); not set: anywhere. */
  afloat?: boolean;
  /** Still scenery it belongs to (rails, a pond, a clock face). */
  stage?: (r: number, rng: Rng) => THREE.Group;
  mat?: THREE.MeshStandardMaterialParameters;
  scale?: number;
}

// ---------- Models (x forward, y up) ----------

const wheels = (k: Kit, xs: number[], z: number, r: number, color = 0x26262b) => {
  for (const x of xs) for (const s of [1, -1]) k.add(new THREE.CylinderGeometry(r, r, 0.22, 10), color, x, r, s * z, 0, {}, PI / 2);
};

const loco = (body: number, trim: number) => () => {
  const k = new Kit();
  k.box(3, 0.5, 1.5, 0x34383f, 0, 0, 0.35);
  k.add(new THREE.CylinderGeometry(0.62, 0.62, 2, 12), body, 0.45, 1.4, 0, 0, {}, 0, PI / 2);
  k.box(1.1, 1.7, 1.5, body, -0.95, 0, 0.8);
  k.box(1.4, 0.2, 1.8, trim, -0.95, 0, 2.5);
  k.cyl(0.24, 0.9, trim, 1, 0, 1.9);
  k.cyl(0.36, 0.2, trim, 1, 0, 2.7);
  k.ball(0.28, trim, 0.2, 2.1, 0);
  wheels(k, [-0.9, 0.1, 1], 0.8, 0.42);
  return k.g;
};

const wagon = (body: number, load: number) => () => {
  const k = new Kit();
  k.box(2.6, 0.9, 1.5, body, 0, 0, 0.45);
  k.box(2.3, 0.1, 1.2, 0x3a2a1a, 0, 0, 1.3);
  k.box(0.9, 0.9, 0.9, load, -0.55, 0.05, 1.3, 0.4);
  k.ball(0.5, 0xf2c94c, 0.6, 1.75, 0);
  wheels(k, [-0.8, 0.8], 0.8, 0.4);
  return k.g;
};

/** Two rails with sleepers, radius r. */
const rails = (R: number): THREE.Group => {
  const k = new Kit();
  const r = R * 0.8;
  const n = Math.round(r * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    k.box(2.3, 0.08, 0.5, 0xb98a55, Math.cos(a) * r, Math.sin(a) * r, 0, -a);
  }
  k.ring(r - 0.72, 0.09, 0x8b7355, 0, 0, 0.12, 48);
  k.ring(r + 0.72, 0.09, 0x8b7355, 0, 0, 0.12, 48);
  return k.g;
};

const mouse = (body: number, key: boolean) => () => {
  const k = new Kit();
  k.ball(1, body, 0, 0.75, 0).scale.set(1.5, 0.8, 1);
  k.ball(0.55, body, 1.3, 0.7, 0);
  k.ball(0.14, 0xf28fa6, 1.85, 0.7, 0);
  for (const s of [1, -1]) {
    k.ball(0.42, 0xf6b8c6, 1, 1.35, s * 0.5).scale.x = 0.4;
    k.ball(0.1, 0x1e1f24, 1.6, 0.95, s * 0.3);
  }
  k.log(0.08, 2, 0xf28fa6, -2.2, 0, 0.25, 5);
  if (key) {
    k.cyl(0.12, 0.7, 0xd4af37, -0.3, 0, 1.4);
    k.box(1.1, 0.12, 0.55, 0xd4af37, -0.3, 0, 2.1);
  } else {
    // A piece of cheese on its back.
    k.add(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 3), 0xf6c945, -0.3, 1.75, 0);
  }
  return k.g;
};

const spinningTop = () => {
  const k = new Kit();
  k.add(new THREE.ConeGeometry(1.7, 1.7, 16), 0xe8452c, 0, 0.95, 0, 0, {}, PI);
  [0xffd23f, 0x2d6cdf, 0xffd23f, 0x2d6cdf, 0xffd23f, 0x2d6cdf].forEach((c, i) =>
    k.add(new THREE.CylinderGeometry(1.72, 1.72, 0.4, 4, 1, false, (i / 6) * PI * 2, PI / 3), c, 0, 1.9, 0),
  );
  k.cyl(0.2, 1.1, 0xfff4dc, 0, 0, 2.1);
  k.ball(0.32, 0xe8452c, 0, 3.2, 0);
  return k.g;
};

const beachBall = () => {
  const k = new Kit();
  [0xe8452c, 0xffffff, 0x2d6cdf, 0xffffff, 0xffd23f, 0xffffff].forEach((c, i) => k.add(new THREE.SphereGeometry(1.3, 3, 8, (i / 6) * PI * 2, PI / 3), c, 0, 1.3, 0));
  return k.g;
};

const propPlane = () => {
  const k = new Kit();
  k.box(3.6, 0.7, 0.8, 0xe8452c, 0, 0, -0.35);
  k.box(1.1, 0.14, 5.4, 0xffd23f, 0.4, 0, 0.3);
  k.box(0.7, 0.12, 2, 0xffd23f, -1.6, 0, 0.2);
  k.box(0.7, 0.9, 0.12, 0x2d6cdf, -1.6, 0, 0.3);
  k.ball(0.4, 0x26334a, 0.1, 0.45, 0);
  k.box(0.08, 0.25, 1.8, 0x26262b, 1.9, 0, -0.1, 0.4);
  return k.g;
};

const ant = (crumb: boolean) => () => {
  const k = new Kit();
  const c = 0x35231c;
  k.ball(0.5, c, -0.75, 0.5, 0).scale.x = 1.35;
  k.ball(0.32, c, 0.05, 0.5, 0);
  k.ball(0.38, c, 0.65, 0.55, 0);
  for (const x of [-0.25, 0.05, 0.35]) k.box(0.1, 0.08, 1.7, c, x, 0, 0.3, (x - 0.05) * -1.4);
  if (crumb) k.add(new THREE.DodecahedronGeometry(0.55, 0), 0xe0b46f, 0, 1.25, 0);
  return k.g;
};

const robotVacuum = () => {
  const k = new Kit();
  k.cyl(2.1, 0.8, 0x3a4250, 0, 0, 0.12, {}, 22);
  k.cyl(1.75, 0.08, 0xe9edf2, 0, 0, 0.92, {}, 22);
  k.cyl(0.55, 0.35, 0x26262b, 0.4, 0, 1, {}, 14);
  k.box(0.3, 0.1, 0.9, 0x46c4cc, -1.1, 0, 1);
  for (let i = 0; i < 3; i++) k.box(1.2, 0.06, 0.1, 0xf2b134, 1.7, 1.5, 0.05, i * 1.05);
  return k.g;
};

const pot = () => {
  const k = new Kit();
  k.cyl(2.5, 2.4, 0xd8402c, 0, 0, 0, {}, 18);
  k.cyl(2.25, 0.06, 0xe0913a, 0, 0, 2.36, {}, 18);
  for (const s of [1, -1]) k.box(0.7, 0.3, 1.2, 0x34383f, s * 2.7, 0, 1.7);
  for (let i = 0; i < 6; i++) k.ball(0.3, i % 2 ? 0x5aa83c : 0xf28a2e, Math.cos(i * 1.9) * 1.4, 2.45, Math.sin(i * 1.9) * 1.4);
  k.box(4.4, 0.16, 0.4, 0xc99a62, 1.7, -0.9, 2.6, 0.5);
  return k.g;
};

/** A wind-up kitchen timer, ticking round. */
const eggTimer = () => {
  const k = new Kit();
  k.cyl(1.9, 0.5, 0xf4f1ea, 0, 0, 0, {}, 20);
  k.add(new THREE.SphereGeometry(1.75, 16, 7, 0, PI * 2, 0, PI / 2), 0xe8452c, 0, 0.5, 0).scale.y = 0.8;
  for (let i = 0; i < 12; i++) k.box(0.45, 0.06, 0.12, i ? 0x26334a : 0xe8452c, Math.cos((i / 12) * PI * 2) * 1.6, Math.sin((i / 12) * PI * 2) * 1.6, 0.52, -(i / 12) * PI * 2);
  k.box(1.5, 0.5, 0.35, 0x8f2024, 0, 0, 1.7);
  k.cone(0.22, 0.7, 0xffffff, 1.25, 0, 0.9, 5);
  return k.g;
};

const puff = (color: number) => () => {
  const k = new Kit();
  k.ball(0.75, color, 0, 0, 0);
  return k.g;
};

const ladybug = () => {
  const k = new Kit();
  k.add(new THREE.SphereGeometry(1.15, 12, 6, 0, PI * 2, 0, PI / 2), 0xd8322a, 0, 0.25, 0).scale.x = 1.15;
  k.ball(0.55, 0x1e1f24, 1.15, 0.5, 0);
  k.box(2.3, 0.06, 0.1, 0x1e1f24, -0.1, 0, 1.36);
  for (const [x, z] of [[0.45, 0.55], [-0.45, 0.6], [0.45, -0.55], [-0.45, -0.6]]) k.cyl(0.24, 0.1, 0x1e1f24, x, z, 1.05);
  for (const x of [-0.6, 0.1, 0.7]) k.box(0.12, 0.1, 3, 0x1e1f24, x, 0, 0.15);
  return k.g;
};

const paperPlane = () => {
  const k = new Kit();
  tris(k, [2.4, 0, 0, -1.8, 0.35, -1.9, -1.5, 0, -0.15], 0xffffff);
  tris(k, [2.4, 0, 0, -1.5, 0, 0.15, -1.8, 0.35, 1.9], 0xe9eef5);
  tris(k, [2.4, 0, 0, -1.5, 0, -0.15, -1.5, -0.8, 0, 2.4, 0, 0, -1.5, -0.8, 0, -1.5, 0, 0.15], 0xc9d3e0);
  return k.g;
};

const clockFace = () => {
  const k = new Kit();
  k.cyl(4.4, 0.7, 0x2f8f86, 0, 0, 0, {}, 28);
  k.cyl(3.9, 0.06, 0xfdfbf2, 0, 0, 0.7, {}, 28);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    k.box(i % 3 ? 0.4 : 0.8, 0.04, i % 3 ? 0.14 : 0.28, 0x26334a, Math.cos(a) * 3.3, Math.sin(a) * 3.3, 0.77, -a);
  }
  for (const s of [1, -1]) k.ball(1.1, 0xf2c94c, 3.6, 0.6, s * 2.9);
  return k.g;
};
const clockHand = (len: number, w: number, color: number, y: number) => () => {
  const k = new Kit();
  k.box(len, 0.1, w, color, len * 0.38, 0, y);
  k.cyl(0.3, 0.14, color, 0, 0, y);
  return k.g;
};

const cradleStage = () => {
  const k = new Kit();
  k.box(6.6, 0.5, 4, 0x34383f, 0, 0);
  for (const z of [-1.7, 1.7]) {
    for (const x of [-2.9, 2.9]) k.cyl(0.12, 4.6, 0xc9ced6, x, z, 0.4);
    k.box(6, 0.2, 0.2, 0xc9ced6, 0, z, 4.9);
  }
  for (const x of [-1.3, 0, 1.3]) k.ball(0.65, 0xdfe5ea, x, 1.6, 0, { metalness: 0.6 });
  return k.g;
};
/** Hangs from its origin (the cross bar), swinging along x. */
const cradleBall = () => {
  const k = new Kit();
  k.ball(0.65, 0xdfe5ea, 0, -3.3, 0);
  k.box(0.06, 3.3, 0.06, 0x9aa3ae, 0, 0, -3.3);
  return k.g;
};

const doodleSheet = (r: number) => {
  const k = new Kit();
  const size = r * 2.1;
  k.sheet(size, size, 320, (c, w) => {
    c.fillStyle = "#fffdf4";
    c.fillRect(0, 0, w, w);
    c.strokeStyle = "#c8d9ee";
    for (let y = 14; y < w; y += 14) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }
    // The figure the pencil keeps drawing (same curve as the "wander" motion).
    c.strokeStyle = "#2d4fa8";
    c.lineWidth = 4;
    c.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * PI * 2;
      c.lineTo(w / 2 + (Math.sin(a) * r * 0.8 * w) / size, w / 2 - (Math.sin(2 * a) * r * 0.8 * 0.45 * w) / size);
    }
    c.stroke();
  });
  return k.g;
};
const writingPencil = () => {
  const k = new Kit();
  // Stands on its tip, leaning back.
  const g = new THREE.Group();
  const part = (geo: THREE.BufferGeometry, color: number, y: number) => {
    const m = k.add(geo, color, 0, y, 0);
    g.add(m);
  };
  part(new THREE.ConeGeometry(0.42, 1.2, 6).rotateX(PI), 0xe8c595, 0.6);
  part(new THREE.ConeGeometry(0.16, 0.4, 6).rotateX(PI), 0x2a2a2e, 0.2);
  part(new THREE.CylinderGeometry(0.42, 0.42, 5, 6), 0x3f9b4b, 3.7);
  part(new THREE.CylinderGeometry(0.44, 0.44, 0.4, 8), 0xb8b8b8, 6.4);
  part(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 8), 0xf28fa6, 6.8);
  g.rotation.set(0.35, 0, 0.75);
  k.g.add(g);
  return k.g;
};

const duck = (s: number) => () => {
  const k = new Kit();
  const y = 0xffd23f;
  k.ball(1.1 * s, y, 0, 0.75 * s, 0).scale.set(1.25, 0.8, 1);
  k.ball(0.62 * s, y, 0.95 * s, 1.65 * s, 0);
  k.ball(0.4 * s, y, -1.25 * s, 1.1 * s, 0);
  k.box(0.6 * s, 0.2 * s, 0.5 * s, 0xf28c28, 1.65 * s, 0, 1.5 * s);
  for (const z of [0.35, -0.35]) k.ball(0.1 * s, 0x1e1f24, 1.35 * s, 1.85 * s, z * s);
  return k.g;
};
const mallard = (s: number, head: number) => () => {
  const k = new Kit();
  k.ball(1 * s, s < 1 ? 0xd9c07a : 0x9a7b58, 0, 0.5 * s, 0).scale.set(1.4, 0.7, 0.9);
  k.ball(0.45 * s, head, 1.1 * s, 1.2 * s, 0);
  k.box(0.5 * s, 0.14 * s, 0.34 * s, 0xf2b134, 1.65 * s, 0, 1.05 * s);
  return k.g;
};

/** Free triangles (drawn from both sides, see the actor's material). */
const tris = (k: Kit, points: number[], color: number) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  k.add(g, color, 0, 0, 0);
};

const paperBoat = () => {
  const k = new Kit();
  const bow = [2.7, 1.5, 0];
  const stern = [-2.7, 1.5, 0];
  for (const s of [1, -1]) {
    const rim = [0, 1, s * 1.35];
    tris(k, [...bow, ...rim, 0, 0, 0, ...stern, 0, 0, 0, ...rim], s > 0 ? 0xffffff : 0xe3eaf2);
  }
  k.add(new THREE.ConeGeometry(1.25, 2.3, 4), 0xf2f6fa, 0, 1.7, 0, PI / 4).scale.z = 0.7;
  k.cyl(0.05, 1, 0xc99a62, 0, 0, 2.7);
  k.box(0.9, 0.5, 0.06, 0xe8452c, -0.45, 0, 3.2);
  return k.g;
};

const shark = () => {
  const k = new Kit();
  const s = new THREE.Shape();
  s.moveTo(-1, 0);
  s.quadraticCurveTo(-0.9, 1.9, -1.4, 2.4);
  s.quadraticCurveTo(0.6, 2, 1.2, 0);
  k.add(new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: false }), 0x5b6f80, 0, 0, -0.18);
  // Body just under the surface, and its wake.
  k.ball(1, 0x7f97a8, 0, 0.02, 0).scale.set(3.1, 0.12, 1);
  k.box(1.1, 0.12, 2.6, 0x7f97a8, -3.2, 0, 0, 0);
  for (const z of [1, -1]) k.box(3.4, 0.05, 0.22, 0xf4fbff, -1, z * 1.6, 0.04, z * 0.22);
  return k.g;
};

const swimRing = () => {
  const k = new Kit();
  // Slices of a torus, turned into place one after the other.
  for (let i = 0; i < 8; i++) k.add(new THREE.TorusGeometry(1.9, 0.7, 7, 4, PI / 4).rotateX(PI / 2).rotateY((i / 8) * PI * 2), i % 2 ? 0xffffff : 0xe8452c, 0, 0.45, 0);
  return k.g;
};

const snowman = (scarf: number) => () => {
  const k = new Kit();
  k.ball(0.9, 0xffffff, 0, 0.85, 0);
  k.ball(0.62, 0xffffff, 0, 2.05, 0);
  k.ring(0.52, 0.16, scarf, 0, 0, 1.55, 12);
  k.cyl(0.55, 0.1, 0x26262b, 0, 0, 2.5);
  k.cyl(0.36, 0.6, 0x26262b, 0, 0, 2.55);
  k.add(new THREE.ConeGeometry(0.12, 0.6, 6), 0xf28a2e, 0.8, 2.05, 0, 0, {}, 0, -PI / 2);
  k.box(1.6, 0.08, 0.14, 0xc9ced6, 0, 0.35);
  k.box(1.6, 0.08, 0.14, 0xc9ced6, 0, -0.35);
  return k.g;
};
const icePond = (r: number) => {
  const k = new Kit();
  k.cyl(r * 0.98, 0.06, 0xf4f8ff, 0, 0, 0, {}, 30);
  k.cyl(r * 0.92, 0.04, 0xc2ecff, 0, 0, 0.05, {}, 30);
  k.ring(r * 0.8, 0.04, 0xe6f6ff, 0, 0, 0.1, 40);
  k.ring(r * 0.72, 0.03, 0xe6f6ff, 0, 0, 0.1, 40);
  k.cone(1.1, 3, 0x3f8f4e, 0, 0, 0.1, 8);
  k.cone(0.8, 2, 0x4fa35e, 0, 0, 1.7, 8);
  k.ball(0.25, 0xf2c94c, 0, 3.8, 0);
  return k.g;
};

const toySoldier = () => {
  const k = new Kit();
  k.cyl(0.45, 1.2, 0x1d2a5a, 0, 0);
  k.cyl(0.55, 1.4, 0xc0392b, 0, 0, 1.2);
  k.ball(0.45, 0xf3d2b0, 0, 3, 0);
  k.cyl(0.48, 1.1, 0x26262b, 0, 0, 3.2);
  k.box(0.1, 1, 0.7, 0xf2c94c, 0.52, 0, 1.4);
  k.box(0.35, 1.2, 0.3, 0xc0392b, 0.1, 0.75, 1.3);
  k.box(0.35, 1.2, 0.3, 0xc0392b, 0.1, -0.75, 1.3);
  return k.g;
};

const pyramidStage = () => {
  const k = new Kit();
  k.cyl(3, 0.4, 0xb98250, 0, 0, 0, {}, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + PI / 4;
    k.cyl(0.14, 4, 0x9b6a3c, Math.cos(a) * 2, Math.sin(a) * 2, 0.4);
    k.cyl(0.25, 1, 0xfdf6e3, Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0.4);
    k.cone(0.16, 0.5, 0xffb52e, Math.cos(a) * 2.6, Math.sin(a) * 2.6, 1.4, 6);
  }
  k.ring(2, 0.12, 0x9b6a3c, 0, 0, 4.4, 8);
  return k.g;
};
const pyramidRotor = () => {
  const k = new Kit();
  k.cyl(0.12, 5.8, 0x9b6a3c, 0, 0, 0.4);
  k.cyl(1.5, 0.12, 0xc99a62, 0, 0, 1, {}, 14);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2;
    k.cone(0.3, 1, [0xc0392b, 0xffffff, 0x2f6e3b, 0xf2c94c][i], Math.cos(a) * 1.1, Math.sin(a) * 1.1, 1.1, 7);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    const m = k.box(2.7, 0.08, 0.95, i % 2 ? 0xe3bf82 : 0xc99a62, Math.cos(a) * 1.7, Math.sin(a) * 1.7, 5.7, -a);
    m.rotation.order = "YXZ";
    m.rotation.x = 0.45;
  }
  return k.g;
};

const butterfly = () => {
  const k = new Kit();
  k.box(1.3, 0.16, 0.16, 0x33302c, 0, 0);
  for (const s of [1, -1]) {
    k.add(new THREE.CircleGeometry(0.85, 7).rotateX(-PI / 2), 0xffffff, 0.35, 0.1, s * 0.8);
    k.add(new THREE.CircleGeometry(0.6, 7).rotateX(-PI / 2), 0xf0f0f0, -0.45, 0.1, s * 0.6);
    k.add(new THREE.CircleGeometry(0.28, 6).rotateX(-PI / 2), 0x4a4038, 0.4, 0.13, s * 0.95);
  }
  return k.g;
};

const bird = () => {
  const k = new Kit();
  k.ball(0.5, 0xffffff, 0, 0, 0).scale.set(1.9, 0.7, 0.8);
  k.add(new THREE.ConeGeometry(0.18, 0.5, 5), 0xf28c28, 1.1, 0, 0, 0, {}, 0, -PI / 2);
  for (const s of [1, -1]) {
    k.box(0.95, 0.08, 2.1, 0xe3e8ee, -0.1, s * 1.2, 0.1, s * 0.3);
    k.box(0.5, 0.09, 0.6, 0x4a5563, -0.45, s * 2.3, 0.1, s * 0.4);
  }
  k.box(0.8, 0.06, 0.6, 0xe3e8ee, -1.1, 0);
  return k.g;
};

const rabbit = (c: number) => () => {
  const k = new Kit();
  k.ball(0.95, c, 0, 0.85, 0).scale.set(1.35, 0.9, 0.9);
  k.ball(0.58, c, 1.2, 1.5, 0);
  for (const s of [1, -1]) k.box(1.2, 0.18, 0.36, c, 0.6, s * 0.3, 2, s * 0.15).rotation.z = -0.5;
  k.ball(0.36, 0xffffff, -1.3, 1, 0);
  return k.g;
};

const hedgehog = (s: number) => () => {
  const k = new Kit();
  k.ball(1 * s, 0x6b4f38, -0.1 * s, 0.7 * s, 0).scale.set(1.25, 0.85, 1);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const r = 0.8 * Math.sqrt(i / 16);
    k.cone(0.14 * s, 0.55 * s, i % 2 ? 0x4a3524 : 0x9a7a58, (-0.2 + Math.cos(a) * r) * s, Math.sin(a) * r * s, (1.45 - r * 0.6) * s, 4);
  }
  k.add(new THREE.ConeGeometry(0.42 * s, 0.9 * s, 7), 0xd9b98a, 1.3 * s, 0.5 * s, 0, 0, {}, 0, -PI / 2);
  k.ball(0.13 * s, 0x1e1f24, 1.75 * s, 0.5 * s, 0);
  return k.g;
};

/** A fan waving a flag (white parts take the tint). */
const fan = () => {
  const k = new Kit();
  k.box(0.6, 0.95, 0.9, 0xffffff, 0, 0, 0.55);
  k.box(0.5, 0.55, 0.8, 0x3a4660, 0, 0);
  k.ball(0.36, 0xf0c39c, 0, 1.85, 0);
  k.cyl(0.05, 2.4, 0xe6e8ea, 0.3, 0.6, 1.1, {}, 5);
  k.box(0.08, 0.8, 1.3, 0xffffff, 0.3, 1.25, 2.6);
  return k.g;
};

const scooter = () => {
  const k = new Kit();
  k.box(1.9, 0.35, 0.6, 0xffffff, 0, 0, 0.35);
  k.box(0.8, 0.55, 0.7, 0xffffff, -0.6, 0, 0.5);
  k.box(0.9, 0.16, 0.5, 0x5a3a26, -0.5, 0, 1.05);
  k.box(0.18, 1, 0.55, 0xffffff, 0.75, 0, 0.5);
  k.box(0.14, 0.14, 1.1, 0x26262b, 0.7, 0, 1.5);
  k.box(0.5, 0.8, 0.6, 0x35608f, -0.35, 0, 1.2);
  k.ball(0.32, 0xf4f1ea, -0.3, 2.3, 0);
  for (const x of [-0.75, 0.85]) k.add(new THREE.CylinderGeometry(0.34, 0.34, 0.2, 10), 0x26262b, x, 0.34, 0, 0, {}, PI / 2);
  return k.g;
};

/** White with grey wings; flies along x. */
const gull = () => {
  const k = new Kit();
  k.box(1, 0.26, 0.3, 0xffffff, 0, 0);
  k.ball(0.2, 0xffffff, 0.6, 0.2, 0);
  k.box(0.24, 0.08, 0.1, 0xf2a62e, 0.85, 0, 0.12);
  for (const s of [-1, 1]) {
    k.box(0.5, 0.06, 1.1, 0xb9c4cc, 0, s * 0.65, 0.15);
    k.box(0.34, 0.06, 0.4, 0x3a4048, -0.05, s * 1.3, 0.15);
  }
  return k.g;
};

/** Somebody on a board, the kite high in front of them. */
const kitesurfer = () => {
  const k = new Kit();
  k.box(1.7, 0.1, 0.5, 0xffffff, 0, 0, 0.1);
  k.box(0.3, 0.75, 0.4, 0x26334a, 0, 0, 0.2);
  k.box(0.34, 0.65, 0.5, 0x2f8fc0, -0.12, 0, 0.9);
  k.ball(0.2, 0xe6b68e, -0.16, 1.75, 0);
  // An arched kite in five panels, two lines down to the hands.
  for (let i = -2; i <= 2; i++) k.add(new THREE.BoxGeometry(1.1, 0.08, 0.95), i % 2 ? 0xf4f1ea : 0xffffff, 3.4, 5.8 - i * i * 0.28, i * 0.85, 0, {}, i * 0.32);
  for (const s of [-1, 1]) {
    const line = k.add(new THREE.CylinderGeometry(0.02, 0.02, 5.1, 3), 0xe6e8ea, 1.75, 3.2, s * 0.8);
    line.rotation.set(s * 0.3, 0, -0.78);
  }
  return k.g;
};

/** A toy digger that has been wound up. */
const windUpDigger = () => {
  const k = new Kit();
  for (const z of [-0.85, 0.85]) k.box(2.8, 0.8, 0.55, 0x2b2c31, 0, z);
  k.box(2.3, 0.85, 1.6, 0xf2b92c, -0.1, 0, 0.8);
  k.box(1, 1.2, 1, 0xbfe0ee, -0.2, -0.2, 1.6);
  k.box(1.2, 0.18, 1.2, 0xf2b92c, -0.2, -0.2, 2.8);
  k.box(2, 0.3, 0.35, 0xf2b92c, 1.3, 0.45, 2).rotation.z = 0.4;
  k.box(1.5, 0.26, 0.3, 0xf2b92c, 2.4, 0.45, 1.5).rotation.z = -1;
  k.box(0.8, 0.6, 1, 0x4a4f57, 2.6, 0.45, 0.5);
  k.cyl(0.1, 0.7, 0xd4af37, -1.2, 0, 1.6);
  k.box(0.14, 0.5, 1, 0xd4af37, -1.2, 0, 2.3);
  return k.g;
};

const henModel = (c: number) => () => {
  const k = new Kit();
  k.ball(1, c, 0, 1.15, 0).scale.set(1.2, 0.95, 0.9);
  k.cone(0.55, 1.2, c, -1.1, 0, 1.2, 6).rotation.z = 0.7;
  k.ball(0.45, c, 0.85, 1.9, 0);
  for (const x of [0.7, 0.95]) k.ball(0.16, 0xd8322a, x, 2.4, 0);
  k.add(new THREE.ConeGeometry(0.15, 0.45, 5), 0xf2a62e, 1.4, 1.9, 0, 0, {}, 0, -PI / 2);
  for (const s of [1, -1]) {
    k.ball(0.09, 0x1e1f24, 1.15, 2.05, s * 0.3);
    k.cyl(0.07, 0.5, 0xf2a62e, 0, s * 0.35, 0, {}, 5);
  }
  return k.g;
};

const chick = () => {
  const k = new Kit();
  k.ball(0.45, 0xf6d23c, 0, 0.5, 0);
  k.ball(0.3, 0xf6d23c, 0.3, 0.98, 0);
  k.add(new THREE.ConeGeometry(0.09, 0.28, 5), 0xf28c28, 0.65, 0.95, 0, 0, {}, 0, -PI / 2);
  return k.g;
};

const pig = (s: number) => () => {
  const k = new Kit();
  const c = 0xf2a7a8;
  k.ball(s, c, 0, 1.2 * s, 0).scale.set(1.7, 1, 1.05);
  k.ball(0.72 * s, c, 1.6 * s, 1.5 * s, 0);
  k.add(new THREE.CylinderGeometry(0.34 * s, 0.34 * s, 0.35 * s, 10), 0xe58a8e, 2.3 * s, 1.4 * s, 0, 0, {}, 0, PI / 2);
  for (const z of [1, -1]) {
    k.cone(0.26 * s, 0.5 * s, 0xe58a8e, 1.5 * s, z * 0.45 * s, 2 * s, 4).rotation.x = z * 0.4;
    k.ball(0.1 * s, 0x1e1f24, 2.1 * s, 1.75 * s, z * 0.32 * s);
    for (const x of [-0.95, 0.95]) k.cyl(0.24 * s, 0.7 * s, 0xe58a8e, x * s, z * 0.5 * s, 0, {}, 7);
  }
  k.add(new THREE.TorusGeometry(0.24 * s, 0.07 * s, 5, 10), c, -1.75 * s, 1.5 * s, 0);
  // Been in the mud.
  k.ball(0.55 * s, 0x6b4a2c, -0.7 * s, 0.8 * s, 0.68 * s).scale.z = 0.6;
  return k.g;
};

const littleTractor = () => {
  const k = new Kit();
  k.box(2.4, 1, 1.1, 0xffffff, 0.9, 0, 1.1);
  k.box(1.3, 1.4, 1.3, 0xbfe0ee, -0.8, 0, 1.9);
  k.box(1.6, 0.2, 1.6, 0xffffff, -0.8, 0, 3.3);
  k.box(1.6, 0.8, 1.4, 0xffffff, -0.9, 0, 1.1);
  k.cyl(0.1, 1.2, 0x3a4048, 1.4, 0.3, 2.1);
  k.ball(0.34, 0xf0c39c, -0.7, 2.7, 0);
  for (const s of [1, -1]) {
    k.add(new THREE.CylinderGeometry(1.2, 1.2, 0.6, 14), 0x26262b, -1, 1.2, s * 1.05, 0, {}, PI / 2);
    k.add(new THREE.CylinderGeometry(0.6, 0.6, 0.64, 10), 0xf2c230, -1, 1.2, s * 1.05, 0, {}, PI / 2);
    k.add(new THREE.CylinderGeometry(0.7, 0.7, 0.45, 12), 0x26262b, 1.5, 0.7, s * 0.85, 0, {}, PI / 2);
  }
  return k.g;
};

const hayTrailer = () => {
  const k = new Kit();
  k.box(3, 0.3, 1.9, 0x8a5f38, 0, 0, 0.9);
  k.box(1.1, 0.14, 0.14, 0x3a4048, 2, 0, 0.9);
  for (const x of [-0.75, 0.75]) k.add(new THREE.CylinderGeometry(0.7, 0.7, 1.7, 12), 0xdcb552, x, 1.9, 0, 0, {}, PI / 2);
  for (const s of [1, -1]) k.add(new THREE.CylinderGeometry(0.6, 0.6, 0.35, 12), 0x26262b, -0.2, 0.6, s * 1, 0, {}, PI / 2);
  return k.g;
};

const CLEAR: THREE.MeshStandardMaterialParameters = { transparent: true, opacity: 0.6, depthWrite: false, roughness: 0.1 };

const PAPER: THREE.MeshStandardMaterialParameters = { side: THREE.DoubleSide, roughness: 0.9 };

const FAN_COLORS = [0xd8322a, 0x2456a6, 0xf2c94c, 0x3f9b4b, 0xf28c28];

const ACTORS: Record<string, ActorDef[]> = {
  kinderzimmer: [
    { r: 9, count: 4, motion: { type: "loop", speed: 5, gap: 3.4 }, models: [loco(0xe8452c, 0x2d6cdf), wagon(0x3f9b4b, 0xe8452c), wagon(0xf2b134, 0x2d6cdf)], stage: rails },
    { r: 7, count: 1, motion: { type: "wander", speed: 6 }, models: [mouse(0x8fa3b8, true)] },
    { r: 3.2, count: 1, motion: { type: "spin", speed: 1.4 }, models: [spinningTop] },
    { r: 6, count: 1, motion: { type: "loop", speed: 4, hop: 3.2 }, models: [beachBall] },
    { r: 9, count: 1, motion: { type: "loop", speed: 9, height: 5 }, models: [propPlane] },
  ],
  kueche: [
    { r: 8, count: 11, motion: { type: "loop", speed: 2.6, gap: 2.6 }, models: [ant(false), ant(true), ant(false)] },
    { r: 8, count: 1, motion: { type: "wander", speed: 4 }, models: [robotVacuum] },
    { r: 4, count: 6, motion: { type: "rise", speed: 0.22, height: 2.8, lift: 5 }, models: [puff(0xffffff)], stage: pot, mat: { ...CLEAR, opacity: 0.4 } },
    { r: 7, count: 1, motion: { type: "wander", speed: 7 }, models: [mouse(0xb7a08a, false)] },
    { r: 2.6, count: 1, motion: { type: "spin", speed: 0.12 }, models: [eggTimer] },
  ],
  schreibtisch: [
    { r: 7, count: 2, motion: { type: "wander", speed: 3, gap: 7 }, models: [ladybug] },
    { r: 9, count: 1, motion: { type: "loop", speed: 9, height: 5 }, models: [paperPlane], mat: PAPER, tints: [0xffffff, 0xffe9a8, 0xbfe0ff, 0xffc9d6] },
    { r: 5, count: 2, motion: { type: "spin", speed: -0.012 }, models: [clockHand(2.6, 0.32, 0x26334a, 0.85), clockHand(3.6, 0.16, 0xe8452c, 1)], stage: clockFace },
    { r: 6.5, count: 1, motion: { type: "wander", speed: 5 }, models: [writingPencil], stage: doodleSheet },
    { r: 4.5, count: 2, motion: { type: "swing", speed: 0.7, height: 4.9, apart: 2.6 }, models: [cradleBall], stage: cradleStage },
  ],
  bad: [
    { r: 7.5, count: 4, motion: { type: "loop", speed: 2.6, gap: 3, bob: 0.12 }, models: [duck(1.35), duck(0.7)] },
    { r: 7, count: 1, motion: { type: "wander", speed: 3, bob: 0.2 }, models: [paperBoat], mat: PAPER, tints: [0xffffff, 0xfff0b8, 0xcfe6ff, 0xffd3de] },
    { r: 5, count: 9, motion: { type: "rise", speed: 0.16, height: 0.3, lift: 7 }, models: [puff(0xf2fbff)], mat: CLEAR },
    { r: 6.5, count: 1, motion: { type: "loop", speed: 5 }, models: [shark] },
    { r: 3.6, count: 1, motion: { type: "spin", speed: 0.05, bob: 0.15 }, models: [swimRing] },
  ],
  weihnachten: [
    { r: 8.5, count: 3, motion: { type: "loop", speed: 3.6, gap: 4.4 }, models: [snowman(0xd8322a), snowman(0x2f8f4e), snowman(0x2d6cdf)], stage: icePond },
    { r: 4, count: 1, motion: { type: "spin", speed: 0.16 }, models: [pyramidRotor], stage: pyramidStage },
    { r: 7, count: 5, motion: { type: "loop", speed: 2.4, gap: 2.7, hop: 0.35 }, models: [toySoldier] },
    { r: 8, count: 16, motion: { type: "rise", speed: 0.1, lift: -9 }, models: [puff(0xffffff)], scale: 0.42 },
  ],
  sandkasten: [
    { r: 8, count: 11, motion: { type: "loop", speed: 2.4, gap: 2.6 }, models: [ant(false), ant(true), ant(false)] },
    { r: 7, count: 1, motion: { type: "wander", speed: 3.5 }, models: [windUpDigger] },
    { r: 6.5, count: 3, motion: { type: "wander", speed: 4, gap: 5, height: 2.4, bob: 0.5, flap: 3 }, models: [butterfly], tints: [0xf6c945, 0xf28fb4, 0x7fb8f0, 0xffffff] },
    { r: 5, count: 1, motion: { type: "loop", speed: 4, hop: 3 }, models: [beachBall] },
    { r: 4.5, count: 2, motion: { type: "wander", speed: 2.5, gap: 5 }, models: [ladybug] },
  ],
  bauernhof: [
    { r: 6, count: 6, motion: { type: "loop", speed: 2.2, gap: 2.1 }, models: [henModel(0xfaf6ec), chick] },
    { r: 7.5, count: 3, motion: { type: "wander", speed: 3, gap: 5 }, models: [pig(1.15), pig(0.65)] },
    { r: 11, count: 2, motion: { type: "loop", speed: 5, gap: 4.6 }, models: [littleTractor, hayTrailer], tints: [0xd8322a, 0x3f8f3a, 0x2d6cdf] },
    { r: 10, count: 5, motion: { type: "loop", speed: 10, gap: 4.6, height: 8, flap: 1.8 }, models: [bird] },
    { r: 6.5, count: 3, motion: { type: "wander", speed: 4, gap: 5, height: 2.4, bob: 0.5, flap: 3 }, models: [butterfly], tints: [0xf6c945, 0x7fb8f0, 0xffffff, 0xf28c3a] },
    { r: 5, count: 3, motion: { type: "wander", speed: 2, gap: 4 }, models: [henModel(0xb5693a), henModel(0xfaf6ec), henModel(0x4a3a32)] },
  ],
  waldpark: [
    { r: 6.5, count: 3, motion: { type: "wander", speed: 4, gap: 5, height: 2.4, bob: 0.5, flap: 3 }, models: [butterfly], tints: [0xf6c945, 0xf28fb4, 0x7fb8f0, 0xffffff, 0xf28c3a] },
    { r: 7.5, count: 2, motion: { type: "loop", speed: 5, gap: 5, hop: 1.4 }, models: [rabbit(0xb08d68), rabbit(0xe6ddd0)] },
    { r: 6, count: 4, motion: { type: "loop", speed: 1.6, gap: 2.6 }, models: [hedgehog(1.1), hedgehog(0.65)] },
    { r: 10, count: 5, motion: { type: "loop", speed: 9, gap: 4.6, height: 7, flap: 1.6 }, models: [bird] },
  ],
  monaco: [
    { r: 9, count: 5, motion: { type: "loop", speed: 8, gap: 4.2, height: 8, flap: 1.3 }, models: [bird] },
    { r: 12, count: 1, motion: { type: "loop", speed: 9, bob: 0.12 }, models: [BOATS[2]], afloat: true },
    { r: 14, count: 1, motion: { type: "wander", speed: 4, bob: 0.1 }, models: [BOATS[0]], scale: 1.3, afloat: true },
    { r: 2.6, count: 5, motion: { type: "loop", speed: 0.5, gap: 2.4, hop: 0.45 }, models: [fan], tints: [0xe8452c, 0xf2b134, 0x2d6cdf, 0x3f9b4b, 0xf6a6c8], afloat: false },
    { r: 6, count: 1, motion: { type: "wander", speed: 5 }, models: [scooter], tints: [0xf28fa6, 0x7fd6c0, 0xf2d06a, 0xf4f1ea], afloat: false },
  ],
  beachcity: [
    { r: 10, count: 6, motion: { type: "loop", speed: 8, gap: 4.4, height: 8, flap: 1.2 }, models: [gull] },
    { r: 13, count: 1, motion: { type: "loop", speed: 4, bob: 0.1 }, models: [SAILS[0]], afloat: true },
    { r: 9, count: 1, motion: { type: "wander", speed: 9, bob: 0.12 }, models: [kitesurfer], tints: [0xf47a1c, 0xe8452c, 0xf2d06a, 0x2fb7b0], afloat: true },
    { r: 5, count: 1, motion: { type: "loop", speed: 4, hop: 3 }, models: [beachBall], afloat: false },
    { r: 2.6, count: 5, motion: { type: "loop", speed: 0.5, gap: 2.4, hop: 0.45 }, models: [fan], tints: [0xf47a1c, 0xff8f2e, 0xf47a1c, 0xe86a10], afloat: false },
    { r: 7, count: 2, motion: { type: "loop", speed: 5, gap: 5, hop: 1.2 }, models: [rabbit(0xb99a72), rabbit(0xd8c7a6)], afloat: false },
  ],
  eifelgp: [
    { r: 10, count: 5, motion: { type: "loop", speed: 9, gap: 4.6, height: 8, flap: 1.6 }, models: [bird] },
    { r: 2.6, count: 5, motion: { type: "loop", speed: 0.5, gap: 2.4, hop: 0.45 }, models: [fan], tints: FAN_COLORS },
    { r: 7, count: 1, motion: { type: "wander", speed: 5 }, models: [scooter], tints: [0xd8322a, 0xf2c94c, 0x2fb7b0, 0xf4f1ea] },
    { r: 7.5, count: 2, motion: { type: "loop", speed: 5, gap: 5, hop: 1.4 }, models: [rabbit(0xb08d68), rabbit(0xe6ddd0)] },
  ],
  eifelschleife: [
    { r: 10, count: 5, motion: { type: "loop", speed: 9, gap: 4.6, height: 9, flap: 1.6 }, models: [bird] },
    { r: 2.6, count: 5, motion: { type: "loop", speed: 0.5, gap: 2.4, hop: 0.45 }, models: [fan], tints: FAN_COLORS },
    { r: 7.5, count: 2, motion: { type: "loop", speed: 5, gap: 5, hop: 1.4 }, models: [rabbit(0xb08d68), rabbit(0x9a7a58)] },
    { r: 6, count: 4, motion: { type: "loop", speed: 1.6, gap: 2.6 }, models: [hedgehog(1.1), hedgehog(0.65)] },
    { r: 6.5, count: 3, motion: { type: "wander", speed: 4, gap: 5, height: 2.4, bob: 0.5, flap: 3 }, models: [butterfly], tints: [0xf6c945, 0x7fb8f0, 0xffffff, 0xf28c3a] },
  ],
  deutschlandring: [
    { r: 10, count: 5, motion: { type: "loop", speed: 9, gap: 4.6, height: 8, flap: 1.6 }, models: [bird] },
    { r: 2.6, count: 5, motion: { type: "loop", speed: 0.5, gap: 2.4, hop: 0.45 }, models: [fan], tints: FAN_COLORS },
    { r: 7, count: 1, motion: { type: "wander", speed: 5 }, models: [scooter], tints: [0xf2c230, 0xd8322a, 0x26262b, 0xf4f1ea] },
    { r: 6, count: 4, motion: { type: "loop", speed: 1.6, gap: 2.6 }, models: [hedgehog(1.1), hedgehog(0.65)] },
  ],
  karlmayring: [
    { r: 10, count: 5, motion: { type: "loop", speed: 9, gap: 4.6, height: 8, flap: 1.6 }, models: [bird] },
    { r: 2.6, count: 5, motion: { type: "loop", speed: 0.5, gap: 2.4, hop: 0.45 }, models: [fan], tints: FAN_COLORS },
    { r: 7.5, count: 2, motion: { type: "loop", speed: 5, gap: 5, hop: 1.4 }, models: [rabbit(0xb08d68), rabbit(0xe6ddd0)] },
    { r: 6.5, count: 3, motion: { type: "wander", speed: 4, gap: 5, height: 2.4, bob: 0.5, flap: 3 }, models: [butterfly], tints: [0xf6c945, 0x7fb8f0, 0xffffff, 0xf28c3a] },
  ],
  schumiring: [
    { r: 10, count: 5, motion: { type: "loop", speed: 9, gap: 4.6, height: 8, flap: 1.6 }, models: [bird] },
    { r: 2.6, count: 5, motion: { type: "loop", speed: 0.5, gap: 2.4, hop: 0.45 }, models: [fan], tints: FAN_COLORS },
    { r: 7, count: 1, motion: { type: "wander", speed: 5 }, models: [scooter], tints: [0xd8322a, 0xf2c94c, 0x2fb7b0, 0xf4f1ea] },
    { r: 7.5, count: 2, motion: { type: "loop", speed: 5, gap: 5, hop: 1.4 }, models: [rabbit(0xb08d68), rabbit(0xe6ddd0)] },
  ],
};

/** Regulars with a fixed place, added by the plan after the spread-out ones. */
const FIXED: Record<string, ActorDef> = {
  weihnachten: { r: 21, count: 5, motion: { type: "loop", speed: 7, gap: 3.6, height: 0.62 }, models: [loco(0xb3262b, 0xf2c94c), wagon(0x2f6e3b, 0xd8322a), wagon(0xb3262b, 0xf4f1ea)] },
  bauernhof: { r: 10, count: 5, motion: { type: "loop", speed: 1.8, gap: 3, bob: 0.06 }, models: [mallard(1.3, 0x2f7a4d), mallard(0.7, 0xd9c07a)] },
  waldpark: { r: 10, count: 5, motion: { type: "loop", speed: 1.8, gap: 3, bob: 0.06 }, models: [mallard(1.1, 0x2f7a4d), mallard(0.6, 0xd9c07a)] },
};

const defs = (id: string) => [...(ACTORS[id] ?? []), ...(FIXED[id] ? [FIXED[id]] : [])];

/** Index of the train around the Christmas tree. */
export const TREE_TRAIN = ACTORS.weihnachten.length;

/** Room each spread-out kind needs. */
export function ambientRadii(id: string): number[] {
  return (ACTORS[id] ?? []).map((a) => a.r);
}

/** Whether a kind belongs on the water, on land, or anywhere (undefined). */
export function ambientAfloat(id: string, kind: number): boolean | undefined {
  return defs(id)[kind].afloat;
}

/** How a kind moves (for tests). */
export function ambientMotion(id: string, kind: number): { motion: Motion; count: number } {
  const d = defs(id)[kind];
  return { motion: d.motion, count: d.count };
}

export interface Ambient {
  group: THREE.Group;
  /** Still scenery, to be merged with the other scenes. */
  stages: THREE.Object3D[];
  animate(time: number): void;
}

export function buildAmbient(id: string, spots: ActorSpot[], rng: Rng): Ambient {
  const group = new THREE.Group();
  const stages: THREE.Object3D[] = [];
  const runs: { mesh: THREE.InstancedMesh; def: ActorDef; items: { spot: ActorSpot; k: number }[] }[] = [];
  defs(id).forEach((def, kind) => {
    const mine = spots.filter((s) => s.kind === kind);
    if (!mine.length) return;
    if (def.stage)
      for (const s of mine) {
        const g = def.stage(s.r, rng);
        g.position.set(s.x, 0, -s.y);
        g.rotation.y = s.rot;
        stages.push(g);
      }
    def.models.forEach((model, mi) => {
      // Member 0 leads; the others share the remaining models.
      const rest = def.models.length - 1;
      const ks = Array.from({ length: def.count }, (_, k) => k).filter((k) => (k === 0 || rest === 0 ? 0 : 1 + ((k - 1) % rest)) === mi);
      const items = mine.flatMap((spot) => ks.map((k) => ({ spot, k })));
      if (!items.length) return;
      const mesh = new THREE.InstancedMesh(
        bakeGeometry(model()),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, flatShading: true, ...def.mat }),
        items.length,
      );
      if (def.tints) items.forEach((it, i) => mesh.setColorAt(i, new THREE.Color(def.tints![(Math.floor(it.spot.phase * 97) + it.k) % def.tints!.length])));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // They move, so a once-computed bounding sphere would be wrong.
      mesh.frustumCulled = false;
      mesh.castShadow = !def.mat?.transparent;
      mesh.receiveShadow = false;
      group.add(mesh);
      runs.push({ mesh, def, items });
    });
  });

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, "YXZ");
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const pose: Pose = { x: 0, y: 0, h: 0, heading: 0, roll: 0, scale: 1, wide: 1 };
  return {
    group,
    stages,
    animate(time) {
      for (const { mesh, def, items } of runs) {
        items.forEach(({ spot, k }, i) => {
          actorPose(spot, def.motion, k, def.count, time, pose);
          // Pendulums swing along their length, everything else rolls sideways.
          if (def.motion.type === "swing") e.set(0, pose.heading, pose.roll);
          else e.set(pose.roll, pose.heading, 0);
          const z = pose.scale * (def.scale ?? 1);
          m.compose(p.set(pose.x, pose.h, -pose.y), q.setFromEuler(e), s.set(z, z, z * pose.wide));
          mesh.setMatrixAt(i, m);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

