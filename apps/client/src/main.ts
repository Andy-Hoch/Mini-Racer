import "./style.css";
import { Game } from "./game";
import { setupDebug } from "./debug";
import { showMenu, showPause, showResults } from "./ui/screens";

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
  showPause(
    ui,
    resume,
    () => {
      resume();
      game.restart();
    },
    () => {
      resume();
      menu();
    },
  );
};

game.onRaceEnd = (world, playerId) => {
  showResults(ui, world, playerId, () => game.restart(), menu);
};

menu();

// Handy for poking at the sim from the browser console.
(window as unknown as { game: Game }).game = game;
