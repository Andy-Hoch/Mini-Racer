import { DT, stepWorld, type World } from "@mini-racer/sim";
import { Replay, type WatchRace } from "../net/watchRace";
import { poseOf, TvCamera } from "../render/tvCamera";
import { Director, type Shot } from "./director";

/** The finish is shown again at this speed. */
const SLOW = 0.3;

/** One race on TV: what the server sends, the director's choice and the camera. */
export class TvShow {
  readonly director = new Director();
  readonly camera: TvCamera;
  private replay: Replay | null = null;

  constructor(readonly race: WatchRace) {
    this.camera = new TvCamera(race.world.track);
  }

  /** What is on screen: the race, or the finish in slow motion. */
  get world(): World {
    return this.replay?.world ?? this.race.world;
  }

  get inReplay(): boolean {
    return this.replay !== null;
  }

  get shot(): Shot {
    return this.director.shot;
  }

  /** One tick on. True if the cars moved. */
  tick(): boolean {
    const { race, director } = this;
    // Everything on TV is timed by the race, even if the picture falls behind.
    const moved = race.tick();
    // Over on the server: here the cars roll on behind the results.
    if (race.done) {
      race.takePhoto();
      stepWorld(race.world, {}, DT);
    }
    // While waiting for the server the picture stands still, and so does the director.
    if (!moved && !race.done && this.shot.cars.length) return false;
    const { kind } = director.update(race.world, race.highlights.splice(0), Math.max(1, moved) * DT, race.done, race.photo !== null);
    if (kind === "photo" && !this.replay) this.replay = new Replay(race, race.photo!, SLOW);
    else if (this.replay) {
      this.replay.tick();
      if (this.replay.done) {
        this.replay = null;
        director.photoDone();
      }
    }
    return true;
  }

  aim(alpha: number, dt: number): void {
    if (this.director.finished) this.camera.makeRoom();
    this.camera.update(this.shot, this.world.racers.map((r) => poseOf(r, alpha)), dt);
  }
}
