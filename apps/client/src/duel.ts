import { createOnlineWorld, NO_TUNING, stepCommands, TICK_RATE, type CarTuning, type Command, type Track, type World } from "@mini-racer/sim";

/** Same car for both, only the paint tells them apart. */
export const DUEL_SIDES = [
  { name: "Links", color: 0xe8452c },
  { name: "Rechts", color: 0x2d6cdf },
] as const;

/** Ticks the slower driver has left once the winner is through (as online). */
const AFTER_WINNER_TICKS = 60 * TICK_RATE;

export interface DuelSetup {
  trackId: string;
  carId: string;
  tuning?: CarTuning;
  seed: number;
  /** The right driver starts from pole. It is half a row ahead, so rematches take turns. */
  swapped: boolean;
}

/** Two people at one screen. It stays in this browser: no server, no rewards. */
export class Duel {
  readonly world: World;
  /** Racer ids of the left and the right driver. */
  readonly players: readonly [number, number];
  ended = false;
  private winnerTick = -1;

  constructor(
    readonly setup: DuelSetup,
    track: Track,
  ) {
    const drivers = DUEL_SIDES.map((side) => ({ ...side, carId: setup.carId, tuning: setup.tuning ?? NO_TUNING }));
    if (setup.swapped) drivers.reverse();
    this.world = createOnlineWorld(track, drivers, setup.seed);
    this.players = setup.swapped ? [1, 0] : [0, 1];
  }

  /** One tick with what the left and the right driver press. */
  step(left: Command, right: Command): void {
    if (this.ended) return;
    const w = this.world;
    stepCommands(w, { [this.players[0]]: left, [this.players[1]]: right });
    if (this.winnerTick < 0 && w.finishOrder.length) this.winnerTick = w.tick;
    this.ended = w.phase === "done" || (this.winnerTick >= 0 && w.tick - this.winnerTick >= AFTER_WINNER_TICKS);
  }
}
