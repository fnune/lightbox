import { describe, expect, it } from "vitest";
import { maxSpots } from "../shared/edit";
import { spotAt, toggledSpot } from "./spots";

const upright = { orientation: 1, width: 300, height: 200 };
const spot = { x: 0.5, y: 0.5, radius: 0.05 };

describe("spots", () => {
  it("finds the spot under a point, measuring in the photo's own proportions", () => {
    expect(spotAt([spot], { x: 0.53, y: 0.5 }, 1.5)).toBe(0);
    expect(spotAt([spot], { x: 0.5, y: 0.53 }, 1.5)).toBe(0);
    expect(spotAt([spot], { x: 0.5, y: 0.6 }, 1.5)).toBeNull();
  });

  it("adds a spot where nothing is, and removes one that is clicked", () => {
    const added = toggledSpot([], { x: 0.2, y: 0.3 }, 0.02, upright);
    expect(added).toEqual([{ x: 0.2, y: 0.3, radius: 0.02 }]);
    expect(toggledSpot(added, { x: 0.2, y: 0.3 }, 0.02, upright)).toEqual([]);
  });

  it("stores a click on a turned photo at the sensor position, and finds it again there", () => {
    const turned = { orientation: 6, width: 200, height: 300 };
    const [added] = toggledSpot([], { x: 0.8, y: 0.25 }, 0.02, turned);
    expect(added?.x).toBeCloseTo(0.25);
    expect(added?.y).toBeCloseTo(0.2);
    expect(
      toggledSpot(added ? [added] : [], { x: 0.8, y: 0.25 }, 0.02, turned),
    ).toEqual([]);
  });

  it("stops adding at the limit", () => {
    const full = Array.from({ length: maxSpots }, (_, index) => ({
      x: (index % 20) / 20,
      y: Math.floor(index / 20) / 10,
      radius: 0.001,
    }));
    expect(toggledSpot(full, { x: 0.99, y: 0.99 }, 0.01, upright)).toBe(full);
  });
});
