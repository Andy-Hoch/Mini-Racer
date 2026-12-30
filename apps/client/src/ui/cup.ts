import type { CupState, LobbyState } from "@mini-racer/protocol";
import { FINAL_FACTOR, hasPitLane, TRACKS } from "@mini-racer/sim";
import { button, dialog, type Dialog } from "./dialog";
import { el, esc, hex } from "./format";
import { coinChip } from "./garage";
import { podium } from "./screens";

/** What players and TVs see of a grand prix: tracks, standings, the clock, the ceremony. */

const trackName = (id: string) => TRACKS.find((t) => t.id === id)?.name ?? id;
/** Marks the tracks of a grand prix where the tank does not last. */
export const FUEL_STOP = "⛽";
export const hasFuelStop = (id: string) => TRACKS.some((t) => t.id === id && hasPitLane(t));
export const MEDALS = ["🥇", "🥈", "🥉"];

/** "Rennen 2/4", for the last one "Finale". */
export function raceTitle(race: number, races: number): string {
  return race === races ? "Finale" : `Rennen ${race}/${races}`;
}
export const FINAL_NOTE = FINAL_FACTOR === 2 ? "doppelte Punkte" : `${FINAL_FACTOR}× Punkte`;

/** The tracks in order: driven, next, still to come. */
export function cupTracks({ tracks, race, phase, complete }: CupState): HTMLElement {
  const list = el("ol", "cup-tracks");
  tracks.forEach((id, i) => {
    const done = complete || i < race;
    const now = !done && i === race && phase !== "planned" && phase !== "over";
    const line = el("li", done ? "done" : now ? "now" : "");
    line.innerHTML = `<i>${done ? "✓" : i + 1}</i><span>${trackName(id)}${hasFuelStop(id) ? ` <span title="mit Tankstopp">${FUEL_STOP}</span>` : ""}</span>${i === tracks.length - 1 ? `<small>Finale · ${FINAL_NOTE}</small>` : ""}`;
    list.append(line);
  });
  return list;
}

/** Points so far, the best first. `me`: the row to highlight. */
export function cupTable({ cup, members }: LobbyState, me: number): HTMLElement {
  const table = el("table", "standings cup-table");
  table.innerHTML = "<tr><th>#</th><th>Fahrer</th><th>Plätze</th><th>Punkte</th></tr>";
  cup!.table.forEach((r, i) => {
    const m = members.find((x) => x.id === r.id);
    if (!m) return;
    const tr = el("tr", r.id === me ? "me" : "");
    tr.innerHTML =
      `<td>${i + 1}</td><td><span class="swatch" style="background:${hex(m.color)}"></span>${esc(m.name)}</td>` +
      `<td>${r.places.map((p) => p ?? "–").join(" · ")}</td><td><b>${r.points}</b>${r.gained ? ` <small>+${r.gained}</small>` : ""}</td>`;
    table.append(tr);
  });
  return table;
}

/** One line on how it goes on, counting down on this device's own clock. */
export class CupClock {
  readonly root = el("p", "cup-clock");
  private timer = 0;
  private cup: CupState | null = null;
  private until = 0;

  set(cup: CupState | null): void {
    this.cup = cup;
    this.until = performance.now() + (cup?.startsIn ?? 0);
    clearInterval(this.timer);
    if (cup?.startsIn != null) this.timer = window.setInterval(() => this.draw(), 200);
    this.draw();
  }

  private draw(): void {
    const { cup, root } = this;
    root.classList.toggle("hidden", !cup || cup.phase === "planned" || cup.phase === "over");
    if (!cup) return;
    const final = cup.race === cup.tracks.length - 1;
    const next = `<b>${raceTitle(cup.race + 1, cup.tracks.length)}: ${trackName(cup.tracks[cup.race])}</b>${final ? ` · ${FINAL_NOTE}` : ""}`;
    const left = Math.max(0, Math.ceil((this.until - performance.now()) / 1000));
    const how =
      cup.phase === "racing" ? "läuft gerade" : cup.phase === "paused" ? "angehalten" : cup.startsIn === null ? "wartet auf einen zweiten Fahrer" : left ? `startet in <b class="cup-left">${left} s</b>` : "geht los!";
    const html = `${next} · ${how}`;
    if (root.innerHTML !== html) root.innerHTML = html;
  }

  close(): void {
    clearInterval(this.timer);
  }
}

/** Standings and clock under the result of a race. */
export class CupPanel {
  readonly root = el("div", "cup-panel hidden");
  private clock = new CupClock();
  private title = el("div", "field-label", "Grand Prix");
  private table = el("div");

  constructor(private me: number) {
    this.root.append(this.title, this.table, this.clock.root);
  }

  update(lobby: LobbyState): void {
    const { cup } = lobby;
    this.root.classList.toggle("hidden", !cup?.table.length);
    this.clock.set(cup);
    if (!cup?.table.length) return;
    this.title.textContent = cup.phase === "over" ? "Grand Prix: Endstand" : "Grand Prix: Zwischenstand";
    this.table.replaceChildren(cupTable(lobby, this.me));
  }

  close(): void {
    this.clock.close();
  }
}

/** Podium and final standings. */
export function cupPodium(lobby: LobbyState): HTMLElement {
  const rows = lobby.cup!.table.filter((r) => r.places.length);
  return podium(
    rows.flatMap((r, i) => {
      const m = lobby.members.find((x) => x.id === r.id);
      return m ? [{ place: i + 1, name: m.name, color: m.color }] : [];
    }),
  );
}

/** The end of a grand prix for one driver. */
export function showCeremony(root: HTMLElement, lobby: LobbyState, me: number, { place, bonus, trophy }: { place: number; bonus: number; trophy: boolean }, onClose: () => void): Dialog {
  const d = dialog(root, place === 1 ? "Du gewinnst den Grand Prix!" : `Grand Prix: Platz ${place}`, onClose);
  d.panel.append(cupPodium(lobby), cupTable(lobby, me));
  if (trophy) {
    const won = el("div", "reward");
    won.innerHTML = `<div class="reward-total"><span>${MEDALS[place - 1]} Pokal für Platz ${place}</span>${coinChip(bonus)}</div>`;
    d.panel.append(won);
  }
  const row = el("div", "btn-row");
  const go = button("Zur Lobby", "primary", onClose);
  row.append(go);
  d.panel.append(row);
  go.focus({ preventScroll: true });
  return d;
}

/** Trophies next to the driver's title: nothing before the first one. */
export function trophyLine(trophies: readonly number[]): string {
  return trophies.map((n, i) => (n ? `<span title="${n}× Platz ${i + 1} im Grand Prix">${MEDALS[i]}${n > 1 ? ` ${n}` : ""}</span>` : "")).join(" ");
}
