import { CARS, TRACKS, trackUnlockXp, type Reward, type World } from "@mini-racer/sim";
import { DUEL_SIDES, type Duel } from "../duel";
import { DIFFICULTY, type Difficulty, type GameMode, type RaceSettings } from "../game";
import { connectedPads } from "../gamepad";
import { hasKeyboard } from "../input";
import { getPrefs, VIEW_LABELS, type ViewMode } from "../prefs";
import { getTrackRecord } from "../records";
import { ACCOUNTS } from "../features";
import { OfflineError } from "../net/api";
import { getProfile, onProfileChange, owns, paintOf, SETTINGS_KEY, syncPreferences, trackUnlocked, tuningOf } from "../profile";
import { coinChip, formatCoins } from "./garage";
import { getTrack } from "../tracks";
import { button } from "./dialog";
import { el, esc, formatTime, hex } from "./format";
import { drawTrackPreview } from "./trackPreview";
import { cachedThumb, renderThumbs } from "../render/carThumbs";
import { xpBlock, xpMeter, type XpGain } from "./progress";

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
    if (!CARS.some((c) => c.id === s.carId) || !owns(s.carId)) s.carId = fallback.carId;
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

function segmented<T extends string | number>(
  label: string,
  options: [T, string][],
  value: T,
  onChange: (v: T) => void,
): HTMLElement {
  const wrap = el("div", "field");
  wrap.append(el("div", "field-label", label));
  const row = el("div", "seg");
  for (const [v, text] of options) {
    const b = el("button", v === value ? "active" : "", text);
    b.type = "button";
    b.onclick = () => {
      row.querySelectorAll("button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      onChange(v);
    };
    row.append(b);
  }
  wrap.append(row);
  return wrap;
}

/** A horizontal row of cards that scrolls sideways, with arrow buttons on desktop. */
function rail(className: string): { wrap: HTMLElement; row: HTMLElement } {
  const wrap = el("div", "rail-wrap");
  const row = el("div", `rail ${className}`);
  const arrow = (dir: -1 | 1) => {
    const b = el("button", `rail-arrow ${dir < 0 ? "prev" : "next"}`, dir < 0 ? "‹" : "›");
    b.type = "button";
    b.tabIndex = -1;
    b.setAttribute("aria-hidden", "true");
    b.onclick = () => row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: "smooth" });
    return b;
  };
  wrap.append(arrow(-1), row, arrow(1));
  return { wrap, row };
}

/** Scrolls a rail so the chosen card is in view (without moving the page). */
function revealIn(row: HTMLElement, card: HTMLElement | null): void {
  if (!card) return;
  const left = card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2;
  row.scrollLeft = Math.max(0, left);
}

export interface MenuActions {
  /** False when the race could not start: the menu stays. */
  onStart: (s: RaceSettings) => Promise<boolean>;
  onGarage: (carId: string) => void;
  onSettings: () => void;
  onView: (view: ViewMode) => void;
  onAccount: () => void;
  onOnline: () => void;
  /** Two drivers at this screen, with the car and track picked in the menu. */
  onDuel: (s: RaceSettings) => void;
  onLeaderboard: (trackId: string, carId: string) => void;
}

/** The start page. Returns a function that closes it. */
export function showMenu(root: HTMLElement, { onStart, onGarage, onSettings, onView, onAccount, onOnline, onDuel, onLeaderboard }: MenuActions): () => void {
  const s = loadSettings();
  const screen = el("div", "screen menu");
  const panel = el("div", "panel menu-panel");

  // Header, stays at the top while scrolling.
  const head = el("header", "menu-head");
  const top = el("div", "menu-top");
  const gear = el("button", "icon-btn", "⚙");
  gear.type = "button";
  gear.title = "Einstellungen";
  gear.setAttribute("aria-label", "Einstellungen");
  gear.onclick = () => onSettings();
  const status = el("div", "menu-status");
  const coins = el("div");
  const account = el("button", "account-btn");
  account.type = "button";
  account.title = ACCOUNTS ? "Dein Konto" : "Name ändern";
  account.onclick = () => onAccount();
  status.append(coins, account, gear);
  top.append(el("h1", "logo", "Mini<span>-</span>Racer"), status);
  head.append(top, el("p", "tagline", "Driften, rempeln, gewinnen: von oben oder direkt hinter deinem Auto."));
  let meter: HTMLElement = el("div");
  head.append(meter);
  const renderHead = () => {
    const p = getProfile();
    coins.innerHTML = coinChip(p.coins, "big");
    account.innerHTML = `<span>${esc(p.name)}</span>${p.username || !ACCOUNTS ? "" : "<small>Gast</small>"}`;
    const next = xpMeter(p.xp);
    meter.replaceWith(next);
    meter = next;
  };
  renderHead();
  panel.append(head);

  const openGarage = (carId: string) => {
    saveSettings(s);
    close();
    onGarage(carId);
  };

  // Cars: one row, the car itself as a picture, "Tuning" or "Kaufen" below.
  panel.append(el("div", "field-label spaced", "Auto"));
  const carRail = rail("cars");
  const renderCars = () => {
    carRail.row.innerHTML = "";
    const requests = CARS.map((c) => ({ shape: c.shape, color: paintOf(c.id), tuning: tuningOf(c.id), owned: owns(c.id) }));
    const imgs: HTMLImageElement[] = [];
    CARS.forEach((c, i) => {
      const mine = owns(c.id);
      const card = el("div", `car-card${c.id === s.carId ? " active" : ""}${mine ? "" : " locked"}`);
      const pick = el("button", "car-pick");
      pick.type = "button";
      pick.setAttribute("aria-pressed", String(c.id === s.carId));
      const img = el("img", "car-thumb");
      img.alt = c.name;
      img.width = 160;
      img.height = 100;
      const ready = cachedThumb(requests[i]);
      if (ready) img.src = ready;
      imgs.push(img);
      pick.append(img, el("b", "car-name", c.name));
      pick.onclick = () => {
        if (!mine) {
          openGarage(c.id);
          return;
        }
        s.carId = c.id;
        carRail.row.querySelectorAll(".car-card").forEach((x, k) => {
          x.classList.toggle("active", CARS[k].id === c.id);
          x.querySelector(".car-pick")?.setAttribute("aria-pressed", String(CARS[k].id === c.id));
        });
      };
      const action = el("button", `btn small${mine ? "" : " primary"}`, mine ? "Tuning" : `Kaufen · ${coinChip(c.price, "inline")}`);
      action.type = "button";
      action.onclick = () => openGarage(c.id);
      card.append(pick, action);
      carRail.row.append(card);
    });
    void renderThumbs(requests).then((urls) => {
      urls.forEach((u, i) => {
        if (u && !imgs[i].src) imgs[i].src = u;
      });
    });
  };
  panel.append(carRail.wrap);

  // Tracks: one row of little maps, each in the style of its track.
  const trackHead = el("div", "track-head", '<div class="field-label">Strecke</div>');
  const board = el("button", "btn small", "🏆 Bestenliste");
  board.type = "button";
  board.onclick = () => onLeaderboard(s.trackId, s.carId);
  trackHead.append(board);
  panel.append(trackHead);
  const trackRail = rail("tracks");
  const renderTracks = () => {
    trackRail.row.innerHTML = "";
    for (const def of TRACKS) {
      const open = trackUnlocked(def.id);
      const card = el("button", `track${def.id === s.trackId ? " active" : ""}${open ? "" : " locked"}`);
      card.type = "button";
      card.setAttribute("aria-pressed", String(def.id === s.trackId));
      if (!open) card.setAttribute("aria-disabled", "true");
      const t = getTrack(def.id);
      const size = t.length < 520 ? "kurz" : t.length < 700 ? "mittel" : "lang";
      const cv = el("canvas", "track-map");
      cv.width = 440;
      cv.height = 280;
      drawTrackPreview(cv, t);
      const rec = getTrackRecord(def.id);
      const recText = !open
        ? `<div class="track-lock">🔒 Frei ab ${formatCoins(trackUnlockXp(def.id))} EP</div>`
        : rec
          ? `<div class="track-record">Rekord ${formatTime(rec.time)} · ${CARS.find((c) => c.id === rec.car)?.name ?? rec.car}</div>`
          : `<div class="track-record">Noch kein Rekord</div>`;
      const info = el("div", "track-info", `<b>${def.name}</b><span class="badge">${size}</span>${recText}`);
      card.title = def.description;
      card.append(cv, info);
      card.onclick = () => {
        if (!open) {
          card.classList.remove("nope");
          void card.offsetWidth;
          card.classList.add("nope");
          return;
        }
        s.trackId = def.id;
        trackRail.row.querySelectorAll(".track").forEach((x, k) => {
          x.classList.toggle("active", TRACKS[k].id === def.id);
          x.setAttribute("aria-pressed", String(TRACKS[k].id === def.id));
        });
      };
      trackRail.row.append(card);
    }
  };
  renderTracks();
  panel.append(trackRail.wrap);

  const start = el("button", "btn primary big", "Rennen starten");
  start.type = "button";
  const raceOnly = [
    segmented<Difficulty>(
      "Schwierigkeit",
      (Object.keys(DIFFICULTY) as Difficulty[]).map((d) => [d, DIFFICULTY[d].label] as [Difficulty, string]),
      s.difficulty,
      (v) => (s.difficulty = v),
    ),
  ];
  const ttHint = el(
    "div",
    "field tt-hint",
    "Allein auf der Strecke, so viele Runden du willst. Deine beste Runde fährt als Geist mit. Beenden mit <b class='keys-only'>Esc</b><b class='touch-only'>Pause</b>.",
  );
  const applyMode = () => {
    const tt = s.mode === "timeTrial";
    for (const f of raceOnly) f.classList.toggle("hidden", tt);
    ttHint.classList.toggle("hidden", !tt);
    start.textContent = tt ? "Zeitfahren starten" : "Rennen starten";
  };
  const opts = el("div", "options");
  opts.append(
    segmented<GameMode>(
      "Modus",
      [
        ["race", "Rennen"],
        ["timeTrial", "Zeitfahren"],
      ],
      s.mode,
      (v) => {
        s.mode = v;
        applyMode();
      },
    ),
    ...raceOnly,
    segmented<ViewMode>("Ansicht", (Object.keys(VIEW_LABELS) as ViewMode[]).map((v) => [v, VIEW_LABELS[v]] as [ViewMode, string]), getPrefs().view, onView),
    ttHint,
  );
  panel.append(opts);
  applyMode();
  const go = async () => {
    if (start.disabled) return;
    saveSettings(s);
    start.disabled = true;
    if (await onStart({ ...s })) close();
    else start.disabled = false;
  };
  start.onclick = () => void go();
  panel.append(
    el(
      "div",
      "controls keys-only",
      "<b>↑</b> Gas · <b>← →</b> Drehen · <b>↓</b> Handbremse/Rückwärts · <b>R</b> zurück auf die Strecke · <b>C</b> Ansicht · <b>Esc</b> Pause · Mausrad: Zoom",
    ),
  );
  panel.append(
    el("div", "controls touch-only", "Links lenken · rechts <b>Gas</b> und <b>Bremse</b> · Daumen in die Mitte: beides zugleich, für lange Drifts"),
  );
  // Start button, stays at the bottom while scrolling.
  const foot = el("div", "menu-start");
  const online = el("button", "btn big", "Online");
  online.type = "button";
  online.title = "Mit Freunden fahren";
  online.onclick = () => {
    saveSettings(s);
    onOnline();
  };
  // The stylesheet hides it where half a screen would be too small.
  const duel = el("button", "btn big duel-btn", "Duell");
  duel.type = "button";
  // Greyed out it still takes hover, focus and taps, so everybody finds out why.
  const duelTip = el("div", "duel-tip", "Fürs Duell brauchst du einen Controller oder eine Tastatur. Schon verbunden? Dann drücke darauf eine Taste.");
  duelTip.id = "duel-tip";
  duelTip.setAttribute("role", "tooltip");
  const duelBox = el("div", "duel-box");
  duelBox.append(duel, duelTip);
  const canDuel = () => hasKeyboard() || connectedPads().length > 0;
  const updateDuel = () => {
    const ready = canDuel();
    duelBox.classList.toggle("off", !ready);
    if (ready) duelBox.classList.remove("show");
    duel.title = ready ? "Zu zweit an diesem Bildschirm" : "";
    duel.setAttribute("aria-disabled", String(!ready));
    if (ready) duel.removeAttribute("aria-describedby");
    else duel.setAttribute("aria-describedby", duelTip.id);
  };
  updateDuel();
  const DUEL_EVENTS = ["gamepadconnected", "gamepaddisconnected", "keydown"];
  for (const e of DUEL_EVENTS) window.addEventListener(e, updateDuel);
  duel.onblur = () => duelBox.classList.remove("show");
  duel.onclick = () => {
    updateDuel();
    if (!canDuel()) {
      // Fingers cannot hover.
      duelBox.classList.toggle("show");
      return;
    }
    saveSettings(s);
    onDuel({ ...s });
  };
  foot.append(start, duelBox, online);
  panel.append(foot);

  renderCars();
  screen.append(panel);
  root.append(screen);
  revealIn(carRail.row, carRail.row.querySelector(".car-card.active"));
  revealIn(trackRail.row, trackRail.row.querySelector(".track.active"));
  const onKey = (e: KeyboardEvent) => {
    // Enter starts, unless a dialog (settings) is open on top of the menu.
    if (e.code === "Enter" && !root.querySelector(".screen.settings") && !(e.target instanceof HTMLButtonElement)) void go();
  };
  window.addEventListener("keydown", onKey);
  // A late answer of the server (a run sent afterwards) or a new name.
  const unsubscribe = onProfileChange(() => {
    renderHead();
    renderCars();
    renderTracks();
  });
  function close() {
    unsubscribe();
    for (const e of DUEL_EVENTS) window.removeEventListener(e, updateDuel);
    window.removeEventListener("keydown", onKey);
    screen.remove();
  }
  start.focus({ preventScroll: true });
  return close;
}

/** Focus for the Enter key. On phones without scrolling down to the button: the result comes first. */
function focusButton(b: HTMLElement): void {
  b.focus({ preventScroll: document.documentElement.classList.contains("touch") });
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
function standings(world: World, me: number, unfinished: string): HTMLElement {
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

/** Returns a function that closes the page. */
export function showResults(
  root: HTMLElement,
  world: World,
  playerId: number,
  earned: Earned,
  onAgain: () => void,
  onMenu: () => void,
  labels = { again: "Nochmal", menu: "Menü", unfinished: "noch unterwegs" },
): () => void {
  const screen = el("div", "screen results");
  const panel = el("div", "panel narrow");
  const me = world.racers[playerId];
  const title = me.place === 1 ? "Sieg!" : me.place <= 3 ? `Platz ${me.place}!` : `Platz ${me.place}`;
  panel.append(el("h2", "", title));

  const podium = el("div", "podium");
  const top = [...world.racers].sort((a, b) => a.place - b.place).slice(0, 3);
  for (const idx of [1, 0, 2]) {
    const r = top[idx];
    if (!r) continue;
    const col = el("div", `step p${r.place}`);
    col.innerHTML = `<span class="swatch" style="background:${hex(r.color)}"></span><b>${esc(r.name)}</b><div class="block">${r.place}</div>`;
    podium.append(col);
  }
  panel.append(podium);

  panel.append(standings(world, playerId, labels.unfinished));
  const rb = rewardBlock(earned.reward);
  if (rb) panel.append(rb);
  panel.append(sentLine(earned));
  const xb = xpBlock(earned.xp, (trackId) => {
    const st = loadSettings();
    st.trackId = trackId;
    saveSettings(st);
    menu.click();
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
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Enter") again.click();
  };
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
    menu.click();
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
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Enter") again.click();
  };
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
