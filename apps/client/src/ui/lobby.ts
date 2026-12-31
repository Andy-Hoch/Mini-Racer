import { CODE_LENGTH, LOBBY_SIZE, type ClientMessage, type LobbyState, type PublicLobby } from "@mini-racer/protocol";
import { carById, CUP_MAX_RACES, CUP_MIN_RACES, drawTracks, MAX_TUNING_LEVEL, TRACKS, TUNING_PARTS } from "@mini-racer/sim";
import { api } from "../net/api";
import { canDrive, getProfile, owns, sortedCars, sortedTracks, trackUnlocked } from "../profile";
import { KARTS_ONLY, nextTrack, oneCar } from "../tracks";
import { CupPanel, cupTracks, FINAL_NOTE, FUEL_STOP, hasFuelStop } from "./cup";
import { button, dialog, form, type Dialog } from "./dialog";
import { el, esc, hex } from "./format";

const trackName = (id: string) => TRACKS.find((t) => t.id === id)?.name ?? id;

export interface HubActions {
  onCreate: () => void;
  onJoin: (code: string) => void;
  onBack: () => void;
}

/** Entrance to playing online: open a lobby, type a code, or pick a public one. */
export function showHub(root: HTMLElement, { onCreate, onJoin, onBack }: HubActions): Dialog {
  const d = dialog(root, "Online fahren", onBack);
  const create = button("Neue Lobby öffnen", "primary big", onCreate);
  const join = form([{ label: "Code von Freunden", name: "code", maxLength: CODE_LENGTH + 2 }], "Beitreten", async ({ code }) => {
    if (code.replace(/[\s-]/g, "").length !== CODE_LENGTH) throw new Error(`Der Code hat ${CODE_LENGTH} Zeichen.`);
    onJoin(code);
  });
  join.classList.add("join-form");
  join.querySelector("input")!.classList.add("code-input");
  const list = el("div", "public-lobbies");
  const last = el("div", "btn-col");
  last.append(button("📺 Als Fernseher zuschauen", "", () => location.assign("/tv")), button("Zurück", "", onBack));
  d.panel.append(create, join, el("div", "field-label spaced", "Öffentliche Lobbys"), list, last);

  let shown = "";
  const load = async () => {
    let lobbies: PublicLobby[] = [];
    try {
      lobbies = await api<PublicLobby[]>("GET", "/lobbies");
    } catch {
      // The banner tells about the missing connection.
    }
    const now = JSON.stringify(lobbies);
    if (now === shown) return;
    shown = now;
    list.replaceChildren(
      ...lobbies.map((l) => {
        const b = el("button", "lobby-row");
        b.type = "button";
        b.innerHTML = `<b>${esc(l.host)}</b><span>${trackName(l.trackId)}${l.racing ? " · fährt gerade" : ""}</span><span class="badge">${l.players}/${LOBBY_SIZE}</span>`;
        b.onclick = () => onJoin(l.code);
        return b;
      }),
    );
    if (!lobbies.length) list.append(el("p", "hint", "Gerade ist keine offen. Mach selbst eine auf und lade Freunde ein."));
  };
  void load();
  const timer = setInterval(load, 4000);
  create.focus();
  return {
    ...d,
    close: () => {
      clearInterval(timer);
      d.close();
    },
  };
}

export interface LobbyView {
  update: (l: LobbyState) => void;
  setConnected: (on: boolean) => void;
  close: () => void;
}

/** The lobby: who is here, which track, everybody's car, ready, go. */
export function showLobby(root: HTMLElement, first: LobbyState, send: (m: ClientMessage) => void, onLeave: () => void): LobbyView {
  const d = dialog(root, "Lobby");
  const myId = getProfile().id;
  let lobby = first;

  const invite = el("div", "invite");
  const code = el("div", "invite-code");
  code.textContent = first.code;
  const link = `${location.origin}/l/${first.code}`;
  const share = button("Link kopieren", "small primary", async () => {
    // Phones have a share sheet, elsewhere the clipboard is quicker.
    if (document.documentElement.classList.contains("touch") && navigator.share) {
      await navigator.share({ title: "Mini-Racer", text: "Fahr mit!", url: link }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      share.textContent = "Kopiert!";
    } catch {
      window.prompt("Einladungslink:", link);
    }
    setTimeout(() => (share.textContent = "Link kopieren"), 2000);
  });
  invite.append(el("span", "field-label", "Einladen"), code, share);

  const members = el("div", "members");
  members.setAttribute("aria-live", "polite");

  const picker = (label: string, options: [string, string, boolean][], onPick: (v: string) => void) => {
    const box = el("label", "pick");
    const select = el("select", "text-input");
    for (const [v, text, off] of options) {
      const o = new Option(text, v);
      o.disabled = off;
      select.append(o);
    }
    select.onchange = () => onPick(select.value);
    const caption = el("span", "field-label", label);
    box.append(caption, select);
    return { box, select, label: caption };
  };
  const car = picker("Dein Auto", sortedCars().filter((c) => canDrive(c.id)).map((c) => [c.id, owns(c.id) ? c.name : `🎁 ${c.name}`, false]), (carId) => send({ t: "car", carId }));
  const trackOptions = sortedTracks().map((t): [string, string, boolean] => [t.id, trackUnlocked(t.id) ? t.name : `🔒 ${t.name}`, !trackUnlocked(t.id)]);
  const cupOptions = trackOptions.map(([id, name, off]): [string, string, boolean] => [id, hasFuelStop(id) ? `${name} ${FUEL_STOP}` : name, off]);
  const track = picker("Strecke", trackOptions, (trackId) => send({ t: "track", trackId }));
  const picks = el("div", "picks");
  picks.append(track.box, car.box);

  const open = el("label", "check");
  const openBox = el("input");
  openBox.type = "checkbox";
  openBox.onchange = () => send({ t: "public", on: openBox.checked });
  open.append(openBox, el("span", "", "Öffentlich: Jeder kann diese Lobby finden"));

  // ---------- Single race or grand prix ----------

  const openTracks = TRACKS.filter((t) => trackUnlocked(t.id)).map((t) => t.id);
  const draw = (count: number) => send({ t: "cup", tracks: drawTracks(openTracks, count) });
  const mode = el("div", "seg lobby-mode");
  const single = button("Einzelrennen", "", () => send({ t: "track", trackId: lobby.trackId }));
  const grandPrix = button("Grand Prix", "", () => lobby.cup || draw(CUP_MIN_RACES));
  single.className = grandPrix.className = "";
  mode.append(single, grandPrix);
  const plan = el("div", "cup-plan");
  const score = new CupPanel(myId);

  /** The host's list of tracks to change. */
  const planner = (tracks: string[]): HTMLElement[] => {
    const change = (next: string[]) => send({ t: "cup", tracks: next });
    const rows = tracks.map((id, i) => {
      const last = i === tracks.length - 1;
      const { box, select } = picker(last ? `Finale · ${FINAL_NOTE}` : `Rennen ${i + 1}`, cupOptions, (v) => change(tracks.map((t, j) => (j === i ? v : t))));
      select.value = id;
      return box;
    });
    const tools = el("div", "btn-row cup-tools");
    const fewer = button("− Rennen", "small", () => change(tracks.slice(0, -1)));
    const unused = openTracks.filter((id) => !tracks.includes(id));
    const more = button("+ Rennen", "small", () => change([...tracks, ...drawTracks(unused.length ? unused : openTracks, 1)]));
    fewer.disabled = tracks.length <= CUP_MIN_RACES;
    more.disabled = tracks.length >= CUP_MAX_RACES;
    tools.append(fewer, more, button("🎲 Würfeln", "small", () => draw(tracks.length)));
    return [...rows, tools];
  };

  /** While a grand prix is on: the host may stop the clock or end it. */
  const clockTools = (paused: boolean): HTMLElement => {
    const row = el("div", "btn-row cup-tools");
    let sure = false;
    const end = button("Beenden", "small", () => {
      if (sure) return send({ t: "endCup" });
      sure = true;
      end.textContent = "Wirklich beenden?";
      setTimeout(() => {
        sure = false;
        end.textContent = "Beenden";
      }, 4000);
    });
    row.append(button(paused ? "Weiter" : "Anhalten", "small", () => send({ t: "pause", on: !paused })), end);
    return row;
  };

  let planShown = "";
  const renderPlan = (host: boolean) => {
    const { cup } = lobby;
    const running = cup !== null && cup.phase !== "planned" && cup.phase !== "over";
    mode.classList.toggle("hidden", !host || running || lobby.racing);
    single.classList.toggle("active", !cup);
    grandPrix.classList.toggle("active", cup !== null);
    single.setAttribute("aria-pressed", String(!cup));
    grandPrix.setAttribute("aria-pressed", String(cup !== null));
    // Only what changes the list: an open menu must not close because somebody got ready.
    const key = JSON.stringify([host, lobby.racing, cup && [cup.phase, cup.tracks, cup.race]]);
    if (key === planShown) return;
    planShown = key;
    const at = [...plan.querySelectorAll("select, button")].indexOf(document.activeElement!);
    plan.replaceChildren();
    if (!cup) return;
    if (host && !running && !lobby.racing) plan.append(...planner(cup.tracks));
    else {
      const list = cupTracks(cup);
      // Below the standings there is less room, and the clock names the next track.
      list.classList.toggle("compact", running);
      plan.append(list);
    }
    if (!running && cup.tracks.some(hasFuelStop)) plan.append(el("p", "hint", `${FUEL_STOP} Tankstopp: Der Tank reicht nicht bis ins Ziel. Fahrt nach Runde 1, 2 oder 3 einmal durch die Boxengasse.`));
    if (host && (cup.phase === "break" || cup.phase === "paused")) plan.append(clockTools(cup.phase === "paused"));
    if (at >= 0) plan.querySelectorAll<HTMLElement>("select, button")[at]?.focus();
  };

  const hint = el("p", "hint");
  hint.setAttribute("role", "status");
  const between = () => lobby.cup?.phase === "break" || lobby.cup?.phase === "paused";
  const go = button("", "primary", () => {
    const me = lobby.members.find((m) => m.id === myId)!;
    if (lobby.hostId === myId && !between()) send({ t: "start" });
    else send({ t: "ready", ready: !me.ready });
  });
  const row = el("div", "btn-row");
  row.append(button("Verlassen", "", onLeave), go);
  const tv = el("p", "hint");
  d.panel.append(invite, score.root, mode, plan, members, picks, open, tv, hint, row);

  const render = () => {
    const host = lobby.hostId === myId;
    const me = lobby.members.find((m) => m.id === myId);
    if (!me) return;
    const { cup } = lobby;
    const pausing = between();
    renderPlan(host);
    score.update(lobby);
    members.replaceChildren(
      ...lobby.members.map((m) => {
        const line = el("div", `member${m.id === myId ? " me" : ""}${m.connected ? "" : " away"}`);
        const state = !m.connected ? "Verbindung weg" : m.racing ? "fährt" : m.id === lobby.hostId && !pausing ? "leitet" : m.ready ? "bereit ✓" : "wartet";
        line.innerHTML =
          `<span class="swatch" style="background:${hex(m.color)}"></span>` +
          `<span class="member-name">${esc(m.name)}${m.cups ? ` <span class="cups" title="${m.cups}× Grand Prix gewonnen">🏆 ${m.cups}</span>` : ""}<small>${carById(m.carId).name}${m.tuning ? ` · Tuning ${m.tuning}/${MAX_TUNING_LEVEL * TUNING_PARTS.length}` : ""}</small></span>` +
          `<span class="badge${m.ready || (m.id === lobby.hostId && !pausing) ? "" : " soft"}">${state}</span>`;
        if (host && m.id !== myId) {
          const kick = button("✕", "small", () => send({ t: "kick", id: m.id }));
          kick.title = `${m.name} entfernen`;
          kick.setAttribute("aria-label", kick.title);
          line.append(kick);
        }
        return line;
      }),
    );
    car.select.value = me.carId;
    // The server puts everybody into a kart there and remembers what they had picked.
    const karts = oneCar(nextTrack(lobby));
    car.select.disabled = karts;
    car.label.textContent = karts ? `Dein Auto · ${KARTS_ONLY}` : "Dein Auto";
    // The host's track may still be locked for you; you may drive along anyway.
    track.select.value = lobby.trackId;
    track.select.disabled = !host;
    track.box.classList.toggle("hidden", cup !== null);
    picks.classList.toggle("one", cup !== null);
    // Between two races there is more important news.
    invite.classList.toggle("hidden", pausing);
    open.classList.toggle("hidden", pausing);
    tv.classList.toggle("hidden", pausing);
    openBox.checked = lobby.isPublic;
    openBox.disabled = !host;
    tv.innerHTML = lobby.tvs
      ? `📺 ${lobby.tvs === 1 ? "Ein Fernseher schaut" : `${lobby.tvs} Fernseher schauen`} zu`
      : `📺 Rennen auf dem Fernseher zeigen: dort <b>${esc(location.host)}/tv</b> öffnen und den Code eingeben.`;
    const others = lobby.members.filter((m) => m.id !== myId && m.connected);
    const waiting = others.filter((m) => !m.ready);
    if (pausing) {
      go.textContent = me.ready ? "Doch nicht bereit" : "Bereit";
      go.disabled = false;
      const all = [...waiting, ...(me.ready ? [] : [me])];
      hint.textContent = !me.ready
        ? `${karts ? "Auf der nächsten Strecke fahren alle Kart." : "Such dir ein Auto für die nächste Strecke aus."} Sind alle bereit, geht es früher los.`
        : all.length
          ? `Es fehlt noch: ${all.map((m) => m.name).join(", ")}`
          : "Alle bereit!";
    } else if (host) {
      go.textContent = !cup ? "Rennen starten" : cup.phase === "over" ? "Noch ein Grand Prix" : "Grand Prix starten";
      go.disabled = lobby.racing || !others.length || waiting.length > 0;
      hint.textContent = lobby.racing
        ? "Das Rennen läuft noch."
        : !others.length
          ? "Schick Freunden den Link. Ab zwei Fahrern geht es los."
          : waiting.length
            ? `Es fehlt noch: ${waiting.map((m) => m.name).join(", ")}`
            : "Alle bereit!";
    } else {
      go.textContent = me.ready ? "Doch nicht bereit" : "Bereit";
      go.disabled = false;
      hint.textContent = lobby.racing ? "Das Rennen läuft noch. Beim nächsten bist du dabei." : me.ready ? "Gleich geht es los." : "Sag Bescheid, wenn du bereit bist.";
    }
  };
  render();
  go.focus();
  return {
    update: (l) => {
      lobby = l;
      render();
    },
    // Leaving works without the server, too.
    setConnected: (on) => {
      for (const part of d.panel.children) if (part !== row) (part as HTMLElement).inert = !on;
      go.inert = !on;
    },
    close: () => {
      score.close();
      d.close();
    },
  };
}
