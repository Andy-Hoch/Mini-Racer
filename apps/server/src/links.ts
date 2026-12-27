import { readConfig } from "./config";
import { GIFTS, keyFor, readSecret } from "./keys";

/** Prints all unlock links: node dist/links.mjs https://my-server */
const site = (process.argv[2] ?? "").replace(/\/+$/, "");
const secret = readSecret(readConfig().dataDir);
const width = Math.max(...Object.values(GIFTS).map((g) => g.name.length));
for (const [id, gift] of Object.entries(GIFTS)) console.log(`${gift.name.padEnd(width)}  ${site}/?schluessel=${keyFor(secret, id)}`);
