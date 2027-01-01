import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { planDecor, type DecorPlan, type Spot } from "./decorLayout";
import { ambientAfloat, ambientRadii, buildAmbient, TREE_TRAIN, type Ambient } from "./ambientView";
import { builtInland, builtOn, coastOf } from "./coast";
import { POND } from "./farmLayout";
import { seaCircles } from "./plots";
import { planAmbient, type ActorSpot } from "./ambientLayout";
import { bakeStill, Kit, pickOf, TOY, type Rng } from "./kit";
import { eggBasket, fanCamp, grill, hayCart, juiceBreak, MORE_SCENES, sandCakes, scarecrow, shells, tipis, toyDigger, well } from "./scenes";
import { waterCircles, type GroundWater } from "./water";

/**
 * Theme dressing for each track, purely visual (no collisions): small flat
 * details in the runoff and on the floor, one big ground motif in the
 * infield and a few little scenes in and around it.
 */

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
  k.add(new THREE.CircleGeometry(2.6, 28).rotateX(-PI / 2), 0x6b3f22, 2.2, 0.01, 0.4, 0, { roughness: 0.2 });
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
    k.ball(r, 0xeaf6ff, (rng() - 0.5) * 4, r * (0.8 + rng() * 1.4), (rng() - 0.5) * 4, { roughness: 0.05, transparent: true, opacity: 0.5 });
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
  // A striped air mattress floating in the flood.
  bad: {
    aspect: 1.9,
    round: false,
    paint(ctx, S) {
      const w = S;
      const h = S / 1.9;
      const tube = (x: number, y: number, bw: number, bh: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, bh * 0.45);
        ctx.fill();
        const shine = ctx.createLinearGradient(0, y, 0, y + bh);
        shine.addColorStop(0, "rgba(255,255,255,0.5)");
        shine.addColorStop(0.45, "rgba(255,255,255,0)");
        shine.addColorStop(1, "rgba(60,30,40,0.28)");
        ctx.fillStyle = shine;
        ctx.fill();
      };
      const n = 7;
      const bh = (h * 0.94) / n;
      for (let i = 0; i < n; i++) tube(w * 0.2, h * 0.03 + i * bh, w * 0.78, bh * 1.02, i % 2 ? "#fff6e8" : "#f0705a");
      // The pillow end.
      ctx.save();
      ctx.translate(w * 0.2, 0);
      ctx.rotate(Math.PI / 2);
      tube(h * 0.02, 0, h * 0.96, w * 0.09, "#f6c453");
      tube(h * 0.02, w * 0.09, h * 0.96, w * 0.09, "#f6c453");
      ctx.restore();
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
  // Drawn into the sand with a finger: a sun, a face, a heart, a small hand.
  sandkasten: {
    aspect: 1,
    round: true,
    paint(ctx, S) {
      const line = (width: number, draw: () => void) => {
        // A furrow: dark in the middle, the sand it threw up beside it.
        for (const [color, w] of [["#f6e6bd", width * 1.7], ["#a87f47", width]] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = w;
          ctx.lineCap = ctx.lineJoin = "round";
          ctx.beginPath();
          draw();
          ctx.stroke();
        }
      };
      const at = (x: number, y: number) => [x * S, y * S] as const;
      const circle = (x: number, y: number, r: number) => {
        ctx.moveTo((x + r) * S, y * S);
        ctx.arc(x * S, y * S, r * S, 0, PI * 2);
      };
      line(15, () => {
        circle(0.34, 0.36, 0.15);
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * PI * 2;
          ctx.moveTo(...at(0.34 + Math.cos(a) * 0.19, 0.36 + Math.sin(a) * 0.19));
          ctx.lineTo(...at(0.34 + Math.cos(a) * 0.26, 0.36 + Math.sin(a) * 0.26));
        }
        circle(0.29, 0.32, 0.012);
        circle(0.39, 0.32, 0.012);
        ctx.moveTo(...at(0.26, 0.39));
        ctx.quadraticCurveTo(...at(0.34, 0.49), ...at(0.42, 0.39));
      });
      line(15, () => {
        ctx.moveTo(...at(0.72, 0.5));
        ctx.bezierCurveTo(...at(0.5, 0.36), ...at(0.64, 0.2), ...at(0.72, 0.31));
        ctx.bezierCurveTo(...at(0.8, 0.2), ...at(0.94, 0.36), ...at(0.72, 0.5));
      });
      ctx.fillStyle = "#b58a50";
      ctx.beginPath();
      ctx.ellipse(...at(0.66, 0.78), S * 0.055, S * 0.06, 0, 0, PI * 2);
      ctx.fill();
      for (const [a, r] of [[-2.9, 0.1], [-2.1, 0.125], [-1.65, 0.135], [-1.2, 0.125], [-0.35, 0.1]]) {
        ctx.beginPath();
        ctx.ellipse((0.66 + Math.cos(a) * r) * S, (0.78 + Math.sin(a) * r) * S, S * 0.045, S * 0.015, a, 0, PI * 2);
        ctx.fill();
      }
      // Noughts and crosses.
      line(12, () => {
        for (const k of [0.27, 0.35]) {
          ctx.moveTo(...at(k, 0.7));
          ctx.lineTo(...at(k, 0.92));
          ctx.moveTo(...at(0.2, k + 0.5));
          ctx.lineTo(...at(0.42, k + 0.5));
        }
      });
      line(9, () => {
        circle(0.31, 0.81, 0.022);
        circle(0.23, 0.74, 0.022);
        ctx.moveTo(...at(0.37, 0.72));
        ctx.lineTo(...at(0.41, 0.76));
        ctx.moveTo(...at(0.41, 0.72));
        ctx.lineTo(...at(0.37, 0.76));
      });
    },
  },
  // The kitchen garden: beds side by side, every row something else.
  bauernhof: {
    aspect: 1.5,
    round: false,
    paint(ctx, S, rng) {
      const H = S / 1.5;
      ctx.fillStyle = "#c9ab78";
      ctx.fillRect(0, 0, S, H);
      const crops: [leaf: string, fruit: string, size: number][] = [
        ["#7fc14b", "#b7e07a", 17],
        ["#4f8f3a", "#e8822a", 9],
        ["#3f7f45", "#8e3f74", 15],
        ["#6fae3f", "#e23a2c", 11],
        ["#5f9f52", "#dfe9c8", 18],
        ["#8abf45", "#f2c230", 12],
      ];
      for (let bx = 0; bx < 3; bx++)
        for (let by = 0; by < 2; by++) {
          const [x, y, w, h] = [S * (0.035 + bx * 0.322), H * (0.05 + by * 0.475), S * 0.286, H * 0.425];
          ctx.fillStyle = "#8a5f38";
          ctx.fillRect(x - 7, y - 7, w + 14, h + 14);
          ctx.fillStyle = "#5f4128";
          ctx.fillRect(x, y, w, h);
          const [leaf, fruit, size] = crops[bx * 2 + by];
          for (let ry = y + 24; ry < y + h - 10; ry += 42)
            for (let rx = x + 24; rx < x + w - 12; rx += 36) {
              const [px, py] = [rx + (rng() - 0.5) * 7, ry + (rng() - 0.5) * 7];
              ctx.fillStyle = leaf;
              for (let i = 0; i < 6; i++) {
                const a = (i / 6) * PI * 2 + rng();
                ctx.beginPath();
                ctx.ellipse(px + Math.cos(a) * size * 0.55, py + Math.sin(a) * size * 0.55, size * 0.6, size * 0.32, a, 0, PI * 2);
                ctx.fill();
              }
              ctx.fillStyle = fruit;
              ctx.beginPath();
              ctx.arc(px, py, size * 0.45, 0, PI * 2);
              ctx.fill();
            }
        }
    },
  },
  // The pond is painted by the ground shader (it moves); this only marks its place.
  waldpark: { aspect: 1, round: true, paint: () => undefined },
};

// ---------- Monaco ----------

const cafe = (rng: Rng): THREE.Group => {
  const k = new Kit();
  for (const [x, z] of [[-1.7, -1.2], [1.6, -1], [0, 1.5]]) {
    k.cyl(0.55, 0.08, 0xf4f1ea, x, z, 0.8, {}, 12);
    k.cyl(0.06, 0.8, 0x4a4f57, x, z, 0, {}, 6);
    k.cyl(0.05, 1.3, 0xc9a06a, x, z, 0.8, {}, 6);
    k.cone(1.25, 0.55, pickOf(rng, [0xd8322a, 0xf4f1ea, 0x2f8f6a]), x, z, 1.95, 8);
    for (const a of [0.4, 2.6, 4.7]) {
      k.box(0.4, 0.45, 0.4, 0xb98a55, x + Math.cos(a) * 0.95, z + Math.sin(a) * 0.95, 0, a);
      k.box(0.08, 0.5, 0.4, 0xb98a55, x + Math.cos(a) * 1.15, z + Math.sin(a) * 1.15, 0.45, -a);
    }
  }
  return k.g;
};

const scooters = (rng: Rng): THREE.Group => {
  const k = new Kit();
  for (let i = 0; i < 4; i++) {
    const z = -1.8 + i * 1.2;
    const c = pickOf(rng, [0xf28fa6, 0x7fd6c0, 0xf2d06a, 0xe8452c]);
    k.box(1.2, 0.25, 0.4, c, 0, z, 0.22);
    k.box(0.5, 0.35, 0.45, c, -0.4, z, 0.35);
    k.box(0.12, 0.65, 0.35, c, 0.5, z, 0.3);
    k.box(0.1, 0.1, 0.7, 0x26262b, 0.45, z, 0.95);
    for (const x of [-0.5, 0.55]) k.add(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 9), 0x26262b, x, 0.22, z, 0, {}, PI / 2);
  }
  return k.g;
};

const fruitStall = (rng: Rng): THREE.Group => {
  const k = new Kit();
  k.box(3.4, 0.8, 1.3, 0xb98a55, 0, 0);
  for (const x of [-1.6, 1.6]) for (const z of [-0.6, 0.6]) k.box(0.1, 2.1, 0.1, 0x7a5232, x, z);
  for (let i = 0; i < 6; i++) k.box(0.62, 0.1, 1.9, i % 2 ? 0xf4f1ea : 0xd8322a, -1.55 + i * 0.62, 0, 2.1);
  for (let i = 0; i < 24; i++) k.ball(0.15, pickOf(rng, [0xf28c28, 0xe8452c, 0xf2d06a, 0x7fae3c]), -1.45 + (i % 8) * 0.41, 0.92, -0.4 + Math.floor(i / 8) * 0.4);
  return k.g;
};

// ---------- Beach-City ----------

const sandcastle = (rng: Rng): THREE.Group => {
  const k = new Kit();
  const sand = 0xdcbf84;
  k.cyl(2.6, 0.25, 0xcdb078, 0, 0, 0, {}, 14);
  k.box(2.4, 1, 2.4, sand, 0, 0, 0.2);
  for (const x of [-1.2, 1.2])
    for (const z of [-1.2, 1.2]) {
      k.cyl(0.5, 1.6, sand, x, z, 0.2, {}, 9);
      k.cone(0.6, 0.8, 0xcfae72, x, z, 1.8, 9);
    }
  k.cyl(0.65, 2.3, sand, 0, 0, 0.6, {}, 9);
  k.cyl(0.04, 1, 0xf4f1ea, 0, 0, 2.9, {}, 4);
  k.box(0.6, 0.36, 0.04, 0xf47a1c, 0.32, 0, 3.5);
  // Bucket and spade.
  k.add(new THREE.CylinderGeometry(0.42, 0.3, 0.6, 9), pickOf(rng, [0xe8452c, 0x2f8fc0, 0xf2c94c]), 2.9, 0.3, 0.8);
  k.box(1, 0.06, 0.12, 0x2fb7b0, 2.6, -1, 0.05, 0.6);
  k.box(0.4, 0.06, 0.34, 0x2fb7b0, 3.1, -1.35, 0.05, 0.6);
  return k.g;
};

const beachPicnic = (rng: Rng): THREE.Group => {
  const k = new Kit();
  for (let i = 0; i < 3; i++) {
    const c = pickOf(rng, [0xf47a1c, 0x2f8fc0, 0xe8452c, 0x2fb7b0]);
    const z = -1.7 + i * 1.7;
    k.box(2.8, 0.05, 1.2, 0xf4f1ea, 0, z, 0, (rng() - 0.5) * 0.3);
    for (const x of [-0.9, 0, 0.9]) k.box(0.4, 0.06, 1.2, c, x, z, 0.005);
  }
  k.cyl(0.06, 2.7, 0xf4f1ea, -0.4, -0.8, 0, {}, 5);
  k.cone(1.9, 0.7, pickOf(rng, [0xf47a1c, 0xf2c94c, 0x2fb7b0]), -0.4, -0.8, 2.4, 9);
  k.box(0.9, 0.55, 0.6, 0x2f6f9f, 2.1, 0.2);
  k.box(0.95, 0.14, 0.65, 0xf4f1ea, 2.1, 0.2, 0.55);
  k.ball(0.36, 0xf47a1c, 1.6, 0.36, 2.1);
  return k.g;
};

const surfboards = (): THREE.Group => {
  const k = new Kit();
  for (const y of [0.7, 1.5]) k.box(4.4, 0.12, 0.12, 0xa57a4c, 0, 0.3, y);
  for (const x of [-2.1, 2.1]) k.box(0.14, 1.8, 0.14, 0xa57a4c, x, 0.3);
  [0xf47a1c, 0xf4f1ea, 0x2fb7b0, 0xf2c94c, 0xe8452c].forEach((c, i) => {
    const m = k.add(new THREE.CylinderGeometry(0.36, 0.36, 0.09, 12), c, -1.7 + i * 0.85, 1.4, 0, 0, {}, PI / 2 - 0.15);
    m.scale.set(1, 1, 3.9);
  });
  return k.g;
};

const iceCart = (): THREE.Group => {
  const k = new Kit();
  k.box(2.2, 1.1, 1.2, 0xfdf6e8, 0, 0, 0.35);
  k.box(2.24, 0.3, 1.24, 0xf6a6c8, 0, 0, 0.7);
  for (const x of [-0.6, 0.6]) for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 10), 0x4a4f57, x, 0.36, s * 0.64, 0, {}, PI / 2);
  for (const x of [-0.95, 0.95]) k.cyl(0.04, 1.3, 0xf4f1ea, x, 0, 1.45, {}, 5);
  for (let i = 0; i < 5; i++) k.box(0.5, 0.12, 1.7, i % 2 ? 0xf4f1ea : 0xf47a1c, -1 + i * 0.5, 0, 2.7);
  k.cone(0.3, 0.8, 0xd9a35b, 1.6, 0, 1.3, 8).rotation.x = PI;
  k.ball(0.32, 0xf6a6c8, 1.6, 2.25, 0);
  k.ball(0.27, 0xfdf6e8, 1.6, 2.6, 0);
  return k.g;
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
    floor: 140,
    scenesIn: 6,
    scenesOut: 12,
  },
  kueche: {
    details: [
      { geo: GEO.crumb, colors: [0xc98f4e, 0xe0b46f, 0xa8703a], y: 0.1, where: "both" },
      { geo: GEO.pea, colors: [0x5aa83c], y: 0.3, where: "floor" },
      { geo: GEO.confetti, colors: [0xe8452c, 0xf2b134, 0x2fb7b0, 0xf6a6c8], y: 0.016, where: "both" },
    ],
    scenes: [cookiePlate, tippedCup, peasAndCarrot],
    runoff: 80,
    floor: 200,
    scenesIn: 6,
    scenesOut: 12,
  },
  schreibtisch: {
    details: [
      { geo: GEO.shaving, colors: [0xd9a35b, 0xc98f4e, 0xe8452c, 0x2d6cdf], y: 0.016, where: "both" },
      { geo: GEO.crumb, colors: [0xf6a6c8, 0xe993b6], y: 0.1, where: "both" },
      { geo: GEO.blot, colors: [0x22346e], y: 0.016, where: "floor", mat: { roughness: 0.25 } },
    ],
    scenes: [sharpener, clipChain, stickyNotes],
    runoff: 90,
    floor: 170,
    scenesIn: 6,
    scenesOut: 12,
  },
  bad: {
    details: [
      { geo: GEO.drop, colors: [0xbfe6f5], y: 0.016, where: "both", mat: { roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.7 } },
      { geo: GEO.bubble, colors: [0xffffff], y: 0.2, where: "both", mat: { roughness: 0.05, transparent: true, opacity: 0.55 } },
    ],
    scenes: [duckFamily, toothbrushCup, bubbles],
    runoff: 110,
    floor: 120,
    scenesIn: 6,
    scenesOut: 12,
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
    scenesIn: 6,
    scenesOut: 12,
  },
  sandkasten: {
    details: [
      { geo: GEO.crumb, colors: [0xfdf6e8, 0xd9b8a0, 0x9c9078], y: 0.06, where: "both" },
      { geo: GEO.leaf, colors: [0x8cbf58, 0xd9a441], y: 0.016, where: "floor" },
      { geo: GEO.confetti, colors: [0xe8452c, 0x2fb3c0, 0xf2b134], y: 0.016, where: "floor" },
    ],
    scenes: [sandCakes, toyDigger, shells, juiceBreak],
    runoff: 120,
    floor: 180,
    scenesIn: 6,
    scenesOut: 12,
  },
  bauernhof: {
    details: [
      { geo: GEO.strip, colors: [0xe6c766, 0xd3ad48, 0xf0dc96], y: 0.016, where: "both" },
      { geo: GEO.flower, colors: [0xf6d23c, 0xffffff, 0xe2402e], y: 0.016, where: "floor" },
      { geo: GEO.clover, colors: [0x4c8f35, 0x5a9e3e], y: 0.016, where: "both" },
    ],
    scenes: [scarecrow, hayCart, well, eggBasket, picnic],
    runoff: 300,
    floor: 420,
    scenesIn: 9,
    scenesOut: 18,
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
    scenesIn: 8,
    scenesOut: 16,
  },
  monaco: {
    details: [{ geo: GEO.confetti, colors: [0xe8452c, 0xf4f1ea, 0xf2b134, 0x2d6cdf], y: 0.016, where: "both" }],
    scenes: [cafe, scooters, fruitStall],
    runoff: 60,
    floor: 160,
    scenesIn: 4,
    scenesOut: 8,
  },
  beachcity: {
    details: [
      { geo: GEO.crumb, colors: [0xf6efe0, 0xe8d3b0, 0xd9b8a0], y: 0.06, where: "both" },
      { geo: GEO.flower, colors: [0xf6d04a, 0xffffff, 0xc9a0dc], y: 0.016, where: "floor" },
    ],
    scenes: [sandcastle, beachPicnic, surfboards, iceCart],
    runoff: 120,
    floor: 260,
    scenesIn: 6,
    scenesOut: 14,
  },
  eifelgp: {
    details: [
      { geo: GEO.flower, colors: [0xf2cf3e, 0xffffff, 0xe88fb4], y: 0.016, where: "floor" },
      { geo: GEO.crumb, colors: [0xb9ab8c, 0xd8ccae, 0x9c9078], y: 0.06, where: "runoff" },
    ],
    scenes: [fanCamp, iceCart, grill, picnic],
    runoff: 160,
    floor: 420,
    scenesIn: 8,
    scenesOut: 18,
  },
  eifelschleife: {
    details: [
      { geo: GEO.flower, colors: [0xf2cf3e, 0xffffff, 0xb69cf0], y: 0.016, where: "both" },
      { geo: GEO.clover, colors: [0x4c8f35, 0x3f7a30], y: 0.016, where: "both" },
      { geo: GEO.leaf, colors: [0xd9862b, 0xb5602a, 0x8a6a35], y: 0.016, where: "floor" },
    ],
    scenes: [fanCamp, mushrooms, grill, logs, picnic],
    runoff: 700,
    floor: 1100,
    scenesIn: 22,
    scenesOut: 34,
  },
  deutschlandring: {
    details: [
      { geo: GEO.flower, colors: [0xf2cf3e, 0xffffff, 0xd9a0d0], y: 0.016, where: "floor" },
      { geo: GEO.crumb, colors: [0xb9ab8c, 0xd8ccae, 0x9c9078], y: 0.06, where: "runoff" },
      { geo: GEO.leaf, colors: [0xb5602a, 0x8a6a35, 0xc98a3a], y: 0.016, where: "floor" },
    ],
    scenes: [fanCamp, iceCart, grill, logs, picnic],
    runoff: 160,
    floor: 620,
    scenesIn: 8,
    scenesOut: 18,
  },
  karlmayring: {
    details: [
      { geo: GEO.flower, colors: [0xe8452c, 0xffffff, 0x6f8fe0], y: 0.016, where: "floor" },
      { geo: GEO.crumb, colors: [0xb9ab8c, 0xd8ccae, 0x9c9078], y: 0.06, where: "runoff" },
    ],
    scenes: [tipis, fanCamp, grill, iceCart, picnic],
    runoff: 160,
    floor: 420,
    scenesIn: 9,
    scenesOut: 18,
  },
  schumiring: {
    details: [
      { geo: GEO.flower, colors: [0xf2cf3e, 0xffffff, 0xe8452c], y: 0.016, where: "floor" },
      { geo: GEO.crumb, colors: [0xb9ab8c, 0xd8ccae, 0x9c9078], y: 0.06, where: "both" },
    ],
    scenes: [iceCart, grill, picnic, fanCamp],
    runoff: 120,
    floor: 260,
    scenesIn: 8,
    scenesOut: 10,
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

/** The decoration plan plus the moving actors and the water (park and farm only). */
export interface ThemePlan extends DecorPlan {
  actors: ActorSpot[];
  water: GroundWater | null;
}

const plans = new WeakMap<Track, ThemePlan>();

/** Where the motif lies if the roomiest spot of the infield is taken by something built. */
const MOTIF_AT: Record<string, { x: number; y: number }> = {
  sandkasten: { x: -28, y: -28 },
  bauernhof: { x: 22, y: -32 },
};

/** The decoration plan of a track (computed once, shared with the props view). */
export function decorPlan(t: Track): ThemePlan {
  let plan = plans.get(t);
  if (plan) return plan;
  const recipe = RECIPES[t.def.id];
  const seed = t.def.id.length * 131 + 17;
  const tree = t.props.find((p) => p.kind === "xmasTree");
  const centre = tree ? { x: tree.x, y: tree.y } : MOTIF_AT[t.def.id];
  if (recipe) {
    // The stream needs to know the pond first; scenes then keep out of both.
    const water = waterFor(t, planDecor(t, { runoff: 0, floor: 0, scenesIn: 0, scenesOut: 0 }, mulberry32(seed), centre).motif);
    const taken = water ? waterCircles(water, t.bounds.minX - 66) : [];
    const coast = coastOf(t);
    const built = builtOn(t);
    // Scenes stay ashore; boats get their own say below.
    const sea = coast ? seaCircles(t, coast.land) : [];
    // The toy train's ring around the Christmas tree stays free, too.
    const ringR = 21 / 0.8;
    if (tree) taken.push({ x: tree.x, y: tree.y, r: ringR });
    const base = planDecor(t, recipe, mulberry32(seed), centre, [...taken, ...sea, ...built]);
    const rng = mulberry32(seed + 5);
    const allowed = (kind: number, x: number, y: number, r: number) => {
      const afloat = ambientAfloat(t.def.id, kind);
      if (!coast || afloat === undefined) return true;
      return afloat ? coast.land(x, y) < -r - 9 : coast.land(x, y) > r + 1;
    };
    const actors = planAmbient(t, ambientRadii(t.def.id), [...base.clearings, ...taken, ...built], rng, 12, allowed);
    if (coast?.offshore) {
      const radii = ambientRadii(t.def.id);
      const floats = radii.flatMap((r, kind) => (ambientAfloat(t.def.id, kind) ? [{ r, kind }] : [])).sort((a, b) => a.r - b.r);
      coast.offshore.forEach(([x, y], i) => {
        const { r, kind } = floats[i % floats.length];
        actors.push({ x, y, r, kind, phase: rng(), rot: rng() * PI * 2, dir: i % 2 ? 1 : -1 });
      });
    }
    // Two regulars with a fixed place: the train around the Christmas tree, ducks on the pond.
    if (tree) actors.push({ x: tree.x, y: tree.y, r: ringR, kind: TREE_TRAIN, phase: 0, rot: 0, dir: 1 });
    if (water) actors.push({ x: water.pond.x, y: water.pond.y, r: water.pond.r * 0.85, kind: ambientRadii(t.def.id).length, phase: 0, rot: 0, dir: -1 });
    plan = { ...base, actors, water, clearings: [...base.clearings, ...taken, ...actors].map((c) => ({ x: c.x, y: c.y, r: c.r, rot: 0 })) };
  } else {
    plan = { runoff: [], floor: [], motif: null, scenes: [], clearings: [], actors: [], water: null };
  }
  plans.set(t, plan);
  return plan;
}

/** The pond (where the motif would lie) and the bridge its stream runs under; on the farm the duck pond. */
function waterFor(t: Track, motif: Spot | null): GroundWater | null {
  if (t.def.id === "bauernhof") return { pond: POND, bridge: null };
  const bridge = t.props.find((p) => p.kind === "bridge");
  return bridge && motif ? { pond: { x: motif.x, y: motif.y, r: motif.r * 0.62 }, bridge: { x: bridge.x, y: bridge.y } } : null;
}

/** True if a scatter prop at (x, y) would stand on a motif, scene or actor's playground (it is left out then). */
export function inClearing(t: Track, x: number, y: number, r: number): boolean {
  const blocked = (c: { x: number; y: number; r: number }) => Math.hypot(c.x - x, c.y - y) < c.r + r;
  return decorPlan(t).clearings.some(blocked) || builtInland(t).some(blocked);
}

export interface ThemeDecor {
  group: THREE.Group;
  animate(time: number): void;
}

/** All theme decoration of a track, built once when the track loads. */
export function buildThemeDecor(t: Track): ThemeDecor {
  const g = new THREE.Group();
  const recipe = RECIPES[t.def.id];
  if (!recipe) return { group: g, animate: () => undefined };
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
  if (motif && plan.motif && !plan.water?.bridge) g.add(motifMesh(motif, plan.motif, rng));

  // Scenes: every kind once before any repeats, all merged into a few meshes.
  const kinds = [...recipe.scenes, ...(MORE_SCENES[t.def.id] ?? [])];
  const still = plan.scenes.map((s, k) => {
    const scene = kinds[(k * 2 + Math.floor((k * 2) / kinds.length) * ((kinds.length + 1) % 2)) % kinds.length](rng);
    scene.position.set(s.x, 0, -s.y);
    scene.rotation.y = s.rot;
    // Built at toy size; a bit bigger reads better from the camera height.
    scene.scale.setScalar(SCENE_SCALE);
    return scene;
  });
  const ambient: Ambient = buildAmbient(t.def.id, plan.actors, rng);
  g.add(bakeStill([...still, ...ambient.stages]), ambient.group);
  return { group: g, animate: (time) => ambient.animate(time) };
}
