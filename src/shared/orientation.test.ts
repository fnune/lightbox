import { describe, expect, it } from "vitest";
import {
  orientedPosition,
  orientedSpots,
  sensorPosition,
} from "./orientation.js";

describe("orientation", () => {
  it("puts the sensor's top left corner where each orientation shows it", () => {
    const corner = { x: 0, y: 0 };
    expect(orientedPosition(corner, 1)).toEqual({ x: 0, y: 0 });
    expect(orientedPosition(corner, 6)).toEqual({ x: 1, y: 0 });
    expect(orientedPosition(corner, 8)).toEqual({ x: 0, y: 1 });
    expect(orientedPosition(corner, 3)).toEqual({ x: 1, y: 1 });
  });

  it("goes back to the sensor from every orientation", () => {
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const there = orientedPosition({ x: 0.2, y: 0.7 }, orientation);
      const back = sensorPosition(there, orientation);
      expect(back.x).toBeCloseTo(0.2);
      expect(back.y).toBeCloseTo(0.7);
    }
  });

  it("keeps a spot the same size on the sensor when the photo is turned", () => {
    const [spot] = orientedSpots([{ x: 0.5, y: 0.5, radius: 0.03 }], 6, {
      width: 200,
      height: 300,
    });
    expect((spot?.radius ?? 0) * 200).toBeCloseTo(0.03 * 300);
  });
});
