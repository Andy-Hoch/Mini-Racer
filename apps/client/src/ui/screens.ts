import { CARS, TRACKS, type Racer, type Reward, type World } from "@mini-racer/sim";
import { DUEL_SIDES, type Duel } from "../duel";
import { DIFFICULTY, type RaceSettings } from "../game";
import { OfflineError } from "../net/api";
import { canDrive, getProfile, SETTINGS_KEY, syncPreferences, trackUnlocked } from "../profile";
import { coinChip, formatCoins } from "./garage";
import { button } from "./dialog";
import { el, esc, formatTime, hex } from "./format";
import { xpBlock, type XpGain } from "./progress";

export function loadSettings(): RaceSettings {
  const fallback: RaceSettings = {
    mode: "race",
    trackId: TRACKS[0].id,
    carId: CARS[0].id,
    difficulty: "normal",
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const { mode, trackId, carId, difficulty } = { ...fallback, ...(JSON.parse(raw) as Partial<RaceSettings>) };
    const s = { mode, trackId, carId, difficulty };
    if (!CARS.some((c) => c.id === s.carId) || !canDrive(s.carId)) s.carId = fallback.carId;
    if (!TRACKS.some((t) => t.id === s.trackId) || !trackUnlocked(s.trackId)) s.trackId = fallback.trackId;
    if (s.mode !== "race" && s.mode !== "timeTrial") s.mode = "race";
    // "Leicht" is gone; old saves fall back to Normal.
    if (!(s.difficulty in DIFFICULTY)) s.difficulty = "normal";
    return s;
  } catch {
    return fallback;
  }
}

export function saveSettings(s: RaceSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. */
  }
  syncPreferences();
}

/** Focus for the Enter key. On phones without scrolling down to the button: the result comes first. */
function focusButton(b: HTMLElement): void {
  b.focus({ preventScroll: document.documentElement.classList.contains("touch") });
}

/** Enter on a results page: the button in focus, otherwise `main`. */
function onEnter(root: HTMLElement, main: HTMLElement): (e: KeyboardEvent) => void {
  return (e) => {
    // A dialog on top (a new badge) has the keys.
    if (e.code !== "Enter" || root.querySelector(".screen.settings")) return;
    // Or the same key press would go on to the button in focus on the next page.
    e.preventDefault();
    if (e.repeat) return;
    const focused = document.activeElement;
    (focused instanceof HTMLButtonElement ? focused : main).click();
  };
}

/** What a race brought in. All null for training without the server. */
export interface Earned {
  reward: Reward | null;
  xp: XpGain | null;
  /** The server's answer; null: nothing was sent. */
  sent: Promise<unknown> | null;
}

/** Tells how the server took the result. */
function sentLine({ reward, sent }: Earned): HTMLElement {
  const line = el("div", "sent-line");
  line.setAttribute("role", "status");
  if (!reward) line.textContent = "Training ohne Verbindung: Dieses Ergebnis zählt nicht.";
  else if (sent) {
    line.textContent = "Der Server prüft das Ergebnis …";
    sent.then(
      () => (line.innerHTML = `Kontostand: ${formatCoins(getProfile().coins)} Münzen`),
      (e: Error) => {
        line.classList.add("warn");
        line.textContent = e instanceof OfflineError ? "Keine Verbindung. Das Ergebnis wird nachgereicht und dann gutgeschrieben." : `Nicht gewertet: ${e.message}`;
      },
    );
  }
  return line;
}

/** Coins earned, line by line. */
function rewardBlock(reward: Reward | null): HTMLElement | null {
  if (!reward || reward.total <= 0) return null;
  const box = el("div", "reward");
  box.innerHTML =
    reward.lines.map((l) => `<div><span>${l.label}</span>${coinChip(l.coins, "small")}</div>`).join("") +
    `<div class="reward-total"><span>Verdient</span>${coinChip(reward.total)}</div>`;
  return box;
}

/** Everybody's place, car and times. `me`: the row to highlight. */
export function standings(world: Pick<World, "racers">, me: number, unfinished: string): HTMLElement {
  const table = el("table", "standings");
  table.innerHTML = "<tr><th>#</th><th>Fahrer</th><th>Auto</th><th>Zeit</th><th>Beste Runde</th></tr>";
  const leader = Math.min(...world.racers.filter((r) => r.finished).map((r) => r.finishTime));
  for (const r of [...world.racers].sort((a, b) => a.place - b.place)) {
    const tr = el("tr", r.id === me ? "me" : "");
    const time = r.finished ? (r.finishTime === leader ? formatTime(r.finishTime) : `+${(r.finishTime - leader).toFixed(2)}s`) : unfinished;
    tr.innerHTML = `<td>${r.place}</td><td><span class="swatch" style="background:${hex(r.color)}"></span>${esc(r.name)}</td><td>${r.car.name}</td><td>${time}</td><td>${formatTime(r.bestLap)}</td>`;
    table.append(tr);
  }
  return table;
}

/** The first three on their steps. */
export function podium(racers: readonly Pick<Racer, "place" | "name" | "color">[]): HTMLElement {
  const box = el("div", "podium");
  const top = [...racers].sort((a, b) => a.place - b.place).slice(0, 3);
  for (const idx of [1, 0, 2]) {
    const r = top[idx];
    if (!r) continue;
    const col = el("div", `step p${r.place}`);
    col.innerHTML = `<span class="swatch" style="background:${hex(r.color)}"></span><b>${esc(r.name)}</b><div class="block">${r.place}</div>`;
    box.append(col);
  }
  return box;
}

/** Returns a function that closes the page. */
export function showResults(
  root: HTMLElement,
  world: World,
  playerId: number,
  earned: Earned,
  onAgain: () => void,
  onMenu: () => void,
  labels = { again: "Nochmal", menu: "Menü", unfinished: "noch unterwegs" },
  /** To the newly unlocked track, which is picked by then. Without it the button leads to `onMenu`. */
  onTrack?: () => void,
  /** Below the standings of the race. */
  extra?: HTMLElement,
): () => void {
  const screen = el("div", "screen results");
  const panel = el("div", "panel narrow");
  const me = world.racers[playerId];
  const title = me.place === 1 ? "Sieg!" : me.place <= 3 ? `Platz ${me.place}!` : `Platz ${me.place}`;
  panel.append(el("h2", "", title));

  panel.append(podium(world.racers), standings(world, playerId, labels.unfinished));
  if (extra) panel.append(extra);
  const rb = rewardBlock(earned.reward);
  if (rb) panel.append(rb);
  panel.append(sentLine(earned));
  const xb = xpBlock(earned.xp, (trackId) => {
    const st = loadSettings();
    st.trackId = trackId;
    saveSettings(st);
    if (!onTrack) return menu.click();
    close();
    onTrack();
  });
  if (xb) panel.append(xb);

  const row = el("div", "btn-row");
  const again = el("button", "btn primary", labels.again);
  const menu = el("button", "btn", labels.menu);
  again.type = menu.type = "button";
  const close = () => {
    window.removeEventListener("keydown", onKey);
    screen.remove();
  };
  again.onclick = () => {
    close();
    onAgain();
  };
  menu.onclick = () => {
    close();
    onMenu();
  };
  const onKey = onEnter(root, again);
  window.addEventListener("keydown", onKey);
  row.append(again, menu);
  panel.append(row);
  screen.append(panel);
  root.append(screen);
  focusButton(again);
  return close;
}

/** End of a duel: who won, and straight into the rematch. */
export function showDuelResults(root: HTMLElement, { world, players }: Duel, onAgain: () => void, onMenu: () => void): void {
  const screen = el("div", "screen results");
  const panel = el("div", "panel narrow");
  const winner = players.findIndex((id) => world.racers[id].place === 1);
  panel.append(el("h2", "", `${DUEL_SIDES[winner].name} gewinnt!`), standings(world, players[winner], "nicht im Ziel"));
  const row = el("div", "btn-row");
  const leave = (then: () => void) => () => {
    screen.remove();
    then();
  };
  const again = button("Revanche", "primary", leave(onAgain));
  row.append(again, button("Menü", "", leave(onMenu)));
  panel.append(row);
  screen.append(panel);
  root.append(screen);
  // No key starts the rematch at once: both are still pressing theirs, Enter included.
  setTimeout(() => again.focus({ preventScroll: true }), 800);
}

/** End of a time-trial session: every lap, best lap, record. */
export function showTimeTrialResults(
  root: HTMLElement,
  world: World,
  playerId: number,
  record: number | null,
  newRecord: boolean,
  earned: Earned,
  onAgain: () => void,
  onMenu: () => void,
  /** To the newly unlocked track, which is picked by then. */
  onTrack?: () => void,
): void {
  const screen = el("div", "screen results");
  const panel = el("div", "panel narrow");
  const me = world.racers[playerId];
  panel.append(el("h2", "", newRecord ? "Neuer Rekord!" : "Zeitfahren"));
  panel.append(
    el(
      "p",
      "tt-summary",
      `${world.track.def.name} · ${me.car.name}<br>Beste Runde <b>${formatTime(me.bestLap)}</b> · Rekord <b>${formatTime(record ?? Infinity)}</b>`,
    ),
  );
  const table = el("table", "standings");
  table.innerHTML = "<tr><th>Runde</th><th>Zeit</th><th></th></tr>";
  if (me.lapTimes.length === 0) {
    table.innerHTML += '<tr><td colspan="3">Noch keine Runde ganz gefahren.</td></tr>';
  }
  me.lapTimes.forEach((t, i) => {
    const best = t === me.bestLap;
    const tr = el("tr", best ? "me" : "");
    tr.innerHTML = `<td>${i + 1}</td><td>${formatTime(t)}</td><td>${best ? "beste" : `+${(t - me.bestLap).toFixed(2)} s`}</td>`;
    table.append(tr);
  });
  panel.append(table);
  const rb = rewardBlock(earned.reward);
  if (rb) panel.append(rb);
  panel.append(sentLine(earned));
  const xb = xpBlock(earned.xp, (trackId) => {
    const st = loadSettings();
    st.trackId = trackId;
    saveSettings(st);
    if (!onTrack) return menu.click();
    close();
    onTrack();
  });
  if (xb) panel.append(xb);

  const row = el("div", "btn-row");
  const again = el("button", "btn primary", "Nochmal");
  const menu = el("button", "btn", "Menü");
  again.type = menu.type = "button";
  const close = () => {
    window.removeEventListener("keydown", onKey);
    screen.remove();
  };
  again.onclick = () => {
    close();
    onAgain();
  };
  menu.onclick = () => {
    close();
    onMenu();
  };
  const onKey = onEnter(root, again);
  window.addEventListener("keydown", onKey);
  row.append(again, menu);
  panel.append(row);
  screen.append(panel);
  root.append(screen);
  focusButton(again);
}

export function showPause(
  root: HTMLElement,
  onResume: () => void,
  onRestart: () => void,
  onMenu: () => void,
  quitLabel = "Aufgeben",
): void {
  const screen = el("div", "screen pause");
  const panel = el("div", "panel narrow");
  panel.append(el("h2", "", "Pause"));
  const row = el("div", "btn-col");
  const close = () => {
    window.removeEventListener("keydown", onKey);
    screen.remove();
  };
  const mk = (label: string, cls: string, fn: () => void) => {
    const b = el("button", `btn ${cls}`, label);
    b.type = "button";
    b.onclick = () => {
      close();
      fn();
    };
    row.append(b);
    return b;
  };
  const resume = mk("Weiter", "primary", onResume);
  mk("Neustart", "", onRestart);
  mk(quitLabel, "", onMenu);
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      e.stopImmediatePropagation();
      close();
      onResume();
    }
  };
  // Defer so the Escape that opened the menu doesn't close it right away.
  setTimeout(() => window.addEventListener("keydown", onKey), 0);
  panel.append(row);
  screen.append(panel);
  root.append(screen);
  resume.focus();
}
