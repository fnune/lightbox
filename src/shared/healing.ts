import type { Spot } from "./edit.js";

export interface HealablePixels {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
  channels: 3 | 4;
}

const directions: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
];
const distances = [3, 4.5, 6];
export const ringStart = 1.1;
export const ringEnd = 1.6;
const featherShare = 0.35;
export const minimumRadius = 2;

export interface Disc {
  x: number;
  y: number;
  radius: number;
}

export function fits(pixels: HealablePixels, { x, y, radius }: Disc): boolean {
  const reach = Math.ceil(radius * ringEnd);
  return (
    x - reach >= 0 &&
    y - reach >= 0 &&
    x + reach < pixels.width &&
    y + reach < pixels.height
  );
}

export function ringOffsets(radius: number): [number, number][] {
  const stride = Math.max(1, Math.floor(radius / 10));
  const outer = Math.ceil(radius * ringEnd);
  const offsets: [number, number][] = [];
  for (let dy = -outer; dy <= outer; dy += stride) {
    for (let dx = -outer; dx <= outer; dx += stride) {
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance >= radius * ringStart && distance <= radius * ringEnd) {
        offsets.push([dx, dy]);
      }
    }
  }
  return offsets;
}

export function indexOf(pixels: HealablePixels, x: number, y: number): number {
  return (y * pixels.width + x) * pixels.channels;
}

function ringDifference(
  pixels: HealablePixels,
  target: Disc,
  source: Disc,
  offsets: [number, number][],
): number {
  let sum = 0;
  for (const [dx, dy] of offsets) {
    const here = indexOf(pixels, target.x + dx, target.y + dy);
    const there = indexOf(pixels, source.x + dx, source.y + dy);
    for (let channel = 0; channel < 3; channel += 1) {
      const gap =
        (pixels.data[here + channel] ?? 0) -
        (pixels.data[there + channel] ?? 0);
      sum += gap * gap;
    }
  }
  return sum;
}

function ringShift(
  pixels: HealablePixels,
  target: Disc,
  source: Disc,
  offsets: [number, number][],
): [number, number, number] {
  const shift: [number, number, number] = [0, 0, 0];
  for (const [dx, dy] of offsets) {
    const here = indexOf(pixels, target.x + dx, target.y + dy);
    const there = indexOf(pixels, source.x + dx, source.y + dy);
    for (let channel = 0; channel < 3; channel += 1) {
      shift[channel] =
        (shift[channel] ?? 0) +
        (pixels.data[here + channel] ?? 0) -
        (pixels.data[there + channel] ?? 0);
    }
  }
  return [
    shift[0] / offsets.length,
    shift[1] / offsets.length,
    shift[2] / offsets.length,
  ];
}

function smooth(value: number): number {
  return value * value * (3 - 2 * value);
}

function bestSource(
  pixels: HealablePixels,
  target: Disc,
  offsets: [number, number][],
): Disc | null {
  let best: Disc | null = null;
  let bestDifference = Number.POSITIVE_INFINITY;
  for (const distance of distances) {
    for (const [dx, dy] of directions) {
      const source = {
        x: Math.round(target.x + dx * distance * target.radius),
        y: Math.round(target.y + dy * distance * target.radius),
        radius: target.radius,
      };
      if (!fits(pixels, source)) continue;
      const difference = ringDifference(pixels, target, source, offsets);
      if (difference < bestDifference) {
        best = source;
        bestDifference = difference;
      }
    }
  }
  return best;
}

export interface Patch {
  target: Disc;
  reach: number;
  side: number;
  filled: Float32Array;
  weights: Float32Array;
}

export function discOf(pixels: HealablePixels, spot: Spot): Disc {
  return {
    x: Math.round(spot.x * (pixels.width - 1)),
    y: Math.round(spot.y * (pixels.height - 1)),
    radius: Math.max(minimumRadius, spot.radius * pixels.width),
  };
}

export function featherOf(radius: number): number {
  return Math.max(1.5, radius * featherShare);
}

export function featherWeight(
  distance: number,
  radius: number,
  feather: number,
): number {
  if (distance >= radius + feather) return 0;
  return distance <= radius ? 1 : smooth(1 - (distance - radius) / feather);
}

export function clonePatch(pixels: HealablePixels, spot: Spot): Patch | null {
  const target = discOf(pixels, spot);
  const { radius } = target;
  if (!fits(pixels, target)) return null;
  const offsets = ringOffsets(radius);
  const source = bestSource(pixels, target, offsets);
  if (!source) return null;
  const shift = ringShift(pixels, target, source, offsets);
  const feather = featherOf(radius);
  const reach = Math.ceil(radius + feather);
  const side = reach * 2 + 1;
  const filled = new Float32Array(side * side * 3);
  const weights = new Float32Array(side * side);
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const weight = featherWeight(Math.hypot(dx, dy), radius, feather);
      if (weight === 0) continue;
      const slot = (dy + reach) * side + dx + reach;
      weights[slot] = weight;
      const here = indexOf(pixels, target.x + dx, target.y + dy);
      const there = indexOf(pixels, source.x + dx, source.y + dy);
      for (let channel = 0; channel < 3; channel += 1) {
        const patch =
          (pixels.data[there + channel] ?? 0) + (shift[channel] ?? 0);
        const original = pixels.data[here + channel] ?? 0;
        filled[slot * 3 + channel] = original + (patch - original) * weight;
      }
    }
  }
  return { target, reach, side, filled, weights };
}

export function paintPatch(pixels: HealablePixels, patch: Patch): void {
  const { target, reach, side, filled, weights } = patch;
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const slot = (dy + reach) * side + dx + reach;
      if ((weights[slot] ?? 0) === 0) continue;
      const here = indexOf(pixels, target.x + dx, target.y + dy);
      for (let channel = 0; channel < 3; channel += 1) {
        pixels.data[here + channel] = Math.min(
          255,
          Math.max(0, Math.round(filled[slot * 3 + channel] ?? 0)),
        );
      }
    }
  }
}

export function healSpots(pixels: HealablePixels, spots: Spot[]): void {
  for (const spot of spots) {
    const patch = clonePatch(pixels, spot);
    if (patch) paintPatch(pixels, patch);
  }
}
