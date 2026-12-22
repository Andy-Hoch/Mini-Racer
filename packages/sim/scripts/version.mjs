import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Fingerprint of the rules: simulation and protocol sources. Client and
 * server compare it, because a run can only be replayed with the same rules.
 */
export function rulesVersion() {
  const packages = join(import.meta.dirname, "../..");
  const hash = createHash("sha256");
  for (const dir of ["sim/src", "protocol/src"]) {
    const root = join(packages, dir);
    for (const f of readdirSync(root, { recursive: true, encoding: "utf8" }).sort()) {
      if (!f.endsWith(".ts")) continue;
      const path = join(root, f);
      hash.update(relative(packages, path).replaceAll("\\", "/")).update(readFileSync(path, "utf8").replaceAll("\r\n", "\n"));
    }
  }
  return hash.digest("hex").slice(0, 12);
}
