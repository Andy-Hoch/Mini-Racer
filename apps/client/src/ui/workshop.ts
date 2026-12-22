import {
  CARS,
  carById,
  MAX_TUNING_LEVEL,
  PAINT_COLORS,
  PAINT_NAMES,
  TUNING_PARTS,
  upgradeCost,
  type CarTuning,
  type TuningPart,
} from "@mini-racer/sim";
import { applyWorkshop, buyCar, getProfile, onProfileChange, owns, paintOf, setProfile, tuningOf, workshopCost } from "../profile";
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
 * next to it buying, tuning and paint. Tuning and paint are only previewed
 * on the car until the big button at the bottom applies (and pays for) them;
 * only then can you race with the car. Calls onDone with the car to race
 * with, or null to just go back.
 */
export function showWorkshop(root: HTMLElement, startCarId: string, onDone: (carId: string | null) => void): void {
  let selected = startCarId;
  let tab: Tab = "tuning";
  /** Colour picked in the paint tab but not bought yet. */
  let preview: number | null = null;
  /** Tuning levels planned on top of the owned ones (shown on the car, not bought yet). */
  let planned: CarTuning | null = null;

  /** The tuning the car shows: owned plus planned levels. */
  const shownTuning = (): CarTuning => planned ?? tuningOf(selected);
  const hasChanges = () => owns(selected) && workshopCost(selected, shownTuning(), preview) > 0;
  const discard = () => {
    preview = null;
    planned = null;
  };

  const screen = el("div", "screen workshop");
  const stage = el("div", "ws-stage");
  const canvas = el("canvas", "ws-canvas");
  const stageHint = el("div", "ws-hint", "Ziehen zum Drehen<span class='keys-only'> · Mausrad zum Zoomen</span>");
  stage.append(canvas, stageHint);
  const side = el("div", "ws-side");
  const head = el("div", "garage-head");
  const list = el("div", "ws-cars");
  const detail = el("div", "ws-detail");
  const footer = el("div", "ws-footer");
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
    scene.setCar(car.shape, preview ?? paintOf(car.id), shownTuning(), owns(car.id));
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
        discard();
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
        renderDetail();
      };
      seg.append(b);
    }
    return seg;
  };

  /** Plans one level more (+1) or less (−1) of a part; the car shows it right away. */
  const plan = (part: TuningPart, step: 1 | -1) => {
    const owned = tuningOf(selected);
    const next = { ...shownTuning() };
    next[part] = Math.max(owned[part], Math.min(MAX_TUNING_LEVEL, next[part] + step));
    planned = TUNING_PARTS.some((p) => next[p.id] !== owned[p.id]) ? next : null;
    showCar();
    renderDetail();
    renderFooter();
  };

  const renderTuning = (car: ReturnType<typeof carById>) => {
    const owned = tuningOf(car.id);
    const shown = shownTuning();
    const parts = el("div", "parts");
    for (const p of TUNING_PARTS) {
      const have = owned[p.id];
      const level = shown[p.id];
      const row = el("div", `part${level > have ? " planned" : ""}`);
      const pips = Array.from(
        { length: MAX_TUNING_LEVEL },
        (_, i) => `<i class="${i < have ? "on" : i < level ? "plan" : ""}"></i>`,
      ).join("");
      const look = LOOK_HINT[p.id] ? `<small class="look">${LOOK_HINT[p.id]}</small>` : "";
      const label = level > have ? `Stufe ${have}, Vorschau ${level} von ${MAX_TUNING_LEVEL}` : `Stufe ${have} von ${MAX_TUNING_LEVEL}`;
      row.innerHTML = `<div class="part-info"><b>${p.name}</b><small>${p.description}</small>${look}</div><div class="pips" aria-label="${label}">${pips}</div>`;
      const btns = el("div", "part-btns");
      if (level > have) {
        const minus = el("button", "btn small minus", "−");
        minus.type = "button";
        minus.title = "Eine Stufe weniger";
        minus.setAttribute("aria-label", `${p.name}: eine Stufe weniger`);
        minus.onclick = () => plan(p.id, -1);
        btns.append(minus);
      }
      const max = level >= MAX_TUNING_LEVEL;
      const plus = el("button", "btn small", max ? "Max" : `+1 ${coinChip(upgradeCost(car, p.id, level + 1), "inline")}`);
      plus.type = "button";
      plus.disabled = max;
      plus.setAttribute("aria-label", max ? `${p.name}: höchste Stufe` : `${p.name}: Stufe ${level + 1} ansehen`);
      plus.onclick = () => plan(p.id, 1);
      btns.append(plus);
      row.append(btns);
      parts.append(row);
    }
    detail.append(parts);
  };

  const renderPaint = (carId: string) => {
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
        renderFooter();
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
    detail.append(el("div", "field-label spaced", "Farbe"), grid, info);
  };

  const renderDetail = () => {
    const car = carById(selected);
    const mine = owns(car.id);
    detail.innerHTML = "";
    detail.append(
      el("div", "garage-title", `<span class="swatch" style="background:${hex(mine ? paintOf(car.id) : 0xa3a9b1)}"></span>${car.name}`),
      el("div", "car-desc", car.description),
      el("div", "stats", statBars(car.id, mine ? shownTuning() : null)),
    );
    if (!mine) {
      detail.append(el("div", "hint", "Neue Autos kommen grundiert und werden beim Kauf in einer zufälligen Farbe lackiert."));
      return;
    }
    detail.append(tabs());
    if (tab === "tuning") renderTuning(car);
    else renderPaint(car.id);
  };

  /** What is planned, in words, for the bar at the bottom. */
  const changesText = (): string => {
    const owned = tuningOf(selected);
    const shown = shownTuning();
    const items = TUNING_PARTS.filter((p) => shown[p.id] > owned[p.id]).map((p) => `${p.name} +${shown[p.id] - owned[p.id]}`);
    if (preview !== null) items.push(`Lack ${PAINT_NAMES[preview]}`);
    return items.join(" · ");
  };

  // Sticky bar at the bottom: one big button that always does the next step.
  const summary = el("div", "ws-summary");
  const buttons = el("div", "btn-row");
  const secondary = el("button", "btn", "Zurück");
  const primary = el("button", "btn primary", "");
  secondary.type = primary.type = "button";
  buttons.append(secondary, primary);
  footer.append(summary, buttons);

  /** The server does the buying; until it answers nothing else can be clicked. */
  const purchase = async (buy: () => Promise<void>) => {
    if (side.inert) return;
    side.inert = true;
    try {
      await buy();
    } catch (e) {
      renderFooter();
      summary.hidden = false;
      summary.textContent = (e as Error).message;
    } finally {
      side.inert = false;
    }
  };

  const renderFooter = () => {
    const car = carById(selected);
    const coins = getProfile().coins;
    let note = "";
    if (!owns(car.id)) {
      const missing = car.price - coins;
      primary.innerHTML = `Kaufen für ${coinChip(car.price, "inline")}`;
      primary.disabled = missing > 0;
      primary.onclick = () => void purchase(() => buyCar(car.id));
      secondary.textContent = "Zurück";
      secondary.onclick = () => close(null);
      if (missing > 0) note = `Dir fehlen noch ${formatCoins(missing)} Münzen. Münzen gibt es für jedes Rennen.`;
    } else if (hasChanges()) {
      const cost = workshopCost(car.id, shownTuning(), preview);
      primary.innerHTML = `Übernehmen für ${coinChip(cost, "inline")}`;
      primary.disabled = cost > coins;
      primary.onclick = () =>
        void purchase(async () => {
          const p = await applyWorkshop(car.id, shownTuning(), preview);
          discard();
          setProfile(p);
        });
      secondary.textContent = "Verwerfen";
      secondary.onclick = () => {
        discard();
        render();
      };
      note = `<b>Vorschau:</b> ${changesText()}`;
      if (cost > coins) note += ` · Dir fehlen noch ${formatCoins(cost - coins)} Münzen.`;
    } else {
      primary.textContent = "Mit diesem Auto fahren";
      primary.disabled = false;
      primary.onclick = () => close(selected);
      secondary.textContent = "Zurück";
      secondary.onclick = () => close(null);
    }
    summary.innerHTML = note;
    summary.hidden = note === "";
  };

  const render = () => {
    renderHead();
    renderList();
    renderDetail();
    renderFooter();
    showCar();
  };
  // After a purchase: refresh the panel; the scene animates the change.
  const unsubscribe = onProfileChange(render);
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== "Escape" || side.inert) return;
    // First Esc drops the preview, the next one leaves.
    if (hasChanges()) {
      discard();
      render();
    } else close(null);
  };
  window.addEventListener("keydown", onKey);
  render();
  primary.focus({ preventScroll: true });
  // Debug/test helper.
  (window as unknown as { workshopScene?: WorkshopScene }).workshopScene = scene;
}
