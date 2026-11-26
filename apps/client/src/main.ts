import "./style.css";
import { raceReward, timeTrialReward } from "@mini-racer/sim";
import { DIFFICULTY, Game } from "./game";
import { setupDebug } from "./debug";
import * as profile from "./profile";
import { showGarage } from "./ui/garage";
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
  showMenu(ui, (settings) => game.startRace(settings), garage);
}

function garage(carId: string): void {
  showGarage(ui, carId, (chosen) => {
    if (chosen) {
      const s = loadSettings();
      if (s.carId !== chosen) {
        s.carId = chosen;
        s.color = game.carColor(chosen);
      }
      saveSettings(s);
    }
    showMenuOnly();
  });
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
      showTimeTrialResults(
        ui,
        world,
        0,
        game.recordTime,
        game.newRecord,
        reward,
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
  showResults(ui, world, playerId, reward, () => game.restart(), menu);
};

menu();

// Handy for poking at the sim from the browser console.
(window as unknown as { game: Game; profile: typeof profile }).game = game;
(window as unknown as { profile: typeof profile }).profile = profile;
