import {
  CARS,
  carById,
  MAX_TUNING_LEVEL,
  PAINT_COLORS,
  PAINT_COST,
  PAINT_NAMES,
  TUNING_PARTS,
  type CarTuning,
  type TuningPart,
} from "@mini-racer/sim";
import { buyCar, buyUpgrade, getProfile, nextUpgradeCost, onProfileChange, owns, paintOf, repaint, setTireMode, tuningOf } from "../profile";
import { WorkshopScene } from "../render/workshopScene";
import { el, hex } from "./format";
import { coinChip, formatCoins, statBars } from "./garage";

type Tab = "tuning" | "paint";

/** What each visible part does to the look (shown under the part name). */
const LOOK_HINT: Partial<Record<TuningPart, string>> = {
  engine: "Sieht man: Auspuff, Hutze, Kompressor, auf Stufe 5 Flammen.",
  gearbox: "Sieht man: Felgen, breitere und größere Reifen, Wheelie-Bar.",
  tires: "Sieht man: Lippe, Spoiler, Flügel, auf Stufe 5 ein GT-Flügel.",
};

function tuningLevel(t: CarTuning): number {
  return t.engine + t.gearbox + t.tires + t.steering + t.armor;
}

/**
 * The workshop (replaces the old garage): the car in 3D on a turntable,
 * next to it buying, tuning and paint. Calls onDone with the car to race
 * with, or null to just go back.
 */
export function showWorkshop(root: HTMLElement, startCarId: string, onDone: (carId: string | null) => void): void {
  let selected = startCarId;
  let tab: Tab = "tuning";
  /** Colour picked in the paint tab but not bought yet. */
  let preview: number | null = null;

  const screen = el("div", "screen workshop");
  const stage = el("div", "ws-stage");
  const canvas = el("canvas", "ws-canvas");
  const stageHint = el("div", "ws-hint", "Ziehen zum Drehen · Mausrad zum Zoomen");
  stage.append(canvas, stageHint);
  const side = el("div", "ws-side");
  const head = el("div", "garage-head");
  const list = el("div", "ws-cars");
  const detail = el("div", "ws-detail");
  const footer = el("div", "btn-row");
  side.append(head, list, detail, footer);
  screen.append(stage, side);
  root.append(screen);

  const scene = new WorkshopScene(canvas);

  const close = (carId: string | null) => {
    unsubscribe();
    window.removeEventListener("keydown", onKey);
    scene.dispose();
    screen.remove();
    onDone(carId);
  };

  const showCar = () => {
    const car = carById(selected);
    const mine = owns(car.id);
    scene.setCar(car.shape, preview ?? paintOf(car.id), tuningOf(car.id), mine);
  };

  const renderHead = () => {
    head.innerHTML = `<h2>Werkstatt</h2>${coinChip(getProfile().coins, "big")}`;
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
      const color = mine ? paintOf(c.id) : 0xa3a9b1;
      card.innerHTML = `<span class="swatch" style="background:${hex(color)}"></span><b>${c.name}</b>${tag}`;
      card.onclick = () => {
        if (selected === c.id) return;
        selected = c.id;
        preview = null;
        render();
      };
      list.append(card);
    }
  };

  const tabs = () => {
    const seg = el("div", "seg ws-tabs");
    for (const [id, label] of [
      ["tuning", "Tuning"],
      ["paint", "Lack"],
    ] as const) {
      const b = el("button", tab === id ? "active" : "", label);
      b.type = "button";
      b.onclick = () => {
        if (tab === id) return;
        tab = id;
        if (preview !== null) {
          preview = null;
          scene.paint(paintOf(selected), false);
        }
        renderDetail();
      };
      seg.append(b);
    }
    return seg;
  };

  const renderTuning = (car: ReturnType<typeof carById>, t: CarTuning, coins: number) => {
    const parts = el("div", "parts");
    for (const p of TUNING_PARTS) {
      const level = t[p.id as TuningPart];
      const cost = nextUpgradeCost(car.id, p.id);
      const row = el("div", "part");
      const pips = Array.from({ length: MAX_TUNING_LEVEL }, (_, i) => `<i class="${i < level ? "on" : ""}"></i>`).join("");
      const look = LOOK_HINT[p.id] ? `<small class="look">${LOOK_HINT[p.id]}</small>` : "";
      row.innerHTML = `<div class="part-info"><b>${p.name}</b><small>${p.description}</small>${look}</div><div class="pips" aria-label="Stufe ${level} von ${MAX_TUNING_LEVEL}">${pips}</div>`;
      const btn = el("button", "btn small", cost === null ? "Max" : `+1 ${coinChip(cost, "inline")}`);
      btn.type = "button";
      btn.disabled = cost === null || cost > coins;
      btn.onclick = () => {
        buyUpgrade(car.id, p.id);
      };
      row.append(btn);
      parts.append(row);
    }
    const tyres = el("div", "field");
    tyres.append(el("div", "field-label", "Reifen-Modus"));
    const seg = el("div", "seg");
    for (const [mode, label] of [
      ["grip", "Grip"],
      ["drift", "Drift"],
    ] as const) {
      const b = el("button", t.tireMode === mode ? "active" : "", label);
      b.type = "button";
      b.onclick = () => setTireMode(car.id, mode);
      seg.append(b);
    }
    tyres.append(seg, el("div", "hint", "Drift-Reifen tauschen Grip gegen längere, schönere Drifts. Umschalten ist kostenlos."));
    detail.append(parts, tyres);
  };

  const renderPaint = (carId: string, coins: number) => {
    const current = paintOf(carId);
    const chosen = preview ?? current;
    const grid = el("div", "ws-paints");
    for (const c of PAINT_COLORS) {
      const b = el("button", `paint${c === chosen ? " active" : ""}${c === current ? " current" : ""}`);
      b.type = "button";
      b.style.background = hex(c);
      b.title = PAINT_NAMES[c];
      b.setAttribute("aria-label", `${PAINT_NAMES[c]}${c === current ? " (aktuell)" : ""}`);
      b.onclick = () => {
        preview = c === current ? null : c;
        scene.paint(c, true);
        renderDetail();
      };
      grid.append(b);
    }
    const info = el(
      "div",
      "ws-paint-info",
      preview === null
        ? `Aktuell: <b>${PAINT_NAMES[current] ?? "Werkslack"}</b>. Tipp eine Farbe an, um sie am Auto zu sehen.`
        : `Vorschau: <b>${PAINT_NAMES[preview]}</b> statt ${PAINT_NAMES[current] ?? "Werkslack"}.`,
    );
    const buy = el("button", "btn primary", `Lackieren für ${coinChip(PAINT_COST, "inline")}`);
    buy.type = "button";
    buy.disabled = preview === null || coins < PAINT_COST;
    buy.onclick = () => {
      if (preview === null) return;
      const c = preview;
      if (repaint(carId, c)) preview = null;
    };
    detail.append(el("div", "field-label spaced", "Farbe"), grid, info, buy);
    if (preview !== null && coins < PAINT_COST)
      detail.append(el("div", "hint", `Dir fehlen noch ${formatCoins(PAINT_COST - coins)} Münzen.`));
  };

  const renderDetail = () => {
    const car = carById(selected);
    const mine = owns(car.id);
    const t = tuningOf(car.id);
    const coins = getProfile().coins;
    detail.innerHTML = "";
    detail.append(
      el("div", "garage-title", `<span class="swatch" style="background:${hex(mine ? paintOf(car.id) : 0xa3a9b1)}"></span>${car.name}`),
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
        buyCar(car.id);
      };
      box.append(btn, el("div", "hint", "Neue Autos kommen grundiert und werden beim Kauf in einer zufälligen Farbe lackiert."));
      if (missing > 0) box.append(el("div", "hint", `Dir fehlen noch ${formatCoins(missing)} Münzen. Münzen gibt es für jedes Rennen.`));
      detail.append(box);
      return;
    }
    detail.append(tabs());
    if (tab === "tuning") renderTuning(car, t, coins);
    else renderPaint(car.id, coins);
  };

  const back = el("button", "btn", "Zurück");
  const race = el("button", "btn primary", "Mit diesem Auto fahren");
  back.type = race.type = "button";
  back.onclick = () => close(null);
  race.onclick = () => close(selected);
  footer.append(back, race);

  const render = () => {
    renderHead();
    renderList();
    renderDetail();
    showCar();
    race.disabled = !owns(selected);
  };
  // After a purchase or repaint: refresh the panel; the scene animates the change.
  const unsubscribe = onProfileChange(() => {
    const before = preview;
    renderHead();
    renderList();
    renderDetail();
    race.disabled = !owns(selected);
    const car = carById(selected);
    const mine = owns(car.id);
    scene.setCar(car.shape, before ?? paintOf(car.id), tuningOf(car.id), mine);
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape") close(null);
  };
  window.addEventListener("keydown", onKey);
  render();
  race.focus({ preventScroll: true });
  // Debug/test helper.
  (window as unknown as { workshopScene?: WorkshopScene }).workshopScene = scene;
}
