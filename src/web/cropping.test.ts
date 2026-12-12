import { describe, expect, it } from "vitest";
import { cropSchema } from "../shared/edit.js";
import {
  cropBetween,
  fitShape,
  handles,
  moveCrop,
  resizeCrop,
} from "./cropping.js";

describe("cropBetween", () => {
  it("accepts a drag in any direction", () => {
    const crop = cropBetween({ x: 0.8, y: 0.7 }, { x: 0.3, y: 0.2 }, null, 1.5);
    expect(crop?.x).toBeCloseTo(0.3);
    expect(crop?.y).toBeCloseTo(0.2);
    expect(crop?.width).toBeCloseTo(0.5);
  });

  it("keeps the chosen shape inside the photo, however far the drag goes", () => {
    const photoRatio = 1.5;
    for (const end of [
      { x: 3, y: 0.6 },
      { x: 0.6, y: 4 },
      { x: -2, y: -2 },
    ]) {
      const crop = cropBetween({ x: 0.5, y: 0.5 }, end, 1, photoRatio);
      expect(cropSchema.safeParse(crop).success).toBe(true);
      expect((crop!.width * photoRatio) / crop!.height).toBeCloseTo(1);
    }
  });

  it("ignores a click without a drag", () => {
    expect(
      cropBetween({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.505 }, null, 1.5),
    ).toBeNull();
  });
});

describe("moveCrop", () => {
  it("stops at the edge of the photo", () => {
    const crop = { x: 0.5, y: 0.5, width: 0.4, height: 0.4 };
    const moved = moveCrop(crop, { x: 1, y: -1 });
    expect(moved.x).toBeCloseTo(0.6);
    expect(moved.y).toBe(0);
  });
});

describe("resizeCrop", () => {
  const crop = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };

  it("moves one edge and keeps the opposite one", () => {
    const wider = resizeCrop(crop, "e", { x: 0.9, y: 0.1 }, null, 1.5);
    expect(wider).toMatchObject({ x: 0.2, y: 0.2, height: 0.4 });
    expect(wider?.width).toBeCloseTo(0.7);
    const taller = resizeCrop(crop, "n", { x: 0.5, y: 0 }, null, 1.5);
    expect(taller?.y).toBeCloseTo(0);
    expect(taller?.height).toBeCloseTo(0.6);
  });

  it("drags a corner against the opposite corner", () => {
    const resized = resizeCrop(crop, "nw", { x: 0.1, y: 0.1 }, null, 1.5);
    expect(resized?.x).toBeCloseTo(0.1);
    expect(resized?.width).toBeCloseTo(0.5);
  });

  it("keeps the shape and stays inside the photo when an edge pulls far", () => {
    const photoRatio = 1.5;
    for (const handle of handles) {
      const resized = resizeCrop(crop, handle, { x: 5, y: -5 }, 1, photoRatio);
      if (resized === null) continue;
      expect(cropSchema.safeParse(resized).success).toBe(true);
      expect((resized.width * photoRatio) / resized.height).toBeCloseTo(1);
    }
  });

  it("will not turn a crop inside out", () => {
    expect(resizeCrop(crop, "e", { x: 0.1, y: 0.3 }, null, 1.5)).toBeNull();
  });
});

describe("fitShape", () => {
  it("fits a new shape inside the crop, around its centre", () => {
    const fitted = fitShape({ x: 0, y: 0, width: 1, height: 1 }, 1, 1.5);
    expect(fitted.height).toBeCloseTo(1);
    expect(fitted.width).toBeCloseTo(1 / 1.5);
    expect(fitted.x).toBeCloseTo((1 - 1 / 1.5) / 2);
  });
});
