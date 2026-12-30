import { CODE_LENGTH, LOBBY_SIZE, type LobbyState, type RaceStart, type ServerMessage, type Standing } from "@mini-racer/protocol";
import { carById, TRACKS } from "@mini-racer/sim";
import type { Game } from "../game";
import { Socket } from "../net/socket";
import { WatchRace } from "../net/watchRace";
import { getTrack } from "../tracks";
import { CupClock, cupPodium, cupTable, cupTracks, FINAL_NOTE, raceTitle } from "../ui/cup";
import { button, dialog, form, notice } from "../ui/dialog";
import { el, esc, hex } from "../ui/format";
import { podium, standings } from "../ui/screens";
import { TvShow } from "./show";
import { isStream, tvPath } from "./stream";
import { TvHud } from "./tvHud";

/** The results stay this long, then the code is back for whoever wants to join. */
const RESULTS_MS = 20_000;
/** At the end of a grand prix the ceremony follows the result of the final after this long ... */
const TO_CEREMONY_MS = 6000;
/** ... and stays on for longer. */
const CEREMONY_MS = 60_000;
/** A TV runs unattended: after an update it reloads by itself, but not over and over. */
const RELOADED = "mini-racer.tv-reloaded";
const RELOAD_PAUSE_MS = 60_000;
/** While streaming the code is not in the address; this brings the TV back after a reload. */
const STREAM_CODE = "mini-racer.tv-code";

/** The TV mode: a screen without a driver that follows a lobby from race to race. */
export class TvPage {
  private socket: Socket;
  private lobby: LobbyState | null = null;
  private show: TvShow | null = null;
  private hud: TvHud | null = null;
  private results: Standing[] | null = null;
  private page: HTMLElement | null = null;
  private pageKind: "start" | "lobby" | "results" | null = null;
  private timer = 0;
  private clock = new CupClock();
  private wantsNew = false;
  /** The picture goes out to strangers: never show the code. */
  private stream = isStream(location.search);
  private hideCode = button("Code verbergen", "small", () => {
    this.setStream(true);
    if (this.pageKind === "lobby") this.openLobby();
  });
  private copyLink = button("Einladungslink kopieren", "small", () => void this.copyInvitation());

  constructor(
    private ui: HTMLElement,
    private game: Game,
    private code: string | null,
  ) {
    document.documentElement.classList.add("tv");
    if (this.stream) this.code ??= sessionStorage.getItem(STREAM_CODE);
    this.socket = new Socket("/tv");
    this.socket.onMessage = (m) => this.take(m);
    this.socket.onFrame = (b) => this.show?.race.receive(b);
    this.socket.onStatus = (on) => {
      if (!on) return void notice(ui, "Keine Verbindung zum Server, ich versuche es weiter …", 3_600_000);
      notice(ui, "", 0);
      if (this.code) this.socket.send({ t: "watch", code: this.code });
      else if (this.wantsNew) this.socket.send({ t: "open" });
    };
    game.onShow = (show) => this.drawn(show);
    game.startTvAttract();
    this.addTools();
    this.saveAddress();
    stayAwake();
    if (!this.code) this.openStart();
  }

  private setStream(on: boolean): void {
    this.stream = on;
    this.saveAddress();
  }

  /** Keeps what a reload needs to come back to the same lobby, and the tools that go with it. */
  private saveAddress(): void {
    const { code, stream } = this;
    history.replaceState(null, "", tvPath(code, stream));
    if (stream && code) sessionStorage.setItem(STREAM_CODE, code);
    else sessionStorage.removeItem(STREAM_CODE);
    this.hideCode.classList.toggle("hidden", stream || !code);
    this.copyLink.classList.toggle("hidden", !stream || !code);
  }

  /** The way to invite somebody while streaming. The link itself must not appear, not even if this fails. */
  private async copyInvitation(): Promise<void> {
    try {
      await navigator.clipboard.writeText(`${location.origin}/l/${this.code}`);
      notice(this.ui, "Einladungslink kopiert. Schick ihn nur deinen Freunden.");
    } catch {
      notice(this.ui, "Kopieren geht in diesem Browser nicht. Lade Freunde von einem Gerät ein, das nicht im Stream zu sehen ist.", 8000);
    }
  }

  private take(m: ServerMessage): void {
    switch (m.t) {
      case "lobby":
        this.lobby = m.lobby;
        this.clock.set(m.lobby.cup);
        this.code = m.lobby.code;
        this.wantsNew = false;
        this.saveAddress();
        // The next one is being planned: enough celebrated.
        if (this.page?.dataset.ceremony && m.lobby.cup?.phase !== "over" && !m.lobby.racing) {
          this.clearPage();
          this.endShow();
        }
        // The race broke off without a result, or ended while the line was down.
        if (!m.lobby.racing && this.show && !this.show.race.over) this.endShow();
        if (!this.show && !m.lobby.racing && this.pageKind !== "results") this.openLobby();
        return;
      case "race":
        return this.begin(m.race);
      case "standings":
        if (this.show?.race.start.id !== m.id) return;
        this.results = m.standings;
        this.show.race.over = true;
        return;
      case "error":
        notice(this.ui, m.message, 6000);
        // The lobby is gone, or there is no room.
        this.code = null;
        this.wantsNew = false;
        this.lobby = null;
        this.endShow();
        this.saveAddress();
        return this.openStart();
      case "bye":
        this.socket.close();
        return m.error === "version" ? this.reload() : void notice(this.ui, m.message, 3_600_000);
    }
  }

  private begin(start: RaceStart): void {
    // The same race again: the connection was gone for a moment.
    if (this.show?.race.start.id === start.id) return;
    this.dropShow();
    this.clearPage();
    this.show = new TvShow(new WatchRace(start, getTrack(start.trackId)));
    const { cup } = start;
    this.hud = new TvHud(this.ui, cup && raceTitle(cup.race, cup.races) + (cup.race === cup.races ? ` · ${FINAL_NOTE}` : ""));
    this.game.startShow(this.show);
  }

  private drawn(show: TvShow): void {
    if (show !== this.show) return;
    this.hud?.update(show);
    if (show.director.finished && this.results) this.openResults(this.results);
  }

  /** Back from a race to the demo behind the pages. */
  private endShow(): void {
    if (this.dropShow()) this.game.startTvAttract();
  }

  private dropShow(): boolean {
    const had = this.show !== null;
    this.results = null;
    this.show = null;
    this.hud?.close();
    this.hud = null;
    return had;
  }

  // ---------- Pages ----------

  private clearPage(): void {
    clearTimeout(this.timer);
    this.page?.remove();
    this.page = null;
    this.pageKind = null;
  }

  private openStart(): void {
    if (this.pageKind === "start") return;
    this.clearPage();
    const d = dialog(this.ui, "Mini-Racer am Fernseher");
    const open = button("Neue Lobby öffnen", "primary big", () => {
      this.wantsNew = true;
      this.socket.send({ t: "open" });
    });
    const watch = form([{ label: "Code einer Lobby", name: "code", maxLength: CODE_LENGTH + 2 }], "Zuschauen", async ({ code }) => {
      const clean = code.replace(/[\s-]/g, "");
      if (clean.length !== CODE_LENGTH) throw new Error(`Der Code hat ${CODE_LENGTH} Zeichen.`);
      this.socket.send({ t: "watch", code: clean });
    });
    watch.classList.add("join-form");
    const input = watch.querySelector("input")!;
    input.classList.add("code-input");
    input.classList.toggle("secret", this.stream);
    const stream = el("label", "check");
    const streamBox = el("input");
    streamBox.type = "checkbox";
    streamBox.checked = this.stream;
    streamBox.onchange = () => {
      this.setStream(streamBox.checked);
      input.classList.toggle("secret", streamBox.checked);
    };
    stream.append(streamBox, el("span", "", "Streaming-Modus: Der Code wird nirgends angezeigt"));
    d.panel.append(
      el("p", "hint", "Dieser Bildschirm zeigt das Online-Rennen deiner Freunde. Gefahren wird auf den anderen Geräten."),
      stream,
      open,
      watch,
      button("Zum Spiel", "", () => location.assign("/")),
    );
    this.page = d.screen;
    this.pageKind = "start";
    open.focus();
  }

  private openLobby(): void {
    const lobby = this.lobby!;
    // While streaming there is no code on the page, so nothing about it changes with the code.
    const shown = this.stream ? "" : lobby.code;
    if (this.pageKind !== "lobby" || this.page?.dataset.code !== shown) {
      this.clearPage();
      this.page = el("div", "screen tv-lobby");
      this.page.dataset.code = shown;
      if (shown) this.page.append(this.invitation(shown));
      this.page.append(el("div", "panel tv-drivers"));
      this.ui.append(this.page);
      this.pageKind = "lobby";
    }
    const { cup } = lobby;
    const between = cup?.phase === "break" || cup?.phase === "paused";
    const missing = lobby.members.filter((m) => m.connected && !m.ready && (between || m.id !== lobby.hostId));
    const here = lobby.members.filter((m) => m.connected).length;
    const status = !lobby.members.length
      ? "Noch ist niemand da. Wer zuerst kommt, leitet die Lobby."
      : here < 2
        ? "Ab zwei Fahrern geht es los."
        : missing.length
          ? `Es fehlt noch: ${missing.map((m) => esc(m.name)).join(", ")}`
          : "Alle bereit, gleich geht es los!";
    const panel = this.page!.querySelector(".tv-drivers")!;
    if (cup?.table.length) {
      panel.replaceChildren(el("h2", "", cup.phase === "over" ? "Grand Prix: Endstand" : "Grand Prix"), cupTable(lobby, -1), this.clock.root, el("p", "hint", status));
      return;
    }
    panel.innerHTML =
      `<h2>${cup ? "Grand Prix" : (TRACKS.find((t) => t.id === lobby.trackId)?.name ?? "")}</h2><div class="members">` +
      lobby.members
        .map((m) => {
          const state = !m.connected ? "Verbindung weg" : m.id === lobby.hostId ? "leitet" : m.ready ? "bereit ✓" : "wartet";
          return `<div class="member${m.connected ? "" : " away"}"><span class="swatch" style="background:${hex(m.color)}"></span><span class="member-name">${esc(m.name)}<small>${carById(m.carId).name}</small></span><span class="badge${m.ready || m.id === lobby.hostId ? "" : " soft"}">${state}</span></div>`;
        })
        .join("") +
      `</div><p class="hint" role="status">${status}</p><p class="hint">${lobby.members.length}/${LOBBY_SIZE} Fahrer</p>`;
    if (cup) panel.querySelector("h2")!.after(cupTracks(cup));
  }

  /** The code to scan or to type. */
  private invitation(code: string): HTMLElement {
    const link = `${location.origin}/l/${code}`;
    const invite = el("div", "panel tv-invite");
    const qr = el("div", "tv-qr");
    qr.setAttribute("role", "img");
    qr.setAttribute("aria-label", `QR-Code: ${link}`);
    invite.append(el("h2", "", "Fahr mit!"), qr, el("div", "invite-code", code), el("p", "hint", `Code scannen oder <b>${esc(location.host)}</b> öffnen, „Online“ wählen und den Code eingeben.`));
    void import("uqr").then(({ renderSVG }) => (qr.innerHTML = renderSVG(link, { border: 2 })));
    return invite;
  }

  private openResults(result: Standing[]): void {
    if (this.pageKind === "results") return;
    this.clearPage();
    const { racers } = this.show!.race.world;
    const final = {
      racers: result.map((s) => ({ ...racers[s.racer], place: s.place, finished: s.finishTime !== null, finishTime: s.finishTime ?? 0, bestLap: s.bestLap ?? Infinity })),
    };
    this.page = el("div", "screen tv-results");
    const panel = el("div", "panel");
    this.page.append(panel);
    this.ui.append(this.page);
    this.pageKind = "results";
    this.hud?.close();
    this.hud = null;
    const leave = () => {
      this.clearPage();
      this.endShow();
      if (this.lobby && !this.lobby.racing) this.openLobby();
    };
    const { cup } = this.show!.race.start;
    const { lobby } = this;
    // Between two races time is short: podium of the race and standings of the grand prix on one page.
    if (cup && lobby?.cup?.table.length && lobby.cup.phase !== "over") {
      panel.append(el("h2", "", raceTitle(cup.race, cup.races)), podium(final.racers), el("div", "field-label", "Grand Prix: Zwischenstand"), cupTable(lobby, -1), this.clock.root);
      this.timer = window.setTimeout(leave, RESULTS_MS);
      return;
    }
    panel.append(el("h2", "", cup ? raceTitle(cup.race, cup.races) : "Endstand"), podium(final.racers), standings(final, -1, "nicht im Ziel"));
    if (!cup) this.timer = window.setTimeout(leave, RESULTS_MS);
    else
      this.timer = window.setTimeout(() => {
        // By now everybody may have left, or something new is planned.
        if (!this.lobby?.cup?.complete) return leave();
        const best = this.lobby.cup.table[0].id;
        const racer = this.show?.race.start.entrants.findIndex((e) => e.userId === best) ?? -1;
        if (racer >= 0) this.show!.director.celebrate(racer);
        this.page!.dataset.ceremony = "yes";
        panel.replaceChildren(el("h2", "", "Siegerehrung"), cupPodium(this.lobby), cupTable(this.lobby, -1));
        this.timer = window.setTimeout(leave, CEREMONY_MS);
      }, TO_CEREMONY_MS);
  }

  // ---------- The screen itself ----------

  private addTools(): void {
    const full = button("Vollbild", "small", () => void document.documentElement.requestFullscreen().catch(() => undefined));
    const check = () => full.classList.toggle("hidden", !document.fullscreenEnabled || document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", check);
    check();
    const tools = el("div", "tv-tools");
    tools.append(this.hideCode, this.copyLink, full);
    document.body.append(tools);
    // Nobody needs the pointer or the buttons while watching.
    let idle = 0;
    const wake = () => {
      document.documentElement.classList.remove("idle");
      clearTimeout(idle);
      idle = window.setTimeout(() => document.documentElement.classList.add("idle"), 4000);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    wake();
  }

  private reload(): void {
    const before = Number(sessionStorage.getItem(RELOADED));
    if (Date.now() - before < RELOAD_PAUSE_MS) return void notice(this.ui, "Es gibt eine neue Version. Lade die Seite neu.", 3_600_000);
    sessionStorage.setItem(RELOADED, String(Date.now()));
    location.reload();
  }
}

/** Keeps the screen on, where the browser allows it (only over HTTPS). */
function stayAwake(): void {
  const ask = () => {
    if (document.visibilityState === "visible") void navigator.wakeLock?.request("screen").catch(() => undefined);
  };
  document.addEventListener("visibilitychange", ask);
  ask();
}
