import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { bakeStill, Kit, pickOf } from "./kit";
import { BEAM, BEAMS, FRAME, TOWERS, WALLS, type Tower } from "./sandpitLayout";

/** The wooden frame of the sandpit and the castle in the middle, purely visual (see sandpitLayout for where everything stands). */
const PI = Math.PI;
const SAND = 0xe0bd78;
const DAMP = 0xc99f5c;
const SHELLS = [0xfdf6e8, 0xf6cdb8, 0xe9a58c, 0xdfe8ea];

/** A tower turned out of a bucket: wider at the foot, battlements, perhaps a flag. */
function tower(o: Tower, rng: () => number): THREE.Group {
  const k = new Kit();
  k.ball(1, DAMP, 0, 0, 0).scale.set(o.r * 1.35, 0.9, o.r * 1.35);
  k.add(new THREE.CylinderGeometry(o.r * 0.78, o.r, o.h, 18), SAND, 0, o.h / 2, 0);
  const n = Math.round(o.r * 3.4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    k.box(0.75, 0.9, 0.9, SAND, Math.cos(a) * o.r * 0.68, Math.sin(a) * o.r * 0.68, o.h - 0.1, -a);
  }
  // Shells pressed in by small hands, and a window or two.
  for (let i = 0; i < o.r * 4; i++) {
    const a = rng() * PI * 2;
    const y = 1 + rng() * (o.h - 2.4);
    const r = o.r * (1 - (0.22 * y) / o.h);
    k.ball(0.34, pickOf(rng, SHELLS), Math.cos(a) * r, y, Math.sin(a) * r).scale.y = 0.8;
  }
  for (const a of [0.6, 2.7, 4.8]) k.box(0.3, 1.5, 0.8, 0x8a6636, Math.cos(a) * o.r * 0.86, Math.sin(a) * o.r * 0.86, o.h * 0.55, -a);
  if (o.flag !== undefined) {
    k.cyl(0.13, o.h * 0.42, 0xc99a62, 0, 0, o.h - 0.3, {}, 6);
    k.box(o.r * 0.75, o.r * 0.45, 0.1, o.flag, o.r * 0.42, 0, o.h * 1.24);
  }
  k.g.position.set(o.x, 0, -o.y);
  return k.g;
}

function wall([a, b]: [[number, number], [number, number]]): THREE.Group {
  const k = new Kit();
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  k.box(len, 3.4, 1.6, SAND, 0, 0);
  for (let x = -len / 2 + 1; x < len / 2; x += 1.9) k.box(0.95, 0.7, 1.6, SAND, x, 0, 3.4);
  k.g.position.set((a[0] + b[0]) / 2, 0, -(a[1] + b[1]) / 2);
  k.g.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return k.g;
}

function frame(): THREE.Group {
  const k = new Kit();
  const wood = [0xc08a52, 0xb57f48, 0xca955c, 0xb98450];
  BEAMS.forEach((b, i) => {
    const long = i < 2;
    // Two planks on top of each other, sawn into lengths.
    const n = Math.round(b.w / 24);
    for (let j = 0; j < n; j++) {
      const u = ((j + 0.5) / n - 0.5) * b.w;
      const [x, z] = long ? [b.x + u, -b.y] : [b.x, -(b.y + u)];
      const size: [number, number] = long ? [b.w / n - 0.25, b.d] : [b.d, b.w / n - 0.25];
      k.box(size[0], b.h * 0.72, size[1], wood[(i + j) % 4], x, z);
      k.box(size[0] + (long ? 0.15 : 0.7), b.h * 0.28, size[1] + (long ? 0.7 : 0.15), wood[(i + j + 2) % 4], x, z, b.h * 0.72);
      for (const e of [-1, 1]) {
        const s = (long ? size[0] : size[1]) * 0.46 * e;
        k.cyl(0.3, 0.1, 0x8b9299, x + (long ? s : 0), z + (long ? 0 : s), b.h, { metalness: 0.5 }, 8);
      }
    }
  });
  // A seat across every corner.
  for (const [x, sx] of [[FRAME.x0, 1], [FRAME.x1, -1]] as const)
    for (const [y, sy] of [[FRAME.y0, 1], [FRAME.y1, -1]] as const)
      for (let j = 0; j < 4; j++) {
        const reach = 2 + j * 3;
        k.box(reach * Math.SQRT2 * 1.3, 0.55, 2, wood[j], x + sx * reach * 0.62, -(y + sy * reach * 0.62), BEAM.h, sx * sy > 0 ? -PI / 4 : PI / 4);
      }
  return k.g;
}

export function buildSandpit(_t: Track): THREE.Group {
  const rng = mulberry32(77);
  const g = new THREE.Group();
  g.add(bakeStill([frame(), ...TOWERS.map((o) => tower(o, rng)), ...WALLS.map(wall)]));
  return g;
}
