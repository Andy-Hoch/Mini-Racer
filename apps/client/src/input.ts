import type { Input } from "@mini-racer/sim";

const GAME_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

export class Keyboard {
  private down = new Set<string>();
  private handlers = new Map<string, () => void>();

  constructor() {
    window.addEventListener("keydown", (e) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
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

  read(): Input {
    const left = this.has("ArrowLeft", "KeyA");
    const right = this.has("ArrowRight", "KeyD");
    return {
      throttle: this.has("ArrowUp", "KeyW"),
      brake: this.has("ArrowDown", "KeyS"),
      steer: left === right ? 0 : left ? 1 : -1,
      item: this.has("Space"),
    };
  }
}
