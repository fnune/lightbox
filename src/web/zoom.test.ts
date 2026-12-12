import { describe, expect, it } from "vitest";
import {
  actualSize,
  clampView,
  fitted,
  percentOf,
  visibleRegion,
  zoomAround,
} from "./zoom";

const fit = { width: 1000, height: 600 };
const natural = { width: 6000, height: 3600 };

describe("zoom", () => {
  it("keeps the point under the pointer in place", () => {
    const view = zoomAround(fitted, 2, { x: 200, y: 100 }, fit, natural);
    expect(view).toEqual({ scale: 2, x: -200, y: -100 });
  });

  it("never zooms out past fitting the screen", () => {
    expect(zoomAround(fitted, 0.5, { x: 0, y: 0 }, fit, natural)).toEqual(
      fitted,
    );
  });

  it("stops at four times the photo's own pixels", () => {
    expect(clampView({ scale: 100, x: 0, y: 0 }, fit, natural).scale).toBe(24);
  });

  it("keeps the photo covering the frame while panning", () => {
    expect(clampView({ scale: 2, x: 900, y: -900 }, fit, natural)).toEqual({
      scale: 2,
      x: 500,
      y: -300,
    });
  });

  it("names how far in the view is against the photo's pixels", () => {
    expect(percentOf(fitted, fit, natural)).toBe(17);
    expect(percentOf(actualSize(fit, natural), fit, natural)).toBe(100);
  });

  it("says which part of the photo shows", () => {
    expect(visibleRegion({ scale: 2, x: 500, y: 300 }, fit)).toEqual({
      left: 0,
      top: 0,
      width: 0.5,
      height: 0.5,
    });
  });
});
