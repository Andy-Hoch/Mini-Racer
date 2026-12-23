import type { Input } from "@mini-racer/sim";
import { el } from "./ui/format";

/**
 * Driving by touch: a steering pad for the left thumb, pedals for the right.
 * It produces the same `Input` as the keyboard, so the physics never know the
 * difference. A thumb may slide across a pad without lifting; what counts is
 * where it is right now.
 */
type Pad = "steer" | "pedals";

/** Between these two (as a fraction of the pedal pad's width) one thumb holds both pedals: the power slide. */
export const BOTH_PEDALS: [number, number] = [0.42, 0.58];

/** The input of one finger at `f` (0 = left edge, 1 = right edge) of a pad. */
export function fingerInput(pad: Pad, f: number): Input {
  const steer = pad === "steer" ? (f < 0.5 ? 1 : -1) : 0;
  return {
    steer,
    brake: pad === "pedals" && f < BOTH_PEDALS[1],
    throttle: pad === "pedals" && f > BOTH_PEDALS[0],
    item: false,
  };
}

/** Several sources at once (fingers, keyboard): any pedal counts, opposite directions cancel out. */
export function mergeInputs(inputs: Input[]): Input {
  const left = inputs.some((i) => i.steer > 0);
  const right = inputs.some((i) => i.steer < 0);
  return {
    throttle: inputs.some((i) => i.throttle),
    brake: inputs.some((i) => i.brake),
    steer: left === right ? 0 : left ? 1 : -1,
    item: inputs.some((i) => i.item),
  };
}

const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 4.5L7 12l8.5 7.5z" fill="currentColor"/></svg>`;

export class TouchControls {
  readonly root = el("div", "touch-pads");
  private fingers = new Map<number, { pad: Pad; f: number }>();
  private keys = {
    left: el("div", "touch-key left", ARROW),
    right: el("div", "touch-key right", ARROW),
    brake: el("div", "touch-key brake", "<span>Bremse</span>"),
    gas: el("div", "touch-key gas", "<span>Gas</span>"),
  };

  constructor() {
    const steer = this.makePad("steer", "Lenken");
    steer.append(this.keys.left, this.keys.right);
    const pedals = this.makePad("pedals", "Handbremse und Gas");
    pedals.append(this.keys.brake, this.keys.gas);
    this.root.append(steer, pedals);

    window.addEventListener("blur", () => this.release());
    document.addEventListener("visibilitychange", () => this.release());

    // Show the pads on phones and tablets, and on hybrids as soon as someone touches the screen.
    setTouchMode(window.matchMedia("(pointer: coarse)").matches);
    window.addEventListener("pointerdown", (e) => e.pointerType === "touch" && setTouchMode(true), { capture: true });
    window.addEventListener("keydown", (e) => e.code.startsWith("Arrow") && setTouchMode(false));
  }

  private makePad(pad: Pad, label: string): HTMLElement {
    const node = el("div", `touch-pad ${pad}`);
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", label);
    const track = (e: PointerEvent) => {
      const r = node.getBoundingClientRect();
      this.fingers.set(e.pointerId, { pad, f: (e.clientX - r.left) / r.width });
      this.paint();
    };
    const lift = (e: PointerEvent) => {
      if (this.fingers.delete(e.pointerId)) this.paint();
    };
    node.addEventListener("pointerdown", (e) => {
      // Keeps the finger's moves coming here even when it slides off the pad.
      node.setPointerCapture(e.pointerId);
      track(e);
    });
    node.addEventListener("pointermove", (e) => this.fingers.has(e.pointerId) && track(e));
    node.addEventListener("pointerup", lift);
    node.addEventListener("pointercancel", lift);
    node.addEventListener("lostpointercapture", lift);
    // No magnifier, text selection or long-press menu while driving.
    node.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
    node.addEventListener("contextmenu", (e) => e.preventDefault());
    return node;
  }

  /** Lets go of everything, e.g. when the race is paused. */
  release(): void {
    this.fingers.clear();
    this.paint();
  }

  read(): Input {
    return mergeInputs([...this.fingers.values()].map(({ pad, f }) => fingerInput(pad, f)));
  }

  private paint(): void {
    const i = this.read();
    this.keys.left.classList.toggle("on", i.steer > 0);
    this.keys.right.classList.toggle("on", i.steer < 0);
    this.keys.brake.classList.toggle("on", i.brake);
    this.keys.gas.classList.toggle("on", i.throttle);
  }
}

/** The stylesheet shows pads or keyboard help depending on this class. */
export function setTouchMode(on: boolean): void {
  document.documentElement.classList.toggle("touch", on);
}
