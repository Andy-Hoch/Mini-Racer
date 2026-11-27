/**
 * Balancing calculator: `npm run balance`. Change the numbers in
 * src/economy.ts (economyTuning), src/progression.ts (TRACK_UNLOCK_XP),
 * src/data/cars.ts (prices) or src/tuning.ts (tuningRules) and run it again.
 */
import { buildStats, coinsPerRace, MODEL_PLAYERS, progressTable, upgradePriceTable, xpPerRace } from "../src/balance";

console.log("\nModellspieler (Münzen / EP pro Rennen)");
console.table(Object.fromEntries(MODEL_PLAYERS.map((m) => [m.label, { Münzen: coinsPerRace(m), EP: xpPerRace(m) }])));

console.log("\nFortschritt: Rennen bis zu jedem Schritt (Kaufpfad + Strecken)");
console.table(progressTable());

console.log("\nTuning-Preise: alle fünf Teile auf die Stufe, pro Auto");
console.table(upgradePriceTable());

console.log("\nGetunte Werte pro Build (prüft die Kompromisse)");
console.table(buildStats());
