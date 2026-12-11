import { describe, expect, it } from "vitest";
import { addSample, estimate } from "./progress";

describe("estimate", () => {
  it("measures speed over the last seconds only", () => {
    let samples = addSample([], { at: 0, bytes: 0 });
    samples = addSample(samples, { at: 20_000, bytes: 100 });
    samples = addSample(samples, { at: 22_000, bytes: 300 });
    expect(estimate(samples, 1_300)).toEqual({
      bytesPerSecond: 100,
      secondsLeft: 10,
    });
  });

  it("waits for a second of samples before guessing", () => {
    expect(estimate([{ at: 0, bytes: 0 }], 10)).toBeNull();
  });

  it("starts over when the import moves from reading to copying", () => {
    const samples = addSample(
      [
        { at: 0, bytes: 0 },
        { at: 1_000, bytes: 900 },
      ],
      { at: 2_000, bytes: 10 },
    );
    expect(samples).toEqual([{ at: 2_000, bytes: 10 }]);
  });
});
