import { describe, expect, it } from "vitest";
import {
  apertureGroup,
  correctDust,
  type DustProfile,
  type DustSample,
  measureProfile,
  profileBins,
  showsDust,
  snapDust,
  transmissionFor,
  windowAround,
} from "./dust.js";
import type { Spot } from "./edit.js";
import { type HealablePixels, healSpots } from "./healing.js";

const width = 300;
const height = 200;
const truth = { x: 150, y: 100 };
const trueRadius = 10;

function transmissionAt(distance: number): number {
  return distance >= trueRadius
    ? 1
    : 1 - 0.3 * (1 - (distance / trueRadius) ** 2);
}

function randomness(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

type Scene = (x: number, y: number) => number;

function noiseAt(x: number, y: number): number {
  const random = randomness(x * 7919 + y * 104_729 + 1);
  random();
  return (random() - 0.5) * 6;
}

function scenes(): Scene[] {
  return [
    () => 120,
    () => 150,
    () => 175,
    (x) => 100 + x / 3,
    (_, y) => 190 - y / 2,
    (x, y) => 110 + x / 6 + y / 8,
    (x, y) => 140 + 20 * Math.sin(x * 0.45 + 1) + 8 * noiseAt(x, y),
    (x, y) =>
      130 + 30 * Math.sin(x * 0.3) * Math.sin(y * 0.4 + 2) + noiseAt(x, y),
    (x, y) => 150 + 20 * Math.cos(x * 0.5 + y * 0.2) + noiseAt(x, y),
    (x, y) => 120 + 35 * Math.sin((x + y) * 0.25) + noiseAt(x, y),
  ];
}

function photo(
  scene: Scene,
  transmission: (distance: number) => number = transmissionAt,
): HealablePixels {
  const data = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const level =
        scene(x, y) * transmission(Math.hypot(x - truth.x, y - truth.y));
      const at = (y * width + x) * 3;
      data[at] = level;
      data[at + 1] = level * 0.95;
      data[at + 2] = level * 0.9;
    }
  }
  return { data, width, height, channels: 3 };
}

const marked: Spot = {
  x: (truth.x + 12) / (width - 1),
  y: truth.y / (height - 1),
  radius: 0.04,
};

function sampled(pixels: HealablePixels[], apertures: (number | null)[] = []) {
  return pixels.flatMap((each, index) => {
    const sample = windowAround(each, marked, apertures[index] ?? null);
    return sample ? [sample] : [];
  });
}

function error(pixels: HealablePixels, scene: Scene, radius: number): number {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (Math.hypot(x - truth.x, y - truth.y) > radius) continue;
      sum += Math.abs((pixels.data[(y * width + x) * 3] ?? 0) - scene(x, y));
      count += 1;
    }
  }
  return sum / count;
}

describe("snapDust", () => {
  const all = scenes();
  const samples = sampled(all.map((scene) => photo(scene)));

  it("finds the true centre from a click one radius away", () => {
    const snapped = snapDust(samples, marked);
    expect(Math.abs(snapped.x * (width - 1) - truth.x)).toBeLessThan(2.5);
    expect(Math.abs(snapped.y * (height - 1) - truth.y)).toBeLessThan(2.5);
  });

  it("fits the radius to where the shadow ends", () => {
    const snapped = snapDust(samples, marked);
    const pixels = snapped.radius * width;
    expect(pixels).toBeGreaterThan(trueRadius * 0.9);
    expect(pixels).toBeLessThan(trueRadius * 1.5);
  });

  it("keeps a radius within half and twice the marked one", () => {
    const wide = { ...marked, radius: 0.09 };
    const own = sampled(all.map((scene) => photo(scene)));
    const snapped = snapDust(
      own.flatMap((_, index) => {
        const sample = windowAround(photo(all[index] ?? (() => 0)), wide, null);
        return sample ? [sample] : [];
      }),
      wide,
    );
    expect(snapped.radius).toBeGreaterThanOrEqual(wide.radius * 0.5);
    expect(snapped.radius).toBeLessThanOrEqual(wide.radius * 2);
  });

  it("leaves the spot alone when the photos show no shadow", () => {
    const clean = sampled(all.map((scene) => photo(scene, () => 1)));
    expect(snapDust(clean, marked)).toEqual(marked);
  });
});

describe("measureProfile", () => {
  const all = scenes();
  const snapped: Spot = {
    x: truth.x / (width - 1),
    y: truth.y / (height - 1),
    radius: 0.04,
  };

  it("matches the transmission that was applied, measured on plain backgrounds", () => {
    const profile = measureProfile(
      sampled(all.map((scene) => photo(scene))),
      snapped,
    );
    expect(profile.photos).toBe(6);
    const radius = snapped.radius * width;
    for (const row of profile.all?.transmission ?? []) {
      row.forEach((value, bin) => {
        const distance = ((bin + 0.5) / profileBins) * radius;
        expect(Math.abs(value - transmissionAt(distance))).toBeLessThan(0.07);
      });
    }
  });

  it("skips photos where the area is clipped", () => {
    const burnt = photo(() => 255);
    const dark = photo(() => 2);
    const profile = measureProfile(
      sampled([photo(() => 150), burnt, dark]),
      snapped,
    );
    expect(profile.photos).toBe(1);
  });

  it("keeps a profile for each aperture group", () => {
    const profile = measureProfile(
      sampled(
        all.slice(0, 4).map((scene) => photo(scene)),
        [2.8, 2, 8, 16],
      ),
      snapped,
    );
    expect(profile.groups.wide?.photos).toBe(2);
    expect(profile.groups.middle?.photos).toBe(1);
    expect(profile.groups.narrow?.photos).toBe(1);
  });

  it("gives a sharp dark dot and a faint wide blur their own profiles", () => {
    const sharp = (distance: number) => (distance < 5 ? 0.6 : 1);
    const blur = (distance: number) =>
      distance < 10 ? 1 - 0.05 * (1 - distance / 10) : 1;
    const plain = all.slice(0, 5);
    const wide = plain.map((scene) => photo(scene, blur));
    const narrow = plain.map((scene) => photo(scene, sharp));
    const profile = measureProfile(
      sampled(
        [...wide, ...narrow],
        [2.8, 2.8, 2.8, 2.8, 2.8, 16, 16, 16, 16, 16],
      ),
      snapped,
    );
    const faint = transmissionFor(profile, 2.8);
    const dark = transmissionFor(profile, 16);
    expect(Math.min(...(faint?.[0] ?? []))).toBeGreaterThan(0.93);
    expect(Math.min(...(dark?.[0] ?? []))).toBeLessThan(0.7);
  });
});

describe("transmissionFor", () => {
  const group = (photos: number, level: number) => ({
    photos,
    transmission: [0, 1, 2].map(() => Array(profileBins).fill(level)),
  });

  it("uses the group of the aperture when it has enough photos", () => {
    const profile: DustProfile = {
      photos: 12,
      all: group(12, 0.9),
      groups: { wide: group(6, 0.5), narrow: group(6, 0.7) },
    };
    expect(transmissionFor(profile, 2.8)?.[0]?.[0]).toBe(0.5);
    expect(transmissionFor(profile, 16)?.[0]?.[0]).toBe(0.7);
  });

  it("falls back to the nearest group with enough photos, then to all of them", () => {
    const profile: DustProfile = {
      photos: 10,
      all: group(10, 0.9),
      groups: { wide: group(2, 0.5), middle: group(8, 0.6) },
    };
    expect(transmissionFor(profile, 2.8)?.[0]?.[0]).toBe(0.6);
    expect(transmissionFor(profile, 16)?.[0]?.[0]).toBe(0.6);
    expect(
      transmissionFor(
        { ...profile, groups: { wide: group(2, 0.5) } },
        2.8,
      )?.[0]?.[0],
    ).toBe(0.9);
    expect(transmissionFor(profile, null)?.[0]?.[0]).toBe(0.9);
  });

  it("uses the photo's own measurement when it is the only one", () => {
    const profile = measureProfile(sampled([photo(() => 150)], [4]), {
      x: truth.x / (width - 1),
      y: truth.y / (height - 1),
      radius: 0.04,
    });
    expect(transmissionFor(profile, 11)?.[0]?.[0]).toBeLessThan(0.8);
  });

  it("names the groups by f-number", () => {
    expect([2, 4, 5.6, 8, 11, null].map(apertureGroup)).toEqual([
      "wide",
      "wide",
      "middle",
      "middle",
      "narrow",
      null,
    ]);
  });
});

describe("correctDust", () => {
  const all = scenes();
  const spot: Spot = {
    x: truth.x / (width - 1),
    y: truth.y / (height - 1),
    radius: 0.04,
  };
  const applied = (distance: number) => transmissionAt(distance);
  const transmission = [0, 1, 2].map(() =>
    Array.from({ length: profileBins }, (_, bin) =>
      applied(((bin + 0.5) / profileBins) * spot.radius * width),
    ),
  );

  it("restores the detail under the dust, much closer than clone healing", () => {
    const texture = all[6] as Scene;
    const divided = photo(texture);
    correctDust(divided, [{ ...spot, transmission }]);
    const cloned = photo(texture);
    healSpots(cloned, [spot]);
    const before = error(photo(texture), texture, 9);
    const afterDivision = error(divided, texture, 9);
    const afterClone = error(cloned, texture, 9);
    expect(afterDivision).toBeLessThan(before / 4);
    expect(afterDivision).toBeLessThan(afterClone / 2);
  });

  it("restores a flat sky and a gradient", () => {
    for (const scene of [all[1], all[5]] as Scene[]) {
      const pixels = photo(scene);
      correctDust(pixels, [{ ...spot, transmission }]);
      expect(error(pixels, scene, 9)).toBeLessThan(2.5);
    }
  });

  it("changes nothing where the transmission is 1", () => {
    const pixels = photo(all[6] as Scene);
    const before = new Uint8ClampedArray(pixels.data);
    const none = [0, 1, 2].map(() => Array(profileBins).fill(1));
    correctDust(pixels, [{ ...spot, transmission: none }]);
    expect(pixels.data).toEqual(before);
    expect(showsDust(none)).toBe(false);
  });

  it("clones the spot while no profile is measured", () => {
    const pixels = photo(all[1] as Scene);
    correctDust(pixels, [{ ...spot, transmission: null }]);
    expect(error(pixels, all[1] as Scene, 9)).toBeLessThan(3);
  });

  it("blends toward clone healing where the transmission is very low", () => {
    const pixels = photo(
      () => 150,
      (distance) => (distance < 8 ? 0.1 : 1),
    );
    const deep = [0, 1, 2].map(() => Array(profileBins).fill(0.1));
    correctDust(pixels, [{ ...spot, transmission: deep }]);
    expect(
      Math.abs((pixels.data[(100 * width + 150) * 3] ?? 0) - 150),
    ).toBeLessThan(12);
  });
});

describe("windowAround", () => {
  it("returns nothing for a spot too close to the edge", () => {
    expect(
      windowAround(
        photo(() => 150),
        { x: 0.01, y: 0.01, radius: 0.04 },
        null,
      ),
    ).toBeNull();
  });

  it("keeps only the neighbourhood of the spot", () => {
    const sample: DustSample | null = windowAround(
      photo(() => 150),
      marked,
      5.6,
    );
    expect(sample?.pixels.width).toBeLessThan(width);
    expect(sample?.aperture).toBe(5.6);
  });
});

describe("a day with few plain backgrounds", () => {
  const sky = [
    () => 140,
    () => 150,
    (x: number) => 120 + x / 8,
    (_: number, y: number) => 170 - y / 6,
    () => 160,
    (x: number, y: number) => 130 + x / 10 + y / 12,
  ];
  const busy = Array.from(
    { length: 60 },
    (_, index) => (x: number, y: number) =>
      60 +
      40 * Math.sin(x * 0.7 + index) * Math.cos(y * 0.5 - index) +
      4 * noiseAt(x + index, y),
  );
  const samples = sampled(
    [...sky, ...busy].map((scene) => photo(scene)),
    [...sky, ...busy].map(() => 8),
  );

  it("measures the dust from the plain backgrounds alone", () => {
    const profile = measureProfile(samples, {
      x: truth.x / (width - 1),
      y: truth.y / (height - 1),
      radius: trueRadius / width,
    });
    expect(profile.photos).toBe(sky.length);
    const centre = transmissionFor(profile, 8)?.[0]?.[0] ?? 1;
    expect(centre).toBeGreaterThan(0.66);
    expect(centre).toBeLessThan(0.76);
  });

  it("still snaps to the dust among busy photos", () => {
    const snapped = snapDust(samples, marked);
    expect(Math.abs(snapped.x * (width - 1) - truth.x)).toBeLessThan(2.5);
    expect(Math.abs(snapped.y * (height - 1) - truth.y)).toBeLessThan(2.5);
  });

  it("clones the spot instead of deciding there is no dust from too few photos", () => {
    const thin: DustProfile = {
      photos: 2,
      all: {
        photos: 2,
        transmission: [0, 1, 2].map(() => Array(profileBins).fill(1)),
      },
      groups: {},
    };
    expect(transmissionFor(thin, 8)).toBeNull();
  });
});
