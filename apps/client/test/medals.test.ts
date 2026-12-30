import { Box3, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BADGES } from "@mini-racer/sim";
import { buildMedal, type MedalId } from "../src/render/medals";

const all: [MedalId, number | undefined][] = [
  ...BADGES.filter((b) => b.id !== "seriensieger").map((b): [MedalId, undefined] => [b.id, undefined]),
  ...BADGES.find((b) => b.id === "seriensieger")!.goals.map((n): [MedalId, number] => ["seriensieger", n]),
  ...[1, 2, 3].map((n): [MedalId, number] => ["cup", n]),
];

describe("medals", () => {
  it.each(all)("%s %s is a solid piece that fits the picture", (id, number) => {
    for (const locked of [false, true]) {
      const { group, dispose } = buildMedal({ id, metal: "gold", locked, number });
      for (const m of group.children as Mesh[]) {
        const at = m.geometry.getAttribute("position");
        expect(at.count).toBeGreaterThan(0);
        expect([...at.array].every(Number.isFinite)).toBe(true);
      }
      const size = new Box3().setFromObject(group).getSize(new Vector3());
      // The camera sees 221 units; turned a little it needs some air.
      expect(Math.max(size.x, size.y)).toBeLessThan(208);
      expect(Math.min(size.x, size.y)).toBeGreaterThan(140);
      dispose();
    }
  });
});
