import { CUP_MAX_RACES, CUP_MIN_RACES } from "@mini-racer/sim";
import type { Trophy } from "@mini-racer/protocol";
import { api } from "../net/api";
import { MEDALS } from "./cup";
import { button, dialog } from "./dialog";
import { el } from "./format";

const day = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", year: "numeric" });

const HOW = `Pokale gibt es für die ersten drei in einem Grand Prix. Dafür fahrt ihr online ${CUP_MIN_RACES} bis ${CUP_MAX_RACES} Rennen nacheinander: In der Lobby stellt der Host auf „Grand Prix“.`;

function row({ place, races, drivers, at }: Trophy): HTMLElement {
  return el(
    "li",
    "board-row trophy",
    `<b aria-hidden="true">${MEDALS[place - 1]}</b>` +
      `<span>Platz ${place}<small>${races} Rennen · ${drivers} Fahrer</small></span>` +
      `<time datetime="${new Date(at).toISOString()}">${day.format(at)}</time>`,
  );
}

/** Every trophy the player won in a grand prix, the newest first. */
export function showTrophies(root: HTMLElement): void {
  const d = dialog(root, "Deine Pokale", () => d.close());
  const shelf = el("div", "trophy-shelf");
  const list = el("ul", "board");
  const hint = el("p", "hint", "Lädt …");
  hint.setAttribute("role", "status");
  const done = button("Fertig", "primary", () => d.close());
  d.panel.append(shelf, list, hint, done);
  done.focus({ preventScroll: true });

  void api<Trophy[]>("GET", "/me/trophies").then(
    (won) => {
      hint.textContent = won.length ? "" : `Noch steht hier nichts. ${HOW}`;
      if (!won.length) return;
      shelf.append(
        ...MEDALS.map((medal, i) => {
          const n = won.filter((t) => t.place === i + 1).length;
          return el("div", n ? "" : "none", `<i aria-hidden="true">${medal}</i><b>${n}×</b><small>Platz ${i + 1}</small>`);
        }),
      );
      list.append(...won.map(row));
    },
    (e: Error) => (hint.textContent = e.message),
  );
}
