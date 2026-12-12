import type { Spot } from "../shared/edit";
import { maxSpots } from "../shared/edit";
import { orientedSpots, sensorPosition } from "../shared/orientation";
import type { Point } from "./cropping";

export function spotAt(
  spots: Spot[],
  point: Point,
  photoRatio: number,
): number | null {
  let nearest: number | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  spots.forEach((spot, index) => {
    const distance = Math.hypot(
      point.x - spot.x,
      (point.y - spot.y) / photoRatio,
    );
    if (distance <= spot.radius && distance < nearestDistance) {
      nearest = index;
      nearestDistance = distance;
    }
  });
  return nearest;
}

export interface Shown {
  orientation: number;
  width: number;
  height: number;
}

export function toggledSpot(
  spots: Spot[],
  point: Point,
  radius: number,
  shown: Shown,
): Spot[] {
  const hit = spotAt(
    orientedSpots(spots, shown.orientation, shown),
    point,
    shown.width / shown.height,
  );
  if (hit !== null) return spots.filter((_, index) => index !== hit);
  if (spots.length >= maxSpots) return spots;
  return [...spots, { ...sensorPosition(point, shown.orientation), radius }];
}
