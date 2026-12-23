import type { Input } from "@mini-racer/sim";

/** Which keys drive: all of them, or one half of the keyboard per driver. */
export type KeySet = "all" | "wasd" | "arrows";

const GAME_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

/** A real key was pressed. Typing a name does not count, that may be the keyboard on the screen. */
let keyPressed = false;

/**
 * Browsers do not tell whether there is a keyboard. Computers have one; phones
 * and tablets (a finger is the main pointer) only once somebody has used it.
 */
export function hasKeyboard(): boolean {
  return keyPressed || !window.matchMedia("(pointer: coarse)").matches;
}

export class Keyboard {
  private down = new Set<string>();
  private handlers = new Map<string, () => void>();

  constructor() {
    window.addEventListener("keydown", (e) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
      if (!typing) keyPressed = true;
      if (GAME_KEYS.has(e.code) && !typing) e.preventDefault();
      if (!e.repeat) this.handlers.get(e.code)?.();
      this.down.add(e.code);
    });
    window.addEventListener("keyup", (e) => this.down.delete(e.code));
    window.addEventListener("blur", () => this.down.clear());
  }

  on(code: string, fn: () => void): void {
    this.handlers.set(code, fn);
  }

  private has(...codes: string[]): boolean {
    return codes.some((c) => this.down.has(c));
  }

  read(keys: KeySet = "all"): Input {
    const on = (arrow: string, letter: string) => (keys !== "wasd" && this.has(arrow)) || (keys !== "arrows" && this.has(letter));
    const left = on("ArrowLeft", "KeyA");
    const right = on("ArrowRight", "KeyD");
    return {
      throttle: on("ArrowUp", "KeyW"),
      brake: on("ArrowDown", "KeyS"),
      steer: left === right ? 0 : left ? 1 : -1,
      item: keys === "all" && this.has("Space"),
    };
  }
}
