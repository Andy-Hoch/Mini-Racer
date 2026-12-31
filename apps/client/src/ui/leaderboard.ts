import type { LeaderboardEntry } from "@mini-racer/protocol";
import { carById } from "@mini-racer/sim";
import { getProfile, sortedCars, sortedTracks, trackUnlocked } from "../profile";
import { loadLeaderboard } from "../records";
import { oneCar } from "../tracks";
import { button, dialog } from "./dialog";
import { el, esc, formatTime } from "./format";

/** Best laps of all drivers on a track. `onRace` starts a time trial against a driver's ghost; false: it did not start. */
export function showLeaderboard(root: HTMLElement, startTrack: string, onRace: (rival: LeaderboardEntry) => Promise<boolean>): void {
  const d = dialog(root, "Bestenliste", () => d.close());
  let trackId = startTrack;
  let car: string | null = null;

  const pick = (label: string, options: [string, string][], value: string, onPick: (v: string) => void) => {
    const box = el("label", "pick");
    box.append(el("span", "field-label", label));
    const select = el("select", "text-input");
    for (const [v, text] of options) select.append(new Option(text, v, false, v === value));
    select.onchange = () => {
      onPick(select.value);
      void load();
    };
    box.append(select);
    return box;
  };
  const picks = el("div", "picks");
  const cars = pick("Auto", [["", "Alle Autos"], ...sortedCars().map((c) => [c.id, c.name] as [string, string])], "", (v) => (car = v || null));
  picks.append(
    pick("Strecke", sortedTracks().map((t) => [t.id, t.name]), trackId, (v) => (trackId = v)),
    cars,
  );
  const list = el("div", "board");
  const hint = el("p", "hint");
  hint.setAttribute("role", "status");

  const row = (e: LeaderboardEntry) => {
    const mine = e.userId === getProfile().id;
    const r = el("div", `board-row${mine ? " me" : ""}`);
    r.innerHTML = `<b>${e.rank}</b><span>${esc(e.name)}<small>${carById(e.car).name}</small></span><b class="time">${formatTime(e.time)}</b>`;
    if (trackUnlocked(trackId)) {
      const go = button("Geist", "small", async () => {
        go.disabled = true;
        if (await onRace(e)) d.close();
        else go.disabled = false;
      });
      go.title = `Zeitfahren gegen den Geist von ${e.name}`;
      go.setAttribute("aria-label", go.title);
      r.append(go);
    }
    return r;
  };

  let asked = 0;
  const load = async () => {
    const turn = ++asked;
    // Nothing to choose where only one car is allowed.
    cars.classList.toggle("hidden", oneCar(trackId));
    picks.classList.toggle("one", oneCar(trackId));
    hint.textContent = "Lädt …";
    try {
      const { entries, me } = await loadLeaderboard(trackId, oneCar(trackId) ? null : car);
      if (turn !== asked) return;
      list.replaceChildren(...entries.map(row));
      if (me && !entries.some((e) => e.userId === me.userId)) list.append(el("div", "board-gap", "…"), row(me));
      hint.textContent = !entries.length
        ? "Hier ist noch niemand eine Runde gefahren."
        : trackUnlocked(trackId)
          ? "„Geist“ startet ein Zeitfahren gegen diese Runde, mit deinem zuletzt gewählten Auto."
          : "Diese Strecke ist bei dir noch gesperrt.";
    } catch (e) {
      if (turn !== asked) return;
      list.replaceChildren();
      hint.textContent = (e as Error).message;
    }
  };

  d.panel.append(picks, list, hint, button("Fertig", "primary", () => d.close()));
  void load();
}
