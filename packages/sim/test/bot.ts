import { computeAiInput, createAiState, encodeCommand, mulberry32, type Command, type World } from "../src";

/** A stand-in for a human: the computer driver presses the keys. */
export function botDriver(seed = 7, skill = 0.9): (w: World, racer: number) => Command {
  const ai = createAiState(skill, mulberry32(seed));
  // The AI takes its luck from the world; a borrowed one keeps the race itself untouched.
  const rng = mulberry32(seed + 1);
  return (w, racer) => encodeCommand(computeAiInput({ ...w, rng }, w.racers[racer], ai));
}
