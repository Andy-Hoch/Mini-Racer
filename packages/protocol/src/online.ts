import type { CarTuning, RunResult } from "@mini-racer/sim";
import type { ApiErrorCode, Profile } from "./api";

/**
 * What client and server say to each other over the WebSocket: JSON for the
 * lobby, bytes for the race (keys pressed up, snapshots down).
 */

export const LOBBY_SIZE = 6;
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
}

export interface LobbyState {
  code: string;
  hostId: number;
  trackId: string;
  isPublic: boolean;
  racing: boolean;
  members: LobbyMember[];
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
  | { t: "track"; trackId: string }
  | { t: "public"; on: boolean }
  | { t: "kick"; id: number }
  | { t: "start" }
  | { t: "ping"; at: number };

export interface RaceEntrant {
  userId: number;
  name: string;
  carId: string;
  color: number;
  tuning: CarTuning;
}

export interface RaceStart {
  id: string;
  trackId: string;
  seed: number;
  /** In grid order; the index is the racer's id in the simulation. */
  entrants: RaceEntrant[];
  /** Your own index. */
  you: number;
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

export type ServerMessage =
  | { t: "lobby"; lobby: LobbyState }
  /** You are in no lobby (any more). */
  | { t: "out"; message: string | null }
  | { t: "error"; message: string }
  /** The connection is of no use; do not come back. */
  | { t: "bye"; error: ApiErrorCode; message: string }
  | { t: "race"; race: RaceStart }
  | RaceResultMessage
  | { t: "pong"; at: number };

/** Checks a message from a browser. Null: not one of ours. */
export function parseClientMessage(text: string): ClientMessage | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!m || typeof m !== "object") return null;
  switch (m.t) {
    case "create":
    case "leave":
    case "start":
      return { t: m.t };
    case "join": {
      const code = cleanCode(m.code);
      return code ? { t: "join", code } : null;
    }
    case "car":
      return typeof m.carId === "string" ? { t: "car", carId: m.carId } : null;
    case "track":
      return typeof m.trackId === "string" ? { t: "track", trackId: m.trackId } : null;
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
