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
  // kitchen
  | "tableLeg"
  | "chairLeg"
  | "mug"
  | "mugTipped"
  | "spoon"
  | "noodle"
  // desk
  | "pencil"
  | "eraser"
  | "tapeRoll"
  | "paperclip"
  | "books"
  | "ruler"
  // bathroom
  | "duck"
  | "soap"
  | "shampoo"
  | "tubFoot"
  // christmas
  | "ornament"
  | "present"
  | "xmasTree"
  | "trainTrack";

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
  noodle: [[0, 0, 0.6]],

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

  duck: [[0.3, 0, 2]],
  soap: [
    [-1, 0, 1.4],
    [1, 0, 1.4],
  ],
  shampoo: [[0, 0, 1.6]],
  tubFoot: [[0, 0, 2.2]],

  ornament: [[0, 0, 2]],
  present: [[0, 0, 2.9]],
  xmasTree: [[0, 0, 7.5]],
  trainTrack: [],
};

/** How far a prop reaches from its centre (for placing it away from the road). */
export function propExtent(kind: PropKind, scale = 1): number {
  const shape = PROP_SHAPES[kind];
  if (!shape.length) return 2 * scale;
  return Math.max(...shape.map(([x, y, r]) => Math.hypot(x, y) + r)) * scale;
}
