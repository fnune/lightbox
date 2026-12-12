import { describe, expect, it } from "vitest";
import {
  directionalEnergy,
  faceFocus,
  type Luminance,
  laplacianVariance,
  measureNoise,
  wholeFrame,
} from "./image-measures.js";

const side = 96;

function image(value: (x: number, y: number) => number): Luminance {
  const data = new Float32Array(side * side);
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) data[y * side + x] = value(x, y);
  }
  return { data, width: side, height: side };
}

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

const checkers = (x: number, y: number) =>
  (Math.floor(x / 16) + Math.floor(y / 16)) % 2 === 0 ? 40 : 210;

function blurred(source: Luminance, steps: [number, number][]): Luminance {
  return image((x, y) => {
    let total = 0;
    for (const [dx, dy] of steps) {
      const sx = Math.min(side - 1, Math.max(0, x + dx));
      const sy = Math.min(side - 1, Math.max(0, y + dy));
      total += source.data[sy * side + sx] ?? 0;
    }
    return total / steps.length;
  });
}

const sharp = image(checkers);
const box: [number, number][] = [];
for (let dy = -2; dy <= 2; dy += 1) {
  for (let dx = -2; dx <= 2; dx += 1) box.push([dx, dy]);
}
const soft = blurred(sharp, box);
const shaken = blurred(
  sharp,
  [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((dx): [number, number] => [dx, 0]),
);

describe("laplacianVariance", () => {
  it("is higher for a sharp frame than for the same frame out of focus", () => {
    expect(laplacianVariance(sharp, wholeFrame(sharp))).toBeGreaterThan(
      4 * laplacianVariance(soft, wholeFrame(soft)),
    );
  });

  it("measures only the region asked for", () => {
    const half = image((x, y) => (x < side / 2 ? checkers(x, y) : 128));
    const left = { left: 0, top: 0, width: side / 2 - 2, height: side };
    const right = {
      left: side / 2 + 2,
      top: 0,
      width: side / 2 - 4,
      height: side,
    };
    expect(laplacianVariance(half, right)).toBe(0);
    expect(laplacianVariance(half, left)).toBeGreaterThan(0);
  });
});

describe("directionalEnergy", () => {
  it("finds edges smeared in one direction when the camera shook", () => {
    const shake = directionalEnergy(shaken, wholeFrame(shaken));
    expect(shake.anisotropy).toBeGreaterThan(3);
    expect(shake.weakestAngle).toBe(0);
  });

  it("finds edges soft in every direction when focus was missed", () => {
    expect(directionalEnergy(soft, wholeFrame(soft)).anisotropy).toBeLessThan(
      2,
    );
  });
});

describe("measureNoise", () => {
  it("estimates added noise from flat areas, not from edges", () => {
    const squares = (x: number, y: number) =>
      (Math.floor(x / 48) + Math.floor(y / 48)) % 2 === 0 ? 40 : 200;
    const next = random(7);
    const noisy = image((x, y) => squares(x, y) + (next() - 0.5) * 2 * 12);
    const clean = measureNoise(image(squares)).sigma;
    const estimate = measureNoise(noisy).sigma;
    expect(clean).toBeLessThan(1);
    expect(estimate).toBeGreaterThan(4);
    expect(estimate).toBeLessThan(10);
  });

  it("measures the detail that noise alone adds, so it is not taken for sharpness", () => {
    const next = random(13);
    const noisy = image((x, y) => checkers(x, y) + (next() - 0.5) * 2 * 30);
    const { floor } = measureNoise(noisy);
    const quiet = laplacianVariance(sharp, wholeFrame(sharp));
    const grainy = laplacianVariance(noisy, wholeFrame(noisy));
    expect(grainy - floor).toBeLessThan(quiet * 1.5);
  });

  it("does not underestimate heavy noise by picking its quietest pixels", () => {
    const next = random(11);
    const amplitude = 40;
    const noisy = image(() => 128 + (next() - 0.5) * 2 * amplitude);
    expect(measureNoise(noisy).sigma).toBeCloseTo(
      amplitude / Math.sqrt(3),
      -0.5,
    );
  });
});

describe("faceFocus", () => {
  it("rates a face out of focus far below the same face in focus", () => {
    const focused = faceFocus(sharp, wholeFrame(sharp)) ?? 0;
    const missed = faceFocus(soft, wholeFrame(soft)) ?? 0;
    expect(missed).toBeLessThan(focused / 2);
  });

  it("makes no claim about a face too small to judge", () => {
    expect(
      faceFocus(sharp, { left: 10, top: 10, width: 40, height: 40 }),
    ).toBeNull();
  });
});
