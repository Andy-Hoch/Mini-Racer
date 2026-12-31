import type { CupResultMessage, LobbyState, RaceResultMessage, RaceStart, ServerMessage } from "@mini-racer/protocol";
import { newlyUnlocked } from "@mini-racer/sim";
import type { Game } from "./game";
import { OnlineRace } from "./net/onlineRace";
import { Socket } from "./net/socket";
import { getProfile, setProfile } from "./profile";
import { getRecord } from "./records";
import { getTrack } from "./tracks";
import { button, dialog, notice, type Dialog } from "./ui/dialog";
import { CupPanel, raceTitle, showCeremony } from "./ui/cup";
import { formatCoins } from "./ui/garage";
import { showResults } from "./ui/screens";
import { el } from "./ui/format";
import { showHub, showLobby, type LobbyView } from "./ui/lobby";

const CONNECTING = "Verbinde mit dem Server …";

/** Playing with others: from the invitation link through the lobby to the race and back. */
export class Online {
  private socket: Socket | null = null;
  private lobby: LobbyState | null = null;
  private race: OnlineRace | null = null;
  private view: LobbyView | null = null;
  private hub: Dialog | null = null;
  /** Shown until the server has let us in, so there is always a way back. */
  private connecting: (Dialog & { status: HTMLElement }) | null = null;
  private pause: Dialog | null = null;
  private closeResults: (() => void) | null = null;
  /** Standings of the grand prix under the results. */
  private score: CupPanel | null = null;
  /** How the grand prix ended for us, until it has been shown. */
  private prize: CupResultMessage | null = null;
  private ceremony: Dialog | null = null;
  /** Lobby to enter as soon as the line is open. */
  private wanted: string | null = null;

  constructor(
    private ui: HTMLElement,
    private game: Game,
    /** Back to the start page. */
    private home: () => void,
    private onOutdated: () => void,
  ) {}

  get active(): boolean {
    return this.socket !== null;
  }

  /** Opens the online page, or goes straight into a lobby. */
  open(code: string | null = null): void {
    if (this.socket) return;
    this.wanted = code;
    const socket = (this.socket = new Socket());
    socket.onMessage = (m) => this.take(m);
    socket.onFrame = (b) => {
      if (!this.race) return;
      this.race.rtt = socket.rtt;
      this.race.receive(b);
    };
    this.showConnecting();
    socket.onStatus = (on) => {
      this.view?.setConnected(on);
      if (this.connecting) this.connecting.status.textContent = on ? CONNECTING : "Keine Verbindung zum Server. Ich versuche es weiter …";
      if (!on && (this.lobby || this.hub)) notice(this.ui, "Verbindung unterbrochen, ich versuche es wieder …", 60_000);
      if (on) notice(this.ui, "", 0);
    };
  }

  private take(m: ServerMessage): void {
    switch (m.t) {
      case "lobby":
        // Still in an old lobby, but the link leads to another one.
        if (this.wanted && this.wanted !== m.lobby.code) return this.socket!.send({ t: "join", code: this.wanted });
        this.wanted = null;
        this.lobby = m.lobby;
        history.replaceState(null, "", `/l/${m.lobby.code}`);
        this.hub?.close();
        this.hub = null;
        this.score?.update(m.lobby);
        // Not in the last race, but in the standings: straight to the ceremony.
        if (this.prize && this.view) return this.openNext();
        if (this.ceremony) return;
        if (this.view) this.view.update(m.lobby);
        else if (!this.race && !this.closeResults) this.openLobby();
        return;
      case "race":
        return this.begin(m.race);
      case "result":
        return this.finish(m);
      case "treasure":
        setProfile(m.profile);
        return this.game.congratulate(`Glückwunsch!<small>Du hast den geheimen Coin gefunden</small><b class="treasure">+${formatCoins(m.coins)} Münzen</b>`);
      case "cup":
        setProfile(m.profile);
        this.prize = m;
        return;
      case "error":
        notice(this.ui, m.message);
        // The lobby of the link or from before the interruption is gone.
        if (!this.lobby && this.wanted) {
          this.wanted = null;
          // The answer ("out") opens the online page.
          this.socket!.send({ t: "leave" });
        }
        return;
      case "bye":
        this.shut();
        if (m.error === "version") this.onOutdated();
        else notice(this.ui, m.message, 10_000);
        return this.home();
      case "out": {
        const before = this.lobby?.code ?? this.wanted;
        this.lobby = null;
        this.race = null;
        if (m.message) {
          this.shut();
          notice(this.ui, m.message);
          return this.home();
        }
        this.dropScreens();
        // Away for too long: ask to get back in.
        if (before) {
          this.wanted = before;
          this.showConnecting();
          this.socket!.send({ t: "join", code: before });
        } else this.openHub();
      }
    }
  }

  private showConnecting(): void {
    if (this.connecting) return;
    const back = () => {
      this.shut();
      this.home();
    };
    const d = dialog(this.ui, "Online fahren", back);
    const status = el("p", "hint", CONNECTING);
    status.setAttribute("role", "status");
    const row = el("div", "btn-row");
    const leave = button("Zurück", "", back);
    row.append(leave);
    d.panel.append(status, row);
    this.connecting = { ...d, status };
    leave.focus();
  }

  private openHub(): void {
    this.dropScreens();
    history.replaceState(null, "", "/");
    if (this.game.inOnlineRace) this.game.startAttract();
    this.hub ??= showHub(this.ui, {
      onCreate: () => this.socket?.send({ t: "create" }),
      onJoin: (code) => {
        this.wanted = null;
        this.socket?.send({ t: "join", code });
      },
      onBack: () => {
        this.shut();
        this.home();
      },
    });
  }

  private openLobby(): void {
    this.dropScreens();
    if (this.game.inOnlineRace) this.game.startAttract();
    this.view = showLobby(this.ui, this.lobby!, (m) => this.socket?.send(m), () => this.leave());
  }

  /** After the results: the ceremony if the grand prix is over, otherwise the lobby. */
  private openNext(): void {
    const { lobby, prize } = this;
    if (!lobby) return this.leave();
    this.prize = null;
    if (!prize || lobby.cup?.phase !== "over") return this.openLobby();
    this.dropScreens();
    this.ceremony = showCeremony(this.ui, lobby, getProfile().id, prize, () => this.openLobby());
  }

  private begin(start: RaceStart): void {
    // The same race again: the connection was gone for a moment.
    if (this.race?.start.id === start.id) return;
    this.dropScreens();
    this.prize = null;
    const { carId } = start.entrants[start.you];
    const race = new OnlineRace(start, getTrack(start.trackId), (tick, commands) => this.socket?.sendInputs(tick, commands));
    race.rtt = this.socket!.rtt;
    this.race = race;
    this.game.startOnline(race, getRecord(start.trackId, carId), start.cup && raceTitle(start.cup.race, start.cup.races));
  }

  /** Esc in an online race: it goes on meanwhile. */
  pauseRequested(): void {
    if (this.pause || !this.race) return;
    const close = () => {
      this.pause?.close();
      this.pause = null;
    };
    this.pause = dialog(this.ui, "Das Rennen läuft weiter", close);
    const col = this.pause.panel.appendChild(document.createElement("div"));
    col.className = "btn-col";
    const go = button("Weiterfahren", "primary", close);
    col.append(go, button("Rennen verlassen", "", () => this.leave()));
    go.focus();
  }

  private finish(m: RaceResultMessage): void {
    const race = this.race;
    setProfile(m.profile);
    if (!race || race.start.id !== m.id) return;
    this.race = null;
    this.dropScreens();
    this.game.endOnline();
    for (const s of m.standings) {
      const r = race.world.racers[s.racer];
      r.place = s.place;
      r.finished = s.finishTime !== null;
      r.finishTime = s.finishTime ?? 0;
      r.bestLap = s.bestLap ?? Infinity;
    }
    const { reward, xp } = m.result;
    const { cup } = race.start;
    if (cup) this.score = new CupPanel(m.profile.id);
    this.closeResults = showResults(
      this.ui,
      race.world,
      race.playerId,
      {
        reward,
        xp: { before: m.xpBefore, gained: xp, unlocked: newlyUnlocked(m.xpBefore, xp) },
        sent: Promise.resolve(),
      },
      () => {
        this.closeResults = null;
        this.openNext();
      },
      () => this.leave(),
      { again: !cup ? "Zur Lobby" : cup.race === cup.races ? "Zur Siegerehrung" : "Weiter", menu: "Verlassen", unfinished: "nicht im Ziel" },
      undefined,
      this.score?.root,
    );
  }

  private leave(): void {
    this.socket?.send({ t: "leave" });
    this.shut();
    this.home();
  }

  private dropScreens(): void {
    this.view?.close();
    this.hub?.close();
    this.connecting?.close();
    this.pause?.close();
    this.closeResults?.();
    this.score?.close();
    this.ceremony?.close();
    this.view = this.hub = this.connecting = this.pause = this.closeResults = this.score = this.ceremony = null;
  }

  private shut(): void {
    this.dropScreens();
    // Nobody is trying to reconnect any more.
    notice(this.ui, "", 0);
    this.socket?.close();
    this.socket = null;
    this.lobby = this.race = this.prize = null;
    this.wanted = null;
    history.replaceState(null, "", "/");
  }
}
