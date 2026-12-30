import { BADGES, CARS, CUP_MAX_RACES, CUP_MIN_RACES, TRACKS, type BadgeDef, type BadgeId } from "@mini-racer/sim";
import type { Awards, BadgeState, OtherRecord, TrackRecord, Trophy } from "@mini-racer/protocol";
import { api } from "../net/api";
import { onNewBadge } from "../profile";
import { renderMedals, type MedalLook, type Metal } from "../render/medals";
import { MEDALS } from "./cup";
import { button, dialog } from "./dialog";
import { el, esc, formatTime } from "./format";
import { bar, showMedal, type MedalStep } from "./medalDialog";
import { trackPhoto } from "./trackPhoto";

const day = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", year: "numeric" });
const count = (n: number) => n.toLocaleString("de-DE");

const METALS: Metal[] = ["bronze", "silver", "gold"];
const METAL_NAMES: Record<Metal, string> = { bronze: "Bronze", silver: "Silber", gold: "Gold" };
/** Place 1 to 3 in a grand prix. */
const CUP_METALS: Metal[] = ["gold", "silver", "bronze"];

/** The medal for one step of a badge: a single one is always gold. */
function lookOf({ id, goals }: BadgeDef, tier: number, locked: boolean): MedalLook {
  return { id, metal: goals.length > 1 ? METALS[tier] : "gold", locked, number: id === "seriensieger" ? goals[tier] : undefined };
}

const far = ({ unit }: BadgeDef, value: number, goal: number) => (goal === 1 ? "Noch offen" : `${count(Math.min(value, goal))} von ${count(goal)} ${unit}`);

function badgeSteps(def: BadgeDef, { value, earned }: BadgeState): MedalStep[] {
  return def.goals.map((goal, tier) => {
    const at = earned[tier] as number | undefined;
    const look = lookOf(def, tier, at === undefined);
    return {
      look,
      label: METAL_NAMES[look.metal],
      text: def.task(goal),
      state: at === undefined ? far(def, value, goal) : `Gewonnen am ${day.format(at)}`,
      progress: at === undefined && goal > 1 ? value / goal : undefined,
      back: at === undefined ? [] : [def.name, day.format(at)],
    };
  });
}

/** One medal in its place in the case. The picture follows once it is drawn. */
function slot(look: MedalLook, title: string, note: string, share: number | undefined, onClick: () => void): HTMLButtonElement {
  const b = el("button", `slot${look.locked ? " empty" : ""}`, `<img alt="" width="160" height="160"><b>${title}</b><small>${note}</small>${share === undefined ? "" : bar(share)}`);
  b.type = "button";
  b.onclick = onClick;
  return b;
}

async function fill(slots: { look: MedalLook; box: HTMLElement }[]): Promise<void> {
  const urls = await renderMedals(slots.map((s) => s.look));
  slots.forEach(({ box }, i) => (box.querySelector("img")!.src = urls[i]));
}

function section(title: string, ...content: Node[]): HTMLElement {
  const s = el("section", "awards");
  s.append(el("h3", "", title), ...content);
  return s;
}

function cupRow({ place, races, drivers, at }: Trophy): HTMLElement {
  return el(
    "li",
    "board-row trophy",
    `<b aria-hidden="true">${MEDALS[place - 1]}</b>` +
      `<span>Platz ${place}<small>${races} Rennen, ${drivers} Fahrer</small></span>` +
      `<time datetime="${new Date(at).toISOString()}">${day.format(at)}</time>`,
  );
}

// Old records may be about something the game no longer has.
const carName = (id: string) => CARS.find((c) => c.id === id)?.name ?? esc(id);

/** One track: the best lap of today, below it all the others. `r` is missing if there are only laps from before a rebuild. */
function recordRow(trackId: string, r: TrackRecord | undefined, others: OtherRecord[]): HTMLElement {
  const track = TRACKS.find((t) => t.id === trackId);
  const first = r !== undefined && r.rank === 1 && r.drivers > 1;
  const note = r ? `${carName(r.car)}, ${r.drivers === 1 ? "noch ohne Konkurrenz" : `Platz\u00a0${r.rank}\u00a0von\u00a0${r.drivers}`}` : track ? "Seit dem Umbau noch keine Bestzeit" : "Diese Strecke gibt es nicht mehr";
  const row = el(
    "li",
    `record${first ? " first" : ""}`,
    `${track ? '<img alt="" width="88" height="56">' : "<span></span>"}<span>${track?.name ?? esc(trackId)}<small>${note}</small></span>` +
      `<b class="time">${r ? `${first ? '<i title="Schnellste Runde aller Fahrer">👑</i> ' : ""}${formatTime(r.time)}` : ""}</b>`,
  );
  if (track) row.querySelector("img")!.src = trackPhoto(trackId);
  if (others.length)
    row.append(el("ul", "record-more", others.map((o) => `<li>${carName(o.car)}${o.old ? ' <em title="Gefahren, bevor die Strecke umgebaut wurde">frühere Strecke</em>' : ""}<b>${formatTime(o.time)}</b></li>`).join("")));
  return row;
}

/** Badges, grands prix and records of the player. `open`: a badge to show at once. */
export function showTrophies(root: HTMLElement, open?: BadgeId): void {
  const d = dialog(root, "Deine Pokale", () => d.close());
  d.panel.classList.replace("narrow", "wide");
  const hint = el("p", "hint", "Lädt …");
  hint.setAttribute("role", "status");
  const done = button("Fertig", "primary", () => d.close());
  d.panel.append(hint, done);
  done.focus({ preventScroll: true });

  const badges = (states: BadgeState[]) => {
    const box = el("div", "case");
    const slots = BADGES.map((def) => {
      const state = states.find((s) => s.id === def.id) ?? { id: def.id, value: 0, earned: [] };
      const won = state.earned.length;
      const all = won === def.goals.length;
      const tier = Math.max(0, won - 1);
      const look = lookOf(def, tier, !won);
      const goal = def.goals[Math.min(won, def.goals.length - 1)];
      const show = () => showMedal(root, def.name, badgeSteps(def, state), tier);
      if (def.id === open) show();
      return { look, box: slot(look, def.name, all ? day.format(state.earned[tier]) : far(def, state.value, goal), all || goal === 1 ? undefined : state.value / goal, show) };
    });
    box.append(...slots.map((s) => s.box));
    return { box, slots };
  };

  const cups = (won: Trophy[]) => {
    const box = el("div", "case cups-case");
    const slots = CUP_METALS.map((metal, i) => {
      const mine = won.filter((t) => t.place === i + 1);
      const look: MedalLook = { id: "cup", metal, locked: !mine.length, number: i + 1 };
      const step: MedalStep = {
        look,
        label: "",
        text: `Platz ${i + 1} in einem Grand Prix.`,
        state: mine.length ? `${count(mine.length)}× gewonnen, zuletzt am ${day.format(mine[0].at)}` : "Noch offen",
        back: mine.length ? ["Grand Prix", `${count(mine.length)}× Platz ${i + 1}`] : [],
      };
      return { look, box: slot(look, `Platz ${i + 1}`, mine.length ? `${count(mine.length)}×` : "Noch offen", undefined, () => showMedal(root, `Grand Prix: Platz ${i + 1}`, [step], 0)) };
    });
    box.append(...slots.map((s) => s.box));
    const more: Node[] = [];
    if (won.length) {
      const best = [...won].sort((a, b) => a.place - b.place || b.drivers - a.drivers || b.races - a.races || b.at - a.at)[0];
      const others = best.drivers - 1;
      more.push(el("p", "awards-line", `Dein größter Erfolg: <b>Platz ${best.place}</b> gegen ${others === 1 ? "einen anderen Fahrer" : `${others} andere Fahrer`} am ${day.format(best.at)}.`));
      if (won.length > 1) {
        const all = el("details", "awards-more", `<summary>Alle ${count(won.length)} Pokale ansehen</summary>`);
        const list = el("ul", "board");
        list.append(...won.map(cupRow));
        all.append(list);
        more.push(all);
      }
    } else
      more.push(el("p", "awards-line", `Pokale gibt es für die ersten drei. Stell online in der Lobby auf „Grand Prix“, dann fahrt ihr ${CUP_MIN_RACES} bis ${CUP_MAX_RACES} Rennen nacheinander.`));
    return { box, slots, more };
  };

  const records = (mine: TrackRecord[], others: OtherRecord[]): Node[] => {
    const list = el("ul", "records");
    const ids = new Set([...TRACKS.map((t) => t.id), ...others.map((o) => o.trackId)]);
    for (const id of ids) {
      const best = mine.find((r) => r.trackId === id);
      // Today's track first, then the laps from before.
      const more = others.filter((o) => o.trackId === id).sort((a, b) => Number(a.old) - Number(b.old));
      if (best || more.length) list.append(recordRow(id, best, more));
    }
    const missing = TRACKS.filter((t) => !mine.some((r) => r.trackId === t.id)).map((t) => t.name);
    const rest = el("p", "awards-line", !missing.length ? "" : mine.length ? `Noch ohne Bestzeit: ${missing.join(", ")}.` : "Deine schnellste Runde auf jeder Strecke steht hier, sobald du eine gefahren bist.");
    return [...(list.childElementCount ? [list] : []), ...(missing.length ? [rest] : [])];
  };

  void api<Awards>("GET", "/me/awards").then(
    (a) => {
      if (!d.screen.isConnected) return;
      const b = badges(a.badges);
      const c = cups(a.cups);
      hint.replaceWith(section("Abzeichen", b.box), section("Grand Prix", c.box, ...c.more), section("Rekorde", ...records(a.records, a.others)));
      void fill([...b.slots, ...c.slots]);
    },
    (e: Error) => (hint.textContent = e.message),
  );
}

const TOAST_MS = 8000;

/** Tells about every badge as it is won, one after the other. */
export function announceBadges(root: HTMLElement): void {
  const waiting: [BadgeId, number][] = [];
  let busy = false;
  const next = async () => {
    const won = waiting.shift();
    busy = won !== undefined;
    if (!won) return;
    const def = BADGES.find((b) => b.id === won[0])!;
    const look = lookOf(def, won[1] - 1, false);
    const [url] = await renderMedals([look]);
    const toast = el("button", "badge-toast", `<img alt="" src="${url}" width="72" height="72"><span role="status"><small>Neues Abzeichen</small><b>${def.name}${def.goals.length > 1 ? ` in ${METAL_NAMES[look.metal]}` : ""}</b></span>`);
    toast.type = "button";
    const go = () => {
      clearTimeout(timer);
      toast.remove();
      void next();
    };
    const timer = window.setTimeout(go, TOAST_MS);
    toast.onclick = () => {
      go();
      showTrophies(root, def.id);
    };
    root.append(toast);
  };
  onNewBadge((id, steps) => {
    waiting.push([id, steps]);
    if (!busy) void next();
  });
}
