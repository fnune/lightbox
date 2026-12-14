import { describe, expect, it } from "vitest";
import { isResetZoom } from "./zoom-keys.js";

const press = {
  type: "keyDown",
  code: "Digit0",
  shift: true,
  control: true,
  meta: false,
  alt: false,
};

describe("isResetZoom", () => {
  it("knows Ctrl+Shift+0 by the key, whatever the layout types with Shift", () => {
    expect(isResetZoom(press)).toBe(true);
  });

  it("leaves Ctrl+0 to the photo's own Fit to screen", () => {
    expect(isResetZoom({ ...press, shift: false })).toBe(false);
  });

  it("acts once, on the key going down", () => {
    expect(isResetZoom({ ...press, type: "keyUp" })).toBe(false);
  });
});
