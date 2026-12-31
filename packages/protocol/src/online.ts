import { CUP_MAX_RACES, CUP_MIN_RACES, type CarTuning, type RunResult } from "@mini-racer/sim";
import type { ApiErrorCode, Profile } from "./api";

/**
 * What client and server say to each other over the WebSocket: JSON for the
 * lobby, bytes for the race (keys pressed up, snapshots down).
 */

export const LOBBY_SIZE = 6;
/** Screens that may watch one lobby. */
export const MAX_TVS = 4;
export const CODE_LENGTH = 6;

/** Lobby codes are typed by hand: capitals, without spaces and dashes. */
export function cleanCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const code = v.toUpperCase().replace(/[\s-]/g, "");
  return code.length === CODE_LENGTH && /^[A-Z0-9]+$/.test(code) ? code : null;
}

export interface LobbyMember {
  id: number;
  name: string;
  carId: string;
  /** Paint of that car. */
  color: number;
  /** Sum of all tuning levels. */
  tuning: number;
  ready: boolean;
  /** False while the connection is gone (there is a moment to come back). */
  connected: boolean;
  /** Is driving in the race going on right now. */
  racing: boolean;
  /** Grands prix won. */
  cups: number;
}

export interface CupRow {
  /** User id of a member of the lobby. */
  id: number;
  points: number;
  /** Out of the last race. */
  gained: number;
  /** Place in every race so far; null: not there or not in the finish. */
  places: (number | null)[];
}

/** A grand prix: several races in a row with points. */
export interface CupState {
  tracks: string[];
  /** The race going on or the next one, counted from 0. */
  race: number;
  /**
   * planned: the host picks tracks. break: the next race starts by itself.
   * paused: the host stopped the clock. over: all driven, or ended early.
   */
  phase: "planned" | "racing" | "break" | "paused" | "over";
  /** Milliseconds until the next race, as of this message. In a break without it there are not enough drivers. */
  startsIn: number | null;
  /** Over, and every race was driven: there are trophies. */
  complete: boolean;
  /** The best first. Empty before the first result. */
  table: CupRow[];
}

export interface LobbyState {
  code: string;
  /** Nobody while a TV keeps an empty lobby open: the first driver to come takes over. */
  hostId: number | null;
  trackId: string;
  isPublic: boolean;
  racing: boolean;
  members: LobbyMember[];
  /** TVs watching. Everybody in the lobby can see that. */
  tvs: number;
  /** Null: single races. */
  cup: CupState | null;
}

/** One line in the list of public lobbies. */
export interface PublicLobby {
  code: string;
  host: string;
  trackId: string;
  players: number;
  racing: boolean;
}

export type ClientMessage =
  | { t: "create" }
  | { t: "join"; code: string }
  | { t: "leave" }
  | { t: "car"; carId: string }
  | { t: "ready"; ready: boolean }
  /** A single race on this track. */
  | { t: "track"; trackId: string }
  /** A grand prix on these tracks. */
  | { t: "cup"; tracks: string[] }
  /** Stops the clock between two races, or lets it go on. */
  | { t: "pause"; on: boolean }
  | { t: "endCup" }
  | { t: "public"; on: boolean }
  | { t: "kick"; id: number }
  | { t: "start" }
  | { t: "ping"; at: number };

/** What a TV may say: it belongs to nobody and only ever watches. */
export type TvMessage =
  /** Opens an empty lobby for others to join. */
  | { t: "open" }
  | { t: "watch"; code: string }
  | { t: "ping"; at: number };

export interface RaceEntrant {
  userId: number;
  name: string;
  carId: string;
  color: number;
  tuning: CarTuning;
  /** The treasure of this track still lies there for this driver. Only in a grand prix. */
  treasure: boolean;
}

export interface RaceStart {
  id: string;
  trackId: string;
  seed: number;
  /** In grid order; the index is the racer's id in the simulation. */
  entrants: RaceEntrant[];
  /** Your own index; -1 on a TV. */
  you: number;
  /** Which race of a grand prix this is, counted from 1. Null: a single race, without a fuel stop. */
  cup: { race: number; races: number } | null;
}

export interface Standing {
  racer: number;
  place: number;
  finishTime: number | null;
  bestLap: number | null;
}

export interface RaceResultMessage {
  t: "result";
  id: string;
  standings: Standing[];
  result: RunResult;
  xpBefore: number;
  profile: Profile;
}

/** The grand prix is over: how you did. Comes after the result of the last race. */
export interface CupResultMessage {
  t: "cup";
  place: number;
  /** Coins on top. */
  bonus: number;
  /** Place 1 to 3 with somebody behind. */
  trophy: boolean;
  profile: Profile;
}

/** You just found the treasure of the track. It is booked already. */
export interface TreasureMessage {
  t: "treasure";
  coins: number;
  profile: Profile;
}

export type ServerMessage =
  | { t: "lobby"; lobby: LobbyState }
  /** You are in no lobby (any more). */
  | { t: "out"; message: string | null }
  | { t: "error"; message: string }
  /** The connection is of no use; do not come back. */
  | { t: "bye"; error: ApiErrorCode; message: string }
  | { t: "race"; race: RaceStart }
  | RaceResultMessage
  | CupResultMessage
  | TreasureMessage
  /** The result as a TV gets it. */
  | { t: "standings"; id: string; standings: Standing[] }
  | { t: "pong"; at: number };

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const m = JSON.parse(text);
    return m && typeof m === "object" ? m : null;
  } catch {
    return null;
  }
}

/** Checks a message from a TV. Null: not one of ours. */
export function parseTvMessage(text: string): TvMessage | null {
  const m = parseObject(text);
  if (m?.t === "open") return { t: "open" };
  if (m?.t === "ping") return Number.isFinite(m.at) ? { t: "ping", at: m.at as number } : null;
  const code = m?.t === "watch" ? cleanCode(m.code) : null;
  return code ? { t: "watch", code } : null;
}

/** Checks a message from a browser. Null: not one of ours. */
export function parseClientMessage(text: string): ClientMessage | null {
  const m = parseObject(text);
  if (!m) return null;
  switch (m.t) {
    case "create":
    case "leave":
    case "start":
    case "endCup":
      return { t: m.t };
    case "join": {
      const code = cleanCode(m.code);
      return code ? { t: "join", code } : null;
    }
    case "car":
      return typeof m.carId === "string" ? { t: "car", carId: m.carId } : null;
    case "track":
      return typeof m.trackId === "string" ? { t: "track", trackId: m.trackId } : null;
    case "cup": {
      const { tracks } = m;
      if (!Array.isArray(tracks) || tracks.length < CUP_MIN_RACES || tracks.length > CUP_MAX_RACES) return null;
      return tracks.every((t) => typeof t === "string") ? { t: "cup", tracks: tracks as string[] } : null;
    }
    case "pause":
      return typeof m.on === "boolean" ? { t: "pause", on: m.on } : null;
    case "ready":
      return typeof m.ready === "boolean" ? { t: "ready", ready: m.ready } : null;
    case "public":
      return typeof m.on === "boolean" ? { t: "public", on: m.on } : null;
    case "kick":
      return Number.isInteger(m.id) ? { t: "kick", id: m.id as number } : null;
    case "ping":
      return Number.isFinite(m.at) ? { t: "ping", at: m.at as number } : null;
    default:
      return null;
  }
}

/** Most commands in one input message. */
export const MAX_INPUTS = 60;

/** Keys pressed in the ticks from `firstTick` on. */
export function encodeInputs(firstTick: number, commands: ArrayLike<number>): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(4 + commands.length);
  new DataView(out.buffer).setUint32(0, firstTick);
  out.set(commands, 4);
  return out;
}

export function decodeInputs(bytes: Uint8Array): { firstTick: number; commands: Uint8Array } | null {
  if (bytes.length < 5 || bytes.length > 4 + MAX_INPUTS) return null;
  return { firstTick: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0), commands: bytes.subarray(4) };
}

/**
 * A snapshot for one driver. `lead`: how many ticks ahead of it the newest
 * keys of this driver were, so the client can run just early enough.
 */
export function encodeFrame(lead: number, snapshot: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + snapshot.length);
  out[0] = Math.max(-128, Math.min(127, lead)) & 255;
  out.set(snapshot, 1);
  return out;
}

export function decodeFrame(bytes: Uint8Array): { lead: number; snapshot: Uint8Array } {
  return { lead: (bytes[0] << 24) >> 24, snapshot: bytes.subarray(1) };
}
