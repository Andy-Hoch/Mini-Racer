import { readConfig } from "./config";
import { GIFTS, keyFor, onceKeyFor, readSecret } from "./keys";

/**
 * Prints unlock links.
 *   node dist/links.mjs https://my-server                   all links that work for everyone
 *   node dist/links.mjs https://my-server einmal monaco 3   three new one-time links
 */
const [address = "", kind, id = "", count = "1"] = process.argv.slice(2);
const site = address.replace(/\/+$/, "");
const link = (key: string) => `${site}/?schluessel=${key}`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (kind === undefined) {
  const secret = readSecret(readConfig().dataDir);
  const width = Math.max(...Object.values(GIFTS).map((g) => g.name.length));
  for (const [id, gift] of Object.entries(GIFTS)) console.log(`${gift.name.padEnd(width)}  ${link(keyFor(secret, id))}`);
} else {
  const n = Number(count);
  if (kind !== "einmal") fail(`„${kind}“ kenne ich nicht. Einmal-Links gibt es so: links.mjs <Adresse> einmal monaco 3`);
  if (!Object.hasOwn(GIFTS, id)) fail(`Wofür soll der Link sein? Möglich sind: ${Object.keys(GIFTS).join(", ")}`);
  if (!Number.isInteger(n) || n < 1 || n > 100) fail("Die Anzahl muss zwischen 1 und 100 liegen.");
  const secret = readSecret(readConfig().dataDir);
  for (let i = 0; i < n; i++) console.log(`${GIFTS[id].name}, einmal gültig  ${link(onceKeyFor(secret, id))}`);
}
