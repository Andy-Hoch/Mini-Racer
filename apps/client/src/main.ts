import "./style.css";
import { raceReward, raceXp, timeTrialReward, timeTrialXp } from "@mini-racer/sim";
import { DIFFICULTY, Game } from "./game";
import { setupDebug } from "./debug";
import * as profile from "./profile";
import { showWorkshop } from "./ui/workshop";
import { showSettings } from "./ui/settings";
import type { XpGain } from "./ui/progress";
import { loadSettings, saveSettings, showMenu, showPause, showResults, showTimeTrialResults } from "./ui/screens";

const canvas = document.getElementById("scene") as HTMLCanvasElement;
const ui = document.getElementById("ui") as HTMLElement;

const game = new Game(canvas, ui);
setupDebug();

let paused = false;

function menu(): void {
  game.startAttract();
  showMenuOnly();
}

function showMenuOnly(): void {
  showMenu(
    ui,
    (settings) => game.startRace(settings),
    garage,
    () => showSettings(ui, (zoom) => game.setCameraZoom(zoom), () => undefined),
    (view) => game.setView(view),
  );
}

function garage(carId: string): void {
  game.setSuspended(true);
  showWorkshop(ui, carId, (chosen) => {
    game.setSuspended(false);
    if (chosen) {
      const s = loadSettings();
      s.carId = chosen;
      saveSettings(s);
    }
    showMenuOnly();
  });
}

/** Adds EP to the profile and reports what changed for the results screen. */
function gainXp(n: number): XpGain {
  const before = profile.getProfile().xp;
  const unlocked = profile.addXp(n);
  return { before, gained: profile.getProfile().xp - before, unlocked };
}

game.onPauseRequest = () => {
  if (paused) return;
  paused = true;
  game.setPaused(true);
  const resume = () => {
    paused = false;
    game.setPaused(false);
  };
  const timeTrial = game.isTimeTrial;
  showPause(
    ui,
    resume,
    () => {
      resume();
      game.restart();
    },
    () => {
      if (!timeTrial) {
        resume();
        menu();
        return;
      }
      // Time trial: stay paused behind the summary.
      const world = game.debugWorld!;
      const reward = timeTrialReward(world.racers[0].lapTimes.length, game.newRecord);
      profile.addCoins(reward.total);
      const xp = gainXp(timeTrialXp(world.racers[0].lapTimes.length));
      showTimeTrialResults(
        ui,
        world,
        0,
        game.recordTime,
        game.newRecord,
        reward,
        xp,
        () => {
          resume();
          game.restart();
        },
        () => {
          resume();
          menu();
        },
      );
    },
    timeTrial ? "Beenden" : "Aufgeben",
  );
};

game.onRaceEnd = (world, playerId) => {
  const me = world.racers[playerId];
  const settings = game.currentSettings!;
  const othersBest = Math.min(...world.racers.filter((r) => r.id !== playerId).map((r) => r.bestLap));
  const reward = raceReward({
    place: me.place,
    field: world.racers.length,
    laps: world.totalLaps,
    difficultyMul: DIFFICULTY[settings.difficulty].coins,
    fastestLap: isFinite(me.bestLap) && me.bestLap <= othersBest,
    newRecord: game.newRecord,
  });
  profile.addCoins(reward.total);
  const xp = gainXp(
    raceXp({
      place: me.place,
      field: world.racers.length,
      laps: world.totalLaps,
      difficultyMul: DIFFICULTY[settings.difficulty].coins,
    }),
  );
  showResults(ui, world, playerId, reward, xp, () => game.restart(), menu);
};

menu();

// Handy for poking at the sim from the browser console.
(window as unknown as { game: Game; profile: typeof profile }).game = game;
(window as unknown as { profile: typeof profile }).profile = profile;
