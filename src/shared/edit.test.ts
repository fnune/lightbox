import { describe, expect, it } from "vitest";
import {
  editSchema,
  isUntouched,
  neutralBalance,
  saturate,
  straightenedScale,
  toneTables,
  untouched,
  whiteBalanceRange,
} from "./edit.js";

describe("toneTables", () => {
  it("changes nothing for an untouched photo", () => {
    const { red } = toneTables(untouched);
    red.forEach((value, step) => {
      expect(value).toBeCloseTo(step / 255, 6);
    });
  });

  it("keeps black, white and the order of tones at every extreme", () => {
    for (const exposure of [-2, 2]) {
      for (const highlights of [-1, 1]) {
        for (const shadows of [-1, 1]) {
          for (const contrast of [-1, 1]) {
            const tables = toneTables({
              exposure,
              contrast,
              highlights,
              shadows,
              warmth: 1,
              tint: -1,
              saturation: 0,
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

describe("saturation", () => {
  it("keeps greys grey and moves colours away from them", () => {
    expect(saturate(0.5, 0.5, 0.5, 1)).toEqual([0.5, 0.5, 0.5]);
    const [red, green, blue] = saturate(0.6, 0.5, 0.4, 0.5);
    expect(red).toBeGreaterThan(0.6);
    expect(blue).toBeLessThan(0.4);
    expect(green).toBeCloseTo(0.5, 1);
  });

  it("turns a colour grey at its lowest", () => {
    const [red, green, blue] = saturate(0.8, 0.2, 0.1, -1);
    expect(red).toBeCloseTo(green, 6);
    expect(green).toBeCloseTo(blue, 6);
  });
});

describe("neutralBalance", () => {
  const level = (value: number) => Math.round(value * 255);

  it("finds the warmth and tint that turn a colour cast grey", () => {
    for (const [red, green, blue, exposure] of [
      [135, 128, 120, 0],
      [118, 124, 135, 0.5],
      [125, 132, 125, -0.3],
      [145, 128, 108, 0],
    ] as const) {
      const { warmth, tint } = neutralBalance(
        red / 255,
        green / 255,
        blue / 255,
        exposure,
      );
      const tables = toneTables({
        ...untouched,
        exposure,
        warmth,
        tint,
      });
      const shown = [
        level(tables.red[red] ?? 0),
        level(tables.green[green] ?? 0),
        level(tables.blue[blue] ?? 0),
      ];
      expect(Math.max(...shown) - Math.min(...shown)).toBeLessThanOrEqual(1);
    }
  });

  it("stops at the ends of the sliders for a colour no balance can fix", () => {
    expect(neutralBalance(1, 0.5, 0.01, 0)).toMatchObject({
      warmth: -whiteBalanceRange,
    });
  });
});

describe("spots", () => {
  it("reads a stored edit that has none as an edit with no spots", () => {
    const { spots: _, ...stored } = untouched;
    expect(editSchema.parse(stored).spots).toEqual([]);
  });

  it("keeps the spots of a stored edit", () => {
    const spots = [{ x: 0.3, y: 0.2, radius: 0.01 }];
    expect(editSchema.parse({ ...untouched, spots }).spots).toEqual(spots);
  });

  it("refuses a spot outside the photo", () => {
    expect(
      editSchema.safeParse({
        ...untouched,
        spots: [{ x: 1.5, y: 0.2, radius: 0.01 }],
      }).success,
    ).toBe(false);
  });

  it("counts a photo with no spots and nothing else as untouched, and one with a spot as edited", () => {
    expect(isUntouched(untouched)).toBe(true);
    expect(
      isUntouched({
        ...untouched,
        spots: [{ x: 0.5, y: 0.5, radius: 0.01 }],
      }),
    ).toBe(false);
  });
});

describe("a quarter turn and a flip", () => {
  it("make an edit touched", () => {
    expect(isUntouched({ ...untouched, rotation: 90 })).toBe(false);
    expect(isUntouched({ ...untouched, flipped: true })).toBe(false);
    expect(isUntouched({ ...untouched, rotation: 0, flipped: false })).toBe(
      true,
    );
  });
});
