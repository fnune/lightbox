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
