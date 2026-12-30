import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { planCircuit } from "./circuitLayout";
import { buildGraffiti } from "./graffiti";
import { bakeGeometry, bakeStill, Kit } from "./kit";
import type { Block } from "./plots";
import { decorPlan } from "./themeDecor";
import { crowd, gantry, garage, many, person, stand, truck } from "./townKit";

/** Around the race circuits inland, purely visual (see circuitLayout for where everything stands). */
const SHIRTS = [0xd8322a, 0x2456a6, 0xf2c94c, 0xf4f1ea, 0x3f9b4b, 0xf28c28, 0x26334a];

/** Two posts and a board of planks, painted by hand. The writing is on its +z side, which is right of the block's direction. */
function woodenSign(b: Block): THREE.Group {
  const k = new Kit();
  for (const x of [-b.w * 0.36, b.w * 0.36]) k.cyl(0.16, b.h, 0x6b4a2c, x, 0, 0, {}, 7);
  for (let i = 0; i < 4; i++) k.box(b.w, 0.6, 0.16, i % 2 ? 0x9a6c3e : 0x8a5f36, 0, 0.14, 1.6 + i * 0.63);
  const board = k.sheet(b.w * 0.96, 2.3, 512, (c, w, h) => {
    c.fillStyle = "#93683c";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "rgba(60,38,18,0.55)";
    for (let i = 1; i < 4; i++) c.fillRect(0, (h * i) / 4 - 2, w, 4);
    c.fillStyle = "#fbf3df";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = '900 82px "Arial Black", Arial, sans-serif';
    c.fillText("WALDKURS", w / 2, h * 0.36, w * 0.9);
    c.font = '700 44px Arial, sans-serif';
    c.fillText("die ganz lange Runde  ↑", w / 2, h * 0.75, w * 0.9);
  });
  // Upright, facing +z.
  board.geometry = new THREE.PlaneGeometry(b.w * 0.96, 2.3);
  board.position.set(0, 2.82, 0.24);
  return k.g;
}

export function buildCircuit(t: Track): THREE.Group {
  const rng = mulberry32(20);
  const plan = planCircuit(t, decorPlan(t).clearings);
  const at = (g: THREE.Group, b: Block) => {
    g.position.set(b.x, 0, -b.y);
    g.rotation.y = b.yaw;
    return g;
  };
  const g = new THREE.Group();
  g.add(
    bakeStill([
      ...plan.garages.map((b, i) => at(garage(b, i), b)),
      ...plan.stands.map((b) => at(stand(b), b)),
      ...plan.trucks.map((b) => at(truck(b, rng), b)),
      ...plan.signs.map((b) => at(woodenSign(b), b)),
      gantry(t),
    ]),
    crowd(plan.stands, rng, SHIRTS),
    many(bakeGeometry(person()), plan.fans, SHIRTS),
  );
  if (t.def.id === "eifelschleife") g.add(buildGraffiti(t, 0.036));
  return g;
}
