import { expect, it } from "vitest";
import type { Awards, RaceStart } from "@mini-racer/protocol";
import { cupBonus, START_COINS } from "@mini-racer/sim";
import { Browser, clock, db, go, lobbyOf, sleep, SPEED, Tv } from "./onlineHelpers";

const THREE = ["kinderzimmer", "kinderzimmer", "kinderzimmer"];
/** The race of the grand prix a browser is in, 0 before the first. */
const raceNo = (b: { race: { start: RaceStart } | null }) => b.race?.start.cup?.race ?? 0;

it("Grand Prix: drei Rennen mit TV bis zu Bonus, Pokal und Revanche", async () => {
  const a = new Browser("Anna");
  const [host, code] = await lobbyOf(a);
  const tv = await new Tv().open();
  await tv.say({ t: "watch", code }).until(() => tv.lobby);

  // Only the host, only open tracks, only three to five of them.
  a.say({ t: "cup", tracks: THREE });
  expect(await a.error()).toContain("leitet");
  host.say({ t: "cup", tracks: ["kinderzimmer", "waldpark", "kinderzimmer"] });
  expect(await host.error()).toContain("gesperrt");
  for (const n of [2, 6]) host.say({ t: "cup", tracks: Array(n).fill("kinderzimmer") });
  host.say({ t: "cup", tracks: THREE });
  await tv.until(() => tv.lobby!.cup);
  expect(tv.lobby!.cup).toEqual({ tracks: THREE, race: 0, phase: "planned", startsIn: null, complete: false, table: [] });

  await go(host, a);
  await tv.until(() => tv.race);
  expect([host, a, tv].map((b) => b.race!.start.cup)).toEqual(Array(3).fill({ race: 1, races: 3 }));
  host.say({ t: "track", trackId: "kinderzimmer" });
  expect(await host.until(() => host.seen.findLast((m) => m.t === "error" && m.message.includes("läuft schon")))).toBeTruthy();

  // Break: both are ready at once, but the TV gets its 20 seconds.
  await a.until(() => a.lobby!.cup!.phase === "break", 60_000);
  let since = clock();
  expect(a.lobby!.cup!.table.map((r) => r.points)).toEqual([10, 7]);
  expect(a.lobby!.cup!.startsIn).toBeGreaterThan(25_000);
  for (const b of [host, a]) b.say({ t: "ready", ready: true });
  await a.until(() => raceNo(a) === 2, 10_000);
  expect(clock() - since).toBeGreaterThan(19_000);
  expect(clock() - since).toBeLessThan(28_000);

  // Break: Cleo joins, the host stops the clock and lets it go on. Nobody is ready, it starts all the same.
  await a.until(() => a.lobby!.cup!.phase === "break", 60_000);
  const c = await new Browser("Cleo").open();
  await c.say({ t: "join", code }).until(() => c.lobby);
  expect(c.lobby!.cup!.table[2]).toMatchObject({ id: c.lobby!.members[2].id, points: 0, places: [] });
  a.say({ t: "pause", on: true });
  await sleep(50);
  expect(a.lobby!.cup!.phase).toBe("break");
  host.say({ t: "pause", on: true });
  await a.until(() => a.lobby!.cup!.phase === "paused");
  await sleep(31_000 / SPEED);
  expect(raceNo(a)).toBe(2);
  host.say({ t: "pause", on: false });
  since = clock();
  for (const b of [host, a, c, tv]) await b.until(() => raceNo(b) === 3);
  expect(clock() - since).toBeGreaterThan(9000);

  // The end: bonus and trophies, booked once.
  for (const b of [host, a, c]) await b.until(() => b.cup, 60_000);
  await tv.until(() => tv.lobby!.cup!.phase === "over");
  const { complete, table } = tv.lobby!.cup!;
  expect(complete).toBe(true);
  expect(table.map((r) => r.gained).sort((x, y) => y - x)).toEqual([20, 14, 10]);
  for (const b of [host, a, c]) {
    const id = b.cup!.profile.id;
    const place = table.findIndex((r) => r.id === id) + 1;
    const bonus = cupBonus(place, 3, 3);
    expect(b.cup).toMatchObject({ place, bonus, trophy: place < 3 });
    const { cups, badges } = (await b.player.call("GET", "/me/awards")).body as Awards;
    const swept = table[place - 1].places.every((p) => p === 1);
    expect(badges.find((x) => x.id === "durchmarsch")!.earned).toHaveLength(swept ? 1 : 0);
    expect(b.cup!.profile.badges.durchmarsch).toBe(swept ? 1 : undefined);
    expect(cups).toEqual(place < 3 ? [{ place, races: 3, drivers: 3, at: expect.any(Number) }] : []);
    expect(b.cup!.profile.trophies).toEqual([1, 2, 3].map((p) => (p === place && p < 3 ? 1 : 0)));
    const won = db.prepare("SELECT SUM(coins) AS n FROM race_results WHERE user_id = ?").get(id) as { n: number };
    expect(b.cup!.profile.coins).toBe(START_COINS + won.n + bonus);
    expect(db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE user_id = ? AND reason LIKE 'cup:%'").get(id)).toEqual({ n: bonus ? 1 : 0 });
  }
  expect(tv.lobby!.members.find((m) => m.id === table[0].id)!.cups).toBe(1);
  expect(db.prepare("SELECT place, races, drivers FROM trophies ORDER BY place").all()).toEqual([1, 2].map((place) => ({ place, races: 3, drivers: 3 })));

  // Once more on the same tracks, from zero.
  const last = host.race!.start.id;
  for (const b of [a, c]) b.say({ t: "ready", ready: true });
  await host.until(() => host.lobby!.members.filter((m) => m.ready).length === 2);
  host.say({ t: "start" });
  await host.until(() => host.race!.start.id !== last);
  expect(raceNo(host)).toBe(1);
  await host.until(() => host.lobby!.cup!.phase === "racing");
  expect(host.lobby!.cup!.table).toEqual([]);
}, 200_000);

it("Grand Prix: Hostwechsel, gehen und wiederkommen, zu wenige Fahrer, vorzeitiges Ende", async () => {
  const a = new Browser("Anna");
  const [host, code] = await lobbyOf(a);
  db.prepare("UPDATE users SET xp = 200 WHERE id = ?").run(host.lobby!.hostId);
  const tracks = ["kinderzimmer", "kueche", "kinderzimmer", "kinderzimmer"];
  await host.say({ t: "cup", tracks }).until(() => host.lobby!.cup);
  await go(host, a);
  await a.until(() => a.lobby!.cup!.phase === "break", 60_000);
  const { table } = a.lobby!.cup!;
  const me = a.result!.profile.id;

  // The host leaves: Anna leads now. The kitchen, locked for her, stays, but alone nothing starts.
  host.say({ t: "leave" });
  await a.until(() => a.lobby!.hostId === me);
  expect(a.lobby).toMatchObject({ trackId: "kueche", cup: { tracks, phase: "break", startsIn: null } });
  a.say({ t: "ready", ready: true });
  await sleep(31_000 / SPEED);
  expect(raceNo(a)).toBe(1);

  // Back again: with the old points, and the clock runs.
  await host.say({ t: "join", code }).until(() => host.lobby?.code === code);
  expect(host.lobby!.cup!.table.map((r) => [r.id, r.points])).toEqual(table.map((r) => [r.id, r.points]));
  expect(host.lobby!.cup!.startsIn).toBeGreaterThan(5000);
  // The line breaks: the clock stops again and goes on after the return.
  host.ws.terminate();
  await a.until(() => a.lobby!.cup!.startsIn === null);
  await host.open();
  await a.until(() => a.lobby!.cup!.startsIn);
  await host.until(() => raceNo(host) === 2);
  expect(host.race!.start.trackId).toBe("kueche");

  // Ending it is up to Anna, and only between two races. No bonus then.
  a.say({ t: "endCup" });
  host.say({ t: "leave" });
  await a.until(() => a.lobby!.cup!.phase === "break", 60_000);
  await host.say({ t: "join", code }).until(() => host.lobby?.code === code);
  host.say({ t: "endCup" });
  await sleep(50);
  expect(a.lobby!.cup!.phase).toBe("break");
  a.say({ t: "endCup" });
  await host.until(() => host.lobby!.cup!.phase === "over");
  expect(host.lobby!.cup).toMatchObject({ complete: false, startsIn: null });
  expect(a.cup).toBeNull();
  expect(db.prepare("SELECT (SELECT COUNT(*) FROM trophies) + (SELECT COUNT(*) FROM ledger WHERE reason LIKE 'cup:%') AS n").get()).toEqual({ n: 0 });

  // Once more: the kitchen is not open for Anna, so she has to look again.
  host.say({ t: "ready", ready: true });
  await a.until(() => a.lobby!.members.find((m) => m.id !== me)!.ready);
  a.say({ t: "start" });
  expect(await a.error()).toContain("Nicht alle Strecken");
  expect(a.lobby!.cup).toMatchObject({ phase: "planned", tracks: ["kinderzimmer", "kinderzimmer", "kinderzimmer", "kinderzimmer"] });
  // Back to single races.
  await a.say({ t: "track", trackId: "kinderzimmer" }).until(() => a.lobby!.cup === null);
}, 120_000);
