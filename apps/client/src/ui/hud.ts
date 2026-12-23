import type { Track, World } from "@mini-racer/sim";
import { VIEW_LABELS, type ViewMode } from "../prefs";
import { el, formatTime, hex } from "./format";

/** In-race overlay: position, laps, times, speed, countdown, minimap. */
export interface HudExtra {
  timeTrial: boolean;
  /** Personal best on this track with this car. Left out where records do not count. */
  record?: number | null;
}

export interface HudActions {
  toggleView: () => void;
  reset: () => void;
  pause: () => void;
}

/** Which half of the screen the overlay covers in a duel. */
export type HudSide = "left" | "right";

const HELP: Record<HudSide | "full", string> = {
  full: "<b>↑</b> Gas · <b>← →</b> Drehen · <b>↓</b> Handbremse · <b>R</b> zurück auf die Strecke · <b>C</b> Ansicht · <b>Esc</b> Pause",
  left: "<b>W</b> Gas · <b>A D</b> Drehen · <b>S</b> Handbremse · <b>R</b> zurück auf die Strecke",
  right: "<b>↑</b> Gas · <b>← →</b> Drehen · <b>↓</b> Handbremse · <b>Enter</b> zurück auf die Strecke",
};

export class Hud {
  readonly root = el("div", "hud hidden");
  private place = el("div", "hud-place");
  private lap = el("div", "hud-lap");
  private times = el("div", "hud-times");
  private speed = el("div", "hud-speed");
  private center = el("div", "hud-center");
  private warn = el(
    "div",
    "hud-warn",
    `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M34 14a14 14 0 1 0 4 10" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M27 6l9 8-11 3z" fill="currentColor"/></svg><span>Falsche Richtung!</span>`,
  );
  private pit = el("div", "hud-pit");
  private help = el("div", "hud-help", HELP.full);
  private mapCanvas = el("canvas", "hud-map");
  private viewBtn = el(
    "button",
    "hud-view",
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM17.5 11l4.5-3v8l-4.5-3z" fill="currentColor"/></svg><span></span>`,
  );
  private view: ViewMode = "top";
  private messageUntil = 0;
  private mapTrack: Track | null = null;
  private mapPath: Path2D | null = null;
  private mapShortcuts: Path2D | null = null;
  private mapScale = 1;
  private mapOffX = 0;
  private mapOffY = 0;

  constructor(parent: HTMLElement, touchPads: HTMLElement, actions: HudActions) {
    const tl = el("div", "hud-tl");
    tl.append(this.place, this.lap, this.times);
    const button = (b: HTMLButtonElement, action: () => void) => {
      b.type = "button";
      b.onclick = () => {
        action();
        // Give the keyboard back to driving.
        b.blur();
      };
      // While one thumb holds a pedal, browsers send no click for a second finger. So a touch acts at once ...
      b.addEventListener("pointerdown", (e) => e.pointerType === "touch" && action());
      // ... and must not click as well.
      b.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
      return b;
    };
    // Keyboard drivers have R and Esc for these two; the stylesheet shows them on touch screens only.
    const touchButton = (label: string, path: string, action: () => void) => {
      const b = button(el("button", "hud-tool", `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`), action);
      b.setAttribute("aria-label", label);
      return b;
    };
    const tools = el("div", "hud-tools");
    tools.append(
      touchButton("Pause", '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>', actions.pause),
      touchButton(
        "Zurück auf die Strecke",
        '<path d="M6.5 8.5A7 7 0 1 1 5 13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M3.5 3.5v7h7z" fill="currentColor"/>',
        actions.reset,
      ),
      button(this.viewBtn, actions.toggleView),
    );
    this.root.append(touchPads, tl, this.mapCanvas, tools, this.speed, this.center, this.warn, this.pit, this.help);
    this.pit.setAttribute("role", "status");
    this.warn.setAttribute("role", "alert");
    parent.append(this.root);
    this.mapCanvas.width = 360;
    this.mapCanvas.height = 360;
  }

  show(on: boolean): void {
    this.root.classList.toggle("hidden", !on);
  }

  /** `null`: the whole screen. */
  setSide(side: HudSide | null): void {
    this.root.classList.toggle("half", side !== null);
    this.root.classList.toggle("left", side === "left");
    this.root.classList.toggle("right", side === "right");
    this.help.innerHTML = HELP[side ?? "full"];
    // Nothing left over from the race before.
    this.center.innerHTML = "";
    delete this.center.dataset.count;
  }

  setView(view: ViewMode): void {
    this.view = view;
    this.viewBtn.querySelector("span")!.textContent = VIEW_LABELS[view];
    this.viewBtn.title = "Ansicht wechseln (C)";
    this.viewBtn.setAttribute("aria-label", `Ansicht wechseln, jetzt: ${VIEW_LABELS[view]}`);
  }

  message(html: string, ms = 1600): void {
    this.center.innerHTML = html;
    this.center.classList.remove("pop");
    void this.center.offsetWidth;
    this.center.classList.add("pop");
    this.messageUntil = performance.now() + ms;
  }

  private buildMap(t: Track): void {
    const b = t.bounds;
    const size = this.mapCanvas.width;
    const pad = 22;
    this.mapScale = (size - pad * 2) / Math.max(b.maxX - b.minX, b.maxY - b.minY);
    this.mapOffX = pad + ((size - pad * 2) - (b.maxX - b.minX) * this.mapScale) / 2 - b.minX * this.mapScale;
    this.mapOffY = pad + ((size - pad * 2) - (b.maxY - b.minY) * this.mapScale) / 2 + b.maxY * this.mapScale;
    const p = new Path2D();
    for (let i = 0; i <= t.count; i++) {
      const k = i % t.count;
      const [x, y] = this.toMap(t.xs[k], t.ys[k]);
      if (i === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    this.mapPath = p;
    const sc = new Path2D();
    for (const s of t.shortcuts) {
      for (let i = 0; i < s.count; i++) {
        const [x, y] = this.toMap(s.xs[i], s.ys[i]);
        if (i === 0) sc.moveTo(x, y);
        else sc.lineTo(x, y);
      }
    }
    this.mapShortcuts = sc;
    this.mapTrack = t;
  }

  private toMap(x: number, y: number): [number, number] {
    return [this.mapOffX + x * this.mapScale, this.mapOffY - y * this.mapScale];
  }

  private drawMap(world: World, playerId: number): void {
    const t = world.track;
    if (this.mapTrack !== t) this.buildMap(t);
    const ctx = this.mapCanvas.getContext("2d")!;
    const size = this.mapCanvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(20,24,30,0.55)";
    ctx.lineWidth = 26;
    ctx.stroke(this.mapPath!);
    ctx.strokeStyle = "#f4f1ea";
    ctx.lineWidth = 12;
    ctx.stroke(this.mapPath!);
    if (t.shortcuts.length) {
      ctx.strokeStyle = "rgba(244,241,234,0.85)";
      ctx.lineWidth = 5;
      ctx.setLineDash([9, 7]);
      ctx.stroke(this.mapShortcuts!);
      ctx.setLineDash([]);
    }
    // Start line, just across the drawn road (the gate itself may reach across a pit lane, too).
    const i0 = t.gates[0].sample;
    const [sx, sy] = this.toMap(t.xs[i0], t.ys[i0]);
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx + t.nx[i0] * 9, sy - t.ny[i0] * 9);
    ctx.lineTo(sx - t.nx[i0] * 9, sy + t.ny[i0] * 9);
    ctx.stroke();
    // Cars, player last so it's on top.
    const order = [...world.racers].sort((a, b) => (a.id === playerId ? 1 : 0) - (b.id === playerId ? 1 : 0));
    for (const r of order) {
      const [x, y] = this.toMap(r.state.x, r.state.y);
      const me = r.id === playerId;
      ctx.beginPath();
      if (me && this.view === "chase") {
        // The map stays north-up while the world turns: an arrow shows which way you are facing.
        const c = Math.cos(r.state.heading);
        const s = -Math.sin(r.state.heading);
        for (const [f, l] of [[20, 0], [-14, 14], [-7, 0], [-14, -14]]) ctx.lineTo(x + c * f - s * l, y + s * f + c * l);
        ctx.closePath();
      } else ctx.arc(x, y, me ? 13 : 9, 0, Math.PI * 2);
      ctx.fillStyle = hex(r.color);
      ctx.fill();
      ctx.lineWidth = me ? 5 : 3;
      ctx.strokeStyle = me ? "#fff" : "rgba(0,0,0,0.6)";
      ctx.stroke();
    }
  }

  update(world: World, playerId: number, extra: HudExtra): void {
    const me = world.racers[playerId];
    const n = world.racers.length;
    const lapNow = Math.max(1, Math.min(me.lap, world.totalLaps));
    const lapTime = world.phase === "countdown" ? 0 : me.finished ? me.lapTimes[me.lapTimes.length - 1] : world.time - me.lapStart;
    const record = extra.record === undefined ? "" : `<div><span>Rekord</span>${formatTime(extra.record ?? Infinity)}</div>`;
    if (extra.timeTrial) {
      this.place.innerHTML = `${lapNow}<span>. Runde</span>`;
      this.lap.textContent = "Zeitfahren";
      this.times.innerHTML =
        `<div><span>Runde</span>${formatTime(me.lap === 0 ? 0 : lapTime)}</div>` +
        `<div><span>Letzte</span>${formatTime(me.lapTimes[me.lapTimes.length - 1] ?? Infinity)}</div>` +
        `<div><span>Beste</span>${formatTime(me.bestLap)}</div>` +
        record;
    } else {
      this.place.innerHTML = `${me.place}<span>/${n}</span>`;
      this.lap.textContent = me.finished ? "Ziel!" : `Runde ${lapNow}/${world.totalLaps}`;
      this.times.innerHTML =
        `<div><span>Runde</span>${formatTime(me.lap === 0 ? world.time : lapTime)}</div>` +
        `<div><span>Beste</span>${formatTime(me.bestLap)}</div>` +
        `<div><span>Gesamt</span>${formatTime(me.finished ? me.finishTime : Math.max(0, world.time))}</div>` +
        record;
    }
    const kmh = Math.round(Math.hypot(me.state.vx, me.state.vy) * 3.6);
    this.speed.innerHTML = `${kmh}<span>km/h</span>`;

    const limit = me.shortcut >= 0 && !me.finished ? world.track.shortcuts[me.shortcut].def.pit?.speedLimit : undefined;
    this.pit.classList.toggle("on", limit !== undefined);
    if (limit !== undefined && !this.pit.childElementCount) this.pit.innerHTML = `<b>${Math.round(limit * 3.6)}</b><span>Boxengasse</span>`;

    if (world.phase === "countdown") {
      const n = Math.ceil(-world.time);
      const text = String(Math.max(1, n));
      if (this.center.dataset.count !== text) {
        this.center.dataset.count = text;
        this.message(`<div class="count">${text}</div>`, 1100);
      }
    } else {
      delete this.center.dataset.count;
    }
    if (performance.now() > this.messageUntil) this.center.innerHTML = "";
    this.warn.classList.toggle("on", me.wrongWay && !me.finished && world.phase === "racing");
    this.drawMap(world, playerId);
  }
}
