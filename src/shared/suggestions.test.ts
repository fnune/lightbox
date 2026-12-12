import { describe, expect, it } from "vitest";
import type { Face, Measurement } from "./measurements.js";
import {
  closeCallMargin,
  detailBeyondNoise,
  hasSoftFace,
  softFocus,
  suggest,
} from "./suggestions.js";

function measured(changes: Partial<Measurement>): Measurement {
  return {
    width: 6000,
    height: 4000,
    sharpness: 1000,
    region: "frame",
    anisotropy: 1,
    blurAngle: 0,
    noise: 2,
    noiseFloor: 0,
    highlights: 0,
    shadows: 0,
    faces: [],
    dhash: "0000000000000000",
    ...changes,
  };
}

function group(...measurements: (Measurement | null)[]) {
  return measurements.map((measurement, index) => ({
    photoId: index + 1,
    measurement,
  }));
}

describe("suggest", () => {
  it("picks the sharpest frame and says so", () => {
    expect(
      suggest(
        group(
          measured({ sharpness: 300 }),
          measured({}),
          measured({ sharpness: 20 }),
        ),
      ),
    ).toEqual({ photoId: 2, reason: "Sharpest of 3", closeCall: false });
  });

  it("names faces when sharpness was measured on them", () => {
    expect(
      suggest(
        group(
          measured({ region: "faces", sharpness: 2000 }),
          measured({ region: "faces" }),
        ),
      )?.reason,
    ).toBe("Sharpest face of 2");
  });

  it("compares the same face in every frame, not a portrait on the wall", () => {
    const face = (left: number, size: number, sharpness: number): Face => ({
      left,
      top: 0.3,
      width: size,
      height: size * 1.5,
      score: 0.9,
      landmarks: [],
      sharpness,
      focus: null,
    });
    const steady = face(0.7, 0.08, 900);
    const portrait = face(0.2, 0.05, 300);
    const turned = face(0.71, 0.04, 400);
    const sharpPortrait = face(0.2, 0.06, 2000);
    expect(
      suggest(
        group(
          measured({
            region: "faces",
            sharpness: 900,
            faces: [steady, portrait],
          }),
          measured({
            region: "faces",
            sharpness: 2000,
            faces: [sharpPortrait, turned],
          }),
        ),
      ),
    ).toMatchObject({ photoId: 1, reason: "Sharpest face of 2" });
  });

  it("passes over a shaken frame that still has strong edges", () => {
    expect(
      suggest(
        group(measured({ sharpness: 1200, anisotropy: 8 }), measured({})),
      ),
    ).toMatchObject({ photoId: 2, reason: "Steadiest of 2" });
  });

  it("passes over blown highlights", () => {
    expect(
      suggest(
        group(measured({ highlights: 0.4 }), measured({ sharpness: 950 })),
      ),
    ).toMatchObject({ photoId: 2, reason: "Least clipping of 2" });
  });

  it("does not take noise for detail", () => {
    const noisy = measured({ sharpness: 1500, noise: 7, noiseFloor: 1000 });
    expect(detailBeyondNoise(noisy)).toBeLessThan(1000);
    expect(suggest(group(noisy, measured({})))?.photoId).toBe(2);
  });

  it("does not count a blurred frame's smoothness as quiet", () => {
    expect(
      suggest(
        group(
          measured({ noise: 3 }),
          measured({ sharpness: 30, noise: 0.4 }),
          measured({ sharpness: 950, noise: 3 }),
        ),
      ),
    ).toMatchObject({ photoId: 1, reason: "Sharpest of 3", closeCall: true });
  });

  it(`calls it close when the best two are within ${closeCallMargin}`, () => {
    expect(
      suggest(group(measured({}), measured({ sharpness: 980 })))?.closeCall,
    ).toBe(true);
  });

  it("waits until every photo of the group is measured", () => {
    expect(suggest(group(measured({}), null))).toBeNull();
  });

  it("suggests nothing for a photo on its own", () => {
    expect(suggest(group(measured({})))).toBeNull();
  });
});

describe("hasSoftFace", () => {
  const face = (width: number, focus: number | null): Face => ({
    left: 0,
    top: 0,
    width,
    height: width,
    score: 1,
    landmarks: [],
    sharpness: 0,
    focus,
  });

  it("flags a soft face even when nothing in the group is sharper", () => {
    expect(hasSoftFace(measured({ faces: [face(0.2, softFocus / 2)] }))).toBe(
      true,
    );
  });

  it("judges the largest face, the subject", () => {
    expect(
      hasSoftFace(
        measured({ faces: [face(0.05, softFocus / 2), face(0.2, 0.5)] }),
      ),
    ).toBe(false);
  });

  it("makes no claim without a face large enough to judge", () => {
    expect(hasSoftFace(measured({ faces: [face(0.02, null)] }))).toBe(false);
    expect(hasSoftFace(measured({ faces: [] }))).toBe(false);
  });
});
