import { CODE_LENGTH, LOBBY_SIZE, type ClientMessage, type LobbyState, type PublicLobby } from "@mini-racer/protocol";
import { CARS, carById, MAX_TUNING_LEVEL, TRACKS, TUNING_PARTS } from "@mini-racer/sim";
import { api } from "../net/api";
import { canDrive, getProfile, owns, trackUnlocked } from "../profile";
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
    box.append(el("span", "field-label", label), select);
    return { box, select };
  };
  const car = picker("Dein Auto", CARS.filter((c) => canDrive(c.id)).map((c) => [c.id, owns(c.id) ? c.name : `🎁 ${c.name}`, false]), (carId) => send({ t: "car", carId }));
  const track = picker("Strecke", TRACKS.map((t) => [t.id, trackUnlocked(t.id) ? t.name : `🔒 ${t.name}`, !trackUnlocked(t.id)]), (trackId) =>
    send({ t: "track", trackId }),
  );
  const picks = el("div", "picks");
  picks.append(track.box, car.box);

  const open = el("label", "check");
  const openBox = el("input");
  openBox.type = "checkbox";
  openBox.onchange = () => send({ t: "public", on: openBox.checked });
  open.append(openBox, el("span", "", "Öffentlich: Jeder kann diese Lobby finden"));

  const hint = el("p", "hint");
  hint.setAttribute("role", "status");
  const go = button("", "primary", () => {
    const me = lobby.members.find((m) => m.id === myId)!;
    if (lobby.hostId === myId) send({ t: "start" });
    else send({ t: "ready", ready: !me.ready });
  });
  const row = el("div", "btn-row");
  row.append(button("Verlassen", "", onLeave), go);
  const tv = el("p", "hint");
  d.panel.append(invite, members, picks, open, tv, hint, row);

  const render = () => {
    const host = lobby.hostId === myId;
    const me = lobby.members.find((m) => m.id === myId);
    if (!me) return;
    members.replaceChildren(
      ...lobby.members.map((m) => {
        const line = el("div", `member${m.id === myId ? " me" : ""}${m.connected ? "" : " away"}`);
        const state = !m.connected ? "Verbindung weg" : m.racing ? "fährt" : m.id === lobby.hostId ? "leitet" : m.ready ? "bereit ✓" : "wartet";
        line.innerHTML =
          `<span class="swatch" style="background:${hex(m.color)}"></span>` +
          `<span class="member-name">${esc(m.name)}<small>${carById(m.carId).name}${m.tuning ? ` · Tuning ${m.tuning}/${MAX_TUNING_LEVEL * TUNING_PARTS.length}` : ""}</small></span>` +
          `<span class="badge${m.ready || m.id === lobby.hostId ? "" : " soft"}">${state}</span>`;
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
    // The host's track may still be locked for you; you may drive along anyway.
    track.select.value = lobby.trackId;
    track.select.disabled = !host;
    openBox.checked = lobby.isPublic;
    openBox.disabled = !host;
    tv.innerHTML = lobby.tvs
      ? `📺 ${lobby.tvs === 1 ? "Ein Fernseher schaut" : `${lobby.tvs} Fernseher schauen`} zu`
      : `📺 Rennen auf dem Fernseher zeigen: dort <b>${esc(location.host)}/tv</b> öffnen und den Code eingeben.`;
    const others = lobby.members.filter((m) => m.id !== myId && m.connected);
    const waiting = others.filter((m) => !m.ready);
    if (host) {
      go.textContent = "Rennen starten";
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
    setConnected: (on) => (d.panel.inert = !on),
    close: d.close,
  };
}
