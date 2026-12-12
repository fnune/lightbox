import type { Spot } from "./edit.js";

export interface HealablePixels {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
  channels: 3 | 4;
}

const directions: [number, number][] = Array.from({ length: 16 }, (_, at) => [
  Math.cos((at / 16) * 2 * Math.PI),
  Math.sin((at / 16) * 2 * Math.PI),
]);
const distances = [2.5, 3, 4.5, 6];
export const ringStart = 1.1;
export const ringEnd = 1.6;
const featherShare = 0.35;
const edgeSectors = 16;
const plainReach = 2.5;
const plainBelow = 0.03;
const plainDarkest = 12;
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
  const sums = [0, 0, 0];
  const squares = [0, 0, 0];
  for (const [dx, dy] of offsets) {
    const here = indexOf(pixels, target.x + dx, target.y + dy);
    const there = indexOf(pixels, source.x + dx, source.y + dy);
    for (let channel = 0; channel < 3; channel += 1) {
      const gap =
        (pixels.data[here + channel] ?? 0) -
        (pixels.data[there + channel] ?? 0);
      sums[channel] = (sums[channel] ?? 0) + gap;
      squares[channel] = (squares[channel] ?? 0) + gap * gap;
    }
  }
  const count = Math.max(1, offsets.length);
  let spread = 0;
  for (let channel = 0; channel < 3; channel += 1) {
    const mean = (sums[channel] ?? 0) / count;
    spread += (squares[channel] ?? 0) / count - mean * mean;
  }
  return spread;
}

function lumaAt(pixels: HealablePixels, x: number, y: number): number {
  const at = indexOf(pixels, x, y);
  return (
    0.2126 * (pixels.data[at] ?? 0) +
    0.7152 * (pixels.data[at + 1] ?? 0) +
    0.0722 * (pixels.data[at + 2] ?? 0)
  );
}

function unexplainedInside(
  pixels: HealablePixels,
  source: Disc,
  offsets: [number, number][],
): number {
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  const points = offsets.map(([dx, dy]) => {
    const z = lumaAt(pixels, source.x + dx, source.y + dy);
    sumX += dx;
    sumY += dy;
    sumZ += z;
    return [dx, dy, z] as const;
  });
  const count = Math.max(1, points.length);
  const [meanX, meanY, meanZ] = [sumX / count, sumY / count, sumZ / count];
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
  const stride = Math.max(1, Math.floor(source.radius / 10));
  const reach = Math.floor(source.radius);
  let squares = 0;
  let inside = 0;
  for (let dy = -reach; dy <= reach; dy += stride) {
    for (let dx = -reach; dx <= reach; dx += stride) {
      if (Math.hypot(dx, dy) > source.radius) continue;
      const expected = meanZ + slopeX * (dx - meanX) + slopeY * (dy - meanY);
      const gap = lumaAt(pixels, source.x + dx, source.y + dy) - expected;
      squares += gap * gap;
      inside += 1;
    }
  }
  return inside === 0 ? 0 : (3 * squares) / inside;
}

interface EdgeShift {
  x: number;
  y: number;
  shift: [number, number, number];
}

function edgeShifts(
  pixels: HealablePixels,
  target: Disc,
  source: Disc,
  offsets: [number, number][],
): EdgeShift[] {
  const gaps = Array.from({ length: edgeSectors }, () =>
    [0, 1, 2].map((): number[] => []),
  );
  for (const [dx, dy] of offsets) {
    const angle = Math.atan2(dy, dx) + Math.PI;
    const sector =
      Math.floor((angle / (2 * Math.PI)) * edgeSectors) % edgeSectors;
    const here = indexOf(pixels, target.x + dx, target.y + dy);
    const there = indexOf(pixels, source.x + dx, source.y + dy);
    for (let channel = 0; channel < 3; channel += 1) {
      gaps[sector]?.[channel]?.push(
        (pixels.data[here + channel] ?? 0) -
          (pixels.data[there + channel] ?? 0),
      );
    }
  }
  const middle = ((ringStart + ringEnd) / 2) * target.radius;
  return gaps.flatMap((channels, sector) => {
    if ((channels[0]?.length ?? 0) === 0) return [];
    const angle = ((sector + 0.5) / edgeSectors) * 2 * Math.PI - Math.PI;
    const [red, green, blue] = channels.map(median);
    return [
      {
        x: Math.cos(angle) * middle,
        y: Math.sin(angle) * middle,
        shift: [red ?? 0, green ?? 0, blue ?? 0],
      },
    ];
  });
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[half] ?? 0)
    : ((sorted[half - 1] ?? 0) + (sorted[half] ?? 0)) / 2;
}

function shiftAt(
  edges: EdgeShift[],
  dx: number,
  dy: number,
): [number, number, number] {
  const shift: [number, number, number] = [0, 0, 0];
  let total = 0;
  for (const edge of edges) {
    const weight = 1 / ((edge.x - dx) ** 2 + (edge.y - dy) ** 2 + 1);
    total += weight;
    for (let channel = 0; channel < 3; channel += 1) {
      shift[channel] =
        (shift[channel] ?? 0) + weight * (edge.shift[channel] ?? 0);
    }
  }
  return total === 0
    ? shift
    : [shift[0] / total, shift[1] / total, shift[2] / total];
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
      const difference =
        ringDifference(pixels, target, source, offsets) +
        unexplainedInside(pixels, source, offsets);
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
  const edges = edgeShifts(pixels, target, source, offsets);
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
      const shift = shiftAt(edges, dx, dy);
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

function blockLuma(
  pixels: HealablePixels,
  x: number,
  y: number,
  side: number,
): number {
  const half = Math.floor(side / 2);
  let sum = 0;
  for (let dy = -half; dy <= half; dy += 1) {
    for (let dx = -half; dx <= half; dx += 1) {
      sum += lumaAt(pixels, x + dx, y + dy);
    }
  }
  return sum / (2 * half + 1) ** 2;
}

function isPlainAround(pixels: HealablePixels, disc: Disc): boolean {
  const outer = Math.ceil(disc.radius * plainReach);
  const stride = Math.max(1, Math.floor(disc.radius / 5));
  const half = Math.floor(stride / 2);
  if (
    disc.x - outer - half < 0 ||
    disc.y - outer - half < 0 ||
    disc.x + outer + half >= pixels.width ||
    disc.y + outer + half >= pixels.height
  )
    return false;
  const points: [number, number, number][] = [];
  for (let dy = -outer; dy <= outer; dy += stride) {
    for (let dx = -outer; dx <= outer; dx += stride) {
      const distance = Math.hypot(dx, dy);
      if (distance < disc.radius * ringStart || distance > outer) continue;
      points.push([
        dx,
        dy,
        blockLuma(pixels, disc.x + dx, disc.y + dy, stride),
      ]);
    }
  }
  if (points.length < 8) return false;
  const count = points.length;
  const meanX = points.reduce((sum, [x]) => sum + x, 0) / count;
  const meanY = points.reduce((sum, [, y]) => sum + y, 0) / count;
  const meanZ = points.reduce((sum, [, , z]) => sum + z, 0) / count;
  if (meanZ < plainDarkest) return false;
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

export function healDust(pixels: HealablePixels, spots: Spot[]): void {
  healSpots(
    pixels,
    spots.filter((spot) => isPlainAround(pixels, discOf(pixels, spot))),
  );
}

export function healSpots(pixels: HealablePixels, spots: Spot[]): void {
  for (const spot of spots) {
    const patch = clonePatch(pixels, spot);
    if (patch) paintPatch(pixels, patch);
  }
}
