import { describe, expect, it } from "vitest";
import type { Measurement } from "../../shared/measurements.js";
import { measureAll, type PhotoToMeasure } from "./measuring.js";

const measurement: Measurement = {
  width: 6000,
  height: 4000,
  sharpness: 100,
  region: "frame",
  anisotropy: 1,
  blurAngle: 0,
  noise: 1,
  noiseFloor: 0,
  highlights: 0,
  shadows: 0,
  faces: [],
  dhash: "0000000000000000",
};

describe("measureAll", () => {
  it("measures the rest when one photo cannot be read, then says which", async () => {
    const waiting: PhotoToMeasure[] = [
      { id: 1, name: "DSCF0001", jpegPath: "a.jpg" },
      { id: 2, name: "DSCF0002", jpegPath: "broken.jpg" },
      { id: 3, name: "DSCF0003", jpegPath: "c.jpg" },
    ];
    const saved: number[] = [];
    let pauses = 0;
    await expect(
      measureAll(
        {
          records: {
            unmeasured: () => waiting,
            saveMeasurement: (id) => saved.push(id),
          },
          measurer: {
            measure: async (path) => {
              if (path === "broken.jpg") throw new Error("not a JPEG");
              return measurement;
            },
          },
          pause: async () => {
            pauses += 1;
          },
        },
        () => {},
      ),
    ).rejects.toThrow(
      "1 of 3 photos could not be measured. DSCF0002: not a JPEG",
    );
    expect(saved).toEqual([1, 3]);
    expect(pauses).toBe(3);
  });
});
