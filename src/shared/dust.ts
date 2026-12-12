import { luma, type Spot } from "./edit.js";
import {
  clonePatch,
  discOf,
  featherOf,
  featherWeight,
  fits,
  type HealablePixels,
  indexOf,
  minimumRadius,
  paintPatch,
  ringEnd,
  ringStart,
} from "./healing.js";

export const profileBins = 8;
export const minimumGroup = 5;

const windowReach = 5;
const insideShare = 0.6;
const snapReach = 1.5;
const coarseStep = 0.25;
const fineStep = 0.0625;
const snapPull = 0.002;
const snapGain = 0.985;
const edgeRing = { from: 2.1, to: 2.8 };
const edgeBins = 16;
const edgeSpan = 2;
const edgeDip = 0.03;
const edgeMargin = 1.1;
const radiusScale = { min: 0.5, max: 2 };
const clipped = { below: 12, above: 243 };
const showsBelow = 0.97;
const cloneBelow = 0.5;
const cloneFully = 0.25;
const lowestTransmission = 0.05;
const plainBelow = 0.03;

export type ApertureGroup = "wide" | "middle" | "narrow";
const groupOrder: ApertureGroup[] = ["wide", "middle", "narrow"];

export interface DustGroup {
  photos: number;
  transmission: number[][];
}

export interface DustProfile {
  photos: number;
  all: DustGroup | null;
  groups: Partial<Record<ApertureGroup, DustGroup>>;
}

export interface DustCorrection extends Spot {
  transmission: number[][] | null;
}

export interface DustSample {
  pixels: HealablePixels;
  left: number;
  top: number;
  width: number;
  height: number;
  aperture: number | null;
}

export function apertureGroup(aperture: number | null): ApertureGroup | null {
  if (aperture === null) return null;
  if (aperture <= 4) return "wide";
  if (aperture <= 8) return "middle";
  return "narrow";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function lumaOf(levels: number[]): number {
  return (
    luma.red * (levels[0] ?? 0) +
    luma.green * (levels[1] ?? 0) +
    luma.blue * (levels[2] ?? 0)
  );
}

interface Place {
  cx: number;
  cy: number;
  radius: number;
}

function placeOf(sample: DustSample, spot: Spot): Place {
  return {
    cx: Math.round(spot.x * (sample.width - 1)) - sample.left,
    cy: Math.round(spot.y * (sample.height - 1)) - sample.top,
    radius: Math.max(minimumRadius, spot.radius * sample.width),
  };
}

function reaches(
  pixels: HealablePixels,
  { cx, cy }: Place,
  distance: number,
): boolean {
  const reach = Math.ceil(distance);
  return (
    cx - reach >= 0 &&
    cy - reach >= 0 &&
    cx + reach < pixels.width &&
    cy + reach < pixels.height
  );
}

function strideOf(radius: number): number {
  return Math.max(1, Math.floor(radius / 10));
}

function ringLevels(
  pixels: HealablePixels,
  place: Place,
  from: number,
  to: number,
): number[] | null {
  const stride = strideOf(place.radius);
  const outer = Math.ceil(place.radius * to);
  const sums = [0, 0, 0];
  let count = 0;
  for (let dy = -outer; dy <= outer; dy += stride) {
    for (let dx = -outer; dx <= outer; dx += stride) {
      const distance = Math.hypot(dx, dy);
      if (distance < place.radius * from || distance > place.radius * to)
        continue;
      const at = indexOf(pixels, place.cx + dx, place.cy + dy);
      for (let channel = 0; channel < 3; channel += 1) {
        sums[channel] = (sums[channel] ?? 0) + (pixels.data[at + channel] ?? 0);
      }
      count += 1;
    }
  }
  if (count === 0) return null;
  return sums.map((sum) => sum / count);
}

function isClipped(levels: number[]): boolean {
  const level = lumaOf(levels);
  return level <= clipped.below || level >= clipped.above;
}

function isPlain(pixels: HealablePixels, place: Place): boolean {
  if (!reaches(pixels, place, place.radius * edgeRing.to)) return false;
  const stride = strideOf(place.radius);
  const outer = Math.ceil(place.radius * edgeRing.to);
  const points: [number, number, number][] = [];
  for (let dy = -outer; dy <= outer; dy += stride) {
    for (let dx = -outer; dx <= outer; dx += stride) {
      const distance = Math.hypot(dx, dy);
      if (
        distance < place.radius * ringStart ||
        distance > place.radius * edgeRing.to
      )
        continue;
      points.push([dx, dy, pixelLuma(pixels, place.cx + dx, place.cy + dy)]);
    }
  }
  if (points.length < 8) return false;
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (const [x, y, z] of points) {
    sumX += x;
    sumY += y;
    sumZ += z;
  }
  const count = points.length;
  const meanX = sumX / count;
  const meanY = sumY / count;
  const meanZ = sumZ / count;
  if (meanZ <= 0) return false;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  let xz = 0;
  let yz = 0;
  for (const [x, y, z] of points) {
    const [u, v, w] = [x - meanX, y - meanY, z - meanZ];
    xx += u * u;
    yy += v * v;
    xy += u * v;
    xz += u * w;
    yz += v * w;
  }
  const determinant = xx * yy - xy * xy;
  const slopeX = determinant === 0 ? 0 : (xz * yy - yz * xy) / determinant;
  const slopeY = determinant === 0 ? 0 : (yz * xx - xz * xy) / determinant;
  const deviations = points.map(([x, y, z]) =>
    Math.abs(z - meanZ - slopeX * (x - meanX) - slopeY * (y - meanY)),
  );
  return (median(deviations) * 1.4826) / meanZ <= plainBelow;
}

function pixelLuma(pixels: HealablePixels, x: number, y: number): number {
  const at = indexOf(pixels, x, y);
  return (
    luma.red * (pixels.data[at] ?? 0) +
    luma.green * (pixels.data[at + 1] ?? 0) +
    luma.blue * (pixels.data[at + 2] ?? 0)
  );
}

function shadowAt(pixels: HealablePixels, place: Place): number | null {
  if (!reaches(pixels, place, place.radius * ringEnd)) return null;
  const ring = ringLevels(pixels, place, ringStart, ringEnd);
  if (ring === null || isClipped(ring)) return null;
  const stride = strideOf(place.radius);
  const inner = place.radius * insideShare;
  let sum = 0;
  let count = 0;
  for (let dy = -Math.floor(inner); dy <= inner; dy += stride) {
    for (let dx = -Math.floor(inner); dx <= inner; dx += stride) {
      if (Math.hypot(dx, dy) > inner) continue;
      sum += pixelLuma(pixels, place.cx + dx, place.cy + dy);
      count += 1;
    }
  }
  return count === 0 ? null : sum / count / lumaOf(ring);
}

export function windowAround(
  pixels: HealablePixels,
  spot: Spot,
  aperture: number | null,
): DustSample | null {
  const disc = discOf(pixels, spot);
  if (!fits(pixels, disc)) return null;
  const reach = Math.ceil(disc.radius * windowReach);
  const left = Math.max(0, disc.x - reach);
  const top = Math.max(0, disc.y - reach);
  const width = Math.min(pixels.width, disc.x + reach + 1) - left;
  const height = Math.min(pixels.height, disc.y + reach + 1) - top;
  const data = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = indexOf(pixels, left + x, top + y);
      const to = (y * width + x) * 3;
      data[to] = pixels.data[from] ?? 0;
      data[to + 1] = pixels.data[from + 1] ?? 0;
      data[to + 2] = pixels.data[from + 2] ?? 0;
    }
  }
  return {
    pixels: { data, width, height, channels: 3 },
    left,
    top,
    width: pixels.width,
    height: pixels.height,
    aperture,
  };
}

function medianShadow(
  samples: DustSample[],
  spot: Spot,
  shiftX: number,
  shiftY: number,
): number | null {
  const scores: number[] = [];
  for (const sample of samples) {
    const place = placeOf(sample, spot);
    const score = shadowAt(sample.pixels, {
      cx: place.cx + Math.round(shiftX * place.radius),
      cy: place.cy + Math.round(shiftY * place.radius),
      radius: place.radius,
    });
    if (score !== null) scores.push(score);
  }
  return scores.length === 0 ? null : median(scores);
}

function darkestShift(
  samples: DustSample[],
  spot: Spot,
  around: [number, number],
  reach: number,
  step: number,
): { shift: [number, number]; score: number } | null {
  let best: { shift: [number, number]; score: number; pulled: number } | null =
    null;
  const steps = Math.round(reach / step);
  for (let row = -steps; row <= steps; row += 1) {
    for (let column = -steps; column <= steps; column += 1) {
      const shift: [number, number] = [
        around[0] + column * step,
        around[1] + row * step,
      ];
      const away = Math.hypot(shift[0], shift[1]);
      if (away > snapReach) continue;
      const score = medianShadow(samples, spot, shift[0], shift[1]);
      if (score === null) continue;
      const pulled = score + snapPull * away;
      if (best === null || pulled < best.pulled) {
        best = { shift, score, pulled };
      }
    }
  }
  return best && { shift: best.shift, score: best.score };
}

function widthOfShadow(
  samples: DustSample[],
  spot: Spot,
  shift: [number, number],
): number {
  const profiles: number[][] = [];
  for (const sample of samples) {
    const base = placeOf(sample, spot);
    const place = {
      cx: base.cx + Math.round(shift[0] * base.radius),
      cy: base.cy + Math.round(shift[1] * base.radius),
      radius: base.radius,
    };
    if (!isPlain(sample.pixels, place)) continue;
    const ring = ringLevels(sample.pixels, place, edgeRing.from, edgeRing.to);
    if (ring === null || isClipped(ring)) continue;
    const sums = new Array<number>(edgeBins).fill(0);
    const counts = new Array<number>(edgeBins).fill(0);
    const reach = Math.ceil(place.radius * edgeSpan);
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const distance = Math.hypot(dx, dy) / place.radius;
        if (distance >= edgeSpan) continue;
        const bin = Math.floor((distance / edgeSpan) * edgeBins);
        sums[bin] =
          (sums[bin] ?? 0) +
          pixelLuma(sample.pixels, place.cx + dx, place.cy + dy);
        counts[bin] = (counts[bin] ?? 0) + 1;
      }
    }
    const level = lumaOf(ring);
    profiles.push(
      sums.map((sum, bin) =>
        (counts[bin] ?? 0) === 0 ? 1 : sum / (counts[bin] ?? 1) / level,
      ),
    );
  }
  if (profiles.length === 0) return 1;
  let outermost = -1;
  for (let bin = 0; bin < edgeBins; bin += 1) {
    if (median(profiles.map((profile) => profile[bin] ?? 1)) < 1 - edgeDip) {
      outermost = bin;
    }
  }
  if (outermost < 0) return 1;
  const edge = ((outermost + 1) / edgeBins) * edgeSpan * edgeMargin;
  return Math.min(radiusScale.max, Math.max(radiusScale.min, edge));
}

export function snapDust(all: DustSample[], spot: Spot): Spot {
  const first = all[0];
  if (!first) return spot;
  const samples = all.filter((sample) =>
    isPlain(sample.pixels, placeOf(sample, spot)),
  );
  if (samples.length === 0) return spot;
  const coarse = darkestShift(samples, spot, [0, 0], snapReach, coarseStep);
  if (coarse === null || coarse.score > snapGain) return spot;
  const fine =
    darkestShift(samples, spot, coarse.shift, coarseStep, fineStep) ?? coarse;
  const scale = widthOfShadow(samples, spot, fine.shift);
  const place = placeOf(first, spot);
  const within = (value: number) => Math.min(1, Math.max(0, value));
  return {
    x: within(spot.x + (fine.shift[0] * place.radius) / (first.width - 1)),
    y: within(spot.y + (fine.shift[1] * place.radius) / (first.height - 1)),
    radius: Math.min(0.1, Math.max(0.001, spot.radius * scale)),
  };
}

function filled(values: number[]): number[] {
  const known = values.filter((value) => !Number.isNaN(value));
  if (known.length === 0) return values.map(() => 1);
  let last = known[0] ?? 1;
  return values.map((value) => {
    if (!Number.isNaN(value)) last = value;
    return last;
  });
}

function measureOne(sample: DustSample, spot: Spot): number[][] | null {
  const place = placeOf(sample, spot);
  const { pixels } = sample;
  if (!isPlain(pixels, place)) return null;
  const ring = ringLevels(pixels, place, ringStart, ringEnd);
  if (ring === null || isClipped(ring)) return null;
  const sums = [0, 1, 2].map(() => new Array<number>(profileBins).fill(0));
  const counts = new Array<number>(profileBins).fill(0);
  const reach = Math.ceil(place.radius);
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const distance = Math.hypot(dx, dy) / place.radius;
      if (distance >= 1) continue;
      const bin = Math.floor(distance * profileBins);
      const at = indexOf(pixels, place.cx + dx, place.cy + dy);
      for (let channel = 0; channel < 3; channel += 1) {
        const row = sums[channel];
        if (row) row[bin] = (row[bin] ?? 0) + (pixels.data[at + channel] ?? 0);
      }
      counts[bin] = (counts[bin] ?? 0) + 1;
    }
  }
  return sums.map((row, channel) =>
    row.map((sum, bin) =>
      (counts[bin] ?? 0) === 0
        ? Number.NaN
        : sum / (counts[bin] ?? 1) / Math.max(1, ring[channel] ?? 1),
    ),
  );
}

function groupOf(measures: number[][][]): DustGroup {
  const transmission = [0, 1, 2].map((channel) =>
    filled(
      Array.from({ length: profileBins }, (_, bin) => {
        const values = measures
          .map((measure) => measure[channel]?.[bin] ?? Number.NaN)
          .filter((value) => !Number.isNaN(value));
        return values.length === 0
          ? Number.NaN
          : Math.round(median(values) * 1000) / 1000;
      }),
    ),
  );
  return { photos: measures.length, transmission };
}

export function measureProfile(samples: DustSample[], spot: Spot): DustProfile {
  const measured: { aperture: number | null; measure: number[][] }[] = [];
  for (const sample of samples) {
    const measure = measureOne(sample, spot);
    if (measure) measured.push({ aperture: sample.aperture, measure });
  }
  if (measured.length === 0) return { photos: 0, all: null, groups: {} };
  const groups: Partial<Record<ApertureGroup, DustGroup>> = {};
  for (const name of groupOrder) {
    const inGroup = measured.filter(
      ({ aperture }) => apertureGroup(aperture) === name,
    );
    if (inGroup.length > 0) {
      groups[name] = groupOf(inGroup.map(({ measure }) => measure));
    }
  }
  return {
    photos: measured.length,
    all: groupOf(measured.map(({ measure }) => measure)),
    groups,
  };
}

function groupFor(
  profile: DustProfile,
  aperture: number | null,
): DustGroup | null {
  const own = apertureGroup(aperture);
  if (own !== null) {
    const ownIndex = groupOrder.indexOf(own);
    const byDistance = [...groupOrder].sort(
      (a, b) =>
        Math.abs(groupOrder.indexOf(a) - ownIndex) -
        Math.abs(groupOrder.indexOf(b) - ownIndex),
    );
    for (const name of byDistance) {
      const group = profile.groups[name];
      if (group && group.photos >= minimumGroup) return group;
    }
  }
  return profile.all;
}

export function transmissionFor(
  profile: DustProfile,
  aperture: number | null,
): number[][] | null {
  const group = groupFor(profile, aperture);
  if (group === null) return null;
  if (group.photos < minimumGroup && !showsDust(group.transmission))
    return null;
  return group.transmission;
}

export function showsDust(transmission: number[][] | null): boolean {
  if (transmission === null) return true;
  return transmission.some((row) => row.some((value) => value < showsBelow));
}

function transmissionAt(
  transmission: number[][],
  channel: number,
  ratio: number,
): number {
  const row = transmission[channel] ?? [];
  const position = Math.min(
    row.length - 1,
    Math.max(0, ratio * row.length - 0.5),
  );
  const below = Math.floor(position);
  const above = Math.min(row.length - 1, below + 1);
  const share = position - below;
  return (row[below] ?? 1) * (1 - share) + (row[above] ?? 1) * share;
}

function divideSpot(
  pixels: HealablePixels,
  spot: DustCorrection,
  transmission: number[][],
): void {
  const disc = discOf(pixels, spot);
  if (!fits(pixels, disc)) return;
  const { radius } = disc;
  const feather = featherOf(radius);
  const reach = Math.ceil(radius + feather);
  const lowest = Math.min(...transmission.flat());
  const patch = lowest < cloneBelow ? clonePatch(pixels, spot) : null;
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const distance = Math.hypot(dx, dy);
      const weight = featherWeight(distance, radius, feather);
      if (weight === 0) continue;
      const ratio = Math.min(1, distance / radius);
      const levels = [0, 1, 2].map((channel) =>
        Math.max(
          lowestTransmission,
          transmissionAt(transmission, channel, ratio),
        ),
      );
      const blend = patch
        ? Math.min(
            1,
            Math.max(
              0,
              (cloneBelow - Math.min(...levels)) / (cloneBelow - cloneFully),
            ),
          )
        : 0;
      const at = indexOf(pixels, disc.x + dx, disc.y + dy);
      const slot = ((dy + reach) * (reach * 2 + 1) + dx + reach) * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        const original = pixels.data[at + channel] ?? 0;
        const divided =
          original + (original / (levels[channel] ?? 1) - original) * weight;
        const cloned = patch?.filled[slot + channel] ?? divided;
        pixels.data[at + channel] = Math.min(
          255,
          Math.max(0, Math.round(divided * (1 - blend) + cloned * blend)),
        );
      }
    }
  }
}

export function correctDust(
  pixels: HealablePixels,
  corrections: DustCorrection[],
): void {
  for (const correction of corrections) {
    if (correction.transmission === null) {
      const patch = clonePatch(pixels, correction);
      if (patch) paintPatch(pixels, patch);
    } else if (showsDust(correction.transmission)) {
      divideSpot(pixels, correction, correction.transmission);
    }
  }
}
