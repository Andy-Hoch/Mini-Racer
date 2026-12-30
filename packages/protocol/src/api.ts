import type { BadgeId, CarTuning, Difficulty, GameMode, RunResult, RunSetup } from "@mini-racer/sim";

/** What client and server say to each other over HTTP. */

export const NAME_MIN = 2;
export const NAME_MAX = 16;
export const PASSWORD_MIN = 8;

/** The name other players see: letters, digits and a few harmless signs. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = v.normalize("NFC").trim().replace(/\s+/g, " ");
  const n = [...name].length;
  return n >= NAME_MIN && n <= NAME_MAX && /^[\p{L}\p{M}\p{N} _.!-]+$/u.test(name) ? name : null;
}

/** Login names ignore upper and lower case. */
export function cleanUsername(v: unknown): string | null {
  return typeof v === "string" && /^[a-z0-9_.-]{3,20}$/i.test(v.trim()) ? v.trim().toLowerCase() : null;
}

/** Browsers cannot send headers with a WebSocket, so the token travels as a second subprotocol. */
export const WS_PROTOCOL = "mini-racer";
const TOKEN_PREFIX = "token.";
export const tokenProtocol = (token: string) => TOKEN_PREFIX + token;

/** The token in a request's headers, if there is one. */
export function tokenFrom(headers: { authorization?: string; "sec-websocket-protocol"?: string }): string | undefined {
  const bearer = headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (bearer) return bearer;
  const protocols = headers["sec-websocket-protocol"]?.split(",").map((p) => p.trim());
  return protocols?.find((p) => p.startsWith(TOKEN_PREFIX))?.slice(TOKEN_PREFIX.length);
}

export interface Preferences {
  /** Camera, see the client's prefs.ts. */
  prefs?: Record<string, string | number>;
  /** Last choices in the menu. */
  settings?: Record<string, string | number>;
}

/** The player's progress as the server knows it. */
export interface Profile {
  id: number;
  name: string;
  /** Set once the account is secured with a password. */
  username: string | null;
  coins: number;
  /** Experience points: only ever grow, unlock tracks. */
  xp: number;
  owned: string[];
  /** Premium tracks bought. */
  tracks: string[];
  /** Tuning levels fitted right now, by car: what the car races with. */
  tuning: Record<string, CarTuning>;
  /** Highest level paid for, by car. Anything up to it can be fitted for free. */
  maxTuning: Record<string, CarTuning>;
  paint: Record<string, number>;
  /** Best lap in seconds by "track:car", on whatever layout of the track. */
  records: Record<string, number>;
  /** Grands prix finished first, second and third. */
  trophies: [number, number, number];
  /** Steps won of each badge (see BADGES). */
  badges: Record<string, number>;
  preferences: Preferences;
}

/** What is taken over from a save of the time when progress lived in the browser. Nobody checked it: any field may be anything. */
export interface OldSave {
  owned?: unknown;
  /** Levels bought, by car. */
  tuning?: unknown;
  paint?: unknown;
}

/** Everything the client needs at start. */
export interface Me {
  profile: Profile;
  /** Rules version the server replays runs with. */
  version: string;
}

/** Answer to joining or signing in. */
export interface SignedIn extends Me {
  /** Proves who is asking from now on: "Authorization: Bearer …", or tokenProtocol() for the WebSocket. */
  token: string;
}

export interface StartRunRequest {
  mode: GameMode;
  trackId: string;
  carId: string;
  difficulty: Difficulty;
}

export interface StartedRun {
  id: string;
  setup: RunSetup;
}

export interface FinishedRun {
  result: RunResult;
  /** EP before this run, for the progress bar. */
  xpBefore: number;
  profile: Profile;
}

export interface SecuredAccount {
  profile: Profile;
  /** Shown exactly once: the only way back in without the password. */
  recoveryCode: string;
}

export interface RecoveredAccount extends SecuredAccount {
  token: string;
}

/** One of the first three places in a grand prix. */
export interface Trophy {
  place: number;
  races: number;
  /** Everybody who took part, the winner of the trophy included. */
  drivers: number;
  /** When it was won, ms since 1970. */
  at: number;
}

/** The player's best lap on one track. */
export interface TrackRecord {
  trackId: string;
  car: string;
  time: number;
  at: number;
  /** Among the best laps of all drivers there. */
  rank: number;
  drivers: number;
}

/** Any other record of the player: with another car, or on another layout of the track. */
export interface OtherRecord {
  /** May be a track or a car the game no longer has. */
  trackId: string;
  car: string;
  time: number;
  at: number;
}

export interface BadgeState {
  id: BadgeId;
  /** What counts towards the goals, as of now. */
  value: number;
  /** When each step was won, in order. */
  earned: number[];
}

/** The trophies page. */
export interface Awards {
  /** The newest first. */
  cups: Trophy[];
  records: TrackRecord[];
  /** Together with `records` everything there is, the fastest first. */
  others: OtherRecord[];
  badges: BadgeState[];
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  car: string;
  time: number;
}

/** Best lap per driver on one track, fastest first. */
export interface Leaderboard {
  entries: LeaderboardEntry[];
  /** The asking player's own line, also when it is further down. */
  me: LeaderboardEntry | null;
}

/** Codes the client reacts to; everything else just shows `message`. */
export type ApiErrorCode = "unauthorized" | "version" | "run_void" | "invalid" | "conflict" | "busy" | "rate" | "server";

export interface ApiError {
  error: ApiErrorCode;
  /** German, ready to show. */
  message: string;
}
