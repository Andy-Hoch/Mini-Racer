import { needsFuel, type World } from "@mini-racer/sim";
import { el, esc, formatTime, hex, kmLeft } from "../ui/format";
import { FUEL_STOP } from "../ui/cup";
import { TrackMap } from "../ui/trackMap";
import { DUEL_GAP, type Director, type Shot } from "./director";
import type { TvShow } from "./show";

/** Seconds a caption stays, unless it is about a duel: that one shows the gap all the time. */
const CAPTION = 5;
/** Milliseconds between two looks at the standings. Faster would only flicker. */
const REFRESH = 250;

const seconds = (s: number) => `${s.toFixed(1)} s`;

/** What a caption says about a shot. Null: the picture speaks for itself. */
export function caption({ kind, cars, why, news, age }: Shot, w: World, director: Pick<Director, "gap">): { title: string; text: string } | null {
  const name = (id: number) => esc(w.racers[id].name);
  const [a, b] = cars;
  switch (kind) {
    case "duel": {
      if (why === "pass" && news < CAPTION) return { title: "Überholt!", text: `${name(b)} ist an ${name(a)} vorbei` };
      const gap = Math.max(0, director.gap(a, b));
      // One of them got away before the picture changed.
      if (gap > DUEL_GAP * 1.4) return { title: `Platz ${w.racers[a].place}`, text: `${name(a)} · ${w.racers[a].car.name}` };
      return { title: `Duell um Platz ${w.racers[b].place}`, text: `${name(b)} – ${name(a)} · ${gap < 0.05 ? "Kopf an Kopf" : seconds(gap)}` };
    }
    case "solo":
      if (age > CAPTION) return null;
      if (why === "crash") return { title: "Rums!", text: name(a) };
      return { title: w.racers[a].place === 1 ? "In Führung" : `Platz ${w.racers[a].place}`, text: `${name(a)} · ${w.racers[a].car.name}` };
    case "finish":
      if (w.racers.some((r) => r.finished)) return { title: "Zieleinlauf", text: cars.map(name).join(" – ") };
      return { title: "Die letzten Meter", text: cars.map(name).join(" – ") };
    case "winner": {
      const r = w.racers[a];
      return r.finished ? { title: "Sieg!", text: `${name(a)} · ${formatTime(r.finishTime)}` } : null;
    }
    case "photo":
      return { title: "Zieleinlauf in Zeitlupe", text: name(a) };
    default:
      return null;
  }
}

/** What is written over the pictures: standings, lap, map and captions. */
export class TvHud {
  readonly root = el("div", "tv-hud");
  private live = el("span", "tv-live", "Live");
  private lap = el("b");
  private list = el("div", "tv-list");
  private map = new TrackMap("tv-map");
  private lower = el("div", "tv-caption");
  private center = el("div", "hud-center tv-center");
  private next = 0;
  private count = "";

  constructor(
    parent: HTMLElement,
    /** Which race of a grand prix this is. */
    cup: string | null = null,
  ) {
    const top = el("div", "tv-top");
    top.append(this.live, this.lap);
    const left = el("div", "tv-left");
    left.append(top, this.list);
    if (cup) left.prepend(el("div", "tv-cup", cup));
    this.root.append(left, this.map.canvas, this.lower, this.center);
    parent.append(this.root);
  }

  update(show: TvShow): void {
    const { director, shot, inReplay, race } = show;
    // The list goes on with the race while the finish is shown again.
    const w = race.world;
    this.map.draw(show.world, shot.cars.length <= 3 ? shot.cars : [], true);
    this.countdown(w);
    const now = performance.now();
    if (now < this.next && this.shown === shot.id) return;
    this.next = now + REFRESH;
    this.shown = shot.id;

    this.live.textContent = inReplay ? "Zeitlupe" : race.over ? "Ende" : "Live";
    this.live.classList.toggle("slow", inReplay || race.over);
    const order = [...w.racers].sort((a, b) => a.place - b.place);
    const lap = Math.max(1, Math.min(w.totalLaps, order[0].lap));
    this.lap.textContent = order[0].finished ? "Ziel!" : w.totalLaps === 1 ? kmLeft(w, order[0]) : lap === w.totalLaps ? "Letzte Runde" : `Runde ${lap}/${w.totalLaps}`;
    let least = 0;
    const behind = (id: number) => (least = Math.max(least, this.behind(director, w, order[0].id, id)));
    set(
      this.list,
      order
        .map((r, i) => {
          const gap = r.finished ? (i ? `+${(r.finishTime - order[0].finishTime).toFixed(2)}` : formatTime(r.finishTime)) : !i || w.phase === "countdown" ? "" : `+${seconds(behind(r.id))}`;
          return `<div class="${shot.cars.length <= 3 && shot.cars.includes(r.id) ? "on" : ""}"><i>${r.place}</i><span class="swatch" style="background:${hex(r.color)}"></span><b>${esc(r.name)}</b>${needsFuel(w, r) ? FUEL_STOP : ""}<small>${gap}</small></div>`;
        })
        .join(""),
    );
    const c = caption(shot, w, director);
    this.lower.classList.toggle("on", c !== null);
    if (c) set(this.lower, `<b>${c.title}</b><span>${c.text}</span>`);
  }
  private shown = -1;

  /** Behind the leader; once that one is through, the time since then counts at least. */
  private behind(d: Director, w: World, first: number, id: number): number {
    const leader = w.racers[first];
    if (!leader.finished) return Math.max(0, d.gap(id, first));
    return Math.max(0, w.time + d.form[id].eta - leader.finishTime);
  }

  private countdown(w: World): void {
    const text = w.phase === "countdown" ? String(Math.min(3, Math.max(1, Math.ceil(-w.time)))) : w.time < 0.9 ? "LOS!" : "";
    if (text === this.count) return;
    this.count = text;
    this.center.innerHTML = text && `<div class="count${text === "LOS!" ? " go" : ""}">${text}</div>`;
    this.center.classList.remove("pop");
    void this.center.offsetWidth;
    this.center.classList.add("pop");
  }

  close(): void {
    this.root.remove();
  }
}

const last = new WeakMap<HTMLElement, string>();
function set(e: HTMLElement, html: string): void {
  if (last.get(e) === html) return;
  last.set(e, html);
  e.innerHTML = html;
}
