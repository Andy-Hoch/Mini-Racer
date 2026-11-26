import "./style.css";
import { Game } from "./game";
import { setupDebug } from "./debug";
import { showMenu, showPause, showResults, showTimeTrialResults } from "./ui/screens";

const canvas = document.getElementById("scene") as HTMLCanvasElement;
const ui = document.getElementById("ui") as HTMLElement;

const game = new Game(canvas, ui);
setupDebug();

let paused = false;

function menu(): void {
  game.startAttract();
  showMenu(ui, (settings) => game.startRace(settings));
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
      showTimeTrialResults(
        ui,
        world,
        0,
        game.recordTime,
        game.newRecord,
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
  showResults(ui, world, playerId, () => game.restart(), menu);
};

menu();

// Handy for poking at the sim from the browser console.
(window as unknown as { game: Game }).game = game;
