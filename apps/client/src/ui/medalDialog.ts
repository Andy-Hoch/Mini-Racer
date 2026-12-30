import { MedalView, type MedalLook } from "../render/medals";
import { getProfile } from "../profile";
import { button, dialog } from "./dialog";
import { el } from "./format";

/** One step of a medal: bronze, silver, gold, or the only one there is. */
export interface MedalStep {
  look: MedalLook;
  label: string;
  /** What it was won for, or what is still to do. */
  text: string;
  /** Won when, or how far it is. */
  state: string;
  /** Share of the way, 0 to 1; left out once it is won. */
  progress?: number;
  /** Lines engraved on the back, above the driver's name. */
  back: string[];
}

export function bar(share: number): string {
  return `<i class="xp-bar" aria-hidden="true"><em style="width:${Math.min(1, share) * 100}%"></em></i>`;
}

/** A medal close up. Dragging turns it, on the back is who won it. */
export function showMedal(root: HTMLElement, title: string, steps: MedalStep[], start: number): void {
  const before = document.activeElement as HTMLElement | null;
  const view = new MedalView();
  const close = () => {
    view.close();
    d.close();
    before?.focus({ preventScroll: true });
  };
  const d = dialog(root, title, close);
  d.screen.classList.add("medal-screen");
  const text = el("p", "medal-text");
  const state = el("p", "medal-state");
  state.setAttribute("role", "status");
  const row = el("div", "seg medal-steps");
  const pick = (i: number, spin: boolean) => {
    const s = steps[i];
    view.show(s.look, [...s.back, getProfile().name], spin);
    view.canvas.setAttribute("aria-label", `Medaille ${title}${steps.length > 1 ? `, ${s.label}` : ""}`);
    text.textContent = s.text;
    state.innerHTML = `${s.progress === undefined ? "" : bar(s.progress)}<span>${s.state}</span>`;
    [...row.children].forEach((b, k) => {
      b.classList.toggle("active", k === i);
      b.setAttribute("aria-pressed", String(k === i));
    });
  };
  steps.forEach((s, i) => {
    const b = el("button", "", s.label);
    b.type = "button";
    b.onclick = () => pick(i, !s.look.locked);
    row.append(b);
  });
  const done = button("Fertig", "primary", close);
  d.panel.prepend(view.canvas);
  d.panel.append(text, state, ...(steps.length > 1 ? [row] : []), done);
  pick(start, !steps[start].look.locked);
  done.focus({ preventScroll: true });
}
