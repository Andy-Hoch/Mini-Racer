import { afterEach, beforeEach, expect, it, vi } from "vitest";

const KEY = "mini-racer.profile";
const SAVE = { coins: 7, owned: ["flitzer", "muscle"], tuning: { flitzer: { engine: 5 } }, paint: { flitzer: 1 } };
const store = new Map<string, string>();
const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const PROFILE = { id: 1, owned: ["flitzer"], maxTuning: {}, badges: {}, preferences: {} };
const answer = (status: number, body: object) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  store.clear();
  fetched.mockReset();
  vi.resetModules();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal("fetch", fetched);
  store.set(KEY, JSON.stringify(SAVE));
});
afterEach(() => vi.unstubAllGlobals());

async function signedIn() {
  const m = await import("../src/profile");
  fetched.mockReturnValueOnce(answer(200, { profile: PROFILE, version: "dev" }));
  await m.connect();
  return m;
}

it("sends the old save once and drops it only then", async () => {
  const { adoptOldSave, getProfile } = await signedIn();
  fetched.mockReturnValueOnce(answer(200, { ...PROFILE, owned: SAVE.owned }));
  expect(await adoptOldSave()).toBe(true);
  expect(JSON.parse(fetched.mock.lastCall![1].body as string)).toEqual({ owned: SAVE.owned, tuning: SAVE.tuning, paint: SAVE.paint });
  expect(getProfile().owned).toEqual(SAVE.owned);
  expect(store.has(KEY)).toBe(false);
  expect(await adoptOldSave()).toBe(false);
  expect(fetched).toHaveBeenCalledTimes(2);
});

it("keeps the save while offline, on errors and before anybody is signed in", async () => {
  const fresh = await import("../src/profile");
  expect(await fresh.adoptOldSave()).toBe(false);
  const { adoptOldSave } = await signedIn();
  fetched.mockReturnValueOnce(Promise.reject(new TypeError("offline")));
  expect(await adoptOldSave()).toBe(false);
  // A server that does not know the request yet.
  fetched.mockReturnValueOnce(answer(404, { error: "invalid", message: "" }));
  expect(await adoptOldSave()).toBe(false);
  expect(store.has(KEY)).toBe(true);
});

it("drops the save when the account already has one", async () => {
  const { adoptOldSave } = await signedIn();
  fetched.mockReturnValueOnce(answer(409, { error: "conflict", message: "" }));
  expect(await adoptOldSave()).toBe(false);
  expect(store.has(KEY)).toBe(false);
});
