import { fuelRange, needsFuel, projectOnPath, type Racer, type Track, type World } from "@mini-racer/sim";
import { VIEW_LABELS, type ViewMode } from "../prefs";
import { el, formatTime, kmLeft } from "./format";
import { TrackMap } from "./trackMap";

/** In-race overlay: position, laps, times, speed, countdown, minimap. */
export interface HudExtra {
  timeTrial: boolean;
  /** Personal best on this track with this car. Left out where records do not count. */
  record?: number | null;
  /** Which race of a grand prix this is. */
  cup?: string | null;
}

export interface HudActions {
  toggleView: () => void;
  reset: () => void;
  pause: () => void;
}

/** Which half of the screen the overlay covers in a duel. */
export type HudSide = "left" | "right";

const HELP: Record<HudSide | "full", string> = {
  full: "<b>↑</b> Gas · <b>← →</b> Drehen · <b>↓</b> Bremse · <b>↑ ↓</b> Drift · <b>R</b> zurück auf die Strecke · <b>C</b> Ansicht · <b>Esc</b> Pause",
  left: "<b>W</b> Gas · <b>A D</b> Drehen · <b>S</b> Bremse · <b>W S</b> Drift · <b>R</b> zurück auf die Strecke",
  right: "<b>↑</b> Gas · <b>← →</b> Drehen · <b>↓</b> Bremse · <b>↑ ↓</b> Drift · <b>Enter</b> zurück auf die Strecke",
};

/** Metres before the way into the pit lane at which the display points to it. */
const PIT_NOTICE = 260;

/** Which side of the road the pit lane is on, and how far it is to the way in. */
function pitAhead(t: Track, r: Racer): { side: "links" | "rechts"; metres: number } | null {
  const pit = t.shortcuts.find((s) => s.def.pit);
  if (!pit) return null;
  const k = pit.count >> 1;
  return { side: projectOnPath(t, pit.xs[k], pit.ys[k]).lat > 0 ? "links" : "rechts", metres: ((pit.from - r.nearest + t.count) % t.count) * t.spacing };
}

export class Hud {
  readonly root = el("div", "hud hidden");
  private place = el("div", "hud-place");
  private lap = el("div", "hud-lap");
  private times = el("div", "hud-times");
  private fuel = el("div", "hud-fuel", `<div><span>Tank</span><b></b></div><i><i></i></i>`);
  private speed = el("div", "hud-speed");
  private center = el("div", "hud-center");
  private warn = el(
    "div",
    "hud-warn",
    `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M34 14a14 14 0 1 0 4 10" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M27 6l9 8-11 3z" fill="currentColor"/></svg><span>Falsche Richtung!</span>`,
  );
  private pit = el("div", "hud-pit");
  private help = el("div", "hud-help", HELP.full);
  private map = new TrackMap("hud-map");
  private viewBtn = el(
    "button",
    "hud-view",
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM17.5 11l4.5-3v8l-4.5-3z" fill="currentColor"/></svg><span></span>`,
  );
  private view: ViewMode = "top";
  private messageUntil = 0;

  constructor(parent: HTMLElement, touchPads: HTMLElement, actions: HudActions) {
    const tl = el("div", "hud-tl");
    tl.append(this.place, this.lap, this.times, this.fuel);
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
    this.root.append(touchPads, tl, this.map.canvas, tools, this.speed, this.center, this.warn, this.pit, this.help);
    this.pit.setAttribute("role", "status");
    this.warn.setAttribute("role", "alert");
    parent.append(this.root);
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
      this.lap.textContent = me.finished ? "Ziel!" : world.totalLaps === 1 ? kmLeft(world, me) : `Runde ${lapNow}/${world.totalLaps}`;
      this.times.innerHTML =
        `<div><span>Runde</span>${formatTime(me.lap === 0 ? world.time : lapTime)}</div>` +
        `<div><span>Beste</span>${formatTime(me.bestLap)}</div>` +
        (extra.cup ? `<div><span>Grand Prix</span>${extra.cup}</div>` : "") +
        `<div><span>Gesamt</span>${formatTime(me.finished ? me.finishTime : Math.max(0, world.time))}</div>` +
        record;
    }
    const kmh = Math.round(Math.hypot(me.state.vx, me.state.vy) * 3.6);
    this.speed.innerHTML = `${kmh}<span>km/h</span>`;

    this.updateFuel(world, me);

    if (world.phase === "countdown") {
      const n = Math.ceil(-world.time);
      const text = String(Math.max(1, n));
      if (this.center.dataset.count !== text) {
        this.center.dataset.count = text;
        this.message(`<div class="count">${text}</div>${world.fuelStop ? "<small>⛽ Heute mit Tankstopp in der Boxengasse</small>" : ""}`, 1100);
      }
    } else {
      delete this.center.dataset.count;
    }
    if (performance.now() > this.messageUntil) this.center.innerHTML = "";
    this.warn.classList.toggle("on", me.wrongWay && !me.finished && world.phase === "racing");
    // Cars turn into arrows where the world turns around them.
    this.map.draw(world, [playerId], this.view === "chase");
  }
  /** The tank, the way to the pit lane, and the speed limit in it. */
  private updateFuel(world: World, me: Racer): void {
    const needed = needsFuel(world, me);
    const laps = fuelRange(world, me) / world.track.length;
    this.fuel.classList.toggle("on", world.fuelStop);
    if (world.fuelStop) {
      this.fuel.classList.toggle("needed", needed);
      this.fuel.classList.toggle("low", needed && laps < 0.5);
      const left = laps > 0 ? `${(Math.floor(laps * 10) / 10).toFixed(1).replace(".", ",")} Runden` : "leer";
      this.text(this.fuel.querySelector("b")!, needed ? left : "reicht");
      (this.fuel.querySelector("i > i") as HTMLElement).style.transform = `scaleX(${me.fuel.toFixed(3)})`;
    }

    const limit = me.shortcut >= 0 && !me.finished ? world.track.shortcuts[me.shortcut].def.pit?.speedLimit : undefined;
    let html = "";
    if (limit !== undefined) {
      html = `<b>${Math.round(limit * 3.6)}</b><span>Boxengasse</span>`;
      // Said once, even if the server corrects the last drop.
      if (me.fuel < 0.9) this.filling = true;
      else if (this.filling && me.fuel === 1) {
        this.filling = false;
        this.message("Vollgetankt!", 1400);
      }
    } else if (needed && me.lap >= 1 && me.lap < world.totalLaps) {
      // In the last lap it is too late: the finish line comes before the end of the pit lane.
      const pit = pitAhead(world.track, me)!;
      if (pit.metres > 0 && pit.metres < PIT_NOTICE) html = `<span class="hud-pit-way">⛽ ${laps < 1 ? "Jetzt tanken" : "Zum Tanken"}: ${pit.side}${pit.side === "links" ? " ⬅" : " ➡"}</span>`;
    }
    if (limit === undefined) this.filling = false;
    this.pit.classList.toggle("on", html !== "");
    if (html) this.text(this.pit, html);
  }
  private filling = false;

  /** Writes only what changed: this runs with every picture. */
  private text(e: HTMLElement, html: string): void {
    if (this.shown.get(e) === html) return;
    this.shown.set(e, html);
    e.innerHTML = html;
  }
  private shown = new Map<HTMLElement, string>();
}
