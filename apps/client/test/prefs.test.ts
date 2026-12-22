import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanPrefs, DEFAULT_PREFS, zoomOf } from "../src/prefs";

describe("preferences", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.resetModules();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("the top view stays the default, also for saves from before the chase view", () => {
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(cleanPrefs({ cameraZoom: 1.1 })).toEqual({ view: "top", cameraZoom: 1.1, chaseZoom: 1 });
  });

  it("repairs broken values", () => {
    expect(cleanPrefs({ view: "side", cameraZoom: 99, chaseZoom: "x" })).toEqual({ view: "top", cameraZoom: 1.4, chaseZoom: 1 });
  });

  it("remembers view and distance across a reload, each view with its own distance", async () => {
    const a = await import("../src/prefs");
    a.setPrefs({ view: "chase" });
    a.setPrefs({ chaseZoom: 1.3 });
    vi.resetModules();
    const b = await import("../src/prefs");
    expect(b.getPrefs()).toEqual({ view: "chase", cameraZoom: 0.75, chaseZoom: 1.3 });
    expect(zoomOf("chase", b.getPrefs())).toBe(1.3);
    expect(zoomOf("top", b.getPrefs())).toBe(0.75);
  });
});
