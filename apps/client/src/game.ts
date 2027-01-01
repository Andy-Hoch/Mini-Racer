import * as THREE from "three";
import {
  CARS,
  carById,
  carOn,
  CommandLog,
  createWorld,
  DIFFICULTY,
  DT,
  encodeCommand,
  ghostPose,
  lerpAngle,
  stepWorld,
  TRACKS,
  NO_TUNING,
  type Difficulty,
  type GameMode,
  type GhostLap,
  type Lighting,
  type RacerSetup,
  SoloRun,
  type Command,
  type Track,
  type World,
} from "@mini-racer/sim";
import { swayMode } from "./render/bodySway";
import { CarView } from "./render/carView";
import { Backdrop } from "./render/backdrop";
import { findCeilings } from "./render/ceilings";
import type { CeilingPoint } from "./render/chaseCamera";
import { ChaseCamera } from "./render/chaseCamera";
import { cutaway, makeCutaway } from "./render/cutaway";
import { FollowCamera } from "./render/followCamera";
import { PropsView } from "./render/propsView";
import { getPrefs, setPrefs, zoomOf, type ViewMode } from "./prefs";
import { Skidmarks } from "./render/skidmarks";
import { TrackView } from "./render/trackView";
import { WindLines } from "./render/windLines";
import { getTrack } from "./tracks";
import type { TvShow } from "./tv/show";
import { Duel, type DuelSetup } from "./duel";
import { Gamepads } from "./gamepad";
import { Keyboard, type KeySet } from "./input";
import { mergeInputs, TouchControls } from "./touch";
import { Hud, type HudActions } from "./ui/hud";
import type { OnlineRace } from "./net/onlineRace";
import { TreasureView } from "./render/treasure";
import { NameTags } from "./render/nameTags";
import type { Run } from "./runs";
import { esc, formatTime } from "./ui/format";

export { DIFFICULTY };
export type { Difficulty, GameMode };

/** Whose ghost it is, if not your own. */
export interface GhostRival {
  name: string;
  car: string;
}

export interface RaceSettings {
  mode: GameMode;
  trackId: string;
  carId: string;
  difficulty: Difficulty;
}

/** One driver in front of the screen: whom they drive, their cameras and their display. */
class Seat {
  playerId = -1;
  /** Both cameras follow all the time, so switching the view is instant. */
  readonly cam = new FollowCamera();
  readonly chase = new ChaseCamera();
  readonly hud: Hud;
  /** Wants to be put back on the track in the next tick. */
  reset = false;

  constructor(ui: HTMLElement, touchPads: HTMLElement, actions: Omit<HudActions, "reset">, canReset: () => boolean) {
    this.requestReset = () => {
      if (canReset()) this.reset = true;
    };
    this.hud = new Hud(ui, touchPads, { ...actions, reset: this.requestReset });
  }

  /** R, Enter, the controller or the button on touch screens. */
  readonly requestReset: () => void;

  bump(strength: number): void {
    this.cam.bump(strength);
    this.chase.bump(strength);
  }
}

export class Game {
  readonly keyboard = new Keyboard();
  private touch = new TouchControls();
  private pads = new Gamepads();
  /** The player crossed the finish line; the race around them goes on for a moment. */
  onFinish: (() => void) | null = null;
  onRaceEnd: (() => void) | null = null;
  onDuelEnd: ((duel: Duel) => void) | null = null;
  onPauseRequest: (() => void) | null = null;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  /** The second one is only taken in a duel. */
  private allSeats: [Seat, Seat];
  /** Who is driving right now, from left to right. */
  private seats: Seat[];
  private backdrop = new Backdrop();
  private view: ViewMode = "top";
  private sun: THREE.DirectionalLight;
  private hemi = new THREE.HemisphereLight(0xeaf6ff, 0x4a6b33, 1.6);

  private track: Track | null = null;
  private trackView: TrackView | null = null;
  private props: PropsView | null = null;
  /** Only for whoever plays online here, and only while there is something to find. */
  private treasure: TreasureView | null = null;
  private skid = new Skidmarks();
  private wind = new WindLines();

  private world: World | null = null;
  private views: CarView[] = [];
  private mode: "attract" | "race" | "watch" = "attract";
  private paused = false;
  private acc = 0;
  private last = performance.now();
  private ended = false;
  private lastSettings: RaceSettings | null = null;
  /** The single-player run being driven and what was pressed in it. */
  private run: SoloRun | null = null;
  private log = new CommandLog();
  /** The duel being driven. */
  private duel: Duel | null = null;
  /** The online race being driven. */
  private online: OnlineRace | null = null;
  /** The race a TV shows: nobody drives here. */
  private show: TvShow | null = null;
  /** A picture of it is drawn. */
  onShow: ((show: TvShow) => void) | null = null;
  private ceilings: CeilingPoint[] = [];
  private tags = new NameTags();
  /** Development: something else than the keyboard drives (tests). */
  driver: ((world: World, playerId: number) => Command) | null = null;

  // Time trial: the best lap drives along.
  private ghost: GhostLap | null = null;
  private ghostView: CarView | null = null;
  /** Somebody else's best lap drives along: it stays, however fast you are. */
  private rival: GhostRival | null = null;
  /** Record (track + car) at the start of the session, for the HUD and deltas. */
  private record: number | null = null;
  /** Which race of a grand prix is on. */
  private cup: string | null = null;
  /** True once the player set a new record in this session. */
  newRecord = false;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene.background = new THREE.Color(0x6fb04a);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.skid.group, this.wind.mesh, this.backdrop.mesh, this.tags.group);
    this.scene.fog = this.backdrop.fog;

    const actions = { toggleView: () => this.toggleView(), pause: () => this.requestPause() };
    const canReset = () => this.mode === "race" && !this.paused;
    this.allSeats = [new Seat(ui, this.touch.root, actions, canReset), new Seat(ui, document.createElement("div"), actions, canReset)];
    this.seats = [this.allSeats[0]];

    window.addEventListener("resize", () => this.resize());
    this.resize();

    this.keyboard.on("KeyR", () => this.seats[0].requestReset());
    this.keyboard.on("Enter", () => this.seats[1]?.requestReset());
    this.keyboard.on("Escape", () => this.requestPause());
    this.keyboard.on("KeyC", () => {
      if (this.mode === "race" && !this.ended) this.toggleView();
    });
    window.addEventListener("blur", () => this.pauseWhileAway());
    document.addEventListener("visibilitychange", () => document.hidden && this.pauseWhileAway());
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const applyCalm = () => {
      swayMode.calm = calm.matches;
      this.allSeats.forEach((s) => (s.chase.calm = calm.matches));
    };
    applyCalm();
    calm.addEventListener("change", applyCalm);
    this.applyZoom();
    this.setView(getPrefs().view);
    window.addEventListener(
      "wheel",
      (e) => {
        // Only in a race: in the menus the wheel scrolls.
        if (this.mode !== "race" || this.paused) return;
        this.setCameraZoom(zoomOf(this.view) * (e.deltaY > 0 ? 1.08 : 0.92));
      },
      { passive: true },
    );

    requestAnimationFrame(this.frame);
  }

  /** Camera distance of the current view; remembered for next time. */
  setCameraZoom(zoom: number): void {
    setPrefs(this.view === "chase" ? { chaseZoom: zoom } : { cameraZoom: zoom });
    this.applyZoom();
  }

  private applyZoom(): void {
    for (const s of this.allSeats) {
      s.cam.zoom = zoomOf("top");
      s.chase.zoom = zoomOf("chase");
    }
  }

  /** Switches the camera. Purely visual: the simulation never knows about it. */
  setView(view: ViewMode): void {
    this.useView(setPrefs({ view }).view);
  }

  private useView(view: ViewMode): void {
    this.view = view;
    const chase = this.view === "chase";
    this.backdrop.show(chase);
    cutaway.on.value = chase ? 1 : 0;
    // Close to the ground the shadows need to be finer, but not reach as far.
    const half = chase ? 80 : 110;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -half;
    sc.right = sc.top = half;
    sc.updateProjectionMatrix();
    for (const s of this.allSeats) s.hud.setView(this.view);
  }

  private requestPause(): void {
    if (this.mode === "race" && !this.ended) this.onPauseRequest?.();
  }

  /** Another window or tab is in front, nobody is driving. An online race does not wait. */
  private pauseWhileAway(): void {
    if (this.online || this.paused || this.run?.player.finished) return;
    this.requestPause();
  }

  toggleView(): void {
    this.setView(this.view === "chase" ? "top" : "chase");
  }

  get debugWorld(): World | null {
    return this.world;
  }

  /** The run being driven, with the recording for the server. */
  get currentRun(): { run: SoloRun; log: string } | null {
    return this.run && { run: this.run, log: this.log.encode() };
  }

  get isTimeTrial(): boolean {
    return this.mode === "race" && this.lastSettings?.mode === "timeTrial";
  }

  get recordTime(): number | null {
    return this.record;
  }

  get currentSettings(): RaceSettings | null {
    return this.lastSettings;
  }

  /** Test helper: advance the sim synchronously (works even when the tab is throttled). */
  debugAdvance(seconds: number): void {
    const ticks = Math.round(seconds / DT);
    for (let i = 0; i < ticks; i++) this.tick();
    this.acc = 0;
    for (const seat of this.seats) {
      const f = this.world!.racers[this.focusId(seat)];
      seat.cam.snap(f.state.x + f.state.vx * 0.5, f.state.y + f.state.vy * 0.5);
      seat.chase.cut();
    }
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.width = w;
    this.height = h;
    for (const s of this.seats) {
      s.cam.resize(w / this.seats.length, h);
      s.chase.resize(w / this.seats.length, h);
    }
    this.show?.camera.resize(w, h);
  }
  private width = 1;
  private height = 1;

  private loadTrack(trackId: string): Track {
    if (this.track?.def.id === trackId) return this.track;
    if (this.trackView) {
      this.scene.remove(this.trackView.group);
      this.trackView.dispose();
    }
    if (this.props) this.scene.remove(this.props.group);
    this.track = getTrack(trackId);
    this.trackView = new TrackView(this.track);
    this.props = new PropsView(this.track);
    this.scene.add(this.trackView.group, this.props.group);
    makeCutaway(this.trackView.group);
    makeCutaway(this.props.group);
    this.ceilings = findCeilings(this.track, this.props.group);
    for (const s of this.allSeats) s.chase.ceilings = this.ceilings;
    this.backdrop.setTheme(this.track.def.theme);
    this.skid.setTrack(this.track);
    const th = this.track.def.theme;
    this.scene.background = new THREE.Color(th.ground?.[0] ?? th.grass);
    this.applyLighting(th.lighting ?? "outdoor");
    return this.track;
  }

  private applyLighting(mode: Lighting): void {
    const L = {
      outdoor: { sky: 0xeaf6ff, floor: 0x4a6b33, hemi: 1.6, sun: 0xfff4e0, sunI: 2.6, exp: 1.05 },
      indoor: { sky: 0xfff8ee, floor: 0x8a7a66, hemi: 1.9, sun: 0xfff1dc, sunI: 2.0, exp: 1.0 },
      riviera: { sky: 0xe6f3ff, floor: 0xa8977c, hemi: 1.75, sun: 0xfff0d2, sunI: 2.9, exp: 1.0 },
      beach: { sky: 0xe4f4ff, floor: 0xcdb98a, hemi: 1.6, sun: 0xfff3dc, sunI: 2.8, exp: 0.98 },
      eifel: { sky: 0xe8f1f6, floor: 0x3f5a30, hemi: 1.65, sun: 0xfff0d8, sunI: 2.5, exp: 1.02 },
      kurpfalz: { sky: 0xeaf5ff, floor: 0x4f6538, hemi: 1.6, sun: 0xfff2da, sunI: 2.75, exp: 1.02 },
      sachsen: { sky: 0xe9f4fb, floor: 0x52703a, hemi: 1.65, sun: 0xfff1d6, sunI: 2.65, exp: 1.02 },
      erft: { sky: 0xeef4f8, floor: 0x4c6a34, hemi: 1.65, sun: 0xfff0d4, sunI: 2.65, exp: 1.03 },
      sandpit: { sky: 0xeaf6ff, floor: 0xc9a266, hemi: 1.55, sun: 0xfff1d4, sunI: 2.7, exp: 0.98 },
      farm: { sky: 0xe9f5ff, floor: 0x5c7a38, hemi: 1.6, sun: 0xfff0d0, sunI: 2.75, exp: 1.02 },
      cozy: { sky: 0xffe2c0, floor: 0x5a3a2a, hemi: 1.5, sun: 0xffc890, sunI: 1.8, exp: 0.95 },
    }[mode];
    this.hemi.color.setHex(L.sky);
    this.hemi.groundColor.setHex(L.floor);
    this.hemi.intensity = L.hemi;
    this.sun.color.setHex(L.sun);
    this.sun.intensity = L.sunI;
    this.renderer.toneMappingExposure = L.exp;
  }

  /** `playerIds`: who is driven here, from left to right. None behind the menu. */
  private setWorld(world: World, ...playerIds: number[]): void {
    for (const v of this.views) {
      this.scene.remove(v.group);
      v.dispose();
    }
    this.views = world.racers.map((r) => {
      const v = new CarView(r.car.shape, r.color, r.tuning);
      this.scene.add(v.group);
      v.update(r, 1, 0);
      return v;
    });
    // A rival right behind you must not hide your car in the chase view.
    // In a duel each car is the rival in one half of the screen.
    const split = playerIds.length > 1;
    if (playerIds.length) this.views.forEach((v, i) => (split || i !== playerIds[0]) && v.makeCutaway());
    if (this.ghostView) {
      this.scene.remove(this.ghostView.group);
      this.ghostView.dispose();
      this.ghostView = null;
    }
    this.treasure?.remove();
    this.treasure = null;
    this.ghost = null;
    this.run = null;
    this.duel = null;
    this.online = null;
    this.show = null;
    this.tags.clear();
    this.log = new CommandLog();
    this.newRecord = false;
    this.world = world;
    this.trackView?.openPitLane(world.fuelStop);
    this.touch.release();
    this.pads.clear();
    this.skid.clear();
    this.acc = 0;
    this.ended = false;
    this.seats = split ? [...this.allSeats] : [this.allSeats[0]];
    this.seats.forEach((seat, i) => {
      seat.playerId = playerIds[i] ?? -1;
      seat.reset = false;
      seat.hud.setSide(split ? (i === 0 ? "left" : "right") : null);
      const focus = world.racers[Math.max(0, seat.playerId)];
      seat.cam.snap(focus.state.x, focus.state.y);
      seat.chase.cut();
    });
    this.resize();
    this.attractFocus = { id: -1, until: 0 };
  }

  private showHud(on: boolean): void {
    for (const s of this.allSeats) s.hud.show(on && this.seats.includes(s));
  }

  /** The same message for everybody at this screen. */
  private announce(html: string, ms: number): void {
    for (const s of this.seats) s.hud.message(html, ms);
  }

  /** Computer-only race running behind the menu. */
  startAttract(): void {
    // Not the huge one: it would take its time on every visit.
    const tracks = TRACKS.filter((d) => !d.laps);
    const track = this.loadTrack(tracks[Math.floor(Math.random() * tracks.length)].id);
    const racers: RacerSetup[] = CARS.map((car, i) => ({
      name: car.name,
      isPlayer: false,
      car: carById(carOn(track.def, car.id)),
      color: car.defaultColor,
      aiSkill: 0.55 + (i % 3) * 0.15,
      // Behind the menu the cars show off some visible tuning.
      tuning: { ...NO_TUNING, engine: (i * 2) % 6, gearbox: (i * 3 + 1) % 6, tires: (i * 5 + 2) % 6 },
    }));
    const world = createWorld({ track, racers, totalLaps: 999, seed: Date.now() & 0xffff, skipCountdown: true });
    this.mode = "attract";
    this.lastSettings = null;
    this.paused = false;
    this.setWorld(world);
    this.showHud(false);
  }

  /** Starts a single-player run. `record` and `ghost`: the best lap so far. */
  startRun(s: RaceSettings, { setup }: Run, record: number | null, ghost: GhostLap | null, rival: GhostRival | null = null): void {
    const run = new SoloRun(setup, this.loadTrack(setup.trackId));
    this.lastSettings = s;
    this.mode = "race";
    this.paused = false;
    this.setWorld(run.world, run.playerId);
    this.run = run;
    this.record = record;
    this.ghost = ghost;
    this.rival = ghost && rival;
    this.ensureGhostView();
    this.showHud(true);
  }

  /** Starts a duel on a split screen. */
  startDuel(setup: DuelSetup): void {
    const duel = new Duel(setup, this.loadTrack(setup.trackId));
    this.lastSettings = null;
    this.mode = "race";
    this.paused = false;
    this.setWorld(duel.world, ...duel.players);
    this.duel = duel;
    this.record = null;
    this.showHud(true);
  }

  /** Starts an online race; the server decides when it is over. */
  startOnline(race: OnlineRace, record: number | null, cup: string | null = null): void {
    const { trackId, entrants, you } = race.start;
    this.loadTrack(trackId);
    this.lastSettings = { mode: "race", trackId, carId: entrants[you].carId, difficulty: "normal" };
    this.mode = "race";
    this.paused = false;
    this.setWorld(race.world, race.playerId);
    this.online = race;
    if (entrants[you].treasure) this.treasure = new TreasureView(this.scene, this.track!);
    entrants.forEach((e, i) => i !== you && this.tags.add(e.name, this.views[i].group));
    this.record = record;
    this.cup = cup;
    this.showHud(true);
  }

  /** Shows an online race on a TV; the director picks the pictures. */
  startShow(show: TvShow): void {
    const { world, start } = show.race;
    this.loadTrack(start.trackId);
    this.lastSettings = null;
    this.mode = "watch";
    this.paused = false;
    // Not the choice of whoever plays in this browser.
    this.useView("chase");
    this.setWorld(world);
    this.show = show;
    show.camera.ceilings = this.ceilings;
    show.camera.resize(this.width, this.height);
    start.entrants.forEach((e, i) => this.tags.add(e.name, this.views[i].group));
    this.showHud(false);
  }

  /** The race behind the pages of the TV mode, seen from behind the cars. */
  startTvAttract(): void {
    this.startAttract();
    this.useView("chase");
  }

  get inOnlineRace(): boolean {
    return this.online !== null;
  }

  /** Something special happened: said larger and longer than anything else. */
  congratulate(html: string): void {
    this.announce(html, 5500);
  }

  /** The result is in: the picture stands still behind it. */
  endOnline(): void {
    this.ended = true;
  }

  private ensureGhostView(): void {
    if (this.ghostView || !this.ghost || !this.run) return;
    const { carId, tuning } = this.rival ? { carId: this.rival.car, tuning: NO_TUNING } : this.run.setup;
    this.ghostView = new CarView(carById(carId).shape, 0xffffff, tuning);
    this.ghostView.makeGhost();
    this.ghostView.group.visible = false;
    this.scene.add(this.ghostView.group);
  }

  /** Lap finished by the player: records, ghost, message. */
  private onPlayerLap(final: boolean): void {
    const w = this.world!;
    const s = this.lastSettings!;
    const { hud, playerId } = this.seats[0];
    const me = w.racers[playerId];
    const last = me.lapTimes[me.lapTimes.length - 1];
    const before = this.record;
    const isRecord = before === null || last < before;
    if (isRecord) {
      this.record = last;
      this.newRecord = true;
    }
    const tt = s.mode === "timeTrial";
    const best = this.run?.ghost.best;
    if (tt && best && !this.rival && (!this.ghost || best.lapTime < this.ghost.lapTime)) {
      this.ghost = best;
      this.ensureGhostView();
    }

    let sub = "";
    if (isRecord) sub = "<small>Neuer Rekord!</small>";
    else if (tt && this.rival && this.ghost) {
      const gap = last - this.ghost.lapTime;
      sub = `<small>${gap < 0 ? "−" : "+"}${Math.abs(gap).toFixed(2)} s auf ${esc(this.rival.name)}</small>`;
    } else if (tt && before !== null) sub = `<small>+${(last - before).toFixed(2)} s</small>`;
    else if (last <= me.bestLap + 1e-9 && me.lapTimes.length > 1) sub = "<small>Schnellste Runde!</small>";
    if (final) return;
    const head = tt ? formatTime(last) : me.lap === w.totalLaps ? "Letzte Runde!" : `Runde ${me.lap}`;
    hud.message(`${head}${sub}`, 1800);
  }

  private duelTick(duel: Duel): void {
    if (duel.ended) return stepWorld(duel.world, {}, DT);
    duel.step(this.readKeys(0), this.readKeys(1));
    const w = duel.world;
    for (const e of w.events) {
      if (e.type === "go") this.announce('<div class="count go">LOS!</div>', 900);
      const seat = this.seats.find((s) => s.playerId === e.racer);
      if (!seat) continue;
      const me = w.racers[seat.playerId];
      if (e.type === "lap") {
        const fastest = me.lapTimes.length > 1 && me.lapTimes[me.lapTimes.length - 1] <= me.bestLap;
        seat.hud.message(`${me.lap === w.totalLaps ? "Letzte Runde!" : `Runde ${me.lap}`}${fastest ? "<small>Schnellste Runde!</small>" : ""}`, 1800);
      }
      if (e.type === "finish") seat.hud.message(w.finishOrder[0] === me.id ? "Sieg!" : "Ziel!<small>Platz 2</small>", 3000);
    }
    if (duel.ended) {
      this.ended = true;
      this.onDuelEnd?.(duel);
    }
  }

  /** Stops simulating and rendering while a full-screen view (the workshop) covers the game. */
  setSuspended(on: boolean): void {
    this.suspended = on;
  }
  private suspended = false;

  setPaused(on: boolean): void {
    this.touch.release();
    this.paused = on;
    this.last = performance.now();
  }

  /** What a driver presses, on whatever they are holding. */
  private readKeys(driver = 0): Command {
    const seat = this.seats[driver];
    const split = this.seats.length > 1;
    const keys: KeySet = !split ? "all" : driver === 0 ? "wasd" : "arrows";
    const inputs = [this.keyboard.read(keys), this.pads.read(driver)];
    if (!split) inputs.push(this.touch.read());
    const c = this.driver?.(this.world!, seat.playerId) ?? encodeCommand(mergeInputs(inputs), seat.reset);
    seat.reset = false;
    return c;
  }

  /** Buttons of the controllers that act once per press. */
  private pollPads(): void {
    if (this.mode !== "race") return;
    this.pads.poll(this.seats.length).forEach((pressed, i) => {
      if (pressed.reset) this.seats[i].requestReset();
      if (pressed.pause) this.requestPause();
    });
  }

  private tick(): void {
    const w = this.world!;
    if (this.show) {
      if (this.show.tick()) this.skid.update(w.racers);
      return;
    }
    if (this.online) {
      if (!this.ended) this.onlineTick(this.online);
      return;
    }
    if (this.duel) {
      this.duelTick(this.duel);
      this.skid.update(w.racers);
      this.shake(w);
      return;
    }
    // After the results the cars keep rolling behind them.
    if (this.run && !this.run.ended) {
      const c = this.readKeys();
      if (!this.run.player.finished) this.log.push(c);
      this.run.step(c);
    } else stepWorld(w, {}, DT);
    this.skid.update(w.racers);

    this.shake(w);
    for (const e of w.events) {
      if (this.mode !== "race") continue;
      const { hud, playerId } = this.seats[0];
      if (e.type === "go") hud.message('<div class="count go">LOS!</div>', 900);
      if (e.racer !== playerId) continue;
      const me = w.racers[playerId];
      if (e.type === "lap") this.onPlayerLap(false);
      if (e.type === "finish") {
        this.onPlayerLap(true);
        hud.message(`Ziel!<small>Platz ${me.place}${this.newRecord ? " · Neuer Rekord!" : ""}</small>`, 3000);
        this.onFinish?.();
      }
    }

    // Results once everyone is through, or a few seconds after the player finished.
    if (this.run?.ended && !this.ended) {
      this.ended = true;
      this.onRaceEnd?.();
    }
  }

  private shake(w: World): void {
    for (const e of w.events) {
      if (e.type !== "impact") continue;
      for (const seat of this.seats) if (e.racer === this.focusId(seat)) seat.bump(Math.min(0.9, (e.strength ?? 0) / 25));
    }
  }

  private onlineTick(race: OnlineRace): void {
    if (!race.tick(this.readKeys())) {
      // Nothing new from the server: stand still instead of driving into the unknown.
      for (const r of race.world.racers) Object.assign(r.prev, { x: r.state.x, y: r.state.y, heading: r.state.heading });
      this.announce("<small>Warte auf den Server …</small>", 300);
      return;
    }
    this.skid.update(race.world.racers);
    this.shake(race.world);
    for (const cue of race.cues.splice(0)) {
      if (cue === "go") this.announce('<div class="count go">LOS!</div>', 900);
      else if (cue === "lap") this.onPlayerLap(false);
      else {
        this.onPlayerLap(true);
        this.announce(`Ziel!<small>Platz ${race.player.place}${this.newRecord ? " · Neuer Rekord!" : ""}</small>`, 3000);
      }
    }
  }

  private focusId(seat: Seat): number {
    const w = this.world!;
    if (seat.playerId >= 0) return seat.playerId;
    const leader = w.racers.find((r) => r.place === 1)?.id ?? 0;
    if (this.view === "top") return leader;
    // Behind the menu the leaders keep swapping places: from behind the car, stay with one for a while.
    const a = this.attractFocus;
    if (a.id < 0 || w.time > a.until) {
      if (a.id !== leader) seat.chase.cut();
      this.attractFocus = { id: leader, until: w.time + 15 };
    }
    return this.attractFocus.id;
  }
  private attractFocus = { id: -1, until: 0 };

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    // Never negative: after a pause `last` can be slightly ahead of the frame time.
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    if (this.suspended || !this.world) return;

    this.pollPads();
    if (!this.paused) {
      this.acc += dt * (this.online?.pace ?? this.show?.race.pace ?? 1);
      while (this.acc >= DT) {
        this.tick();
        this.acc -= DT;
      }
    }
    const alpha = this.paused ? 1 : this.acc / DT;
    // A TV also shows the finish again in slow motion.
    const w = this.show?.world ?? this.world;

    w.racers.forEach((r, i) => this.views[i].update(r, alpha, this.paused ? 0 : dt));
    this.tags.update(this.view);
    if (this.ghostView && this.ghost) {
      const me = w.racers[this.seats[0].playerId];
      const ticks = (w.time - me.lapStart) / DT - 1 + alpha;
      const pose = me.lap >= 1 && w.phase === "racing" ? ghostPose(this.ghost, ticks) : null;
      this.ghostView.group.visible = pose !== null;
      if (pose) this.ghostView.setPose(pose.x, pose.y, pose.heading);
    }
    this.wind.update(w.racers, alpha, this.paused ? 0 : dt);
    this.props?.sync(w.props, alpha, this.paused ? 0 : dt);
    this.props?.update(
      // From behind, only what really covers the own car opens up (see cutaway).
      this.view === "chase" ? [] : w.racers.map((r) => r.state),
      dt,
    );
    this.trackView?.animate(now / 1000);
    if (this.online) this.treasure?.update(now / 1000, this.online.player);
    this.trackView?.roofs(this.seats.map((s) => w.racers[this.focusId(s)].state), this.view === "top", dt);
    this.skid.flush(this.renderer);
    if (this.show) return this.drawShow(this.show, alpha, dt);
    this.seats.forEach((seat, i) => this.drawSeat(seat, i, alpha, this.paused ? 0 : dt));
  };

  private drawShow(show: TvShow, alpha: number, dt: number): void {
    show.aim(alpha, dt);
    const { camera, target, focus } = show.camera;
    this.tags.updateFor(camera);
    this.light(camera, target, focus);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, this.width, this.height);
    this.renderer.render(this.scene, camera);
    this.onShow?.(show);
  }

  /** Moves everything along that depends on the camera. */
  private light(camera: THREE.Camera, t: { x: number; y: number }, focus: { x: number; y: number }): void {
    this.backdrop.follow(camera.position);
    cutaway.focus.value.set(focus.x, 0.9, -focus.y);
    this.sun.position.set(t.x - 40, 120, -t.y - 50);
    this.sun.target.position.set(t.x, 0, -t.y);
  }

  /** One driver's picture: the whole screen, or their half of it. */
  private drawSeat(seat: Seat, index: number, alpha: number, dt: number): void {
    const w = this.world!;
    const f = w.racers[this.focusId(seat)];
    const fx = f.prev.x + (f.state.x - f.prev.x) * alpha;
    const fy = f.prev.y + (f.state.y - f.prev.y) * alpha;
    seat.cam.update(fx, fy, f.state.vx, f.state.vy, dt);
    const heading = lerpAngle(f.prev.heading, f.state.heading, alpha);
    seat.chase.update({ x: fx, y: fy, heading, vx: f.state.vx, vy: f.state.vy }, dt);

    const { camera, target } = this.view === "chase" ? seat.chase : seat.cam;
    this.light(camera, target, { x: fx, y: fy });
    if (this.mode === "race") seat.hud.update(w, seat.playerId, { timeTrial: this.isTimeTrial, record: this.duel ? undefined : this.record, cup: this.online ? this.cup : null });

    const split = this.seats.length > 1;
    if (split) this.views.forEach((v, i) => v.setCutaway(i !== seat.playerId));
    const width = this.width / this.seats.length;
    this.renderer.setScissorTest(split);
    this.renderer.setScissor(index * width, 0, width, this.height);
    this.renderer.setViewport(index * width, 0, width, this.height);
    this.renderer.render(this.scene, camera);
  }
}
