import { luma, type Spot } from "./edit.js";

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
const ringStart = 1.1;
const ringEnd = 1.6;
const featherShare = 0.35;
const minimumRadius = 2;

interface Disc {
  x: number;
  y: number;
  radius: number;
}

function fits(pixels: HealablePixels, { x, y, radius }: Disc): boolean {
  const reach = Math.ceil(radius * ringEnd);
  return (
    x - reach >= 0 &&
    y - reach >= 0 &&
    x + reach < pixels.width &&
    y + reach < pixels.height
  );
}

function ringOffsets(radius: number): [number, number][] {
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

function indexOf(pixels: HealablePixels, x: number, y: number): number {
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

function healSpot(pixels: HealablePixels, spot: Spot): void {
  const radius = Math.max(minimumRadius, spot.radius * pixels.width);
  const target = {
    x: Math.round(spot.x * (pixels.width - 1)),
    y: Math.round(spot.y * (pixels.height - 1)),
    radius,
  };
  if (!fits(pixels, target)) return;
  const offsets = ringOffsets(radius);
  const source = bestSource(pixels, target, offsets);
  if (!source) return;
  const shift = ringShift(pixels, target, source, offsets);
  const feather = Math.max(1.5, radius * featherShare);
  const reach = Math.ceil(radius + feather);
  const side = reach * 2 + 1;
  const filled = new Float32Array(side * side * 3);
  const weights = new Float32Array(side * side);
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance >= radius + feather) continue;
      const weight =
        distance <= radius ? 1 : smooth(1 - (distance - radius) / feather);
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
  for (const spot of spots) healSpot(pixels, spot);
}

export const dustVisibility = {
  innerShare: 0.6,
  minimumDip: 8,
  noiseMultiple: 2,
};

function lumaAt(pixels: HealablePixels, x: number, y: number): number {
  const at = indexOf(pixels, x, y);
  return (
    luma.red * (pixels.data[at] ?? 0) +
    luma.green * (pixels.data[at + 1] ?? 0) +
    luma.blue * (pixels.data[at + 2] ?? 0)
  );
}

export function dustShows(pixels: HealablePixels, spot: Spot): boolean {
  const radius = Math.max(minimumRadius, spot.radius * pixels.width);
  const target = {
    x: Math.round(spot.x * (pixels.width - 1)),
    y: Math.round(spot.y * (pixels.height - 1)),
    radius,
  };
  if (!fits(pixels, target)) return false;
  const inner = radius * dustVisibility.innerShare;
  const reach = Math.ceil(radius * ringEnd);
  let insideSum = 0;
  let insideCount = 0;
  let ringSum = 0;
  let ringSquares = 0;
  let ringCount = 0;
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const distance = Math.sqrt(dx * dx + dy * dy);
      const inside = distance <= inner;
      const inRing =
        distance >= radius * ringStart && distance <= radius * ringEnd;
      if (!inside && !inRing) continue;
      const level = lumaAt(pixels, target.x + dx, target.y + dy);
      if (inside) {
        insideSum += level;
        insideCount += 1;
      } else {
        ringSum += level;
        ringSquares += level * level;
        ringCount += 1;
      }
    }
  }
  if (insideCount === 0 || ringCount === 0) return false;
  const ringMean = ringSum / ringCount;
  const noise = Math.sqrt(
    Math.max(0, ringSquares / ringCount - ringMean * ringMean),
  );
  const dip = ringMean - insideSum / insideCount;
  return (
    dip >
    Math.max(dustVisibility.minimumDip, dustVisibility.noiseMultiple * noise)
  );
}
