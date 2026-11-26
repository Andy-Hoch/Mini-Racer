import {
  CARS,
  carById,
  MAX_TUNING_LEVEL,
  TUNING_PARTS,
  type CarStats,
  type CarTuning,
  type TuningPart,
} from "@mini-racer/sim";
import { buyCar, buyUpgrade, getProfile, nextUpgradeCost, onProfileChange, owns, setTireMode, tuningOf } from "../profile";
import { el, hex } from "./format";

const STAT_LABELS: [keyof CarStats, string][] = [
  ["speed", "Tempo"],
  ["accel", "Beschleunigung"],
  ["steering", "Lenkung"],
  ["grip", "Grip"],
  ["weight", "Gewicht"],
];

/** Same step as carParams in the sim: one tuning level = 0.6 stat points. */
const TUNE_STEP = 0.6;
const BAR_MAX = 13;

export function formatCoins(n: number): string {
  return n.toLocaleString("de-DE");
}

export function coinChip(amount: number, extra = ""): string {
  return `<span class="coins ${extra}"><i class="coin"></i>${formatCoins(amount)}</span>`;
}

/** How much a part adds to a stat (tyres in drift mode take grip away). */
function tuningBonus(stat: keyof CarStats, t: CarTuning): number {
  switch (stat) {
    case "speed":
      return t.engine * TUNE_STEP;
    case "accel":
      return t.gearbox * TUNE_STEP;
    case "steering":
      return t.steering * TUNE_STEP;
    case "grip":
      return t.tires * TUNE_STEP * (t.tireMode === "drift" ? -0.5 : 1);
    case "weight":
      return t.armor * TUNE_STEP;
  }
}

/** Stat bars: base value plus the tuned part in a second colour. */
export function statBars(carId: string, tuning: CarTuning | null): string {
  const car = carById(carId);
  return STAT_LABELS.map(([k, label]) => {
    const base = car.stats[k];
    const bonus = tuning ? tuningBonus(k, tuning) : 0;
    const shown = Math.max(0.5, base + Math.min(0, bonus));
    const basePct = (shown / BAR_MAX) * 100;
    const plusPct = (Math.max(0, bonus) / BAR_MAX) * 100;
    const minus = bonus < 0 ? ` <small class="minus">−${Math.abs(bonus).toFixed(1)}</small>` : "";
    return `<div class="stat"><span>${label}${minus}</span><i><em style="width:${basePct}%"></em><b style="width:${plusPct}%"></b></i></div>`;
  }).join("");
}

function tuningLevel(t: CarTuning): number {
  return t.engine + t.gearbox + t.tires + t.steering + t.armor;
}

/**
 * Garage: buy cars, upgrade parts, pick tyres. Calls onDone with the car the
 * player wants to race with (or null to just go back).
 */
export function showGarage(root: HTMLElement, startCarId: string, onDone: (carId: string | null) => void): void {
  let selected = startCarId;
  const screen = el("div", "screen garage");
  const panel = el("div", "panel wide");
  const head = el("div", "garage-head");
  const list = el("div", "garage-list");
  const detail = el("div", "garage-detail");
  const body = el("div", "garage-body");
  body.append(list, detail);
  panel.append(head, body);
  screen.append(panel);
  root.append(screen);

  const close = (carId: string | null) => {
    unsubscribe();
    window.removeEventListener("keydown", onKey);
    screen.remove();
    onDone(carId);
  };

  const renderHead = () => {
    head.innerHTML = `<h2>Garage</h2>${coinChip(getProfile().coins, "big")}`;
  };

  const renderList = () => {
    list.innerHTML = "";
    for (const c of CARS) {
      const mine = owns(c.id);
      const t = tuningOf(c.id);
      const card = el("button", `garage-car${c.id === selected ? " active" : ""}${mine ? "" : " locked"}`);
      card.type = "button";
      const tag = mine
        ? tuningLevel(t) > 0
          ? `<span class="badge">Tuning ${tuningLevel(t)}/${MAX_TUNING_LEVEL * TUNING_PARTS.length}</span>`
          : `<span class="badge soft">Deins</span>`
        : coinChip(c.price, "small");
      card.innerHTML = `<span class="swatch" style="background:${hex(c.defaultColor)}"></span><b>${c.name}</b>${tag}`;
      card.onclick = () => {
        selected = c.id;
        render();
      };
      list.append(card);
    }
  };

  const renderDetail = () => {
    const car = carById(selected);
    const mine = owns(car.id);
    const t = tuningOf(car.id);
    const coins = getProfile().coins;
    detail.innerHTML = "";
    detail.append(
      el("div", "garage-title", `<span class="swatch" style="background:${hex(car.defaultColor)}"></span>${car.name}`),
      el("div", "car-desc", car.description),
      el("div", "stats", statBars(car.id, mine ? t : null)),
    );

    if (!mine) {
      const box = el("div", "buy-box");
      const missing = car.price - coins;
      const btn = el("button", "btn primary", `Kaufen für ${coinChip(car.price, "inline")}`);
      btn.type = "button";
      btn.disabled = missing > 0;
      btn.onclick = () => {
        if (buyCar(car.id)) render();
      };
      box.append(btn);
      if (missing > 0) box.append(el("div", "hint", `Dir fehlen noch ${formatCoins(missing)} Münzen. Münzen gibt es für jedes Rennen.`));
      detail.append(box);
      return;
    }

    const parts = el("div", "parts");
    for (const p of TUNING_PARTS) {
      const level = t[p.id as TuningPart];
      const cost = nextUpgradeCost(car.id, p.id);
      const row = el("div", "part");
      const pips = Array.from({ length: MAX_TUNING_LEVEL }, (_, i) => `<i class="${i < level ? "on" : ""}"></i>`).join("");
      row.innerHTML = `<div class="part-info"><b>${p.name}</b><small>${p.description}</small></div><div class="pips" aria-label="Stufe ${level} von ${MAX_TUNING_LEVEL}">${pips}</div>`;
      const btn = el("button", "btn small", cost === null ? "Max" : `+1 ${coinChip(cost, "inline")}`);
      btn.type = "button";
      btn.disabled = cost === null || cost > coins;
      btn.onclick = () => {
        if (buyUpgrade(car.id, p.id)) render();
      };
      row.append(btn);
      parts.append(row);
    }
    detail.append(el("div", "field-label spaced", "Tuning"), parts);

    // Tyre mode: free to switch.
    const tyres = el("div", "field");
    tyres.append(el("div", "field-label", "Reifen-Modus"));
    const seg = el("div", "seg");
    for (const [mode, label] of [
      ["grip", "Grip"],
      ["drift", "Drift"],
    ] as const) {
      const b = el("button", t.tireMode === mode ? "active" : "", label);
      b.type = "button";
      b.onclick = () => {
        setTireMode(car.id, mode);
        render();
      };
      seg.append(b);
    }
    tyres.append(seg, el("div", "hint", "Drift-Reifen tauschen Grip gegen längere, schönere Drifts."));
    detail.append(tyres);
  };

  const footer = el("div", "btn-row");
  const back = el("button", "btn", "Zurück");
  const race = el("button", "btn primary", "Mit diesem Auto fahren");
  back.type = race.type = "button";
  back.onclick = () => close(null);
  race.onclick = () => close(selected);
  footer.append(back, race);
  panel.append(footer);

  const render = () => {
    renderHead();
    renderList();
    renderDetail();
    race.disabled = !owns(selected);
  };
  const unsubscribe = onProfileChange(render);
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape") close(null);
  };
  window.addEventListener("keydown", onKey);
  render();
  race.focus();
}
