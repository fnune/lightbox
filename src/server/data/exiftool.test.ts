import { describe, expect, it } from "vitest";
import { focusPointFrom } from "./exiftool.js";

describe("focusPointFrom", () => {
  it("turns Fujifilm's focus pixel into a share of the frame", () => {
    expect(
      focusPointFrom({
        FocusPixel: "1560 3120",
        ExifImageWidth: 6240,
        ExifImageHeight: 4160,
      }),
    ).toEqual({ x: 0.25, y: 0.75 });
  });

  it("follows the photo when the camera was held upright", () => {
    expect(
      focusPointFrom({
        FocusPixel: "1560 3120",
        ExifImageWidth: 6240,
        ExifImageHeight: 4160,
        Orientation: 6,
      }),
    ).toEqual({ x: 0.25, y: 0.25 });
  });

  it("has no focus point when the camera did not record one", () => {
    expect(
      focusPointFrom({ ExifImageWidth: 6240, ExifImageHeight: 4160 }),
    ).toBeNull();
  });
});
