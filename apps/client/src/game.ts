import * as THREE from "three";
import {
  CARS,
  carById,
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
import { CarView } from "./render/carView";
import { Backdrop } from "./render/backdrop";
import { findCeilings } from "./render/ceilings";
import { ChaseCamera } from "./render/chaseCamera";
import { cutaway, makeCutaway } from "./render/cutaway";
import { FollowCamera } from "./render/followCamera";
import { PropsView } from "./render/propsView";
import { getPrefs, setPrefs, zoomOf, type ViewMode } from "./prefs";
import { Skidmarks } from "./render/skidmarks";
import { TrackView } from "./render/trackView";
import { WindLines } from "./render/windLines";
import { getTrack } from "./tracks";
import { Keyboard } from "./input";
import { mergeInputs, TouchControls } from "./touch";
import { Hud } from "./ui/hud";
import type { OnlineRace } from "./net/onlineRace";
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

export class Game {
  readonly keyboard = new Keyboard();
  private touch = new TouchControls();
  /** The player crossed the finish line; the race around them goes on for a moment. */
  onFinish: (() => void) | null = null;
  onRaceEnd: (() => void) | null = null;
  onPauseRequest: (() => void) | null = null;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  /** Both cameras follow all the time, so switching the view is instant. */
  private cam = new FollowCamera();
  private chase = new ChaseCamera();
  private backdrop = new Backdrop();
  private view: ViewMode = "top";
  private sun: THREE.DirectionalLight;
  private hemi = new THREE.HemisphereLight(0xeaf6ff, 0x4a6b33, 1.6);
  private hud: Hud;

  private track: Track | null = null;
  private trackView: TrackView | null = null;
  private props: PropsView | null = null;
  private skid = new Skidmarks();
  private wind = new WindLines();

  private world: World | null = null;
  private views: CarView[] = [];
  private playerId = -1;
  private mode: "attract" | "race" = "attract";
  private paused = false;
  private acc = 0;
  private last = performance.now();
  private ended = false;
  private lastSettings: RaceSettings | null = null;
  /** The single-player run being driven and what was pressed in it. */
  private run: SoloRun | null = null;
  private log = new CommandLog();
  /** The online race being driven. */
  private online: OnlineRace | null = null;
  private tags = new NameTags();
  private resetRequested = false;
  /** Development: something else than the keyboard drives (tests). */
  driver: ((world: World, playerId: number) => Command) | null = null;

  // Time trial: the best lap drives along.
  private ghost: GhostLap | null = null;
  private ghostView: CarView | null = null;
  /** Somebody else's best lap drives along: it stays, however fast you are. */
  private rival: GhostRival | null = null;
  /** Record (track + car) at the start of the session, for the HUD and deltas. */
  private record: number | null = null;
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

    this.hud = new Hud(ui, this.touch.root, {
      toggleView: () => this.toggleView(),
      reset: () => this.resetPlayer(),
      pause: () => this.requestPause(),
    });

    window.addEventListener("resize", () => this.resize());
    this.resize();

    this.keyboard.on("KeyR", () => this.resetPlayer());
    this.keyboard.on("Escape", () => this.requestPause());
    this.keyboard.on("KeyC", () => {
      if (this.mode === "race" && !this.ended) this.toggleView();
    });
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.chase.calm = calm.matches;
    calm.addEventListener("change", () => (this.chase.calm = calm.matches));
    this.cam.zoom = zoomOf("top");
    this.chase.zoom = zoomOf("chase");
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
    const p = setPrefs(this.view === "chase" ? { chaseZoom: zoom } : { cameraZoom: zoom });
    this.cam.zoom = zoomOf("top", p);
    this.chase.zoom = zoomOf("chase", p);
  }

  /** Switches the camera. Purely visual: the simulation never knows about it. */
  setView(view: ViewMode): void {
    this.view = setPrefs({ view }).view;
    const chase = this.view === "chase";
    this.backdrop.show(chase);
    cutaway.on.value = chase ? 1 : 0;
    // Close to the ground the shadows need to be finer, but not reach as far.
    const half = chase ? 80 : 110;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -half;
    sc.right = sc.top = half;
    sc.updateProjectionMatrix();
    this.hud.setView(this.view);
  }

  /** Puts the player back on the track (R or the button on touch screens). */
  private resetPlayer(): void {
    if (this.mode === "race" && !this.paused) this.resetRequested = true;
  }

  private requestPause(): void {
    if (this.mode === "race" && !this.ended) this.onPauseRequest?.();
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
    const f = this.world!.racers[this.focusId()];
    this.cam.snap(f.state.x + f.state.vx * 0.5, f.state.y + f.state.vy * 0.5);
    this.chase.cut();
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam.resize(w, h);
    this.chase.resize(w, h);
  }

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
    this.chase.ceilings = findCeilings(this.track, this.props.group);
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
      cozy: { sky: 0xffe2c0, floor: 0x5a3a2a, hemi: 1.5, sun: 0xffc890, sunI: 1.8, exp: 0.95 },
    }[mode];
    this.hemi.color.setHex(L.sky);
    this.hemi.groundColor.setHex(L.floor);
    this.hemi.intensity = L.hemi;
    this.sun.color.setHex(L.sun);
    this.sun.intensity = L.sunI;
    this.renderer.toneMappingExposure = L.exp;
  }

  private setWorld(world: World, playerId: number): void {
    for (const v of this.views) {
      this.scene.remove(v.group);
      v.dispose();
    }
    this.views = world.racers.map((r) => {
      const v = new CarView(r.car.shape, r.color, r.tuning);
      this.scene.add(v.group);
      v.update(r, 1);
      return v;
    });
    // A rival right behind you must not hide your car in the chase view.
    if (playerId >= 0) this.views.forEach((v, i) => i !== playerId && v.makeCutaway());
    if (this.ghostView) {
      this.scene.remove(this.ghostView.group);
      this.ghostView.dispose();
      this.ghostView = null;
    }
    this.ghost = null;
    this.run = null;
    this.online = null;
    this.tags.clear();
    this.log = new CommandLog();
    this.resetRequested = false;
    this.newRecord = false;
    this.world = world;
    this.playerId = playerId;
    this.touch.release();
    this.skid.clear();
    this.acc = 0;
    this.ended = false;
    const focus = world.racers[Math.max(0, playerId)];
    this.cam.snap(focus.state.x, focus.state.y);
    this.chase.cut();
    this.attractFocus = { id: -1, until: 0 };
  }

  /** Computer-only race running behind the menu. */
  startAttract(): void {
    const track = this.loadTrack(TRACKS[Math.floor(Math.random() * TRACKS.length)].id);
    const racers: RacerSetup[] = CARS.map((car, i) => ({
      name: car.name,
      isPlayer: false,
      car,
      color: car.defaultColor,
      aiSkill: 0.55 + (i % 3) * 0.15,
      // Behind the menu the cars show off some visible tuning.
      tuning: { ...NO_TUNING, engine: (i * 2) % 6, gearbox: (i * 3 + 1) % 6, tires: (i * 5 + 2) % 6 },
    }));
    const world = createWorld({ track, racers, totalLaps: 999, seed: Date.now() & 0xffff, skipCountdown: true });
    this.mode = "attract";
    this.lastSettings = null;
    this.paused = false;
    this.setWorld(world, -1);
    this.hud.show(false);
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
    this.hud.show(true);
  }

  /** Starts an online race; the server decides when it is over. */
  startOnline(race: OnlineRace, record: number | null): void {
    const { trackId, entrants, you } = race.start;
    this.loadTrack(trackId);
    this.lastSettings = { mode: "race", trackId, carId: entrants[you].carId, difficulty: "normal" };
    this.mode = "race";
    this.paused = false;
    this.setWorld(race.world, race.playerId);
    this.online = race;
    entrants.forEach((e, i) => i !== you && this.tags.add(e.name, this.views[i].group));
    this.record = record;
    this.hud.show(true);
  }

  get inOnlineRace(): boolean {
    return this.online !== null;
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
    const me = w.racers[this.playerId];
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
    this.hud.message(`${head}${sub}`, 1800);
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

  private readKeys(): Command {
    const c = this.driver?.(this.world!, this.playerId) ?? encodeCommand(mergeInputs([this.keyboard.read(), this.touch.read()]), this.resetRequested);
    this.resetRequested = false;
    return c;
  }

  private tick(): void {
    const w = this.world!;
    if (this.online) {
      if (!this.ended) this.onlineTick(this.online);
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
      if (e.type === "go") this.hud.message('<div class="count go">LOS!</div>', 900);
      if (e.racer !== this.playerId) continue;
      const me = w.racers[this.playerId];
      if (e.type === "lap") this.onPlayerLap(false);
      if (e.type === "finish") {
        this.onPlayerLap(true);
        this.hud.message(`Ziel!<small>Platz ${me.place}${this.newRecord ? " · Neuer Rekord!" : ""}</small>`, 3000);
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
      if (e.type !== "impact" || e.racer !== this.focusId()) continue;
      const strength = Math.min(0.9, (e.strength ?? 0) / 25);
      this.cam.bump(strength);
      this.chase.bump(strength);
    }
  }

  private onlineTick(race: OnlineRace): void {
    if (!race.tick(this.readKeys())) {
      // Nothing new from the server: stand still instead of driving into the unknown.
      for (const r of race.world.racers) Object.assign(r.prev, { x: r.state.x, y: r.state.y, heading: r.state.heading });
      this.hud.message("<small>Warte auf den Server …</small>", 300);
      return;
    }
    this.skid.update(race.world.racers);
    this.shake(race.world);
    for (const cue of race.cues.splice(0)) {
      if (cue === "go") this.hud.message('<div class="count go">LOS!</div>', 900);
      else if (cue === "lap") this.onPlayerLap(false);
      else {
        this.onPlayerLap(true);
        this.hud.message(`Ziel!<small>Platz ${race.player.place}${this.newRecord ? " · Neuer Rekord!" : ""}</small>`, 3000);
      }
    }
  }

  private focusId(): number {
    const w = this.world!;
    if (this.playerId >= 0) return this.playerId;
    const leader = w.racers.find((r) => r.place === 1)?.id ?? 0;
    if (this.view === "top") return leader;
    // Behind the menu the leaders keep swapping places: from behind the car, stay with one for a while.
    const a = this.attractFocus;
    if (a.id < 0 || w.time > a.until) {
      if (a.id !== leader) this.chase.cut();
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
    if (this.suspended) return;
    const w = this.world;
    if (!w) return;

    if (!this.paused) {
      this.acc += dt * (this.online?.pace ?? 1);
      while (this.acc >= DT) {
        this.tick();
        this.acc -= DT;
      }
    }
    const alpha = this.paused ? 1 : this.acc / DT;

    w.racers.forEach((r, i) => this.views[i].update(r, alpha));
    this.tags.update(this.view);
    if (this.ghostView && this.ghost) {
      const me = w.racers[this.playerId];
      const ticks = (w.time - me.lapStart) / DT - 1 + alpha;
      const pose = me.lap >= 1 && w.phase === "racing" ? ghostPose(this.ghost, ticks) : null;
      this.ghostView.group.visible = pose !== null;
      if (pose) this.ghostView.setPose(pose.x, pose.y, pose.heading);
    }
    this.wind.update(w.racers, alpha, this.paused ? 0 : dt);
    const f = w.racers[this.focusId()];
    const fx = f.prev.x + (f.state.x - f.prev.x) * alpha;
    const fy = f.prev.y + (f.state.y - f.prev.y) * alpha;
    this.cam.update(fx, fy, f.state.vx, f.state.vy, this.paused ? 0 : dt);

    const heading = lerpAngle(f.prev.heading, f.state.heading, alpha);
    this.chase.update({ x: fx, y: fy, heading, vx: f.state.vx, vy: f.state.vy }, this.paused ? 0 : dt);
    const chase = this.view === "chase";
    const camera = chase ? this.chase.camera : this.cam.camera;
    this.backdrop.follow(camera.position);
    cutaway.focus.value.set(fx, 0.9, -fy);

    const t = chase ? this.chase.target : this.cam.target;
    this.sun.position.set(t.x - 40, 120, -t.y - 50);
    this.sun.target.position.set(t.x, 0, -t.y);
    this.props?.sync(w.props, alpha, this.paused ? 0 : dt);
    this.props?.update(
      // From behind, only what really covers the own car opens up (see cutaway).
      chase ? [] : w.racers.map((r) => r.state),
      dt,
    );
    this.trackView?.animate(now / 1000);
    if (this.mode === "race")
      this.hud.update(w, this.playerId, { timeTrial: this.isTimeTrial, record: this.record });
    this.skid.flush(this.renderer);
    this.renderer.render(this.scene, camera);
  };
}

