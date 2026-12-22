import type { ApiError, ApiErrorCode } from "@mini-racer/protocol";
import { getToken } from "./token";

/** An answer of the server that says no. `message` can be shown as it is. */
export class ServerError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** The server cannot be reached. */
export class OfflineError extends Error {
  constructor() {
    super("Keine Verbindung zum Server.");
  }
}

let online = true;
const listeners = new Set<(online: boolean) => void>();

export const isOnline = () => online;

export function onConnection(fn: (online: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setOnline(v: boolean): void {
  if (online === v) return;
  online = v;
  for (const fn of listeners) fn(v);
}

export async function api<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  let res: Response;
  let text: string;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    text = await res.text();
  } catch {
    setOnline(false);
    throw new OfflineError();
  }
  let data: unknown = null;
  let readable = true;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    readable = false;
  }
  if (res.ok && readable) {
    setOnline(true);
    return data as T;
  }
  const err = data as ApiError | null;
  if (!err?.error) {
    // The proxy answers, but the game behind it does not.
    setOnline(false);
    throw new OfflineError();
  }
  setOnline(true);
  throw new ServerError(err.error, err.message);
}
