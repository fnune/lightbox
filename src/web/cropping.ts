import type { Crop } from "../shared/edit";

export interface Point {
  x: number;
  y: number;
}

export const shapes = [
  { name: "Free", ratio: null },
  { name: "3:2", ratio: 3 / 2 },
  { name: "2:3", ratio: 2 / 3 },
  { name: "4:5", ratio: 4 / 5 },
  { name: "1:1", ratio: 1 },
  { name: "16:9", ratio: 16 / 9 },
] as const;

const smallest = 0.05;

export function cropBetween(
  start: Point,
  end: Point,
  ratio: number | null,
  photoRatio: number,
): Crop | null {
  const towards = { x: end.x < start.x ? -1 : 1, y: end.y < start.y ? -1 : 1 };
  const room = {
    width: towards.x < 0 ? start.x : 1 - start.x,
    height: towards.y < 0 ? start.y : 1 - start.y,
  };
  let width = Math.min(Math.abs(end.x - start.x), room.width);
  let height = Math.min(Math.abs(end.y - start.y), room.height);
  if (ratio !== null) {
    const widthPerHeight = ratio / photoRatio;
    width = Math.min(
      Math.max(width, height * widthPerHeight),
      room.width,
      room.height * widthPerHeight,
    );
    height = width / widthPerHeight;
  }
  if (width < smallest || height < smallest) return null;
  return {
    x: towards.x < 0 ? start.x - width : start.x,
    y: towards.y < 0 ? start.y - height : start.y,
    width,
    height,
  };
}

export function moveCrop(crop: Crop, by: Point): Crop {
  const within = (value: number, size: number) =>
    Math.min(1 - size, Math.max(0, value));
  return {
    ...crop,
    x: within(crop.x + by.x, crop.width),
    y: within(crop.y + by.y, crop.height),
  };
}

export const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof handles)[number];

export function resizeCrop(
  crop: Crop,
  handle: Handle,
  point: Point,
  ratio: number | null,
  photoRatio: number,
): Crop | null {
  const right = crop.x + crop.width;
  const bottom = crop.y + crop.height;
  const west = handle.includes("w");
  const east = handle.includes("e");
  const north = handle.includes("n");
  const south = handle.includes("s");
  if ((west || east) && (north || south)) {
    return cropBetween(
      { x: west ? right : crop.x, y: north ? bottom : crop.y },
      point,
      ratio,
      photoRatio,
    );
  }
  if (west || east) {
    const anchor = west ? right : crop.x;
    const reach = west ? anchor : 1 - anchor;
    let width = Math.min(
      Math.max(0, west ? anchor - point.x : point.x - anchor),
      reach,
    );
    let height = crop.height;
    let y = crop.y;
    if (ratio !== null) {
      const widthPerHeight = ratio / photoRatio;
      width = Math.min(width, widthPerHeight);
      height = width / widthPerHeight;
      y = within(crop.y + (crop.height - height) / 2, height);
    }
    if (width < smallest || height < smallest) return null;
    return { x: west ? anchor - width : anchor, y, width, height };
  }
  const anchor = north ? bottom : crop.y;
  const reach = north ? anchor : 1 - anchor;
  let height = Math.min(
    Math.max(0, north ? anchor - point.y : point.y - anchor),
    reach,
  );
  let width = crop.width;
  let x = crop.x;
  if (ratio !== null) {
    const widthPerHeight = ratio / photoRatio;
    height = Math.min(height, 1 / widthPerHeight);
    width = height * widthPerHeight;
    x = within(crop.x + (crop.width - width) / 2, width);
  }
  if (width < smallest || height < smallest) return null;
  return { x, y: north ? anchor - height : anchor, width, height };
}

export function fitShape(crop: Crop, ratio: number, photoRatio: number): Crop {
  const widthPerHeight = ratio / photoRatio;
  const width = Math.min(crop.width, crop.height * widthPerHeight);
  const height = width / widthPerHeight;
  return {
    x: crop.x + (crop.width - width) / 2,
    y: crop.y + (crop.height - height) / 2,
    width,
    height,
  };
}

function within(value: number, size: number): number {
  return Math.min(1 - size, Math.max(0, value));
}
