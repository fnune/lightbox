import { describe, expect, it } from "vitest";
import type { Spot } from "./edit.js";
import { dustShows, type HealablePixels, healSpots } from "./healing.js";

const width = 200;
const height = 150;

function field(
  value: (x: number, y: number) => number,
  channels: 3 | 4 = 3,
): HealablePixels {
  const data = new Uint8ClampedArray(width * height * channels).fill(255);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * channels;
      const level = value(x, y);
      data[at] = level;
      data[at + 1] = level;
      data[at + 2] = level + 10;
    }
  }
  return { data, width, height, channels };
}

function darkDot(
  pixels: HealablePixels,
  cx: number,
  cy: number,
  radius: number,
) {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (Math.hypot(x - cx, y - cy) <= radius) {
        const at = (y * width + x) * pixels.channels;
        pixels.data[at] = 20;
        pixels.data[at + 1] = 20;
        pixels.data[at + 2] = 25;
      }
    }
  }
}

const spot: Spot = { x: 100 / (width - 1), y: 75 / (height - 1), radius: 0.03 };

function redAt(pixels: HealablePixels, x: number, y: number): number {
  return pixels.data[(y * pixels.width + x) * pixels.channels] ?? 0;
}

describe("healSpots", () => {
  it("removes a dark dot from a flat field", () => {
    const pixels = field(() => 180);
    darkDot(pixels, 100, 75, 5);
    healSpots(pixels, [spot]);
    for (const [x, y] of [
      [100, 75],
      [97, 75],
      [103, 78],
      [100, 70],
    ] as const) {
      expect(Math.abs(redAt(pixels, x, y) - 180)).toBeLessThanOrEqual(2);
    }
  });

  it("removes a dark dot from a gently graded field", () => {
    const grade = (x: number, y: number) => 100 + x * 0.3 + y * 0.2;
    const pixels = field(grade);
    darkDot(pixels, 100, 75, 5);
    healSpots(pixels, [spot]);
    for (const [x, y] of [
      [100, 75],
      [96, 72],
      [104, 79],
    ] as const) {
      expect(Math.abs(redAt(pixels, x, y) - grade(x, y))).toBeLessThanOrEqual(
        6,
      );
    }
  });

  it("picks a source that looks like the surroundings, so a sky is filled with sky", () => {
    const sky = (_x: number, y: number) => (y < 100 ? 200 : 60);
    const pixels = field(sky);
    darkDot(pixels, 100, 60, 4);
    healSpots(pixels, [{ ...spot, y: 60 / (height - 1) }]);
    expect(Math.abs(redAt(pixels, 100, 60) - 200)).toBeLessThanOrEqual(3);
  });

  it("leaves pixels outside the spot and its feather untouched", () => {
    const pixels = field((x, y) => (x * 7 + y * 13) % 50);
    darkDot(pixels, 100, 75, 5);
    const before = Uint8ClampedArray.from(pixels.data);
    healSpots(pixels, [spot]);
    const reach = spot.radius * width * 1.35 + 2;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (Math.hypot(x - 100, y - 75) <= reach) continue;
        const at = (y * width + x) * 3;
        expect([...pixels.data.slice(at, at + 3)]).toEqual([
          ...before.slice(at, at + 3),
        ]);
      }
    }
  });

  it("changes nothing for an empty list", () => {
    const pixels = field((x, y) => (x + y) % 255);
    const before = Uint8ClampedArray.from(pixels.data);
    healSpots(pixels, []);
    expect(pixels.data).toEqual(before);
  });

  it("works on RGBA and leaves the alpha alone", () => {
    const pixels = field(() => 180, 4);
    darkDot(pixels, 100, 75, 5);
    healSpots(pixels, [spot]);
    expect(Math.abs(redAt(pixels, 100, 75) - 180)).toBeLessThanOrEqual(2);
    expect(pixels.data[(75 * width + 100) * 4 + 3]).toBe(255);
  });

  it("gives the same result every time", () => {
    const make = () => {
      const pixels = field((x, y) => (x * 3 + y * 5) % 90);
      darkDot(pixels, 100, 75, 5);
      healSpots(pixels, [spot]);
      return pixels.data;
    };
    expect(make()).toEqual(make());
  });

  it("skips a spot too close to the edge to have a surrounding", () => {
    const pixels = field(() => 180);
    darkDot(pixels, 1, 1, 1);
    const before = Uint8ClampedArray.from(pixels.data);
    healSpots(pixels, [{ x: 0.005, y: 0.007, radius: 0.03 }]);
    expect(pixels.data).toEqual(before);
  });
});

describe("dustShows", () => {
  const dot = { x: 100 / (width - 1), y: 75 / (height - 1), radius: 0.03 };

  function brighten(pixels: HealablePixels, level: number) {
    for (let y = 70; y < 80; y += 1) {
      for (let x = 95; x < 105; x += 1) {
        const at = (y * width + x) * 3;
        pixels.data[at] = level;
        pixels.data[at + 1] = level;
        pixels.data[at + 2] = level;
      }
    }
  }

  it("sees a dark dot on a flat field", () => {
    const pixels = field(() => 180);
    darkDot(pixels, 100, 75, 6);
    expect(dustShows(pixels, dot)).toBe(true);
  });

  it("sees a dark dot on a gentle gradient", () => {
    const pixels = field((x) => 150 + x / 10);
    darkDot(pixels, 100, 75, 6);
    expect(dustShows(pixels, dot)).toBe(true);
  });

  it("leaves a flat field alone", () => {
    expect(
      dustShows(
        field(() => 180),
        dot,
      ),
    ).toBe(false);
  });

  it("leaves a brighter spot alone", () => {
    const pixels = field(() => 100);
    brighten(pixels, 200);
    expect(dustShows(pixels, dot)).toBe(false);
  });

  it("leaves a busy textured area alone", () => {
    let seed = 7;
    const pixels = field(() => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return 60 + (seed / 2 ** 31) * 140;
    });
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (Math.hypot(x - 100, y - 75) > 6) continue;
        const at = (y * width + x) * 3;
        for (let channel = 0; channel < 3; channel += 1) {
          pixels.data[at + channel] = (pixels.data[at + channel] ?? 0) - 25;
        }
      }
    }
    expect(dustShows(pixels, dot)).toBe(false);
  });

  it("ignores a spot too close to the edge", () => {
    const pixels = field(() => 180);
    expect(dustShows(pixels, { x: 0.01, y: 0.01, radius: 0.03 })).toBe(false);
  });
});
