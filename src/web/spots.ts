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

export type SpotKind = "photo" | "camera";

export interface SpotHit {
  kind: SpotKind;
  index: number;
}

export function hitSpot(
  photo: Spot[],
  camera: Spot[],
  point: Point,
  shown: Shown,
): SpotHit | null {
  const index = spotAt(
    orientedSpots([...photo, ...camera], shown.orientation, shown),
    point,
    shown.width / shown.height,
  );
  if (index === null) return null;
  return index < photo.length
    ? { kind: "photo", index }
    : { kind: "camera", index: index - photo.length };
}

export function addedSpot(
  spots: Spot[],
  point: Point,
  radius: number,
  shown: Shown,
): Spot[] {
  if (spots.length >= maxSpots) return spots;
  return [...spots, { ...sensorPosition(point, shown.orientation), radius }];
}
