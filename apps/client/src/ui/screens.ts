import { CARS, TRACKS, trackUnlockXp, type Reward, type Track, type World } from "@mini-racer/sim";
import { DIFFICULTY, type Difficulty, type GameMode, type RaceSettings } from "../game";
import { getTrackRecord } from "../records";
import { getProfile, owns, trackUnlocked, tuningOf } from "../profile";
import { coinChip, formatCoins, statBars } from "./garage";
import { getTrack } from "../tracks";
import { el, formatTime, hex } from "./format";
import { xpBlock, xpMeter, type XpGain } from "./progress";

/** Small map of a track: road outline, start line, filled with its floor colour. */
function drawTrackPreview(cv: HTMLCanvasElement, t: Track): void {
  const ctx = cv.getContext("2d")!;
  const th = t.def.theme;
  const pad = 12;
  const b = t.bounds;
  const scale = Math.min((cv.width - pad * 2) / (b.maxX - b.minX), (cv.height - pad * 2) / (b.maxY - b.minY));
  const ox = (cv.width - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
  const oy = (cv.height - (b.maxY - b.minY) * scale) / 2 + b.maxY * scale;
  const X = (x: number) => ox + x * scale;
  const Y = (y: number) => oy - y * scale;
  ctx.fillStyle = hex(th.ground?.[0] ?? th.grass);
  ctx.fillRect(0, 0, cv.width, cv.height);
  const path = new Path2D();
  for (let i = 0; i <= t.count; i++) {
    const k = i % t.count;
    if (i === 0) path.moveTo(X(t.xs[k]), Y(t.ys[k]));
    else path.lineTo(X(t.xs[k]), Y(t.ys[k]));
  }
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(29,34,48,0.85)";
  ctx.lineWidth = t.def.halfWidth * 2 * scale + 4;
  ctx.stroke(path);
  ctx.strokeStyle = hex(th.roadStyle === "tape" ? (th.edgeColor ?? 0xe9d9a6) : th.road);
  ctx.lineWidth = t.def.halfWidth * 2 * scale;
  ctx.stroke(path);
  for (const sc of t.shortcuts) {
    const sp = new Path2D();
    for (let i = 0; i < sc.count; i++) {
      if (i === 0) sp.moveTo(X(sc.xs[i]), Y(sc.ys[i]));
      else sp.lineTo(X(sc.xs[i]), Y(sc.ys[i]));
    }
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "rgba(29,34,48,0.85)";
    ctx.lineWidth = 3;
    ctx.stroke(sp);
    ctx.setLineDash([]);
  }
  const g = t.gates[0];
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  const i0 = g.sample;
  const hw = t.hw[i0];
  ctx.moveTo(X(t.xs[i0] + t.nx[i0] * hw), Y(t.ys[i0] + t.ny[i0] * hw));
  ctx.lineTo(X(t.xs[i0] - t.nx[i0] * hw), Y(t.ys[i0] - t.ny[i0] * hw));
  ctx.stroke();
}

const PAINTS = [0xe8452c, 0x2d6cdf, 0xf2b134, 0x3f9b4b, 0xf6a6c8, 0x9b59d0, 0x222831, 0xf4f1ea];

const STORE_KEY = "mini-racer.settings";

export function loadSettings(): RaceSettings {
  const fallback: RaceSettings = {
    mode: "race",
    trackId: TRACKS[0].id,
    carId: CARS[0].id,
    color: CARS[0].defaultColor,
    opponents: 5,
    difficulty: "normal",
    laps: TRACKS[0].defaultLaps,
  };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return fallback;
    const s = { ...fallback, ...JSON.parse(raw) } as RaceSettings;
    if (!CARS.some((c) => c.id === s.carId) || !owns(s.carId)) s.carId = fallback.carId;
    if (!TRACKS.some((t) => t.id === s.trackId) || !trackUnlocked(s.trackId)) s.trackId = fallback.trackId;
    if (s.mode !== "race" && s.mode !== "timeTrial") s.mode = "race";
    return s;
  } catch {
    return fallback;
  }
}

export function saveSettings(s: RaceSettings): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. */
  }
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

export function showMenu(
  root: HTMLElement,
  onStart: (s: RaceSettings) => void,
  onGarage: (carId: string) => void,
): () => void {
  const s = loadSettings();
  const screen = el("div", "screen menu");
  const panel = el("div", "panel");
  const top = el("div", "menu-top");
  const status = el("div", "menu-status");
  status.append(xpMeter(getProfile().xp), el("div", "", coinChip(getProfile().coins, "big")));
  top.append(el("h1", "logo", "Mini<span>-</span>Racer"), status);
  panel.append(top, el("p", "tagline", "Driften, rempeln, gewinnen. Die Karte bleibt fest, nur dein Auto dreht sich."));

  const openGarage = (carId: string) => {
    saveSettings(s);
    close();
    onGarage(carId);
  };

  // Car picker: own cars to choose, the others lead to the garage.
  const carHead = el("div", "field-row");
  const garageBtn = el("button", "btn small", "Garage &amp; Tuning");
  garageBtn.type = "button";
  garageBtn.onclick = () => openGarage(s.carId);
  carHead.append(el("div", "field-label", "Auto"), garageBtn);
  panel.append(carHead);
  const cars = el("div", "cars");
  const renderCars = () => {
    cars.innerHTML = "";
    for (const c of CARS) {
      const mine = owns(c.id);
      const card = el("button", `car${c.id === s.carId ? " active" : ""}${mine ? "" : " locked"}`);
      card.type = "button";
      const color = c.id === s.carId ? s.color : c.defaultColor;
      card.innerHTML =
        `<div class="car-head"><span class="swatch" style="background:${hex(color)}"></span><b>${c.name}</b>` +
        (mine ? "" : `<span class="lock">${coinChip(c.price, "small")}</span>`) +
        `</div><div class="car-desc">${c.description}</div>` +
        statBars(c.id, mine ? tuningOf(c.id) : null);
      card.onclick = () => {
        if (!mine) {
          openGarage(c.id);
          return;
        }
        if (s.carId !== c.id) {
          s.carId = c.id;
          s.color = c.defaultColor;
        }
        renderCars();
        renderPaint();
      };
      cars.append(card);
    }
  };
  panel.append(cars);

  const paint = el("div", "field");
  const renderPaint = () => {
    paint.innerHTML = "";
    paint.append(el("div", "field-label", "Lack"));
    const row = el("div", "paints");
    for (const p of PAINTS) {
      const b = el("button", `paint${p === s.color ? " active" : ""}`);
      b.type = "button";
      b.style.background = hex(p);
      b.setAttribute("aria-label", `Farbe ${hex(p)}`);
      b.onclick = () => {
        s.color = p;
        renderPaint();
        renderCars();
      };
      row.append(b);
    }
    paint.append(row);
  };

  // Track picker: cards with a little map of each track.
  panel.append(el("div", "field-label spaced", "Strecke"));
  const tracks = el("div", "tracks");
  const renderTracks = () => {
    tracks.innerHTML = "";
    for (const def of TRACKS) {
      const open = trackUnlocked(def.id);
      const card = el("button", `track${def.id === s.trackId ? " active" : ""}${open ? "" : " locked"}`);
      card.type = "button";
      if (!open) card.setAttribute("aria-disabled", "true");
      const t = getTrack(def.id);
      const size = t.length < 520 ? "kurz" : t.length < 700 ? "mittel" : "lang";
      const cv = el("canvas", "track-map");
      cv.width = 160;
      cv.height = 110;
      drawTrackPreview(cv, t);
      const rec = getTrackRecord(def.id);
      const recText = !open
        ? `<div class="track-lock">🔒 Frei ab ${formatCoins(trackUnlockXp(def.id))} EP</div>`
        : rec
          ? `<div class="track-record">Rekord ${formatTime(rec.time)} · ${CARS.find((c) => c.id === rec.car)?.name ?? rec.car}</div>`
          : "";
      const info = el(
        "div",
        "track-info",
        `<b>${def.name}</b><span class="badge">${size}</span><div class="track-desc">${def.description}</div>${recText}`,
      );
      card.append(cv, info);
      card.onclick = () => {
        if (!open) {
          card.classList.remove("nope");
          void card.offsetWidth;
          card.classList.add("nope");
          return;
        }
        s.trackId = def.id;
        renderTracks();
      };
      tracks.append(card);
    }
  };
  renderTracks();
  panel.append(tracks);

  const start = el("button", "btn primary big", "Rennen starten");
  start.type = "button";
  const raceOnly = [
    segmented<number>(
      "Gegner",
      [1, 2, 3, 4, 5].map((n) => [n, String(n)] as [number, string]),
      s.opponents,
      (v) => (s.opponents = v),
    ),
    segmented<Difficulty>(
      "Schwierigkeit",
      (Object.keys(DIFFICULTY) as Difficulty[]).map((d) => [d, DIFFICULTY[d].label] as [Difficulty, string]),
      s.difficulty,
      (v) => (s.difficulty = v),
    ),
    segmented<number>("Runden", [[2, "2"], [3, "3"], [4, "4"], [5, "5"]], s.laps, (v) => (s.laps = v)),
  ];
  const ttHint = el(
    "div",
    "field tt-hint",
    "Allein auf der Strecke, so viele Runden du willst. Deine beste Runde fährt als Geist mit. Beenden mit <b>Esc</b>.",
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
    paint,
    ...raceOnly,
    ttHint,
  );
  panel.append(opts);
  applyMode();
  const go = () => {
    saveSettings(s);
    close();
    onStart({ ...s });
  };
  start.onclick = go;
  panel.append(
    start,
    el(
      "div",
      "controls",
      "<b>↑</b> Gas · <b>← →</b> Drehen · <b>↓</b> Handbremse/Rückwärts · <b>R</b> zurück auf die Strecke · <b>Esc</b> Pause · Mausrad: Zoom",
    ),
  );

  renderCars();
  renderPaint();
  screen.append(panel);
  root.append(screen);
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Enter") go();
  };
  window.addEventListener("keydown", onKey);
  function close() {
    window.removeEventListener("keydown", onKey);
    screen.remove();
  }
  start.focus();
  return close;
}

/** Coins earned, line by line, and the new balance. */
function rewardBlock(reward: Reward | null): HTMLElement | null {
  if (!reward || reward.total <= 0) return null;
  const box = el("div", "reward");
  box.innerHTML =
    reward.lines.map((l) => `<div><span>${l.label}</span>${coinChip(l.coins, "small")}</div>`).join("") +
    `<div class="reward-total"><span>Verdient</span>${coinChip(reward.total)}</div>` +
    `<div class="reward-balance">Kontostand: ${formatCoins(getProfile().coins)} Münzen</div>`;
  return box;
}

export function showResults(
  root: HTMLElement,
  world: World,
  playerId: number,
  reward: Reward | null,
  xp: XpGain | null,
  onAgain: () => void,
  onMenu: () => void,
): void {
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
    col.innerHTML = `<span class="swatch" style="background:${hex(r.color)}"></span><b>${r.name}</b><div class="block">${r.place}</div>`;
    podium.append(col);
  }
  panel.append(podium);

  const table = el("table", "standings");
  table.innerHTML = "<tr><th>#</th><th>Fahrer</th><th>Auto</th><th>Zeit</th><th>Beste Runde</th></tr>";
  const leader = Math.min(...world.racers.filter((r) => r.finished).map((r) => r.finishTime));
  for (const r of [...world.racers].sort((a, b) => a.place - b.place)) {
    const tr = el("tr", r.id === playerId ? "me" : "");
    const time = r.finished
      ? r.finishTime === leader
        ? formatTime(r.finishTime)
        : `+${(r.finishTime - leader).toFixed(2)}s`
      : "noch unterwegs";
    tr.innerHTML = `<td>${r.place}</td><td><span class="swatch" style="background:${hex(r.color)}"></span>${r.name}</td><td>${r.car.name}</td><td>${time}</td><td>${formatTime(r.bestLap)}</td>`;
    table.append(tr);
  }
  panel.append(table);
  const rb = rewardBlock(reward);
  if (rb) panel.append(rb);
  const xb = xpBlock(xp, (trackId) => {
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
  again.focus();
}

/** End of a time-trial session: every lap, best lap, record. */
export function showTimeTrialResults(
  root: HTMLElement,
  world: World,
  playerId: number,
  record: number | null,
  newRecord: boolean,
  reward: Reward | null,
  xp: XpGain | null,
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
  const rb = rewardBlock(reward);
  if (rb) panel.append(rb);
  const xb = xpBlock(xp, (trackId) => {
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
  again.focus();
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
