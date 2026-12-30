import { computeAiInput, createAiState, encodeCommand, mulberry32, type Command, type World } from "../src";

/** A stand-in for a human: the computer driver presses the keys. `stops`: at the end of these laps it takes the pit lane. */
export function botDriver(seed = 7, skill = 0.9, stops: readonly number[] = []): (w: World, racer: number) => Command {
  const ai = createAiState(skill, mulberry32(seed));
  // The AI takes its luck from the world; a borrowed one keeps the race itself untouched.
  const rng = mulberry32(seed + 1);
  return (w, racer) => {
    const r = w.racers[racer];
    const t = w.track;
    const pit = w.fuelStop && stops.includes(r.lap) ? t.shortcuts.find((s) => s.def.pit) : undefined;
    if (pit && ai.route < 0) {
      const toEntry = ((pit.from - r.nearest + t.count) % t.count) * t.spacing;
      if (toEntry > 4 && toEntry < 30) Object.assign(ai, { route: pit.index, onRoute: false });
    }
    return encodeCommand(computeAiInput({ ...w, rng }, r, ai));
  };
}
