import { describe, expect, it } from "vitest";
import { straightenedScale, toneTables, untouched } from "./edit.js";

describe("toneTables", () => {
  it("changes nothing for an untouched photo", () => {
    const { red } = toneTables(untouched);
    red.forEach((value, step) => {
      expect(value).toBeCloseTo(step / 255, 6);
    });
  });

  it("keeps black, white and the order of tones at every extreme", () => {
    for (const exposure of [-1, 1]) {
      for (const highlights of [-1, 1]) {
        for (const shadows of [-1, 1]) {
          const tables = toneTables({
            exposure,
            highlights,
            shadows,
            warmth: 1,
            tint: -1,
          });
          for (const table of Object.values(tables)) {
            expect(table[0]).toBeCloseTo(0, 6);
            expect(table[255]).toBeCloseTo(1, 6);
            for (let step = 1; step < table.length; step += 1) {
              expect(table[step]).toBeGreaterThanOrEqual(table[step - 1]!);
            }
          }
        }
      }
    }
  });

  it("warms by raising red and lowering blue", () => {
    const { red, blue } = toneTables({ ...untouched, warmth: 0.5 });
    expect(red[128]).toBeGreaterThan(128 / 255);
    expect(blue[128]).toBeLessThan(128 / 255);
  });
});

describe("straightenedScale", () => {
  it("keeps the whole photo when it is level", () => {
    expect(straightenedScale(6240, 4160, 0)).toBe(1);
  });

  it("loses the same share in both directions", () => {
    expect(straightenedScale(6240, 4160, 3)).toBeCloseTo(
      straightenedScale(6240, 4160, -3),
    );
    expect(straightenedScale(6240, 4160, 3)).toBeLessThan(1);
  });
});
