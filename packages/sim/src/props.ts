import { dhypot } from "./dmath";
/** Every obstacle and decoration type the tracks can use. */
export type PropKind =
  // outdoors
  | "tree"
  | "pine"
  | "rock"
  | "tires"
  | "bush"
  // kids' room
  | "lego"
  | "block"
  | "teddy"
  | "marble"
  | "toybox"
  | "dollhouse"
  | "toyCar"
  // kitchen
  | "tableLeg"
  | "chairLeg"
  | "mug"
  | "mugTipped"
  | "spoon"
  | "noodle"
  | "kitchenTable"
  | "catBowl"
  | "fridge"
  // desk
  | "pencil"
  | "eraser"
  | "tapeRoll"
  | "paperclip"
  | "books"
  | "ruler"
  | "tapeTunnel"
  | "pencilCup"
  // bathroom
  | "duck"
  | "soap"
  | "shampoo"
  | "tubFoot"
  | "bathtub"
  | "toilet"
  | "toiletBrush"
  // christmas
  | "ornament"
  | "present"
  | "xmasTree"
  | "trainTrack"
  | "pineBranches"
  | "nutcracker"
  // sandpit
  | "bucket"
  | "shovel"
  | "sandMould"
  | "sandTower"
  | "wateringCan"
  | "sandGate"
  // farm
  | "cow"
  | "barn"
  | "hen"
  | "hayBale"
  | "milkCan"
  | "tractor"
  | "pumpkin"
  // park extras
  | "bridge"
  | "stream"
  | "oak";

/**
 * Collision shape in the prop's local space (x forward along its yaw,
 * y to its left), as circles [x, y, r], before scaling. An empty list
 * means the prop is flat decoration you simply drive over.
 */
export const PROP_SHAPES: Record<PropKind, [number, number, number][]> = {
  tree: [[0, 0, 0.9]],
  pine: [[0, 0, 0.8]],
  rock: [[0, 0, 1.5]],
  tires: [[0, 0, 1.1]],
  bush: [[0, 0, 0.9]],

  lego: [
    [-0.8, 0, 0.85],
    [0.8, 0, 0.85],
  ],
  block: [[0, 0, 1.7]],
  teddy: [
    [0, 0, 5],
    [4.2, 2.6, 1.9],
    [4.2, -2.6, 1.9],
  ],
  marble: [[0, 0, 0.6]],
  toybox: [
    [-4.5, 0, 5.2],
    [4.5, 0, 5.2],
  ],
  // Doll's house over a side road: only the corner posts collide (the side road has its own walls).
  dollhouse: [
    [8, 7, 1],
    [8, -7, 1],
    [-8, 7, 1],
    [-8, -7, 1],
  ],
  toyCar: [
    [-1, 0, 1.2],
    [1, 0, 1.2],
  ],

  tableLeg: [[0, 0, 1.6]],
  chairLeg: [[0, 0, 1.0]],
  mug: [[0, 0, 2.7]],
  mugTipped: [
    [-1.4, 0, 2.6],
    [1.4, 0, 2.6],
  ],
  spoon: [
    [-6.5, 0, 0.6],
    [-5.3, 0, 0.6],
    [-4.1, 0, 0.6],
    [-2.9, 0, 0.6],
    [-1.7, 0, 0.6],
    [-0.5, 0, 0.6],
    [0.7, 0, 0.6],
    [2.0, 0, 0.7],
    [3.8, 0, 1.6],
  ],
  // Noodles are flat: you drive over them.
  noodle: [],
  // Table top is a roof: only the four legs collide.
  kitchenTable: [
    [17, 8, 1.5],
    [17, -8, 1.5],
    [-17, 8, 1.5],
    [-17, -8, 1.5],
  ],
  catBowl: [[0, 0, 2.4]],
  fridge: [[0, 0, 7]],

  pencil: [
    [-4, 0, 0.45],
    [-3, 0, 0.45],
    [-2, 0, 0.45],
    [-1, 0, 0.45],
    [0, 0, 0.45],
    [1, 0, 0.45],
    [2, 0, 0.45],
    [3, 0, 0.45],
    [4, 0, 0.45],
  ],
  eraser: [
    [-1.3, 0, 1.3],
    [1.3, 0, 1.3],
  ],
  tapeRoll: [[0, 0, 2.6]],
  paperclip: [],
  books: [
    [-3, 0, 4.6],
    [3, 0, 4.6],
  ],
  ruler: [],
  // Standing tape roll you drive through: the ring sides collide, the hole is free.
  tapeTunnel: [
    [3, 6.6, 2.6],
    [-3, 6.6, 2.6],
    [3, -6.6, 2.6],
    [-3, -6.6, 2.6],
  ],
  pencilCup: [[0, 0, 3]],

  duck: [[0.3, 0, 2]],
  soap: [
    [-1, 0, 1.4],
    [1, 0, 1.4],
  ],
  shampoo: [[0, 0, 1.6]],
  tubFoot: [[0, 0, 2.2]],
  // Bathtub on claw feet: drive underneath, only the feet collide.
  bathtub: [
    [15, 6.5, 1.6],
    [15, -6.5, 1.6],
    [-15, 6.5, 1.6],
    [-15, -6.5, 1.6],
  ],
  toilet: [
    [0.8, 0, 2.6],
    [-2.2, 0, 2.3],
  ],
  toiletBrush: [[0, 0, 1]],

  ornament: [[0, 0, 2]],
  present: [[0, 0, 2.9]],
  xmasTree: [[0, 0, 7.5]],
  trainTrack: [],
  // Low branches hanging over the road: nothing to hit.
  pineBranches: [],
  nutcracker: [[0, 0, 1.5]],

  bucket: [[0, 0, 1.6]],
  // Lying flat: a long handle with a grip and the blade.
  shovel: [
    [-6, 0, 1.1],
    [-4.4, 0, 0.5],
    [-3.2, 0, 0.5],
    [-2, 0, 0.5],
    [-0.8, 0, 0.5],
    [0.4, 0, 0.5],
    [2.6, 0, 1.7],
    [4.6, 0, 1.5],
  ],
  sandMould: [[0, 0, 1.2]],
  sandTower: [[0, 0, 1.9]],
  wateringCan: [
    [-0.6, 0, 2.5],
    [3, 0, 0.8],
    [4.6, 0, 0.8],
  ],
  // Gateway of the sandcastle: you drive through between its four towers.
  sandGate: [
    [5, 6, 1.9],
    [5, -6, 1.9],
    [-5, 6, 1.9],
    [-5, -6, 1.9],
  ],

  // The cow stands astride the road: only her hooves collide.
  cow: [
    [9.5, 6, 1.5],
    [9.5, -6, 1.5],
    [-9.5, 6, 1.5],
    [-9.5, -6, 1.5],
  ],
  // Doors at both ends, the road runs through: only the corner posts collide.
  barn: [
    [11, 9, 1],
    [11, -9, 1],
    [-11, 9, 1],
    [-11, -9, 1],
  ],
  hen: [[0, 0, 1.3]],
  hayBale: [
    [-0.8, 0, 1.3],
    [0.8, 0, 1.3],
  ],
  milkCan: [[0, 0, 0.9]],
  tractor: [
    [-1.8, 0, 2.7],
    [1.2, 0, 2],
    [3.2, 0, 1.9],
  ],
  pumpkin: [[0, 0, 1.2]],

  bridge: [],
  stream: [],
  oak: [[0, 0, 2.4]],
};

/**
 * Trimmed sizes: some things read as too big next to the cars. The factor goes
 * into the placed prop's scale, so the model and its collision shape always
 * shrink together. Roofs you drive under (table, tub, doll's house, tape
 * tunnel, sandcastle, cow, barn) keep their size: the road has to fit between their legs.
 */
export const PROP_SIZE: Partial<Record<PropKind, number>> = {
  // kids' room
  toybox: 0.75,
  teddy: 0.88,
  // kitchen
  fridge: 0.8,
  mug: 0.8,
  mugTipped: 0.75,
  catBowl: 0.85,
  // desk
  books: 0.72,
  pencilCup: 0.85,
  eraser: 0.85,
  // bathroom
  duck: 0.85,
  shampoo: 0.8,
  // christmas
  present: 0.8,
  ornament: 0.8,
  // park
  oak: 0.85,
  rock: 0.85,
};

/** Final scale of a prop: its own scale times the trimmed size of its kind. */
export function propScale(kind: PropKind, scale = 1): number {
  return scale * (PROP_SIZE[kind] ?? 1);
}

/**
 * Props with a roof you drive under. Their roof parts are never faded out,
 * so cars underneath are hidden (opacity < 1 lets them shimmer through).
 * `under` is the opacity it fades to while a car drives beneath it.
 */
export const PROP_ROOFS: Partial<Record<PropKind, { opacity: number; under?: number }>> = {
  dollhouse: { opacity: 1 },
  kitchenTable: { opacity: 0.88 },
  tapeTunnel: { opacity: 1 },
  bathtub: { opacity: 1, under: 0.45 },
  pineBranches: { opacity: 0.78 },
  sandGate: { opacity: 1, under: 0.3 },
  cow: { opacity: 1, under: 0.16 },
  barn: { opacity: 1, under: 0.2 },
};

/** How far a prop reaches from its centre at its final scale (for placing it away from the road). */
export function propExtent(kind: PropKind, scale = 1): number {
  const shape = PROP_SHAPES[kind];
  if (!shape.length) return 2 * scale;
  return Math.max(...shape.map(([x, y, r]) => dhypot(x, y) + r)) * scale;
}
