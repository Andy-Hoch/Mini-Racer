import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { planDecor, type DecorPlan, type Spot } from "./decorLayout";
import { shadowed, std } from "./util";

/**
 * Theme dressing for each track, purely visual (no collisions): small flat
 * details in the runoff and on the floor, one big ground motif in the
 * infield and a few little scenes in and around it.
 */

type Rng = () => number;
const PI = Math.PI;
const SCENE_SCALE = 1.6;

// ---------- Small details (instanced) ----------

interface Detail {
  geo: () => THREE.BufferGeometry;
  colors: number[];
  /** Height above the floor (flat things lie just on it). */
  y: number;
  mat?: THREE.MeshStandardMaterialParameters;
  /** Where it appears: in the runoff strip, on the floor around the track, or both. */
  where: "runoff" | "floor" | "both";
}

const flat = (g: THREE.BufferGeometry) => g.rotateX(-PI / 2);
const GEO = {
  dot: () => flat(new THREE.CircleGeometry(0.35, 8)),
  flower: () => flat(new THREE.CircleGeometry(0.55, 5)),
  clover: () => flat(new THREE.CircleGeometry(0.4, 3)),
  strip: () => flat(new THREE.PlaneGeometry(1.6, 0.16)),
  needle: () => flat(new THREE.PlaneGeometry(0.7, 0.07)),
  confetti: () => flat(new THREE.PlaneGeometry(0.28, 0.28)),
  crumb: () => new THREE.DodecahedronGeometry(0.2, 0),
  pea: () => new THREE.IcosahedronGeometry(0.3, 1),
  drop: () => flat(new THREE.CircleGeometry(0.32, 10)),
  bubble: () => new THREE.IcosahedronGeometry(0.32, 1),
  shaving: () => flat(new THREE.RingGeometry(0.18, 0.5, 9, 1, 0, 4.2)),
  blot: () => {
    const s = new THREE.Shape();
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * PI * 2;
      const r = 0.55 + 0.18 * Math.sin(i * 2.7);
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return flat(new THREE.ShapeGeometry(s));
  },
  leaf: () => {
    const s = new THREE.Shape();
    s.moveTo(-0.6, 0);
    s.quadraticCurveTo(0, 0.4, 0.6, 0);
    s.quadraticCurveTo(0, -0.4, -0.6, 0);
    return flat(new THREE.ShapeGeometry(s));
  },
  crayon: () => new THREE.CylinderGeometry(0.16, 0.16, 1.8, 6).rotateZ(PI / 2),
};

// ---------- Scenes ----------

const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = mats.get(key);
  if (!m) mats.set(key, (m = std(color, opts)));
  return m;
}

/** Tiny builder: parts in the scene's own frame (x forward, y up, z sideways). */
class Kit {
  readonly g = new THREE.Group();
  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ry = 0, opts: THREE.MeshStandardMaterialParameters = {}, rx = 0, rz = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat(color, opts));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    this.g.add(m);
    return m;
  }
  box(w: number, h: number, d: number, color: number, x: number, z: number, y = 0, ry = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry);
  }
  cyl(r: number, h: number, color: number, x: number, z: number, y = 0, opts: THREE.MeshStandardMaterialParameters = {}, seg = 10) {
    return this.add(new THREE.CylinderGeometry(r, r, h, seg), color, x, y + h / 2, z, 0, opts);
  }
  /** A cylinder lying on its side along `ry`. */
  log(r: number, len: number, color: number, x: number, z: number, ry: number, seg = 8) {
    return this.add(new THREE.CylinderGeometry(r, r, len, seg), color, x, r, z, ry, {}, 0, PI / 2);
  }
  ball(r: number, color: number, x: number, y: number, z: number, opts: THREE.MeshStandardMaterialParameters = {}) {
    return this.add(new THREE.IcosahedronGeometry(r, 1), color, x, y, z, 0, opts);
  }
  cone(r: number, h: number, color: number, x: number, z: number, y = 0, seg = 8) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y + h / 2, z);
  }
}

const TOY = [0xe8452c, 0xf2b134, 0x2d6cdf, 0x3f9b4b, 0xf28c28, 0x9b59d0];
const pickOf = <T,>(rng: Rng, list: T[]) => list[Math.floor(rng() * list.length)];

function blockCastle(rng: Rng): THREE.Group {
  const k = new Kit();
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) k.box(2.4, 2.4, 2.4, pickOf(rng, TOY), x, z);
  k.box(2.4, 2.4, 2.4, pickOf(rng, TOY), 0, 0, 2.4);
  for (const [x, z] of [[-2.6, -2.6], [2.6, 2.6]]) {
    k.cyl(1, 4.2, pickOf(rng, TOY), x, z);
    k.cone(1.25, 1.8, 0xe8452c, x, z, 4.2);
  }
  return k.g;
}

function parkedCars(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 3; i++) {
    const z = (i - 1) * 2.4;
    const c = pickOf(rng, TOY);
    k.box(2.6, 0.7, 1.4, c, 0, z, 0.35);
    k.box(1.3, 0.6, 1.2, c, -0.2, z, 1.05);
    for (const [x, s] of [[0.8, 1], [-0.8, 1], [0.8, -1], [-0.8, -1]]) k.add(new THREE.CylinderGeometry(0.35, 0.35, 0.3, 10), 0x1e1f24, x, 0.35, z + s * 0.72, 0, {}, PI / 2);
  }
  return k.g;
}

function crayons(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.35 + (rng() - 0.5) * 0.2;
    const c = pickOf(rng, TOY);
    k.log(0.32, 3.2, c, Math.cos(a) * 1.2, Math.sin(a) * 1.2, -a);
    k.add(new THREE.ConeGeometry(0.32, 0.8, 6), c, Math.cos(a) * 3.2, 0.32, Math.sin(a) * 3.2, -a, {}, 0, -PI / 2);
  }
  return k.g;
}

function cookiePlate(rng: Rng, star = false): THREE.Group {
  const k = new Kit();
  k.cyl(2.6, 0.15, 0xf5f3ee, 0, 0);
  k.cyl(2.2, 0.05, 0xe9e4da, 0, 0, 0.15);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + rng();
    const c = k.cyl(0.75, 0.22, star ? 0xd9a35b : 0xb5793f, Math.cos(a) * 1.1, Math.sin(a) * 1.1, 0.2, {}, star ? 5 : 10);
    c.rotation.y = rng() * PI;
    if (!star) for (let j = 0; j < 3; j++) k.box(0.18, 0.08, 0.18, 0x4a2c17, Math.cos(a) * 1.1 + (rng() - 0.5) * 0.8, Math.sin(a) * 1.1 + (rng() - 0.5) * 0.8, 0.42);
  }
  return k.g;
}

function cookiesAndMilk(rng: Rng): THREE.Group {
  const k = new Kit();
  k.g.add(cookiePlate(rng, true));
  k.cyl(0.9, 2.6, 0xfdfdfb, 3.6, 0.6, 0, { roughness: 0.3 });
  k.cyl(0.92, 0.2, 0xdfe7ee, 3.6, 0.6, 2.6, { roughness: 0.2, transparent: true, opacity: 0.6 });
  return k.g;
}

function tippedCup(rng: Rng): THREE.Group {
  const k = new Kit();
  const c = pickOf(rng, [0xf5f3ee, 0x2d6cdf, 0xe8452c]);
  k.add(new THREE.CircleGeometry(2.6, 12).rotateX(-PI / 2), 0x6b3f22, 2.2, 0.01, 0.4, 0, { roughness: 0.2 });
  k.log(1.1, 2.4, c, 0, 0, 0.2);
  k.add(new THREE.TorusGeometry(0.55, 0.16, 6, 12), c, -0.2, 1.1, 1.25, 0.2, {}, PI / 2);
  return k.g;
}

function peasAndCarrot(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 7; i++) k.ball(0.38, 0x5aa83c, (rng() - 0.5) * 3, 0.38, (rng() - 0.5) * 3);
  k.add(new THREE.ConeGeometry(0.5, 3, 7), 0xf28a2e, 1.5, 0.5, 1.8, 0.6, {}, 0, PI / 2);
  return k.g;
}

function sharpener(rng: Rng): THREE.Group {
  const k = new Kit();
  k.box(1.6, 1, 1.1, 0xb9c0c9, 0, 0, 0, 0.3);
  k.add(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), 0x2a2c33, 0.8, 0.55, 0.25, 0.3, {}, 0, PI / 2);
  for (let i = 0; i < 9; i++) {
    const s = k.add(GEO.shaving(), pickOf(rng, [0xd9a35b, 0xc98f4e, 0xe8452c, 0x2d6cdf]), 1 + rng() * 2.5, 0.03, (rng() - 0.5) * 3, rng() * 6);
    s.scale.setScalar(1 + rng());
  }
  return k.g;
}

function clipChain(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 5; i++) {
    const m = k.add(new THREE.TorusGeometry(0.6, 0.07, 4, 14), 0xc9ced6, i * 1.5 - 3, 0.07, Math.sin(i) * 0.4, rng() * 0.3, { metalness: 0.6, roughness: 0.3 }, PI / 2);
    m.scale.set(1.5, 0.8, 1);
  }
  return k.g;
}

function stickyNotes(rng: Rng): THREE.Group {
  const k = new Kit();
  [0xfff176, 0xf6a6c8, 0x9be7a8, 0x8fd3ff].forEach((c, i) => k.box(2.4, 0.06, 2.4, c, (rng() - 0.5) * 1.4, (rng() - 0.5) * 1.4, i * 0.06, rng() * 0.8));
  k.box(1.6, 0.6, 0.8, 0xf6a6c8, 2.6, 1.6, 0, 0.5);
  return k.g;
}

function duckFamily(rng: Rng): THREE.Group {
  const k = new Kit();
  const duck = (x: number, z: number, s: number, ry: number) => {
    const body = k.ball(0.9 * s, 0xf2c94c, x, 0.75 * s, z, { roughness: 0.4 });
    body.scale.set(1.3, 0.85, 1);
    k.ball(0.55 * s, 0xf2c94c, x + Math.cos(ry) * 0.75 * s, 1.55 * s, z - Math.sin(ry) * 0.75 * s, { roughness: 0.4 });
    k.add(new THREE.ConeGeometry(0.22 * s, 0.5 * s, 6), 0xf28a2e, x + Math.cos(ry) * 1.3 * s, 1.5 * s, z - Math.sin(ry) * 1.3 * s, ry, {}, 0, -PI / 2);
  };
  const ry = rng() * PI * 2;
  duck(0, 0, 1.4, ry);
  for (let i = 0; i < 3; i++) duck(-Math.cos(ry) * (2.2 + i * 1.4), Math.sin(ry) * (2.2 + i * 1.4) + (i % 2 ? 0.4 : -0.4), 0.7, ry);
  return k.g;
}

function toothbrushCup(rng: Rng): THREE.Group {
  const k = new Kit();
  k.cyl(1, 2.4, 0x7fd6e8, 0, 0, 0, { roughness: 0.2, transparent: true, opacity: 0.75 });
  for (const [c, a] of [[0xe8452c, 0.25], [0x2d6cdf, -0.3]] as [number, number][]) {
    k.add(new THREE.BoxGeometry(0.22, 4, 0.22), c, Math.sin(a) * 0.8, 2.6, 0, 0, {}, 0, a);
    k.add(new THREE.BoxGeometry(0.4, 0.6, 0.3), 0xf5f3ee, Math.sin(a) * 2.6, 4.4, 0, 0, {}, 0, a);
  }
  void rng;
  return k.g;
}

function bubbles(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 9; i++) {
    const r = 0.3 + rng() * 1.1;
    k.ball(r, 0xeaf6ff, (rng() - 0.5) * 4, r * (0.8 + rng() * 1.4), (rng() - 0.5) * 4, { roughness: 0.05, transparent: true, opacity: 0.45, metalness: 0.3 });
  }
  return k.g;
}

function presentPile(rng: Rng): THREE.Group {
  const k = new Kit();
  const cols = [0xd8322a, 0x2f8f4e, 0x2d6cdf, 0xf2c94c, 0x9b59d0];
  [[0, 0, 2.6], [2.4, 0.6, 1.8], [0.4, 2.2, 1.6], [0.2, 0.1, 1.4]].forEach(([x, z, s], i) => {
    const y = i === 3 ? 2.6 : 0;
    const ry = rng() * 0.8;
    k.box(s, s * 0.8, s, pickOf(rng, cols), x, z, y, ry);
    k.box(s + 0.04, s * 0.8 + 0.04, 0.3, 0xf2c94c, x, z, y - 0.02, ry);
    k.box(0.3, s * 0.8 + 0.04, s + 0.04, 0xf2c94c, x, z, y - 0.02, ry);
  });
  return k.g;
}

function baubles(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 6; i++) {
    const r = 0.5 + rng() * 0.5;
    k.ball(r, pickOf(rng, [0xd8322a, 0xf2c94c, 0x2d6cdf, 0xe9edf2]), (rng() - 0.5) * 4, r, (rng() - 0.5) * 4, { roughness: 0.15, metalness: 0.5 });
  }
  return k.g;
}

function mushrooms(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 5; i++) {
    const s = 0.6 + rng() * 0.8;
    const x = (rng() - 0.5) * 4;
    const z = (rng() - 0.5) * 4;
    k.cyl(0.3 * s, 1.2 * s, 0xf4f1ea, x, z);
    const cap = k.add(new THREE.SphereGeometry(0.9 * s, 10, 6, 0, PI * 2, 0, PI / 2), 0xd8322a, x, 1.2 * s, z);
    cap.scale.y = 0.7;
    for (let j = 0; j < 4; j++) {
      const a = rng() * PI * 2;
      k.ball(0.12 * s, 0xffffff, x + Math.cos(a) * 0.5 * s, 1.2 * s + 0.45 * s, z + Math.sin(a) * 0.5 * s);
    }
  }
  return k.g;
}

function logs(rng: Rng): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 3; i++) {
    const ry = rng() * PI;
    const x = (rng() - 0.5) * 3;
    const z = (i - 1) * 1.8;
    k.log(0.7, 4 + rng() * 2, 0x7a5232, x, z, ry);
  }
  k.cyl(1.2, 1.1, 0x8a6a45, 3, 2.5);
  k.cyl(1.0, 0.05, 0xd9b98a, 3, 2.5, 1.1);
  return k.g;
}

function picnic(rng: Rng): THREE.Group {
  const k = new Kit();
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 8; x++)
    for (let y = 0; y < 8; y++) {
      ctx.fillStyle = (x + y) % 2 ? "#f4f1ea" : "#d8322a";
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  const blanket = new THREE.Mesh(new THREE.PlaneGeometry(6, 4.5).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  blanket.position.y = 0.02;
  k.g.add(blanket);
  k.box(1.6, 1.1, 1.1, 0xb07a45, 1.2, 0.6, 0, 0.2);
  for (let i = 0; i < 3; i++) k.ball(0.35, 0xd8322a, -1 + rng() * 1.4, 0.37, -1 + rng() * 1.2);
  return k.g;
}

// ---------- Ground motifs (painted canvas) ----------

interface Motif {
  /** Width / height of the motif (1 = round). */
  aspect: number;
  round: boolean;
  paint(ctx: CanvasRenderingContext2D, size: number, rng: Rng): void;
}

const MOTIFS: Record<string, Motif> = {
  // A round play rug with a little printed town.
  kinderzimmer: {
    aspect: 1,
    round: true,
    paint(ctx, S, rng) {
      const c = S / 2;
      ctx.fillStyle = "#3f9b4b";
      ctx.beginPath();
      ctx.arc(c, c, c, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = "#86c45f";
      ctx.beginPath();
      ctx.arc(c, c, c * 0.9, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5fb0e6";
      ctx.beginPath();
      ctx.ellipse(c * 1.35, c * 0.62, c * 0.2, c * 0.13, 0.3, 0, PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#6b7180";
      ctx.lineWidth = S * 0.06;
      ctx.beginPath();
      ctx.arc(c, c, c * 0.55, 0, PI * 2);
      ctx.moveTo(c * 0.2, c);
      ctx.lineTo(c * 1.8, c);
      ctx.moveTo(c, c * 0.2);
      ctx.lineTo(c, c * 1.8);
      ctx.stroke();
      ctx.strokeStyle = "#ffd23f";
      ctx.lineWidth = S * 0.008;
      ctx.setLineDash([S * 0.02, S * 0.02]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * PI * 2 + 0.3;
        const r = c * (i % 2 ? 0.32 : 0.75);
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        const s = S * 0.05;
        ctx.fillStyle = pickOf(rng, ["#f4f1ea", "#f2b134", "#f6a6c8", "#8fd3ff"]);
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        ctx.fillStyle = "#e8452c";
        ctx.beginPath();
        ctx.moveTo(x - s * 0.65, y - s / 2);
        ctx.lineTo(x, y - s * 1.15);
        ctx.lineTo(x + s * 0.65, y - s / 2);
        ctx.fill();
      }
    },
  },
  // A gingham placemat on the kitchen floor.
  kueche: {
    aspect: 1.45,
    round: false,
    paint(ctx, S) {
      const w = S;
      const h = S / 1.45;
      ctx.fillStyle = "#f4f1ea";
      ctx.fillRect(0, 0, w, h);
      const n = 16;
      ctx.fillStyle = "rgba(216,50,42,0.45)";
      for (let i = 0; i < n; i += 2) {
        ctx.fillRect((i * w) / n, 0, w / n, h);
        ctx.fillRect(0, (i * h) / (n / 1.45), w, h / (n / 1.45));
      }
      ctx.strokeStyle = "#d8322a";
      ctx.lineWidth = S * 0.02;
      ctx.strokeRect(S * 0.015, S * 0.015, w - S * 0.03, h - S * 0.03);
    },
  },
  // A sheet of lined paper with a racing doodle.
  schreibtisch: {
    aspect: 0.72,
    round: false,
    paint(ctx, S) {
      const w = S * 0.72;
      const h = S;
      ctx.fillStyle = "#fdfdf8";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#a9c6ec";
      ctx.lineWidth = S * 0.004;
      for (let y = h * 0.1; y < h; y += h * 0.035) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = "#e8452c";
      ctx.beginPath();
      ctx.moveTo(w * 0.12, 0);
      ctx.lineTo(w * 0.12, h);
      ctx.stroke();
      // Doodle: a race track loop and a little car.
      ctx.strokeStyle = "#2d4fa8";
      ctx.lineWidth = S * 0.01;
      ctx.beginPath();
      ctx.ellipse(w * 0.55, h * 0.45, w * 0.3, h * 0.18, -0.3, 0, PI * 2);
      ctx.stroke();
      ctx.setLineDash([S * 0.015, S * 0.012]);
      ctx.beginPath();
      ctx.ellipse(w * 0.55, h * 0.45, w * 0.22, h * 0.12, -0.3, 0, PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeRect(w * 0.4, h * 0.72, w * 0.25, h * 0.07);
      ctx.beginPath();
      ctx.arc(w * 0.45, h * 0.8, S * 0.02, 0, PI * 2);
      ctx.arc(w * 0.6, h * 0.8, S * 0.02, 0, PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#2d4fa8";
      ctx.font = `italic ${Math.round(S * 0.045)}px "Trebuchet MS", sans-serif`;
      ctx.fillText("Ideallinie!", w * 0.3, h * 0.2);
    },
  },
  // A fluffy bath mat.
  bad: {
    aspect: 1.5,
    round: false,
    paint(ctx, S, rng) {
      const w = S;
      const h = S / 1.5;
      ctx.fillStyle = "#7fc4d6";
      ctx.beginPath();
      ctx.roundRect(S * 0.04, S * 0.04, w - S * 0.08, h - S * 0.08, S * 0.08);
      ctx.fill();
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = rng() < 0.5 ? "rgba(255,255,255,0.22)" : "rgba(40,90,110,0.18)";
        ctx.fillRect(S * 0.06 + rng() * (w - S * 0.12), S * 0.06 + rng() * (h - S * 0.12), S * 0.008, S * 0.008);
      }
      ctx.strokeStyle = "#f4f1ea";
      ctx.lineWidth = S * 0.006;
      for (let x = S * 0.06; x < w - S * 0.06; x += S * 0.018) {
        for (const y of [S * 0.04, h - S * 0.04]) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + (y < h / 2 ? -1 : 1) * S * 0.035);
          ctx.stroke();
        }
      }
    },
  },
  // A red tree skirt with snowflakes, round the Christmas tree.
  weihnachten: {
    aspect: 1,
    round: true,
    paint(ctx, S, rng) {
      const c = S / 2;
      ctx.fillStyle = "#f4f1ea";
      ctx.beginPath();
      ctx.arc(c, c, c, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b3262b";
      ctx.beginPath();
      ctx.arc(c, c, c * 0.92, 0, PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f4f1ea";
      ctx.lineWidth = S * 0.006;
      for (let i = 0; i < 14; i++) {
        const a = rng() * PI * 2;
        const r = c * (0.35 + rng() * 0.5);
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        const s = S * (0.02 + rng() * 0.02);
        for (let k = 0; k < 3; k++) {
          const b = (k / 3) * PI;
          ctx.beginPath();
          ctx.moveTo(x - Math.cos(b) * s, y - Math.sin(b) * s);
          ctx.lineTo(x + Math.cos(b) * s, y + Math.sin(b) * s);
          ctx.stroke();
        }
      }
      // Hole for the trunk.
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(c, c, c * 0.12, 0, PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    },
  },
  // A little pond with lily pads, ringed by flowers.
  waldpark: {
    aspect: 1,
    round: true,
    paint(ctx, S, rng) {
      const c = S / 2;
      const blob = (r: number) => {
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * PI * 2;
          const rr = r * (0.85 + 0.12 * Math.sin(i * 1.7) + 0.05 * Math.sin(i * 3.1));
          if (i === 0) ctx.moveTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr);
          else ctx.lineTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr);
        }
        ctx.closePath();
      };
      ctx.fillStyle = "#c9b48a";
      blob(c * 0.98);
      ctx.fill();
      ctx.fillStyle = "#4f9ac9";
      blob(c * 0.86);
      ctx.fill();
      ctx.fillStyle = "#2f6f9e";
      blob(c * 0.55);
      ctx.fill();
      for (let i = 0; i < 9; i++) {
        const a = rng() * PI * 2;
        const r = c * (0.2 + rng() * 0.5);
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        ctx.fillStyle = "#3f9b4b";
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, S * 0.04, a, a + PI * 1.8);
        ctx.fill();
        if (i % 3 === 0) {
          ctx.fillStyle = "#f6a6c8";
          ctx.beginPath();
          ctx.arc(x, y, S * 0.014, 0, PI * 2);
          ctx.fill();
        }
      }
    },
  },
};

interface Recipe {
  details: Detail[];
  scenes: ((rng: Rng) => THREE.Group)[];
  runoff: number;
  floor: number;
  scenesIn: number;
  scenesOut: number;
}

const RECIPES: Record<string, Recipe> = {
  kinderzimmer: {
    details: [
      { geo: GEO.flower, colors: [0xffffff, 0xf2b134, 0xf6a6c8], y: 0.016, where: "runoff" },
      { geo: GEO.dot, colors: [0xffd23f, 0xf4f1ea], y: 0.016, where: "runoff" },
      { geo: GEO.crayon, colors: TOY, y: 0.16, where: "floor" },
    ],
    scenes: [blockCastle, parkedCars, crayons],
    runoff: 160,
    floor: 60,
    scenesIn: 3,
    scenesOut: 3,
  },
  kueche: {
    details: [
      { geo: GEO.crumb, colors: [0xc98f4e, 0xe0b46f, 0xa8703a], y: 0.1, where: "both" },
      { geo: GEO.pea, colors: [0x5aa83c], y: 0.3, where: "floor" },
      { geo: GEO.confetti, colors: [0xe8452c, 0xf2b134, 0x2fb7b0, 0xf6a6c8], y: 0.016, where: "both" },
    ],
    scenes: [cookiePlate, tippedCup, peasAndCarrot],
    runoff: 80,
    floor: 110,
    scenesIn: 3,
    scenesOut: 3,
  },
  schreibtisch: {
    details: [
      { geo: GEO.shaving, colors: [0xd9a35b, 0xc98f4e, 0xe8452c, 0x2d6cdf], y: 0.016, where: "both" },
      { geo: GEO.crumb, colors: [0xf6a6c8, 0xe993b6], y: 0.1, where: "both" },
      { geo: GEO.blot, colors: [0x22346e], y: 0.016, where: "floor", mat: { roughness: 0.25 } },
    ],
    scenes: [sharpener, clipChain, stickyNotes],
    runoff: 90,
    floor: 90,
    scenesIn: 3,
    scenesOut: 3,
  },
  bad: {
    details: [
      { geo: GEO.drop, colors: [0xbfe6f5], y: 0.016, where: "both", mat: { roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.7 } },
      { geo: GEO.bubble, colors: [0xffffff], y: 0.2, where: "both", mat: { roughness: 0.05, transparent: true, opacity: 0.55 } },
    ],
    scenes: [duckFamily, toothbrushCup, bubbles],
    runoff: 110,
    floor: 120,
    scenesIn: 3,
    scenesOut: 3,
  },
  weihnachten: {
    details: [
      { geo: GEO.strip, colors: [0xf2c94c, 0xd7dce2, 0xd8322a], y: 0.016, where: "both", mat: { roughness: 0.25, metalness: 0.6 } },
      { geo: GEO.needle, colors: [0x2f5d3a, 0x3d7048], y: 0.016, where: "both" },
      { geo: GEO.confetti, colors: [0xf2c94c, 0xfff4d6], y: 0.016, where: "both", mat: { roughness: 0.2, metalness: 0.7 } },
    ],
    scenes: [cookiesAndMilk, presentPile, baubles],
    runoff: 140,
    floor: 140,
    scenesIn: 3,
    scenesOut: 3,
  },
  waldpark: {
    details: [
      { geo: GEO.flower, colors: [0xffffff, 0xf2c94c, 0xf6a6c8, 0xb69cf0], y: 0.016, where: "both" },
      { geo: GEO.clover, colors: [0x4c8f35, 0x5a9e3e], y: 0.016, where: "both" },
      { geo: GEO.leaf, colors: [0xd9862b, 0xb5602a, 0xe0b23c], y: 0.016, where: "floor" },
    ],
    scenes: [mushrooms, logs, picnic],
    runoff: 260,
    floor: 320,
    scenesIn: 3,
    scenesOut: 4,
  },
};

function motifMesh(m: Motif, spot: Spot, rng: Rng): THREE.Mesh {
  const S = 1024;
  const a = m.round ? 1 : m.aspect;
  const c = document.createElement("canvas");
  c.width = Math.round(a >= 1 ? S : S * a);
  c.height = Math.round(a >= 1 ? S / a : S);
  const ctx = c.getContext("2d")!;
  m.paint(ctx, S, rng);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // Round motifs fill the free circle; a rectangle is fitted inside it.
  const d = spot.r * 2 * (m.round ? 0.95 : 0.9);
  const width = m.round ? d : (d * a) / Math.hypot(a, 1);
  const height = m.round ? d : d / Math.hypot(a, 1);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height).rotateX(-PI / 2),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  mesh.position.set(spot.x, 0.013, -spot.y);
  mesh.rotation.y = spot.rot;
  mesh.receiveShadow = true;
  return mesh;
}

const plans = new WeakMap<Track, DecorPlan>();

/** The decoration plan of a track (computed once, shared with the props view). */
export function decorPlan(t: Track): DecorPlan {
  let plan = plans.get(t);
  if (plan) return plan;
  const recipe = RECIPES[t.def.id];
  const tree = t.props.find((p) => p.kind === "xmasTree");
  plan = recipe
    ? planDecor(
        t,
        { runoff: recipe.runoff, floor: recipe.floor, scenesIn: recipe.scenesIn, scenesOut: recipe.scenesOut },
        mulberry32(t.def.id.length * 131 + 17),
        tree ? { x: tree.x, y: tree.y } : undefined,
      )
    : { runoff: [], floor: [], motif: null, scenes: [], clearings: [] };
  plans.set(t, plan);
  return plan;
}

/** True if a scatter prop at (x, y) would stand on a motif or scene (it is left out then). */
export function inClearing(t: Track, x: number, y: number, r: number): boolean {
  return decorPlan(t).clearings.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + r);
}

/** All theme decoration of a track, built once when the track loads. */
export function buildThemeDecor(t: Track): THREE.Group {
  const g = new THREE.Group();
  const recipe = RECIPES[t.def.id];
  if (!recipe) return g;
  const rng = mulberry32(t.def.id.length * 131 + 29);
  const plan = decorPlan(t);

  // Details: one instanced mesh per kind; spots are shared out between the kinds that may go there.
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const lists = recipe.details.map(() => [] as Spot[]);
  const share = (spots: Spot[], where: "runoff" | "floor") => {
    const kinds = recipe.details.map((d, i) => (d.where === where || d.where === "both" ? i : -1)).filter((i) => i >= 0);
    if (!kinds.length) return;
    spots.forEach((s, k) => lists[kinds[k % kinds.length]].push(s));
  };
  share(plan.runoff, "runoff");
  share(plan.floor, "floor");
  recipe.details.forEach((d, i) => {
    const spots = lists[i];
    if (!spots.length) return;
    const mesh = new THREE.InstancedMesh(d.geo(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true, ...d.mat }), spots.length);
    spots.forEach((s, k) => {
      tmpQ.setFromAxisAngle(UP, s.rot);
      tmpM.compose(new THREE.Vector3(s.x, d.y, -s.y), tmpQ, new THREE.Vector3(s.r, s.r, s.r));
      mesh.setMatrixAt(k, tmpM);
      mesh.setColorAt(k, new THREE.Color(d.colors[k % d.colors.length]));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = d.y > 0.05;
    g.add(mesh);
  });

  const motif = MOTIFS[t.def.id];
  if (motif && plan.motif) g.add(motifMesh(motif, plan.motif, rng));

  plan.scenes.forEach((s, k) => {
    const scene = recipe.scenes[k % recipe.scenes.length](rng);
    scene.position.set(s.x, 0, -s.y);
    scene.rotation.y = s.rot;
    // Built at toy size; a bit bigger reads better from the camera height.
    scene.scale.setScalar(SCENE_SCALE);
    g.add(shadowed(scene));
  });
  return g;
}
