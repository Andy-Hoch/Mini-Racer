import "./style.css";
import type { FinishedRun, LeaderboardEntry } from "@mini-racer/protocol";
import { newlyUnlocked, runResult, type GhostLap } from "@mini-racer/sim";
import type { DuelSetup } from "./duel";
import { Game, type RaceSettings } from "./game";
import { cleanCode } from "@mini-racer/protocol";
import { Online } from "./online";
import { isOnline, onConnection, ServerError } from "./net/api";
import { adoptOldSave, connect, getProfile, isOutdated, isSignedIn, setProfile, tuningOf, unlock } from "./profile";
import { getRecord, loadGhost } from "./records";
import { finishRun, sendPending, startRun, type Run } from "./runs";
import { dropOldRecords } from "./storage";
import { carFor } from "./tracks";
import { TvPage } from "./tv/tvPage";
import { showAccount, showWelcome } from "./ui/account";
import { button, dialog, notice } from "./ui/dialog";
import { showLeaderboard } from "./ui/leaderboard";
import { el } from "./ui/format";
import { announceBadges, showTrophies } from "./ui/trophies";
import { showWorkshop } from "./ui/workshop";
import { showMenu, type MenuPlace } from "./ui/menu";
import { showSettings } from "./ui/settings";
import { loadSettings, saveSettings, showDuelResults, showPause, showResults, showTimeTrialResults, type Earned } from "./ui/screens";

const canvas = document.getElementById("scene") as HTMLCanvasElement;
const ui = document.getElementById("ui") as HTMLElement;

const game = new Game(canvas, ui);
const online = new Online(ui, game, menu, askReload);
/** Lobby code from an invitation link. */
let invitation = cleanCode(location.pathname.match(/^\/l\/([^/]+)/)?.[1]);
/** Key from an unlock link (/?schluessel=…), until it is redeemed. */
let key = new URLSearchParams(location.search).get("schluessel");
/** This screen only watches (/tv or /tv/CODE): no player, no menu. */
const tv = location.pathname.match(/^\/tv(?:\/([^/]*))?\/?$/);
let paused = false;
let closeMenu: (() => void) | null = null;

/** The single-player run on the track and how things stood before it. */
let current: { run: Run; record: number | null; xp: number; sent: Promise<FinishedRun> | null; rival?: LeaderboardEntry } | null = null;

/** What a new driver starts with, straight after typing in a name. The menu comes afterwards. */
const FIRST_RACE: RaceSettings = { mode: "race", trackId: "schumiring", carId: "kart", difficulty: "normal" };
/** The run on the track is that first race. */
let firstRace = false;

function menu(): void {
  openMenu();
}

/** Back from a race to the menu, on the start page unless told otherwise. */
function openMenu(place?: MenuPlace): void {
  duel = null;
  game.startAttract();
  showMenuOnly(place);
}

function showMenuOnly(place?: MenuPlace): void {
  closeMenu?.();
  closeMenu = showMenu(ui, {
    onStart: async (s) => {
      if (await start(s)) closeMenu = null;
      else return false;
      return true;
    },
    onGarage: garage,
    onSettings: () => showSettings(ui, (view) => game.setView(view), (zoom) => game.setCameraZoom(zoom), () => undefined),
    onOnline: () => {
      if (!isSignedIn()) return void enter();
      goOnline(null);
    },
    onDuel: ({ trackId, ...s }) => {
      const carId = carFor(trackId, s.carId);
      startDuel({ trackId, carId, tuning: tuningOf(carId), seed: Date.now() & 0xffff, swapped: false });
    },
    onLeaderboard: (trackId, carId) =>
      showLeaderboard(ui, trackId, async (rival) => {
        // Against a ghost you drive the car picked in the menu.
        const s: RaceSettings = { ...loadSettings(), mode: "timeTrial", trackId, carId };
        if (!(await start(s, rival))) return false;
        closeMenu?.();
        closeMenu = null;
        return true;
      }),
    onTrophies: () => (isSignedIn() ? showTrophies(ui) : enter()),
    onAccount: () => (isSignedIn() ? showAccount(ui, enter) : enter()),
  }, place);
}

/** The duel on the track. It needs no server and earns nothing. */
let duel: DuelSetup | null = null;

function startDuel(setup: DuelSetup): void {
  closeMenu?.();
  closeMenu = null;
  current = null;
  duel = setup;
  game.startDuel(setup);
}

game.onDuelEnd = (ended) =>
  showDuelResults(ui, ended, () => startDuel({ ...ended.setup, seed: ended.setup.seed + 1, swapped: !ended.setup.swapped }), menu);

function goOnline(code: string | null): void {
  closeMenu?.();
  closeMenu = null;
  online.open(code);
}

function garage(carId: string, from: MenuPlace): void {
  closeMenu = null;
  game.setSuspended(true);
  showWorkshop(ui, carId, (chosen) => {
    game.setSuspended(false);
    if (chosen) {
      const s = loadSettings();
      s.carId = chosen;
      saveSettings(s);
    }
    showMenuOnly(from);
  });
}

/** The game was updated while this page was open. */
function askReload(): void {
  const d = dialog(ui, "Neue Version");
  d.panel.append(el("p", "hint", "Mini-Racer wurde aktualisiert. Lade die Seite neu, damit deine Rennen zählen."), button("Neu laden", "primary", () => location.reload()));
}

announceBadges(ui);

let starting = false;
/** Starts a single-player run. False when the server says no. */
async function start(wish: RaceSettings, wanted?: LeaderboardEntry): Promise<boolean> {
  const s = { ...wish, carId: carFor(wish.trackId, wish.carId) };
  // Your own ghost is the normal case: it changes when you beat it.
  const rival = wanted?.userId === getProfile().id && wanted.car === s.carId ? undefined : wanted;
  if (starting) return false;
  starting = true;
  firstRace = false;
  try {
    const run = await startRun(s);
    const record = getRecord(s.trackId, s.carId);
    const ghost: GhostLap | null = s.mode === "timeTrial" ? await loadGhost(s.trackId, s.carId, rival) : null;
    current = { run, record, xp: getProfile().xp, sent: null, rival };
    game.startRun(s, run, record, ghost, rival);
    if (!run.id) notice(ui, "Training ohne Verbindung: Münzen, EP und Rekorde zählen nicht.");
    return true;
  } catch (e) {
    if (e instanceof ServerError && e.code === "version") askReload();
    else if (e instanceof ServerError && e.code === "unauthorized") void enter();
    else notice(ui, (e as Error).message);
    return false;
  } finally {
    starting = false;
  }
}

async function restart(): Promise<void> {
  if (!(await start(game.currentSettings!, current?.rival))) menu();
}

/** Sends the run on the track to the server (once). */
function submit(): void {
  const live = game.currentRun;
  if (!current?.run.id || current.sent || !live) return;
  current.sent = finishRun(current.run.id, live.log);
  // Shown on the results screen; without one nobody else would listen.
  current.sent.catch(() => undefined);
}

/** Laps driven so far count as records even if the race is given up. */
function giveUp(): void {
  if (game.currentRun?.run.player.lapTimes.length) submit();
}

/** What the run earned: worked out here at once, confirmed by the server. */
function earned(): Earned {
  const { run } = game.currentRun!;
  const { reward, xp } = runResult(run, current!.record);
  if (!current!.run.id) return { reward: null, xp: null, sent: null };
  return { reward, xp: { before: current!.xp, gained: xp, unlocked: newlyUnlocked(current!.xp, xp) }, sent: current!.sent };
}

game.onFinish = submit;

game.onPauseRequest = () => {
  if (online.active) return online.pauseRequested();
  if (paused) return;
  paused = true;
  game.setPaused(true);
  const resume = () => {
    paused = false;
    game.setPaused(false);
  };
  const timeTrial = game.isTimeTrial;
  showPause(
    ui,
    resume,
    () => {
      giveUp();
      resume();
      if (duel) startDuel(duel);
      else void restart();
    },
    () => {
      if (!timeTrial) {
        giveUp();
        resume();
        menu();
        return;
      }
      showTimeTrial(resume);
    },
    timeTrial ? "Beenden" : "Aufgeben",
  );
};

/** Time trial: stay paused behind the summary. */
function showTimeTrial(resume: () => void): void {
  giveUp();
  showTimeTrialResults(ui, game.debugWorld!, 0, game.recordTime, game.newRecord, earned(), () => {
    resume();
    void restart();
  }, () => {
    resume();
    menu();
  }, () => {
    resume();
    openMenu({ step: "track", kind: "timeTrial" });
  });
}

game.onRaceEnd = () => {
  // A race nobody finished in time ends too.
  submit();
  if (game.isTimeTrial) showTimeTrial(() => undefined);
  // Next up is the menu, that is where the big button leads.
  else if (firstRace) showResults(ui, game.debugWorld!, game.currentRun!.run.playerId, earned(), menu, () => void restart(), { again: "Zum Hauptmenü", menu: "Nochmal", unfinished: "noch unterwegs" }, () => openMenu({ step: "track", kind: "race" }));
  else showResults(ui, game.debugWorld!, game.currentRun!.run.playerId, earned(), () => void restart(), menu, undefined, () => openMenu({ step: "track", kind: "race" }));
};

/** A one-time link goes to exactly one player: is it this one? */
function confirmGift(): Promise<boolean> {
  return new Promise((resolve) => {
    const answer = (yes: boolean) => {
      d.close();
      resolve(yes);
    };
    const d = dialog(ui, "Ein Geschenk!", () => answer(false));
    const text = el("p", "hint");
    text.textContent = `Dieser Link gilt nur einmal. Willst du ihn für „${getProfile().name}“ einlösen?`;
    const row = el("div", "btn-row");
    row.append(button("Nicht jetzt", "", () => answer(false)), button("Einlösen", "primary", () => answer(true)));
    d.panel.append(text, row);
  });
}

/** Redeems the unlock link this page was opened with, as soon as the server knows the player. Done when the message is closed. */
async function redeem(): Promise<void> {
  if (!key || !isSignedIn()) return;
  const wanted = key;
  key = null;
  // Opened in the wrong browser, a one-time link would be lost to a guest nobody uses.
  if (/-einmal-/i.test(wanted) && !(await confirmGift())) return;
  let title = "Freigeschaltet!";
  let text: string;
  try {
    const names = await unlock(wanted);
    if (!names.length) title = "Schon freigeschaltet";
    text = names.length ? `🔓 ${names.join(", ")}` : "Dieser Link bringt dir nichts Neues.";
  } catch (e) {
    if (!(e instanceof ServerError)) {
      // Offline: the next connection tries again.
      key = wanted;
      return;
    }
    title = "Das hat nicht geklappt";
    text = e.message;
  }
  // Not for the next screenshot or bookmark.
  history.replaceState(null, "", location.pathname);
  await tell(title, text);
}

/** A message with one button. Done when it is closed. */
function tell(title: string, text: string): Promise<void> {
  return new Promise((resolve) => {
    const close = () => {
      d.close();
      resolve();
    };
    const d = dialog(ui, title, close);
    d.panel.append(el("p", "hint", text), button("Weiter", "primary", close));
  });
}

/** What waits for the server to know the player: a save from before there was one, then an unlock link. */
async function collect(): Promise<void> {
  if (await adoptOldSave()) await tell("Alter Spielstand übernommen", "Deine Autos und Tuning-Teile von früher sind wieder da. Du findest sie in der Werkstatt.");
  await redeem();
}

/** Straight onto the track with a new driver; the menu only if that does not work. */
async function welcomeRace(): Promise<void> {
  // The race would cover the messages.
  await collect();
  saveSettings(FIRST_RACE);
  if (await start(FIRST_RACE)) firstRace = true;
  else showMenuOnly();
}

/** Finds out who is playing: known browser, new guest, or offline with the last known state. `isNew`: just typed in a name for the first time. */
async function enter(isNew = false): Promise<void> {
  let known = true;
  try {
    known = await connect();
  } catch {
    // Offline: the menu says so.
  }
  if (!known) {
    closeMenu?.();
    closeMenu = null;
    showWelcome(ui, (born) => void enter(born), invitation !== null);
    return;
  }
  if (isOutdated()) askReload();
  void sendPending();
  if (invitation && isSignedIn()) {
    const code = invitation;
    invitation = null;
    // The lobby would cover the message.
    await collect();
    goOnline(code);
  } else if (isNew && isSignedIn()) {
    await welcomeRace();
  } else {
    showMenuOnly();
    void collect();
  }
}

const banner = el("div", "offline-banner hidden", "Keine Verbindung zum Server. Du kannst trainieren, aber es gibt keine Belohnung.");
document.body.append(banner);
onConnection((on) => banner.classList.toggle("hidden", on));
// While the server is away, keep looking for it.
setInterval(() => {
  if (tv || isOnline() || starting || online.active) return;
  connect().then((known) => {
    if (known) {
      void sendPending();
      void collect();
    } else if (closeMenu) void enter();
  }, () => undefined);
}, 8000);

if (tv) new TvPage(ui, game, cleanCode(tv[1]));
else {
  dropOldRecords();
  game.startAttract();
  void enter();
}

if (import.meta.env.DEV) {
  // Handy for poking at the game from the browser console. The server checks results, so this cheats nobody.
  Object.assign(window, { game, setProfile });
  void import("./debug").then((m) => m.setupDebug());
  // New photos for the track cards.
  void import("./trackShots").then((m) => Object.assign(window, { trackShots: (only?: string) => m.trackShots(game, only) }));
}
