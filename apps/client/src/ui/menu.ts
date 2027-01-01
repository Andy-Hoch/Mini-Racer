import { CARS, carsOn, EXTREME_LENGTH, isChristmas, trackPrice, trackUnlockXp, type TrackDef } from "@mini-racer/sim";
import { ACCOUNTS } from "../features";
import { DIFFICULTY, type Difficulty, type GameMode, type RaceSettings } from "../game";
import { connectedPads } from "../gamepad";
import { hasKeyboard } from "../input";
import { buyTrack, canDrive, getProfile, onProfileChange, owns, paintOf, sortedCars, sortedTracks, trackBuyable, trackUnlocked, tuningOf } from "../profile";
import { getTrackRecord } from "../records";
import { cachedThumb, renderThumbs } from "../render/carThumbs";
import { carFor, getTrack, KARTS_ONLY, oneCar } from "../tracks";
import { button, dialog, segmented } from "./dialog";
import { el, esc, formatTime } from "./format";
import { coinChip, formatCoins } from "./garage";
import { xpMeter } from "./progress";
import { loadSettings, saveSettings } from "./screens";
import { trackPhoto } from "./trackPhoto";

/** What to drive at this screen. The duel is no GameMode: it has no server run and is not remembered. */
export type LocalKind = GameMode | "duel";

/** The start page, then the steps behind "Lokales Rennen". */
export type MenuStep = "home" | "kind" | "track" | "car";

/** Where to open the menu. Without a kind the last one driven counts. */
export interface MenuPlace {
  step: MenuStep;
  kind?: LocalKind;
}

export interface MenuActions {
  /** False when the race could not start: the menu stays. */
  onStart: (s: RaceSettings) => Promise<boolean>;
  /** `from`: where to come back to. */
  onGarage: (carId: string, from: MenuPlace) => void;
  onSettings: () => void;
  onAccount: () => void;
  onOnline: () => void;
  /** Two drivers at this screen, with the car and track picked in the menu. */
  onDuel: (s: RaceSettings) => void;
  onLeaderboard: (trackId: string, carId: string) => void;
  onTrophies: () => void;
}

const STEPS: MenuStep[] = ["home", "kind", "track", "car"];
const STEP_NAMES: Record<MenuStep, string> = { home: "", kind: "Spielart", track: "Strecke", car: "Auto" };
const START_LABELS: Record<LocalKind, string> = { race: "Rennen starten", duel: "Duell starten", timeTrial: "Zeitfahren starten" };

/** A horizontal row of cards that scrolls sideways, with arrow buttons on desktop. */
function rail(className: string): { wrap: HTMLElement; row: HTMLElement } {
  const wrap = el("div", "rail-wrap");
  const row = el("div", `rail ${className}`);
  const arrow = (dir: -1 | 1) => {
    const b = el("button", `rail-arrow ${dir < 0 ? "prev" : "next"}`, dir < 0 ? "‹" : "›");
    b.type = "button";
    b.tabIndex = -1;
    b.setAttribute("aria-hidden", "true");
    b.onclick = () => row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: "smooth" });
    return b;
  };
  wrap.append(arrow(-1), row, arrow(1));
  return { wrap, row };
}

/** Scrolls a rail so the chosen card is in view (without moving the page). */
function revealIn(row: HTMLElement, card: HTMLElement | null): void {
  if (!card) return;
  const left = card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2;
  row.scrollLeft = Math.max(0, left);
}

/** The start page and the way to a race at this screen: kind, track, car. Returns a function that closes it. */
export function showMenu(
  root: HTMLElement,
  { onStart, onGarage, onSettings, onAccount, onOnline, onDuel, onLeaderboard, onTrophies }: MenuActions,
  place: MenuPlace = { step: "home" },
): () => void {
  const s = loadSettings();
  let step: MenuStep = place.step;
  let kind: LocalKind = place.kind ?? s.mode;
  const screen = el("div", "screen menu");
  const panel = el("div", "panel menu-panel");

  // Header, stays at the top while scrolling.
  const head = el("header", "menu-head");
  const top = el("div", "menu-top");
  const gear = el("button", "icon-btn", "⚙");
  gear.type = "button";
  gear.title = "Einstellungen";
  gear.setAttribute("aria-label", "Einstellungen");
  gear.onclick = () => onSettings();
  const status = el("div", "menu-status");
  const coins = el("div");
  const account = el("button", "account-btn");
  account.type = "button";
  account.title = ACCOUNTS ? "Dein Konto" : "Name ändern";
  account.onclick = () => onAccount();
  status.append(coins, account, gear);
  top.append(el("h1", "logo", "Mini<span>-</span>Racer"), status);
  const tagline = el("p", "tagline", "Driften, rempeln, gewinnen: von oben oder direkt hinter deinem Auto.");
  const stepLine = el("p", "menu-step");
  stepLine.setAttribute("role", "status");
  let meter: HTMLElement = el("div");
  head.append(top, tagline, stepLine, meter);
  const renderHead = () => {
    const p = getProfile();
    coins.innerHTML = coinChip(p.coins, "big");
    account.innerHTML = `<span>${esc(p.name)}</span>${p.username || !ACCOUNTS ? "" : "<small>Gast</small>"}`;
    const next = xpMeter(p.xp);
    meter.replaceWith(next);
    meter = next;
  };
  renderHead();
  const body = el("div", "menu-body");
  // Main buttons, stay at the bottom while scrolling.
  const foot = el("div", "menu-start");
  panel.append(head, body, foot);

  const openGarage = (carId: string) => {
    saveSettings(s);
    close();
    onGarage(carId, { step, kind });
  };
  const boardButton = () => button("🏆 Bestenliste", "small", () => onLeaderboard(s.trackId, s.carId));

  // ---------- Start page ----------

  const local = button("Lokales Rennen", "primary big", () => show("kind"));
  local.title = "Allein oder zu zweit an diesem Bildschirm";
  const online = button("Online", "big", () => {
    saveSettings(s);
    onOnline();
  });
  online.title = "Mit Freunden fahren";
  const shortcuts = el("div", "menu-shortcuts");
  shortcuts.append(button("🔧 Werkstatt", "small", () => openGarage(s.carId)), boardButton(), button("🥇 Pokale", "small", onTrophies));
  const controls = [
    el(
      "div",
      "controls keys-only",
      "<b>↑</b> Gas · <b>← →</b> Drehen · <b>↓</b> Bremse/Rückwärts · <b>↑ ↓</b> zugleich: Drift · <b>R</b> zurück auf die Strecke · <b>C</b> Ansicht · <b>Esc</b> Pause · Mausrad: Zoom",
    ),
    el("div", "controls touch-only", "Links lenken · rechts <b>Gas</b> und <b>Bremse</b> · Daumen in die Mitte: beides zugleich, für lange Drifts"),
  ];

  // ---------- Christmas ----------

  const gift = el("p", "gift", "🎁 <b>Frohe Weihnachten!</b> Bis zum 26. Dezember sind alle Strecken frei, und du kannst jedes Auto fahren.");
  const giftHint = el("p", "hint", "🎁 Autos, die dir noch nicht gehören, fährst du ohne Tuning. Zum Tunen musst du sie erst kaufen.");

  // ---------- Step 1: what to drive ----------

  const kindCard = (k: LocalKind, title: string, text: string) => {
    const b = el("button", "kind-card", `<b>${title}</b><span>${text}</span>`);
    b.type = "button";
    b.onclick = () => pickKind(k);
    return b;
  };
  const pickKind = (k: LocalKind) => {
    kind = k;
    if (k !== "duel") s.mode = k;
    show("track");
  };
  const duel = kindCard("duel", "Duell", "Zu zweit an diesem Bildschirm, ohne Computergegner. Es geht nur um die Ehre.");
  // Greyed out it still takes hover, focus and taps, so everybody finds out why.
  const duelTip = el("div", "duel-tip", "Fürs Duell brauchst du einen Controller oder eine Tastatur. Schon verbunden? Dann drücke darauf eine Taste.");
  duelTip.id = "duel-tip";
  duelTip.setAttribute("role", "tooltip");
  // The stylesheet hides it where half a screen would be too small.
  const duelBox = el("div", "duel-box");
  duelBox.append(duel, duelTip);
  const canDuel = () => hasKeyboard() || connectedPads().length > 0;
  const updateDuel = () => {
    const ready = canDuel();
    duelBox.classList.toggle("off", !ready);
    if (ready) duelBox.classList.remove("show");
    duel.setAttribute("aria-disabled", String(!ready));
    if (ready) duel.removeAttribute("aria-describedby");
    else duel.setAttribute("aria-describedby", duelTip.id);
  };
  updateDuel();
  const DUEL_EVENTS = ["gamepadconnected", "gamepaddisconnected", "keydown"];
  for (const e of DUEL_EVENTS) window.addEventListener(e, updateDuel);
  duel.onblur = () => duelBox.classList.remove("show");
  duel.onclick = () => {
    updateDuel();
    // Fingers cannot hover.
    if (canDuel()) pickKind("duel");
    else duelBox.classList.toggle("show");
  };
  const kindCards: Record<LocalKind, HTMLButtonElement> = {
    race: kindCard("race", "Rennen starten", "Gegen 5 Computergegner, meist über 4 Runden. Bringt Münzen und Erfahrung."),
    duel,
    timeTrial: kindCard("timeTrial", "Zeitfahren", "Allein, so viele Runden du willst. Deine beste Runde fährt als Geist mit."),
  };
  const kinds = el("div", "kinds");
  kinds.append(kindCards.race, duelBox, kindCards.timeTrial);

  // ---------- Step 2: the track ----------

  // One row of cards, each with a photo from its track.
  const trackHead = el("div", "track-head", '<div class="field-label">Strecke</div>');
  trackHead.append(boardButton());
  const trackRail = rail("tracks");
  /** Asks before spending the coins; afterwards the new track is picked. */
  const offerTrack = (def: TrackDef, price: number) => {
    const d = dialog(root, `${def.name} kaufen?`, () => d.close());
    const missing = price - getProfile().coins;
    const text = el("p", "hint", missing > 0 ? `Dir fehlen noch ${formatCoins(missing)} Münzen. Münzen gibt es für jedes Rennen.` : `${def.description} Einmal gekauft, gehört die Strecke dir.`);
    text.setAttribute("role", "status");
    const buy = button(`Kaufen für ${coinChip(price, "inline")}`, "primary", async () => {
      buy.disabled = true;
      try {
        await buyTrack(def.id);
        s.trackId = def.id;
        renderTracks();
        // It has moved up to the other tracks you own.
        revealIn(trackRail.row, trackRail.row.querySelector(".track.active"));
        d.close();
      } catch (e) {
        text.textContent = (e as Error).message;
        buy.disabled = false;
      }
    });
    buy.disabled = missing > 0;
    const row = el("div", "btn-row");
    row.append(button("Zurück", "", () => d.close()), buy);
    d.panel.append(text, row);
    (missing > 0 ? row.firstElementChild as HTMLElement : buy).focus();
  };
  const renderTracks = () => {
    trackRail.row.innerHTML = "";
    const tracks = sortedTracks();
    for (const def of tracks) {
      const open = trackUnlocked(def.id);
      const buyable = !open && trackBuyable(def.id);
      const price = trackPrice(def.id);
      const card = el("button", `track${def.id === s.trackId ? " active" : ""}${open ? "" : buyable ? " buyable" : " locked"}`);
      card.type = "button";
      card.setAttribute("aria-pressed", String(def.id === s.trackId));
      if (!open && !buyable) card.setAttribute("aria-disabled", "true");
      const t = getTrack(def.id);
      const size = t.length < 520 ? "kurz" : t.length < 700 ? "mittel" : t.length < EXTREME_LENGTH ? "lang" : "extrem lang";
      const photo = el("img", "track-photo");
      photo.alt = "";
      photo.width = 440;
      photo.height = 280;
      photo.src = trackPhoto(def.id);
      const rec = getTrackRecord(def.id);
      const lap = rec && `<div class="track-record">Rekord ${formatTime(rec.time)} · ${CARS.find((c) => c.id === rec.car)?.name ?? rec.car}</div>`;
      // A record stays on show where the track is locked (again), e.g. one from Christmas.
      const recText = buyable
        ? `<div class="track-lock">Kaufen · ${coinChip(price, "small")}</div>`
        : !open
          ? `<div class="track-lock">🔒 ${price ? "Kaufbar" : "Frei"} ab ${formatCoins(trackUnlockXp(def.id))} EP${price ? ` · ${coinChip(price, "small")}` : ""}</div>`
          : (lap ?? '<div class="track-record">Noch kein Rekord</div>');
      const info = el("div", "track-info", `<b>${def.name}</b><span class="badge">${size}</span>${price ? '<span class="badge premium">Premium</span>' : ""}${def.car ? `<span class="badge soft">${KARTS_ONLY}</span>` : ""}${recText}${open ? "" : (lap ?? "")}`);
      card.title = def.description;
      card.append(photo, info);
      card.onclick = () => {
        if (buyable) return offerTrack(def, price);
        if (!open) {
          card.classList.remove("nope");
          void card.offsetWidth;
          card.classList.add("nope");
          return;
        }
        s.trackId = def.id;
        trackRail.row.querySelectorAll(".track").forEach((x, k) => {
          x.classList.toggle("active", tracks[k].id === def.id);
          x.setAttribute("aria-pressed", String(tracks[k].id === def.id));
        });
      };
      trackRail.row.append(card);
    }
  };
  const difficulty = segmented<Difficulty>(
    "Schwierigkeit",
    (Object.keys(DIFFICULTY) as Difficulty[]).map((d) => [d, DIFFICULTY[d].label] as [Difficulty, string]),
    s.difficulty,
    (v) => (s.difficulty = v),
  );
  const confirmTrack = button("Weiter", "primary big", () => show("car"));

  // ---------- Step 3: the car ----------

  // One row, the car itself as a picture, "Tuning" or "Kaufen" below.
  const carRail = rail("cars");
  const renderCars = () => {
    carRail.row.innerHTML = "";
    // Where only one is allowed, the favourite is kept for the next track.
    const cars = sortedCars(carsOn(getTrack(s.trackId).def));
    const chosen = carFor(s.trackId, s.carId);
    const requests = cars.map((c) => ({ shape: c.shape, color: paintOf(c.id), tuning: tuningOf(c.id), owned: canDrive(c.id) }));
    const imgs: HTMLImageElement[] = [];
    cars.forEach((c, i) => {
      const mine = owns(c.id);
      const open = canDrive(c.id);
      const card = el("div", `car-card${c.id === chosen ? " active" : ""}${open ? "" : " locked"}`);
      const pick = el("button", "car-pick");
      pick.type = "button";
      pick.setAttribute("aria-pressed", String(c.id === chosen));
      const img = el("img", "car-thumb");
      img.alt = c.name;
      img.width = 160;
      img.height = 100;
      const ready = cachedThumb(requests[i]);
      if (ready) img.src = ready;
      imgs.push(img);
      pick.append(img, el("b", "car-name", c.name));
      pick.onclick = () => {
        if (!open) {
          openGarage(c.id);
          return;
        }
        if (cars.length === 1) return;
        s.carId = c.id;
        carRail.row.querySelectorAll(".car-card").forEach((x, k) => {
          x.classList.toggle("active", cars[k].id === c.id);
          x.querySelector(".car-pick")?.setAttribute("aria-pressed", String(cars[k].id === c.id));
        });
      };
      const action = button(mine ? "Tuning" : `Kaufen · ${coinChip(c.price, "inline")}`, `small${mine ? "" : " primary"}`, () => openGarage(c.id));
      card.append(pick, action);
      carRail.row.append(card);
    });
    void renderThumbs(requests).then((urls) => {
      urls.forEach((u, i) => {
        if (u && !imgs[i].src) imgs[i].src = u;
      });
    });
  };
  const duelHint = el("p", "hint", "Ihr fahrt beide dieses Auto. Links lenkt ihr mit WASD, rechts mit den Pfeiltasten, oder mit Controllern.");
  const kartHint = el("p", "hint", "Auf dieser Strecke sind nur Karts erlaubt.");
  const ttHint = el("p", "hint", "Beenden mit <b class='keys-only'>Esc</b><b class='touch-only'>Pause</b>.");
  const start = button("", "primary big", () => void go());
  const go = async () => {
    if (start.disabled) return;
    if (kind === "duel" && !canDuel()) {
      // The controller went away in the meantime.
      show("kind");
      duelBox.classList.add("show");
      return;
    }
    saveSettings(s);
    if (kind === "duel") {
      onDuel({ ...s });
      return;
    }
    start.disabled = true;
    if (await onStart({ ...s, mode: kind })) close();
    else start.disabled = false;
  };

  // ---------- From step to step ----------

  const back = () => {
    if (step !== "home" && !start.disabled) show(STEPS[STEPS.indexOf(step) - 1]);
  };
  const backButton = button("Zurück", "big", back);

  /** Enter goes on from here. */
  const mainButton = (): HTMLButtonElement => ({ home: local, kind: kindCards[kind], track: confirmTrack, car: start })[step];

  const show = (next: MenuStep) => {
    step = next;
    const home = step === "home";
    panel.classList.toggle("in-steps", !home);
    tagline.classList.toggle("hidden", !home);
    stepLine.classList.toggle("hidden", home);
    stepLine.textContent = home ? "" : `Schritt ${STEPS.indexOf(step)} von ${STEPS.length - 1} · ${STEP_NAMES[step]}`;
    foot.classList.toggle("pair", home);
    if (step === "home") {
      body.replaceChildren(...(isChristmas() ? [gift] : []), shortcuts, ...controls);
      foot.replaceChildren(local, online);
    } else if (step === "kind") {
      body.replaceChildren(kinds);
      foot.replaceChildren(backButton);
    } else if (step === "track") {
      renderTracks();
      body.replaceChildren(trackHead, trackRail.wrap, ...(kind === "race" ? [difficulty] : []));
      foot.replaceChildren(backButton, confirmTrack);
      revealIn(trackRail.row, trackRail.row.querySelector(".track.active"));
    } else {
      renderCars();
      start.textContent = START_LABELS[kind];
      body.replaceChildren(
        el("div", "field-label spaced", "Auto"),
        carRail.wrap,
        ...(oneCar(s.trackId) ? [kartHint] : isChristmas() && CARS.some((c) => !owns(c.id)) ? [giftHint] : []),
        ...(kind === "duel" ? [duelHint] : kind === "timeTrial" ? [ttHint] : []),
      );
      foot.replaceChildren(backButton, start);
      revealIn(carRail.row, carRail.row.querySelector(".car-card.active"));
    }
    panel.scrollTop = 0;
    mainButton().focus({ preventScroll: true });
  };

  screen.append(panel);
  root.append(screen);
  const onKey = (e: KeyboardEvent) => {
    // A key held down must not run through all the steps.
    if (e.code === "Enter" && e.repeat) {
      e.preventDefault();
      return;
    }
    // A dialog (settings) on top of the menu has the keys.
    if (root.querySelector(".screen.settings")) return;
    if (e.code === "Escape") back();
    // Focused buttons take Enter themselves.
    else if (e.code === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      // Else the browser clicks the button that gets the focus here, too.
      e.preventDefault();
      mainButton().click();
    }
  };
  window.addEventListener("keydown", onKey);
  // A late answer of the server (a run sent afterwards) or a new name.
  const unsubscribe = onProfileChange(() => {
    renderHead();
    if (step === "track") renderTracks();
    if (step === "car") renderCars();
  });
  function close() {
    unsubscribe();
    for (const e of DUEL_EVENTS) window.removeEventListener(e, updateDuel);
    window.removeEventListener("keydown", onKey);
    screen.remove();
  }
  show(step);
  return close;
}
