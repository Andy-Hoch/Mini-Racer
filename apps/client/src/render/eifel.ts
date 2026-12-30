import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { planEifel } from "./eifelLayout";
import { buildGraffiti } from "./graffiti";
import { bakeGeometry, bakeStill } from "./kit";
import type { Block } from "./plots";
import { decorPlan } from "./themeDecor";
import { crowd, gantry, garage, many, person, stand, truck } from "./townKit";

/** Around the two tracks in the Eifel, purely visual (see eifelLayout for where everything stands). */
const SHIRTS = [0xd8322a, 0x2456a6, 0xf2c94c, 0xf4f1ea, 0x3f9b4b, 0xf28c28, 0x26334a];

export function buildEifel(t: Track): THREE.Group {
  const rng = mulberry32(20);
  const plan = planEifel(t, decorPlan(t).clearings);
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
      gantry(t),
    ]),
    crowd(plan.stands, rng, SHIRTS),
    many(bakeGeometry(person()), plan.fans, SHIRTS),
  );
  if (t.def.id === "eifelschleife") g.add(buildGraffiti(t, 0.036));
  return g;
}
