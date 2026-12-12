import { describe, expect, it } from "vitest";
import { imagePointOf } from "./sampling.js";

describe("imagePointOf", () => {
  const size = { width: 300, height: 200 };

  it("maps a point straight onto the image when nothing is turned", () => {
    expect(imagePointOf({ x: 0.25, y: 0.5 }, size, 0, 1)).toEqual({
      x: 75,
      y: 100,
    });
  });

  it("undoes the zoom that hides the corners of a straightened photo", () => {
    const point = imagePointOf({ x: 0, y: 0.5 }, size, 0, 2);
    expect(point.x).toBeCloseTo(75);
    expect(point.y).toBeCloseTo(100);
  });

  it("undoes the turn, so a point keeps the same spot of the photo", () => {
    const point = imagePointOf({ x: 0.5, y: 0 }, size, 90, 1);
    expect(point.x).toBeCloseTo(50);
    expect(point.y).toBeCloseTo(100);
  });
});
