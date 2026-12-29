import { driven, type Racer, type World } from "@mini-racer/sim";

export function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "–:––.––";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

/** How far it still is, for races of a single long lap. */
export function kmLeft(w: World, r: Racer): string {
  const left = Math.min(w.track.length, Math.max(0, w.totalLaps * w.track.length - driven(w, r)));
  return `Noch ${(left / 1000).toFixed(1).replace(".", ",")} km`;
}

export function hex(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  html = "",
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html) e.innerHTML = html;
  return e;
}

/** Text other people wrote, safe to put into HTML. */
export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
