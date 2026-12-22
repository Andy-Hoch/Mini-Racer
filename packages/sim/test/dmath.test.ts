import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { datan2, dcos, dexp, dhypot, dpowi, dsin, dtan } from "../src";

describe("reproduzierbare Mathematik", () => {
  it("stimmt mit Math überein", () => {
    for (let i = -4000; i <= 4000; i++) {
      const x = i * 0.0137;
      expect(Math.abs(dsin(x) - Math.sin(x))).toBeLessThan(1e-15);
      expect(Math.abs(dcos(x) - Math.cos(x))).toBeLessThan(1e-15);
      expect(Math.abs(dexp(x / 5) / Math.exp(x / 5) - 1)).toBeLessThan(1e-14);
      for (const y of [-7.3, -1, -0.01, 0, 0.4, 1, 90]) {
        expect(Math.abs(datan2(y, x) - Math.atan2(y, x))).toBeLessThan(2e-15);
        expect(Math.abs(dhypot(x, y) - Math.hypot(x, y))).toBeLessThan(1e-13);
      }
    }
    expect(dtan(0.7)).toBeCloseTo(Math.tan(0.7), 14);
    expect(dpowi(1.9, 4)).toBeCloseTo(1.9 ** 4, 12);
  });

  it("die Simulation nutzt keine browserabhängigen Funktionen", () => {
    const root = join(import.meta.dirname, "../src");
    const bad = /Math\.(a?sinh?|a?cosh?|a?tanh?|atan2|expm?1?|pow|log\w*|hypot|cbrt)\b|[\w)\]] ?\*\* ?[\w(]/;
    for (const f of readdirSync(root, { recursive: true, encoding: "utf8" })) {
      if (!f.endsWith(".ts") || f === "dmath.ts") continue;
      const code = readFileSync(join(root, f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
      expect(code.match(bad)?.[0], f).toBeUndefined();
    }
  });
});
