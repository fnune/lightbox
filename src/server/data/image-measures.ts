export interface Luminance {
  data: Float32Array;
  width: number;
  height: number;
}

export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function wholeFrame({ width, height }: Luminance): Region {
  return { left: 0, top: 0, width, height };
}

export function clampRegion(image: Luminance, region: Region): Region {
  const left = Math.max(1, Math.min(image.width - 3, Math.round(region.left)));
  const top = Math.max(1, Math.min(image.height - 3, Math.round(region.top)));
  return {
    left,
    top,
    width: Math.max(
      2,
      Math.min(image.width - 1 - left, Math.round(region.width)),
    ),
    height: Math.max(
      2,
      Math.min(image.height - 1 - top, Math.round(region.height)),
    ),
  };
}

function* interior(image: Luminance, region: Region): Generator<number> {
  const { left, top, width, height } = clampRegion(image, region);
  for (let y = top; y < top + height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      yield y * image.width + x;
    }
  }
}

export function laplacianVariance(image: Luminance, region: Region): number {
  const { data, width } = image;
  let sum = 0;
  let sumOfSquares = 0;
  let count = 0;
  for (const index of interior(image, region)) {
    const value =
      (data[index - 1] ?? 0) +
      (data[index + 1] ?? 0) +
      (data[index - width] ?? 0) +
      (data[index + width] ?? 0) -
      4 * (data[index] ?? 0);
    sum += value;
    sumOfSquares += value * value;
    count += 1;
  }
  if (count === 0) return 0;
  const mean = sum / count;
  return sumOfSquares / count - mean * mean;
}

export const faceSide = 48;

function resample(image: Luminance, region: Region, side: number): Luminance {
  const data = new Float32Array(side * side);
  const step = region.width / side;
  const stepY = region.height / side;
  for (let y = 0; y < side; y += 1) {
    const top = Math.floor(region.top + y * stepY);
    const bottom = Math.max(top + 1, Math.floor(region.top + (y + 1) * stepY));
    for (let x = 0; x < side; x += 1) {
      const left = Math.floor(region.left + x * step);
      const right = Math.max(
        left + 1,
        Math.floor(region.left + (x + 1) * step),
      );
      let sum = 0;
      let count = 0;
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) {
          sum += image.data[row * image.width + column] ?? 0;
          count += 1;
        }
      }
      data[y * side + x] = count === 0 ? 0 : sum / count;
    }
  }
  return { data, width: side, height: side };
}

function variance({ data }: Luminance): number {
  let sum = 0;
  let sumOfSquares = 0;
  for (const value of data) {
    sum += value;
    sumOfSquares += value * value;
  }
  const mean = sum / data.length;
  return sumOfSquares / data.length - mean * mean;
}

export function faceFocus(image: Luminance, region: Region): number | null {
  const face = clampRegion(image, region);
  if (Math.min(face.width, face.height) < faceSide) return null;
  const small = resample(image, face, faceSide);
  return laplacianVariance(small, wholeFrame(small)) / (variance(small) + 1);
}

const directions = [0, 45, 90, 135] as const;

export interface DirectionalEnergy {
  anisotropy: number;
  weakestAngle: number;
}

export function directionalEnergy(
  image: Luminance,
  region: Region,
): DirectionalEnergy {
  const { data, width } = image;
  const energy = [0, 0, 0, 0];
  const offsets = [1, 1 - width, width, 1 + width];
  const distances = [1, 2, 1, 2];
  for (const index of interior(image, region)) {
    const here = data[index] ?? 0;
    for (let direction = 0; direction < 4; direction += 1) {
      const difference = (data[index + (offsets[direction] ?? 0)] ?? 0) - here;
      energy[direction] =
        (energy[direction] ?? 0) +
        (difference * difference) / (distances[direction] ?? 1);
    }
  }
  let result: DirectionalEnergy = { anisotropy: 1, weakestAngle: 0 };
  for (const [one, other] of [
    [0, 2],
    [1, 3],
  ] as const) {
    const weak = Math.min(energy[one] ?? 0, energy[other] ?? 0);
    const strong = Math.max(energy[one] ?? 0, energy[other] ?? 0);
    const ratio = weak > 0 ? strong / weak : strong > 0 ? Infinity : 1;
    if (ratio > result.anisotropy) {
      const weakIndex =
        (energy[one] ?? 0) <= (energy[other] ?? 0) ? one : other;
      result = { anisotropy: ratio, weakestAngle: directions[weakIndex] };
    }
  }
  return result;
}

const flatShare = 0.5;

const noiseBlock = 16;
const floorShare = 0.1;

export interface Noise {
  sigma: number;
  floor: number;
}

export function measureNoise(image: Luminance): Noise {
  const { data, width, height } = image;
  const blocks: { flatness: number; response: number; floor: number }[] = [];
  const pixels = noiseBlock * noiseBlock;
  for (let top = 1; top + noiseBlock < height; top += noiseBlock) {
    for (let left = 1; left + noiseBlock < width; left += noiseBlock) {
      let flatness = 0;
      let response = 0;
      let sum = 0;
      let sumOfSquares = 0;
      for (let y = top; y < top + noiseBlock; y += 1) {
        for (let x = left; x < left + noiseBlock; x += 1) {
          const at = (dx: number, dy: number) =>
            data[(y + dy) * width + x + dx] ?? 0;
          response += Math.abs(
            at(-1, -1) -
              2 * at(0, -1) +
              at(1, -1) -
              2 * at(-1, 0) +
              4 * at(0, 0) -
              2 * at(1, 0) +
              at(-1, 1) -
              2 * at(0, 1) +
              at(1, 1),
          );
          const laplacian =
            at(-1, 0) + at(1, 0) + at(0, -1) + at(0, 1) - 4 * at(0, 0);
          sum += laplacian;
          sumOfSquares += laplacian * laplacian;
          flatness +=
            Math.abs(at(1, 0) - at(-1, 0)) + Math.abs(at(0, 1) - at(0, -1));
        }
      }
      const mean = sum / pixels;
      blocks.push({
        flatness,
        response: response / pixels,
        floor: sumOfSquares / pixels - mean * mean,
      });
    }
  }
  if (blocks.length === 0) return { sigma: 0, floor: 0 };
  blocks.sort((a, b) => a.flatness - b.flatness);
  const flat = blocks.slice(
    0,
    Math.max(1, Math.floor(blocks.length * flatShare)),
  );
  const flattest = blocks.slice(
    0,
    Math.max(1, Math.floor(blocks.length * floorShare)),
  );
  const average = (value: (block: (typeof flat)[number]) => number) =>
    flat.reduce((total, block) => total + value(block), 0) / flat.length;
  return {
    sigma: (Math.sqrt(Math.PI / 2) * average((block) => block.response)) / 6,
    floor:
      flattest.reduce((total, block) => total + block.floor, 0) /
      flattest.length,
  };
}

const hashColumns = 9;
const hashRows = 8;

export function differenceHash({ data, width, height }: Luminance): string {
  const cells = new Float64Array(hashColumns * hashRows);
  const counts = new Uint32Array(hashColumns * hashRows);
  for (let y = 0; y < height; y += 1) {
    const row = Math.min(hashRows - 1, Math.floor((y * hashRows) / height));
    for (let x = 0; x < width; x += 1) {
      const column = Math.min(
        hashColumns - 1,
        Math.floor((x * hashColumns) / width),
      );
      const cell = row * hashColumns + column;
      cells[cell] = (cells[cell] ?? 0) + (data[y * width + x] ?? 0);
      counts[cell] = (counts[cell] ?? 0) + 1;
    }
  }
  let hash = "";
  for (let row = 0; row < hashRows; row += 1) {
    let byte = 0;
    for (let column = 0; column < hashColumns - 1; column += 1) {
      const left = row * hashColumns + column;
      const mean = (cell: number) => (cells[cell] ?? 0) / (counts[cell] || 1);
      byte = (byte << 1) | (mean(left) > mean(left + 1) ? 1 : 0);
    }
    hash += byte.toString(16).padStart(2, "0");
  }
  return hash;
}
