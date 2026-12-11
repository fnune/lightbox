import { describe, expect, it } from "vitest";
import { automaticEdit } from "./automatic-edit.js";

function pixels(...colours: [number, number, number, number][]): Uint8Array {
  return new Uint8Array(
    colours.flatMap(([share, r, g, b]) =>
      Array.from({ length: share }, () => [r, g, b]).flat(),
    ),
  );
}

describe("automaticEdit", () => {
  it("leaves a well exposed neutral photo alone", () => {
    expect(automaticEdit(pixels([100, 118, 118, 118]))).toMatchObject({
      exposure: 0,
      warmth: 0,
      tint: 0,
      highlights: 0,
      shadows: 0,
    });
  });

  it("brightens an underexposed photo within limits", () => {
    const { exposure } = automaticEdit(pixels([100, 60, 60, 60]));
    expect(exposure).toBeGreaterThan(0.2);
    expect(exposure).toBeLessThanOrEqual(0.45);
  });

  it("keeps night photos dark", () => {
    const { exposure, shadows } = automaticEdit(
      pixels([95, 8, 8, 10], [5, 240, 200, 140]),
    );
    expect(exposure).toBeLessThan(0.1);
    expect(shadows).toBeLessThan(0.1);
  });

  it("holds back exposure when the sky is already white", () => {
    const edit = automaticEdit(pixels([80, 50, 50, 50], [20, 255, 255, 255]));
    expect(edit.exposure).toBeLessThanOrEqual(0.1);
    expect(edit.highlights).toBeLessThan(0);
  });

  it("removes only part of a colour cast, so warm light stays warm", () => {
    const { warmth } = automaticEdit(pixels([100, 130, 118, 108]));
    expect(warmth).toBeLessThan(0);
    expect(warmth).toBeGreaterThanOrEqual(-0.2);
  });

  it("does not neutralise a saturated scene", () => {
    expect(automaticEdit(pixels([100, 200, 90, 30]))).toMatchObject({
      warmth: 0,
      tint: 0,
    });
  });

  it("never crops or straightens", () => {
    expect(automaticEdit(pixels([100, 60, 60, 60]))).toMatchObject({
      straighten: 0,
      crop: null,
    });
  });
});
