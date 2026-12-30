import { Path, Shape, Vector2 } from "three";

/** Flat shapes the medals are cut from. All of them are plain polygons, y points up, a medal is 200 across. */

export type Pt = [number, number];
const TAU = Math.PI * 2;

/** A polygon with rounded corners. */
export function poly(points: Pt[], round = 0): Shape {
  if (!round) return new Shape(points.map(([x, y]) => new Vector2(x, y)));
  const out: Vector2[] = [];
  points.forEach((p, i) => {
    const at = new Vector2(...p);
    const towards = (q: Pt) => {
      const d = new Vector2(...q).sub(at);
      return at.clone().add(d.setLength(Math.min(round, d.length() * 0.45)));
    };
    const from = towards(points[(i + points.length - 1) % points.length]);
    const to = towards(points[(i + 1) % points.length]);
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      out.push(from.clone().multiplyScalar((1 - t) ** 2).addScaledVector(at, 2 * t * (1 - t)).addScaledVector(to, t * t));
    }
  });
  return new Shape(out);
}

export function ellipse(rx: number, ry = rx, x = 0, y = 0, steps = 72): Shape {
  return new Shape(Array.from({ length: steps }, (_, i) => new Vector2(x + rx * Math.cos((i / steps) * TAU), y + ry * Math.sin((i / steps) * TAU))));
}

/** `outer` with the holes cut out. */
export function cut(outer: Shape, ...holes: Shape[]): Shape {
  const s = new Shape(outer.getPoints());
  s.holes = [...outer.holes, ...holes.map((h) => new Path(h.getPoints()))];
  return s;
}

/** Moves, turns (radians) and scales a shape. */
export function place(s: Shape, x: number, y: number, turn = 0, size = 1, sizeY = size): Shape {
  const move = (p: Vector2) => new Vector2(p.x * size, p.y * sizeY).rotateAround(new Vector2(), turn).add(new Vector2(x, y));
  const out = new Shape(s.getPoints().map(move));
  out.holes = s.holes.map((h) => new Path(h.getPoints().map(move)));
  return out;
}

export const rect = (w: number, h: number, round = 0): Shape => poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], round);

/** A part of a ring from angle `a` to `b`; `squash` makes it an ellipse. */
export function arc(outer: number, inner: number, a: number, b: number, squash = 1, steps = 40): Shape {
  const side = (r: number) => Array.from({ length: steps + 1 }, (_, i): Pt => [r * Math.cos(a + ((b - a) * i) / steps), r * squash * Math.sin(a + ((b - a) * i) / steps)]);
  return poly([...side(outer), ...side(inner).reverse()]);
}

export function star(points: number, outer: number, inner: number, round = 0): Shape {
  return poly(Array.from({ length: points * 2 }, (_, i): Pt => {
    const r = i % 2 ? inner : outer;
    const a = Math.PI / 2 + (i * Math.PI) / points;
    return [r * Math.cos(a), r * Math.sin(a)];
  }), round);
}

export function gear(teeth: number, outer: number, inner: number): Shape {
  const pts: Pt[] = [];
  for (let i = 0; i < teeth; i++)
    for (const [at, r] of [[-0.3, inner], [-0.19, outer], [0.19, outer], [0.3, inner]] as Pt[]) {
      const a = Math.PI / 2 + ((i + at) / teeth) * TAU;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  return poly(pts, 4);
}

/** A band of even width along a line, e.g. a road or a bolt of lightning. */
export function band(points: Pt[], width: number | ((t: number) => number)): Shape {
  const at = points.map((p) => new Vector2(...p));
  const left: Pt[] = [];
  const right: Pt[] = [];
  at.forEach((p, i) => {
    const d = (at[i + 1] ?? p).clone().sub(at[i - 1] ?? p).normalize();
    const w = (typeof width === "number" ? width : width(i / (at.length - 1))) / 2;
    left.push([p.x - d.y * w, p.y + d.x * w]);
    right.push([p.x + d.y * w, p.y - d.x * w]);
  });
  return poly([...left, ...right.reverse()]);
}

/** A band like that along a closed line. */
export function loop(points: Pt[], width: number): Shape {
  const at = points.map((p) => new Vector2(...p));
  const side = (w: number) =>
    at.map((p, i): Pt => {
      const d = at[(i + 1) % at.length].clone().sub(at[(i + at.length - 1) % at.length]).normalize();
      return [p.x - d.y * w, p.y + d.x * w];
    });
  return cut(poly(side(-width / 2)), poly(side(width / 2)));
}

/** Block digits, 60 wide and 100 high, leaning like the logo. */
const DIGITS: Record<string, { w: number; pts: Pt[]; hole?: Pt[] }> = {
  "0": { w: 64, pts: [[0, 0], [64, 0], [64, 100], [0, 100]], hole: [[23, 21], [41, 21], [41, 79], [23, 79]] },
  "1": { w: 42, pts: [[16, 0], [42, 0], [42, 100], [22, 100], [0, 84], [0, 62], [16, 70]] },
  "2": { w: 60, pts: [[0, 0], [60, 0], [60, 21], [25, 21], [25, 40], [60, 40], [60, 100], [0, 100], [0, 79], [35, 79], [35, 61], [0, 61]] },
  "3": { w: 60, pts: [[0, 0], [60, 0], [60, 100], [0, 100], [0, 79], [35, 79], [35, 61], [8, 61], [8, 40], [35, 40], [35, 21], [0, 21]] },
  "5": { w: 60, pts: [[0, 0], [60, 0], [60, 61], [25, 61], [25, 79], [60, 79], [60, 100], [0, 100], [0, 40], [35, 40], [35, 21], [0, 21]] },
};

/** A number, centred, `height` high. */
export function digits(text: string, height: number, x = 0, y = 0): Shape[] {
  const k = height / 100;
  const gap = 10;
  const all = [...text].map((c) => DIGITS[c]);
  let left = -(all.reduce((sum, d) => sum + d.w, 0) + gap * (all.length - 1)) / 2;
  return all.map(({ w, pts, hole }) => {
    const lean = ([px, py]: Pt): Pt => [x + (left + px + (py - 50) * 0.14) * k, y + (py - 50) * k];
    const body = poly(pts.map(lean), 5 * k);
    const s = hole ? cut(body, poly(hole.map(lean), 3 * k)) : body;
    left += w + gap;
    return s;
  });
}
