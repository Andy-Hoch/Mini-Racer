import { readStored, writeStored } from "../storage";

/** The token by which the server recognises this player. It is the only key to the progress, so it never goes into a URL. */
const KEY = "mini-racer.token";
/** Without storage (private mode) the player lasts for this visit. */
let current: string | null = null;

export const getToken = (): string | null => readStored<string>(KEY) ?? current;

export function setToken(token: string | null): void {
  current = token;
  writeStored(KEY, token);
}
