import { driverLevel, nextUnlock, type TrackDef } from "@mini-racer/sim";
import { el } from "./format";
import { formatCoins } from "./garage";

/** What a race added: EP gained on top of `before`, and the tracks it unlocked. */
export interface XpGain {
  before: number;
  gained: number;
  unlocked: TrackDef[];
}

/** Share of the way from the last unlock to the next one (1 when all are open). */
function progressOf(xp: number): number {
  const next = nextUnlock(xp);
  if (!next) return 1;
  return (xp - next.from) / (next.at - next.from);
}

function nextText(xp: number): string {
  const next = nextUnlock(xp);
  return next
    ? `noch ${formatCoins(next.missing)} EP bis <b>${next.track.name}</b>`
    : `${formatCoins(xp)} EP · alle Strecken frei`;
}

/** Driver level with a bar towards the next track (menu header). */
export function xpMeter(xp: number): HTMLElement {
  const box = el("div", "xp-meter");
  box.title = `${formatCoins(xp)} Erfahrungspunkte`;
  box.innerHTML =
    `<span class="xp-level">Stufe ${driverLevel(xp)}</span>` +
    `<span class="xp-side"><i class="xp-bar"><em style="width:${progressOf(xp) * 100}%"></em></i>` +
    `<small>${nextText(xp)}</small></span>`;
  return box;
}

/**
 * EP line for the results screens. The bar fills from the old to the new
 * value; a newly unlocked track gets a banner with a button to pick it.
 */
export function xpBlock(gain: XpGain | null, onPickTrack: (trackId: string) => void): HTMLElement | null {
  if (!gain || gain.gained <= 0) return null;
  const after = gain.before + gain.gained;
  const box = el("div", "xp-gain");
  const from = gain.unlocked.length ? 0 : progressOf(gain.before);
  box.innerHTML =
    `<div class="xp-row"><span>Erfahrung</span><b>+${formatCoins(gain.gained)} EP</b></div>` +
    `<div class="xp-row"><span class="xp-level">Stufe ${driverLevel(after)}</span>` +
    `<i class="xp-bar"><em style="width:${from * 100}%"></em></i></div>` +
    `<div class="xp-next">${nextText(after)}</div>`;
  const bar = box.querySelector<HTMLElement>(".xp-bar em")!;
  // Fill once the box is on screen, so the transition runs from the old value.
  setTimeout(() => (bar.style.width = `${progressOf(after) * 100}%`), 150);
  for (const t of gain.unlocked) {
    const banner = el("div", "xp-unlock", `<span>🔓 Neue Strecke frei: <b>${t.name}</b></span>`);
    const btn = el("button", "btn small", "Hinfahren");
    btn.type = "button";
    btn.onclick = () => onPickTrack(t.id);
    banner.append(btn);
    box.append(banner);
  }
  return box;
}
