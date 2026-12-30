import { driverLevel, driverTitle, nextUnlock, trackAccess, TRACKS, type TrackDef } from "@mini-racer/sim";
import { getProfile } from "../profile";
import { el } from "./format";
import { trophyLine } from "./cup";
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
  // Opened early by an unlock link: only the title is still to come.
  if (next && getProfile().tracks.includes(next.track.id)) return `noch ${formatCoins(next.missing)} EP bis <b>${driverTitle(next.at)}</b>`;
  if (next) return `noch ${formatCoins(next.missing)} EP bis <b>${next.track.name}</b>`;
  // What is left costs coins.
  const premium = TRACKS.filter((t) => trackAccess(t.id, xp, getProfile().tracks) === "buyable").map((t) => t.name);
  return `${formatCoins(xp)} EP · ${premium.length ? `jetzt kaufbar: <b>${premium.join(", ")}</b>` : "alle Strecken frei"}`;
}

/** Driver title with a slim bar towards the next one (menu header). */
export function xpMeter(xp: number): HTMLElement {
  const box = el("div", "xp-meter");
  box.title = `${formatCoins(xp)} Erfahrungspunkte`;
  box.innerHTML =
    `<span class="xp-title">🏁 ${driverTitle(xp)} ${trophyLine(getProfile().trophies)}</span>` +
    `<i class="xp-bar" aria-hidden="true"><em style="width:${progressOf(xp) * 100}%"></em></i>`;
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
    `<div class="xp-row"><span class="xp-level">${driverTitle(after)}</span>` +
    `<i class="xp-bar"><em style="width:${from * 100}%"></em></i></div>` +
    `<div class="xp-next">${nextText(after)}</div>`;
  const bar = box.querySelector<HTMLElement>(".xp-bar em")!;
  // Fill once the box is on screen, so the transition runs from the old value.
  setTimeout(() => (bar.style.width = `${progressOf(after) * 100}%`), 150);
  if (driverLevel(after) > driverLevel(gain.before))
    box.append(el("div", "xp-unlock title", `<span>🏁 Neuer Titel: <b>${driverTitle(after)}</b></span>`));
  for (const t of gain.unlocked) {
    if (getProfile().tracks.includes(t.id)) continue;
    const banner = el("div", "xp-unlock", `<span>🔓 Neue Strecke frei: <b>${t.name}</b></span>`);
    const btn = el("button", "btn small", "Hinfahren");
    btn.type = "button";
    btn.onclick = () => onPickTrack(t.id);
    banner.append(btn);
    box.append(banner);
  }
  return box;
}
