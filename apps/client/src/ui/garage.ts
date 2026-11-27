import { carById, tuningDelta, type CarStats, type CarTuning } from "@mini-racer/sim";

/** Shared bits for the menu and the workshop: coin chips and stat bars. */

const STAT_LABELS: [keyof CarStats, string][] = [
  ["speed", "Tempo"],
  ["accel", "Beschleunigung"],
  ["steering", "Lenkung"],
  ["grip", "Grip"],
  ["weight", "Gewicht"],
];

const BAR_MAX = 13;

export function formatCoins(n: number): string {
  return n.toLocaleString("de-DE");
}

export function coinChip(amount: number, extra = ""): string {
  return `<span class="coins ${extra}"><i class="coin"></i>${formatCoins(amount)}</span>`;
}

/** Stat bars: base value plus the tuned part in a second colour. */
export function statBars(carId: string, tuning: CarTuning | null): string {
  const car = carById(carId);
  const delta = tuning ? tuningDelta(tuning) : null;
  return STAT_LABELS.map(([k, label]) => {
    const base = car.stats[k];
    const bonus = delta ? delta[k] : 0;
    const shown = Math.max(0.5, base + Math.min(0, bonus));
    const basePct = (shown / BAR_MAX) * 100;
    const plusPct = (Math.max(0, bonus) / BAR_MAX) * 100;
    const minus = bonus < 0 ? ` <small class="minus">−${Math.abs(bonus).toFixed(1)}</small>` : "";
    return `<div class="stat"><span>${label}${minus}</span><i><em style="width:${basePct}%"></em><b style="width:${plusPct}%"></b></i></div>`;
  }).join("");
}
