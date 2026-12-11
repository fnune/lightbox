import { describe, expect, it } from "vitest";
import { cropSchema } from "../shared/edit.js";
import { cropBetween, moveCrop } from "./cropping.js";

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
