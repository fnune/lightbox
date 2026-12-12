import type { Spot } from "./edit.js";

export interface Position {
  x: number;
  y: number;
}

export function turnsSides(orientation: number): boolean {
  return orientation >= 5 && orientation <= 8;
}

export function orientedPosition(
  { x, y }: Position,
  orientation: number,
): Position {
  switch (orientation) {
    case 2:
      return { x: 1 - x, y };
    case 3:
      return { x: 1 - x, y: 1 - y };
    case 4:
      return { x, y: 1 - y };
    case 5:
      return { x: y, y: x };
    case 6:
      return { x: 1 - y, y: x };
    case 7:
      return { x: 1 - y, y: 1 - x };
    case 8:
      return { x: y, y: 1 - x };
    default:
      return { x, y };
  }
}

export function sensorPosition(
  { x, y }: Position,
  orientation: number,
): Position {
  switch (orientation) {
    case 6:
      return { x: y, y: 1 - x };
    case 7:
      return { x: 1 - y, y: 1 - x };
    case 8:
      return { x: 1 - y, y: x };
    default:
      return orientedPosition({ x, y }, orientation);
  }
}

export function orientedSpots<T extends Spot>(
  spots: T[],
  orientation: number,
  oriented: { width: number; height: number },
): T[] {
  const scale = turnsSides(orientation) ? oriented.height / oriented.width : 1;
  return spots.map((spot) => ({
    ...spot,
    ...orientedPosition(spot, orientation),
    radius: spot.radius * scale,
  }));
}

export function sensorRadius(
  radius: number,
  orientation: number,
  oriented: { width: number; height: number },
): number {
  return turnsSides(orientation)
    ? (radius * oriented.width) / oriented.height
    : radius;
}
