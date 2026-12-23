import { describe, expect, it } from "vitest";
import { TRACKS } from "@mini-racer/sim";
import { trackPhoto } from "../src/ui/trackPhoto";

describe("photos on the track cards", () => {
  for (const def of TRACKS) it(`${def.name} has one`, () => expect(trackPhoto(def.id)).toMatch(/\.webp/));
});
