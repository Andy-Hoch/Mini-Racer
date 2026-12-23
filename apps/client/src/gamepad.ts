import type { Input } from "@mini-racer/sim";
import { mergeInputs, setTouchMode } from "./touch";

/**
 * Driving with controllers, above all the Joy-Cons of the Nintendo Switch.
 * They produce the same `Input` as the keyboard.
 *
 * Browsers and Apple's systems join a left and a right Joy-Con into one
 * controller on their own. In a duel it is taken apart again: each driver
 * holds one half sideways.
 */

/** The parts of the browser's `Gamepad` used here. */
export interface PadLike {
  readonly id: string;
  readonly connected: boolean;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean }[];
}

export type PadKind = "left" | "right" | "pair" | "other";
/** Which part of a controller one driver holds. */
export type PadPart = "whole" | "left" | "right";
export interface PadGrip {
  pad: PadLike;
  part: PadPart;
}

export interface PadState {
  input: Input;
  reset: boolean;
  pause: boolean;
}

/** How far the stick has to move. The simulation only knows left, straight on and right. */
const DEAD_ZONE = 0.35;

export function padKind(id: string): PadKind {
  const joyCon = id.match(/joy-?con\s*\(?\s*(?:(L)\s*[+/&]\s*R|([LR])\b)?/i);
  if (joyCon?.[2]) return joyCon[2].toUpperCase() === "L" ? "left" : "right";
  return joyCon ? "pair" : "other";
}

interface Layout {
  gas: number[];
  brake: number[];
  reset: number[];
  pause: number[];
  /** Buttons that steer like a stick. */
  left: number[];
  right: number[];
  /** -1 (left) to 1 (right). */
  stick: (axes: readonly number[]) => number;
}

/**
 * Button numbers of the "standard gamepad", which Chrome and Safari use for the Joy-Cons too.
 * The settings page explains them to the players (PAD_GUIDE in ui/settings.ts).
 */
const LAYOUTS: Record<"whole" | "single" | "leftHalf" | "rightHalf", Layout> = {
  whole: { gas: [0, 1, 7], brake: [2, 4, 5, 6], reset: [3], pause: [8, 9], left: [14], right: [15], stick: (a) => a[0] },
  // Browsers already turn a single Joy-Con sideways: 0 is the lower button, 4 and 5 are SL and SR.
  // Its shoulder button arrives as 8 and is easily touched by accident, so only + or − pauses.
  single: { gas: [0, 1], brake: [2, 4, 5], reset: [3], pause: [9], left: [14], right: [15], stick: (a) => a[0] },
  // The halves of a pair are numbered as if held upright, so they are turned here.
  // SL and SR (18 to 21) only exist in Chrome, L/ZL and R/ZR stand in for them.
  leftHalf: { gas: [14, 13], brake: [12, 4, 6, 18, 19], reset: [15], pause: [8], left: [], right: [], stick: (a) => a[1] },
  rightHalf: { gas: [1, 3], brake: [0, 5, 7, 20, 21], reset: [2], pause: [9], left: [], right: [], stick: (a) => -a[3] },
};

function layoutOf({ pad, part }: PadGrip): Layout {
  if (part !== "whole") return LAYOUTS[part === "left" ? "leftHalf" : "rightHalf"];
  const kind = padKind(pad.id);
  return LAYOUTS[kind === "left" || kind === "right" ? "single" : "whole"];
}

export function readPad(grip: PadGrip): PadState {
  const { pad } = grip;
  const l = layoutOf(grip);
  const on = (buttons: number[]) => buttons.some((b) => pad.buttons[b]?.pressed);
  const stick = l.stick(pad.axes);
  const left = stick < -DEAD_ZONE || on(l.left);
  const right = stick > DEAD_ZONE || on(l.right);
  return {
    // In the sim, positive steering turns left.
    input: { throttle: on(l.gas), brake: on(l.brake), steer: left === right ? 0 : left ? 1 : -1, item: false },
    reset: on(l.reset),
    pause: on(l.pause),
  };
}

/** Who gets which controller in a duel: [left driver, right driver]. */
export function assignPads(pads: readonly PadLike[]): [PadGrip | null, PadGrip | null] {
  if (pads.length === 1 && padKind(pads[0].id) === "pair") {
    return [
      { pad: pads[0], part: "left" },
      { pad: pads[0], part: "right" },
    ];
  }
  // Single Joy-Cons go to their own side, everything else fills up in order.
  const rest = [...pads];
  const take = (wanted: (p: PadLike) => boolean): PadGrip | null => {
    const i = rest.findIndex(wanted);
    return i < 0 ? null : { pad: rest.splice(i, 1)[0], part: "whole" };
  };
  const left = take((p) => padKind(p.id) === "left");
  const right = take((p) => padKind(p.id) === "right");
  return [left ?? take(() => true), right ?? take(() => true)];
}

/** Connected controllers. Browsers list one only after its first button press. */
export function connectedPads(): PadLike[] {
  try {
    return [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected) as PadLike[];
  } catch {
    // Not allowed here, e.g. without HTTPS.
    return [];
  }
}

const IDLE: PadState = { input: mergeInputs([]), reset: false, pause: false };

/** Reads all controllers once per frame, for one driver or for two. */
export class Gamepads {
  private states: PadState[] = [];

  /** Forgets what was held, so a button from before the race triggers nothing in it. */
  clear(): void {
    this.states = [];
  }

  /** Returns what has just been pressed, per driver. */
  poll(drivers: number): { reset: boolean; pause: boolean }[] {
    const pads = connectedPads();
    const grips: PadGrip[][] = drivers === 1 ? [pads.map((pad) => ({ pad, part: "whole" }))] : assignPads(pads).map((g) => (g ? [g] : []));
    const before = this.states;
    this.states = grips.map((held) => {
      const all = held.map(readPad);
      return { input: mergeInputs(all.map((s) => s.input)), reset: all.some((s) => s.reset), pause: all.some((s) => s.pause) };
    });
    if (this.states.some(({ input: i }) => i.throttle || i.brake || i.steer !== 0)) setTouchMode(false);
    return this.states.map((s, i) => ({
      reset: s.reset && before[i]?.reset === false,
      pause: s.pause && before[i]?.pause === false,
    }));
  }

  read(driver: number): Input {
    return (this.states[driver] ?? IDLE).input;
  }
}
