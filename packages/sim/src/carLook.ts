import type { CarShape, CarTuning } from "./car";

/**
 * What a car looks like, as plain data (no Three.js): body anchors, wheels and
 * the visible tuning parts per level. The race model and the detailed workshop
 * model are both built from this table, so they always match.
 *
 * Model frame: nose along +x, y up, z sideways. Units are sim metres.
 *
 * Tempo (engine) → engine and exhaust, acceleration (gearbox) → tyres and
 * rims, grip (tires part) → spoilers and aero. Every level adds something.
 */

export type V3 = [number, number, number];
export type PartShape = "box" | "cyl" | "cone" | "sphere";
export type PartMat =
  | "body"
  | "dark"
  | "carbon"
  | "chrome"
  | "accent"
  | "red"
  | "white"
  | "flame"
  | "wood"
  | "card"
  | "waffle"
  | "pink"
  | "sprinkle";
export type TuneGroup = "engine" | "gearbox" | "tires";

export interface Part {
  id: string;
  group: TuneGroup;
  shape: PartShape;
  mat: PartMat;
  pos: V3;
  /** box: size; cyl/cone: [radius, length, radius] along local y; sphere: radii. */
  size: V3;
  rot?: V3;
  /** Only on the detailed workshop model. */
  showroom?: boolean;
  /** Flickers with the throttle. */
  flame?: boolean;
}

export interface WheelSpec {
  id: string;
  x: number;
  z: number;
  r: number;
  w: number;
  front: boolean;
  /** Rim colour, or null for plain black wheels. */
  rim: number | null;
  /** Red ring on the sidewall (slicks). */
  stripe: boolean;
  whitewall: boolean;
  /** Thin pram-style spokes (soapbox). */
  spokes: boolean;
}

export interface Layout {
  L: number;
  W: number;
  H: number;
  wheel: number;
  /** Body bottom (= stock wheel radius; the kart's floor hangs lower). */
  y0: number;
  /** Body top. */
  top: number;
  front: number;
  rear: number;
  /** Axle distance from the centre. */
  axle: number;
  /** Where a scoop or blower sits. */
  hoodX: number;
  hoodY: number;
  /** Where a rear spoiler sits. */
  deckX: number;
  deckY: number;
}

const DIMS: Record<CarShape, { L: number; W: number; H: number; wheel: number }> = {
  hatch: { L: 3.9, W: 1.9, H: 0.75, wheel: 0.42 },
  soapbox: { L: 3.0, W: 1.4, H: 0.45, wheel: 0.38 },
  muscle: { L: 4.4, W: 2.0, H: 0.65, wheel: 0.45 },
  truck: { L: 4.8, W: 2.3, H: 1.0, wheel: 0.55 },
  icecream: { L: 4.2, W: 2.0, H: 1.5, wheel: 0.45 },
  rocket: { L: 4.4, W: 1.6, H: 0.55, wheel: 0.4 },
  kart: { L: 2.3, W: 1.2, H: 0.2, wheel: 0.24 },
};

/** Width of the stock tyres. */
const tyreWidth = (shape: CarShape) => (shape === "kart" ? 0.26 : 0.38);

export function carLayout(shape: CarShape): Layout {
  const d = DIMS[shape];
  const y0 = d.wheel;
  const top = y0 + d.H;
  const base: Layout = {
    ...d,
    y0,
    top,
    front: d.L / 2,
    rear: -d.L / 2,
    axle: d.L * 0.32,
    hoodX: d.L * 0.3,
    hoodY: top,
    deckX: -d.L / 2 + 0.35,
    deckY: top,
  };
  switch (shape) {
    case "hatch":
      // Spoilers sit on the roof edge of a hot hatch.
      return { ...base, deckX: -1.1, deckY: y0 + d.H + 0.66 };
    case "truck":
      // Hood = cab roof, deck = top of the cargo box.
      return { ...base, hoodX: 1.6, hoodY: y0 + 1.6, deckX: -1.95, deckY: y0 + 1.9 };
    case "rocket":
      return { ...base, rear: -1.9, hoodX: 0.9, deckX: -1.55 };
    case "kart":
      // Just above the ground, spoilers right at the back, behind the driver.
      return { ...base, y0: 0.13, top: 0.33, axle: 0.76, deckX: -1, deckY: 0.33 };
    default:
      return base;
  }
}

export interface CarLook {
  layout: Layout;
  wheels: WheelSpec[];
  parts: Part[];
  /** How far the rear of the body is lifted by bigger rear tyres. */
  rearLift: number;
}

const PI = Math.PI;
const ALONG_X: V3 = [0, 0, PI / 2];
/** A cone that points backwards (-x). */
const POINT_BACK: V3 = [0, 0, PI / 2];
/** A cone that points forwards (+x). */
const POINT_FWD: V3 = [0, 0, -PI / 2];
const GOLD = 0xf2c94c;

function lv(t: CarTuning, g: TuneGroup): number {
  return Math.max(0, Math.min(5, Math.round(t[g])));
}

// ---------- Tempo: engine and exhaust ----------

function exhaustTips(A: Layout, lvl: number, out: Part[], y = A.y0 + 0.18): void {
  const r = 0.08 + 0.015 * lvl;
  const sides = lvl >= 2 ? [-1, 1] : [-1];
  for (const s of sides) {
    const z = s * (A.W / 2 - 0.45);
    out.push({ id: `tip${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [A.rear - 0.08, y, z], size: [r, 0.4, r], rot: ALONG_X });
    out.push({ id: `tipIn${s}`, group: "engine", shape: "cyl", mat: "dark", pos: [A.rear - 0.25, y, z], size: [r * 0.7, 0.08, r * 0.7], rot: ALONG_X, showroom: true });
    if (lvl >= 5)
      out.push({ id: `tipFlame${s}`, group: "engine", shape: "cone", mat: "flame", pos: [A.rear - 0.55, y, z], size: [r * 1.2, 0.55, r * 1.2], rot: POINT_BACK, flame: true });
  }
}

/** Scoop (3), blower with trumpets (4–5). `k` scales the blower. */
function hoodPower(A: Layout, lvl: number, out: Part[], k = 1): void {
  const { hoodX: x, hoodY: y } = A;
  if (lvl === 3) {
    out.push({ id: "scoop", group: "engine", shape: "box", mat: "body", pos: [x, y + 0.09, 0], size: [0.9, 0.18, 0.75] });
    out.push({ id: "scoopMouth", group: "engine", shape: "box", mat: "dark", pos: [x + 0.43, y + 0.11, 0], size: [0.06, 0.12, 0.6] });
  }
  if (lvl >= 4) {
    const h = 0.4 * k;
    out.push({ id: "blower", group: "engine", shape: "box", mat: "dark", pos: [x, y + h / 2, 0], size: [0.75 * k, h, 0.65 * k] });
    out.push({ id: "blowerTop", group: "engine", shape: "box", mat: "chrome", pos: [x, y + h + 0.03, 0], size: [0.8 * k, 0.06, 0.7 * k] });
    const n = lvl >= 5 ? 3 : 2;
    const len = lvl >= 5 ? 0.42 : 0.3;
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * 0.22 * k;
      out.push({ id: `trumpet${i}`, group: "engine", shape: "cyl", mat: "chrome", pos: [x, y + h + 0.06 + len / 2, z], size: [0.09 * k, len, 0.09 * k] });
    }
    out.push({ id: "belt", group: "engine", shape: "box", mat: "carbon", pos: [x + 0.4 * k, y + h * 0.45, 0], size: [0.06, h * 0.8, 0.22], showroom: true });
    out.push({ id: "pulley", group: "engine", shape: "cyl", mat: "chrome", pos: [x + 0.44 * k, y + h * 0.75, 0], size: [0.1, 0.06, 0.1], rot: ALONG_X, showroom: true });
  }
}

function sidePipes(A: Layout, out: Part[]): void {
  const len = A.L * 0.45;
  for (const s of [-1, 1]) {
    const z = s * (A.W / 2 + 0.1);
    out.push({ id: `side${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [-0.05, A.y0 + 0.04, z], size: [0.09, len, 0.09], rot: ALONG_X });
    out.push({ id: `sideFlame${s}`, group: "engine", shape: "cone", mat: "flame", pos: [-0.05 - len / 2 - 0.25, A.y0 + 0.04, z], size: [0.1, 0.45, 0.1], rot: POINT_BACK, flame: true });
    for (let i = 0; i < 3; i++) {
      out.push({ id: `header${s}${i}`, group: "engine", shape: "cyl", mat: "chrome", pos: [0.35 + i * 0.22, A.y0 + 0.14, s * (A.W / 2 + 0.03)], size: [0.04, 0.22, 0.04], showroom: true });
    }
  }
}

function enginePartsFor(shape: CarShape, A: Layout, lvl: number): Part[] {
  const out: Part[] = [];
  if (lvl <= 0) return out;
  switch (shape) {
    case "soapbox": {
      const x = A.rear + 0.35;
      if (lvl <= 2) {
        // A wind-up key: the toy's own "engine".
        const k = lvl === 1 ? 1 : 1.4;
        out.push({ id: "keyShaft", group: "engine", shape: "cyl", mat: "chrome", pos: [A.rear - 0.05, A.top - 0.1, 0], size: [0.05 * k, 0.3 * k, 0.05 * k], rot: ALONG_X });
        out.push({ id: "keyBow", group: "engine", shape: "box", mat: "accent", pos: [A.rear - 0.22 * k, A.top - 0.1, 0], size: [0.06, 0.34 * k, 0.5 * k] });
        if (lvl === 2) exhaustTips(A, 1, out, A.y0 + 0.12);
      } else if (lvl <= 4) {
        // Lawnmower engine strapped to the back.
        const k = lvl === 3 ? 1 : 1.25;
        out.push({ id: "mower", group: "engine", shape: "box", mat: "dark", pos: [x, A.top + 0.22 * k, 0], size: [0.55 * k, 0.45 * k, 0.6 * k] });
        out.push({ id: "tank", group: "engine", shape: "cyl", mat: "red", pos: [x, A.top + 0.5 * k, 0], size: [0.14 * k, 0.4 * k, 0.14 * k], rot: [PI / 2, 0, 0] });
        out.push({ id: "mowerPipe", group: "engine", shape: "cyl", mat: "chrome", pos: [x - 0.1, A.top + 0.45 * k, 0.38 * k], size: [0.05, 0.35, 0.05] });
        out.push({ id: "pullCord", group: "engine", shape: "box", mat: "red", pos: [x + 0.32 * k, A.top + 0.3 * k, -0.2], size: [0.06, 0.06, 0.16], showroom: true });
        for (let i = 0; i < 3; i++)
          out.push({ id: `fin${i}`, group: "engine", shape: "box", mat: "carbon", pos: [x - 0.1 + i * 0.12, A.top + 0.47 * k, -0.2], size: [0.03, 0.08, 0.3], showroom: true });
        if (lvl === 4)
          for (const s of [-1, 1])
            out.push({ id: `stack${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [x - 0.25, A.top + 0.55, s * 0.32], size: [0.06, 0.6, 0.06] });
      } else {
        // Jet engine.
        const y = A.top + 0.4;
        out.push({ id: "jetMount", group: "engine", shape: "box", mat: "dark", pos: [x + 0.15, A.top + 0.06, 0], size: [0.6, 0.12, 0.3] });
        out.push({ id: "jet", group: "engine", shape: "cyl", mat: "dark", pos: [x, y, 0], size: [0.36, 1.1, 0.36], rot: ALONG_X });
        out.push({ id: "jetRing", group: "engine", shape: "cyl", mat: "chrome", pos: [x + 0.55, y, 0], size: [0.4, 0.1, 0.4], rot: ALONG_X });
        out.push({ id: "jetNozzle", group: "engine", shape: "cone", mat: "carbon", pos: [x - 0.7, y, 0], size: [0.3, 0.35, 0.3], rot: POINT_FWD });
        out.push({ id: "jetFlame", group: "engine", shape: "cone", mat: "flame", pos: [x - 1.05, y, 0], size: [0.26, 0.9, 0.26], rot: POINT_BACK, flame: true });
        out.push({ id: "jetFan", group: "engine", shape: "cyl", mat: "accent", pos: [x + 0.56, y, 0], size: [0.3, 0.04, 0.3], rot: ALONG_X, showroom: true });
      }
      return out;
    }
    case "truck": {
      // Chrome stacks beside the cab, taller every level.
      const r = lvl >= 3 ? 0.13 : 0.1;
      const h = 1.6 + 0.25 * lvl;
      const base = A.y0 + 0.6;
      const sides = lvl >= 2 ? [-1, 1] : [1];
      for (const s of sides) {
        const z = s * (A.W / 2 + 0.12);
        out.push({ id: `stack${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [0.9, base + h / 2, z], size: [r, h, r] });
        if (lvl >= 5) {
          out.push({ id: `cap${s}`, group: "engine", shape: "box", mat: "chrome", pos: [0.85, base + h + 0.04, z], size: [0.3, 0.04, 0.28], rot: [0, 0, 0.5] });
          out.push({ id: `stackFlame${s}`, group: "engine", shape: "cone", mat: "flame", pos: [0.9, base + h + 0.4, z], size: [r * 1.1, 0.6, r * 1.1], flame: true });
        }
      }
      if (lvl >= 4) {
        out.push({ id: "grille", group: "engine", shape: "box", mat: "chrome", pos: [A.front + 0.03, A.y0 + 0.75, 0], size: [0.06, 0.6, 1.4] });
        out.push({ id: "bumper", group: "engine", shape: "box", mat: "chrome", pos: [A.front + 0.08, A.y0 + 0.2, 0], size: [0.16, 0.2, A.W + 0.1] });
        out.push({ id: "horn", group: "engine", shape: "cyl", mat: "chrome", pos: [1.4, A.hoodY + 0.12, 0.6], size: [0.06, 0.5, 0.06], rot: ALONG_X, showroom: true });
      }
      return out;
    }
    case "icecream": {
      exhaustTips(A, Math.min(lvl, 2), out);
      if (lvl >= 3) {
        const h = lvl >= 4 ? 1.0 : 0.8;
        const sides = lvl >= 4 ? [-1, 1] : [1];
        for (const s of sides) {
          const z = s * 0.75;
          out.push({ id: `stack${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [-1.2, A.top + h / 2, z], size: [0.1, h, 0.1] });
          if (lvl >= 5)
            out.push({ id: `stackFlame${s}`, group: "engine", shape: "cone", mat: "flame", pos: [-1.2, A.top + h + 0.35, z], size: [0.12, 0.55, 0.12], flame: true });
        }
      }
      if (lvl >= 4) out.push({ id: "bumper", group: "engine", shape: "box", mat: "chrome", pos: [A.front + 0.06, A.y0 + 0.15, 0], size: [0.12, 0.18, A.W + 0.06] });
      if (lvl >= 5) hoodPower({ ...A, hoodX: 1.45 }, 4, out, 0.8);
      return out;
    }
    case "rocket": {
      const y = A.y0 + A.H / 2;
      out.push({ id: "nozzleRing", group: "engine", shape: "cyl", mat: "chrome", pos: [A.rear - 0.1, y, 0], size: [0.32, 0.2, 0.32], rot: ALONG_X });
      if (lvl >= 2) out.push({ id: "nozzle", group: "engine", shape: "cone", mat: "carbon", pos: [A.rear - 0.35, y, 0], size: [0.36, 0.45, 0.36], rot: POINT_FWD });
      if (lvl >= 3) {
        const r = lvl >= 4 ? 0.21 : 0.17;
        const len = lvl >= 4 ? 1.5 : 1.2;
        for (const s of [-1, 1]) {
          const by = A.top + r * 0.6;
          const bz = s * 0.55;
          const bx = A.rear + 0.2 + len / 2;
          out.push({ id: `booster${s}`, group: "engine", shape: "cyl", mat: "white", pos: [bx, by, bz], size: [r, len, r], rot: ALONG_X });
          out.push({ id: `boosterNose${s}`, group: "engine", shape: "cone", mat: "accent", pos: [bx + len / 2 + 0.2, by, bz], size: [r, 0.4, r], rot: POINT_FWD });
          out.push({ id: `boosterRing${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [bx - len / 2, by, bz], size: [r * 1.1, 0.08, r * 1.1], rot: ALONG_X, showroom: true });
          if (lvl >= 5)
            out.push({ id: `boosterFlame${s}`, group: "engine", shape: "cone", mat: "flame", pos: [bx - len / 2 - 0.35, by, bz], size: [r * 0.9, 0.7, r * 0.9], rot: POINT_BACK, flame: true });
        }
      }
      if (lvl >= 5) out.push({ id: "mainFlame", group: "engine", shape: "cone", mat: "flame", pos: [A.rear - 1.0, y, 0], size: [0.34, 1.0, 0.34], rot: POINT_BACK, flame: true });
      return out;
    }
    case "kart": {
      // The engine sits beside the seat, on the right. From level 4 on there is a second one on the left.
      const sides = lvl >= 4 ? [1, -1] : [1];
      const r = 0.05 + 0.008 * lvl;
      const len = 0.45 + 0.07 * lvl;
      for (const s of sides) {
        const z = s * 0.45;
        out.push({ id: `muffler${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [A.rear + 0.2 - len / 2, 0.44, z], size: [r, len, r], rot: ALONG_X });
        if (s < 0) out.push({ id: "engine2", group: "engine", shape: "box", mat: "dark", pos: [-0.5, 0.45, z], size: [0.36, 0.3, 0.26] });
        if (lvl >= 2) out.push({ id: `airbox${s}`, group: "engine", shape: "box", mat: "accent", pos: [-0.24, 0.52, z], size: [0.2, 0.18, 0.22] });
        if (lvl >= 3) {
          out.push({ id: `head${s}`, group: "engine", shape: "box", mat: "chrome", pos: [-0.5, 0.66, z], size: [0.28, 0.14, 0.2] });
          for (let i = 0; i < 3; i++) out.push({ id: `fin${s}${i}`, group: "engine", shape: "box", mat: "dark", pos: [-0.58 + i * 0.08, 0.74, z], size: [0.02, 0.06, 0.22], showroom: true });
        }
        if (lvl >= 5) {
          out.push({ id: `trumpet${s}`, group: "engine", shape: "cyl", mat: "chrome", pos: [-0.24, 0.7, z], size: [0.07, 0.22, 0.07] });
          out.push({ id: `mufflerFlame${s}`, group: "engine", shape: "cone", mat: "flame", pos: [A.rear - 0.05 - len, 0.44, z], size: [0.1, 0.5, 0.1], rot: POINT_BACK, flame: true });
        }
      }
      return out;
    }
    default: {
      // Hot hatch and muscle car: tips, scoop, blower, side pipes.
      exhaustTips(A, lvl, out);
      hoodPower(A, lvl, out, shape === "muscle" ? 1.2 : 1);
      if (lvl >= 5) sidePipes(A, out);
      return out;
    }
  }
}

// ---------- Acceleration: tyres and rims ----------

function wheelsFor(shape: CarShape, A: Layout, lvl: number): { wheels: WheelSpec[]; parts: Part[]; lift: number } {
  const base = A.wheel;
  const stockW = tyreWidth(shape);
  let frontR = base;
  let rearR = base;
  let frontW = stockW;
  let rearW = stockW;
  if (lvl >= 2) frontW = rearW = stockW * 1.3;
  if (lvl >= 3) rearR = base * 1.15;
  if (lvl >= 4) rearW = stockW * 1.7;
  if (lvl >= 5) {
    rearR = base * 1.35;
    rearW = stockW * 2.0;
    frontR = base * 0.92;
  }
  let rim: number | null = lvl >= 1 ? GOLD : null;
  let whitewall = false;
  let spokes = false;
  if (shape === "soapbox" && lvl >= 1 && lvl <= 2) {
    // Pram wheels: tall and thin with white spokes.
    rim = 0xf5f3ee;
    spokes = true;
    frontR = rearR = base * (lvl === 1 ? 1.08 : 1.15);
    frontW = rearW = stockW * 0.6;
  }
  if (shape === "icecream" && lvl >= 1 && lvl <= 2) {
    rim = 0xf6a6c8;
    whitewall = true;
  }
  if (shape === "rocket" && lvl >= 1) rim = 0xff8a1f;
  const stripe = lvl >= 4;
  const wheels: WheelSpec[] = [];
  for (const sx of [1, -1]) {
    const front = sx === 1;
    const r = front ? frontR : rearR;
    const w = front ? frontW : rearW;
    for (const sz of [1, -1]) {
      const z = sz * (A.W / 2 - 0.05 + (w - stockW) / 2);
      wheels.push({ id: `${front ? "f" : "r"}${sz}`, x: sx * A.axle, z, r, w, front, rim, stripe, whitewall, spokes });
      // Truck: twin rear tyres from level 3.
      if (shape === "truck" && !front && lvl >= 3)
        wheels.push({ id: `rr${sz}`, x: -A.axle, z: z + sz * (w + 0.04), r, w, front, rim, stripe, whitewall, spokes });
    }
  }
  const parts: Part[] = [];
  if (lvl >= 4 && shape === "truck") {
    // Trucks get mud flaps behind the twin tyres instead of flares.
    for (const s of [-1, 1]) {
      const z = s * (A.W / 2 - 0.05 + (rearW - stockW) / 2 + (rearW + 0.04) / 2);
      parts.push({ id: `flap${s}`, group: "gearbox", shape: "box", mat: "dark", pos: [-A.axle - rearR - 0.12, rearR * 0.75, z], size: [0.05, rearR * 1.3, rearW * 2 + 0.1] });
      parts.push({ id: `flapLogo${s}`, group: "gearbox", shape: "box", mat: "chrome", pos: [-A.axle - rearR - 0.15, rearR * 0.8, z], size: [0.02, 0.18, 0.4], showroom: true });
    }
  } else if (lvl >= 4) {
    // Rear fender flares over the fat tyres.
    for (const s of [-1, 1]) {
      const outer = A.W / 2 - 0.05 + (rearW - stockW) + (shape === "truck" && lvl >= 3 ? rearW + 0.04 : 0);
      const width = outer - A.W / 2 + 0.12;
      parts.push({
        id: `flare${s}`,
        group: "gearbox",
        shape: "box",
        mat: shape === "truck" ? "dark" : "body",
        pos: [-A.axle, Math.max(A.y0 + 0.1, rearR * 2 - 0.05), s * (A.W / 2 + width / 2 - 0.06)],
        size: [rearR * 2.3, 0.12, width],
      });
    }
  }
  if (lvl >= 5) {
    // Wheelie bar.
    for (const s of [-1, 1]) {
      parts.push({ id: `wbar${s}`, group: "gearbox", shape: "box", mat: "chrome", pos: [A.rear - 0.45, A.y0 * 0.55, s * 0.35], size: [1.0, 0.06, 0.06], rot: [0, 0, 0.18] });
      parts.push({ id: `wbarWheel${s}`, group: "gearbox", shape: "cyl", mat: "dark", pos: [A.rear - 0.95, 0.11, s * 0.35], size: [0.11, 0.08, 0.11], rot: [PI / 2, 0, 0] });
    }
    parts.push({ id: "wbarCross", group: "gearbox", shape: "box", mat: "chrome", pos: [A.rear - 0.9, 0.2, 0], size: [0.06, 0.06, 0.76] });
  }
  return { wheels, parts, lift: rearR - base };
}

// ---------- Grip: spoilers and aero ----------

interface AeroMats {
  plate: PartMat;
  ends: PartMat;
  trim: PartMat;
}

function aeroMats(shape: CarShape): AeroMats {
  if (shape === "soapbox") return { plate: "wood", ends: "card", trim: "wood" };
  if (shape === "icecream") return { plate: "waffle", ends: "pink", trim: "waffle" };
  return { plate: "carbon", ends: "body", trim: "dark" };
}

/** Wing on posts: size grows with the level (3..5). */
function wing(A: Layout, lvl: number, m: AeroMats, out: Part[]): void {
  const h = lvl === 3 ? 0.4 : lvl === 4 ? 0.55 : 0.7;
  const depth = lvl === 3 ? 0.55 : lvl === 4 ? 0.7 : 0.82;
  const span = lvl === 3 ? A.W - 0.1 : lvl === 4 ? A.W + 0.1 : A.W + 0.35;
  for (const s of [-1, 1])
    out.push({ id: `post${s}`, group: "tires", shape: "box", mat: m.trim, pos: [A.deckX, A.deckY + h / 2, s * Math.min(A.W / 2 - 0.4, 0.55)], size: [0.08, h, 0.08] });
  out.push({ id: "wing", group: "tires", shape: "box", mat: m.plate, pos: [A.deckX - 0.05, A.deckY + h + 0.03, 0], size: [depth, 0.07, span], rot: [0, 0, -0.1] });
  if (lvl >= 4)
    out.push({ id: "wingFlap", group: "tires", shape: "box", mat: "accent", pos: [A.deckX - depth / 2 - 0.02, A.deckY + h + 0.1, 0], size: [0.1, 0.05, span - 0.05], rot: [0, 0, -0.4], showroom: lvl === 4 });
  if (lvl >= 5) {
    for (const s of [-1, 1]) {
      out.push({ id: `endplate${s}`, group: "tires", shape: "box", mat: m.ends, pos: [A.deckX - 0.05, A.deckY + h - 0.05, s * (span / 2 + 0.03)], size: [depth + 0.1, 0.42, 0.05] });
      if (m.ends === "pink")
        for (let i = 0; i < 4; i++)
          out.push({ id: `sprinkle${s}${i}`, group: "tires", shape: "box", mat: "sprinkle", pos: [A.deckX - 0.3 + i * 0.17, A.deckY + h - 0.05 + ((i * 37) % 5) * 0.05 - 0.1, s * (span / 2 + 0.06)], size: [0.08, 0.025, 0.02], rot: [0, 0, i * 0.9], showroom: true });
    }
  }
}

function aeroPartsFor(shape: CarShape, A: Layout, lvl: number): Part[] {
  const out: Part[] = [];
  if (lvl <= 0) return out;
  const m = aeroMats(shape);
  if (shape === "rocket") {
    // The fins grow (they enclose the stock fins).
    out.push({ id: "canard", group: "tires", shape: "box", mat: "carbon", pos: [1.0, A.y0 + A.H / 2, 0], size: [0.35, 0.05, A.W + 0.3 + 0.15 * lvl] });
    if (lvl >= 2) out.push({ id: "tailFin", group: "tires", shape: "box", mat: "carbon", pos: [-1.55, A.top + 0.5 + 0.08 * lvl, 0], size: [0.8 + 0.06 * lvl, 1.0 + 0.1 * lvl, 0.1] });
    if (lvl >= 3)
      for (const s of [-1, 1])
        out.push({ id: `sideFin${s}`, group: "tires", shape: "box", mat: "carbon", pos: [-1.55, A.y0 + A.H / 2, s * (A.W / 2 + 0.3 + 0.08 * lvl)], size: [0.8 + 0.06 * lvl, 0.1, 0.6 + 0.16 * lvl] });
    if (lvl >= 4) out.push({ id: "finTip", group: "tires", shape: "box", mat: "accent", pos: [-1.55, A.top + 1.06 + 0.13 * lvl, 0], size: [0.85 + 0.06 * lvl, 0.12, 0.12] });
    if (lvl >= 5)
      for (const s of [-1, 1])
        out.push({ id: `topFin${s}`, group: "tires", shape: "box", mat: "carbon", pos: [-1.45, A.top + 0.35, s * 0.45], size: [0.9, 0.7, 0.08], rot: [s * 0.5, 0, 0] });
    return out;
  }
  // Level 1: front lip (soapbox: a cardboard fin).
  if (shape === "soapbox" && lvl <= 2) {
    const k = lvl === 1 ? 1 : 1.5;
    out.push({ id: "cardFin", group: "tires", shape: "box", mat: "card", pos: [A.deckX, A.deckY + 0.15 * k, 0], size: [0.4 * k, 0.3 * k, 0.04] });
  } else {
    out.push({ id: "lip", group: "tires", shape: "box", mat: m.trim, pos: [A.front + 0.08, A.y0 + 0.04, 0], size: [0.3, 0.06, A.W * 0.95] });
  }
  // Level 2: ducktail (truck: deflector on the cab roof).
  if (lvl === 2 && shape !== "soapbox")
    out.push({ id: "ducktail", group: "tires", shape: "box", mat: "body", pos: [A.deckX, A.deckY + 0.06, 0], size: [0.45, 0.12, A.W - 0.25], rot: [0, 0, -0.18] });
  if (shape === "truck" && lvl >= 2)
    out.push({ id: "deflector", group: "tires", shape: "box", mat: "body", pos: [1.25, A.hoodY + 0.17, 0], size: [0.7, 0.08, A.W - 0.1], rot: [0, 0, -0.45] });
  // Level 3–5: wing on posts, getting bigger.
  if (lvl >= 3) wing(A, lvl, m, out);
  // Level 4: side skirts.
  if (lvl >= 4)
    for (const s of [-1, 1])
      out.push({ id: `skirt${s}`, group: "tires", shape: "box", mat: m.trim, pos: [0, A.y0 + 0.06, s * (A.W / 2 + 0.04)], size: [A.L * 0.5, 0.12, 0.08] });
  // Level 5: canards and a diffuser.
  if (lvl >= 5) {
    for (const s of [-1, 1])
      out.push({ id: `canard${s}`, group: "tires", shape: "box", mat: m.trim, pos: [A.front - 0.2, A.y0 + 0.32, s * (A.W / 2 + 0.05)], size: [0.32, 0.04, 0.22], rot: [0, 0, 0.25] });
    for (let i = -1; i <= 1; i++)
      out.push({ id: `diffuser${i}`, group: "tires", shape: "box", mat: "carbon", pos: [A.rear + 0.12, A.y0 + 0.02, i * 0.4], size: [0.4, 0.18, 0.04] });
  }
  return out;
}

/** The whole look of a car with this tuning. */
export function carLook(shape: CarShape, tuning: CarTuning): CarLook {
  const layout = carLayout(shape);
  const w = wheelsFor(shape, layout, lv(tuning, "gearbox"));
  return {
    layout,
    wheels: w.wheels,
    rearLift: w.lift,
    parts: [...enginePartsFor(shape, layout, lv(tuning, "engine")), ...w.parts, ...aeroPartsFor(shape, layout, lv(tuning, "tires"))],
  };
}
