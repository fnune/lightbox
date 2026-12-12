import type { Measurement } from "../../shared/measurements.js";
import { type Suggestion, suggest } from "../../shared/suggestions.js";

export const burstGapSeconds = 3;
export const similarHashBits = 12;

export interface Groupable {
  id: number;
  takenAt: string | null;
  dhash: string | null;
}

export function captureSeconds(takenAt: string | null): number | null {
  const match = takenAt?.match(
    /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/,
  );
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match.map(Number);
  return (
    Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, hour, minute) / 1000 +
    (second ?? 0)
  );
}

export function hashDistance(one: string, other: string): number {
  let distance = 0;
  for (let index = 0; index < one.length; index += 1) {
    let bits =
      Number.parseInt(one[index] ?? "0", 16) ^
      Number.parseInt(other[index] ?? "0", 16);
    while (bits > 0) {
      distance += bits & 1;
      bits >>= 1;
    }
  }
  return distance;
}

function belongsAfter(previous: Groupable, next: Groupable): boolean {
  const before = captureSeconds(previous.takenAt);
  const after = captureSeconds(next.takenAt);
  if (before === null || after === null) return false;
  if (Math.abs(after - before) > burstGapSeconds) return false;
  if (previous.dhash === null || next.dhash === null) return false;
  return hashDistance(previous.dhash, next.dhash) <= similarHashBits;
}

export function groupPhotos(photos: Groupable[]): number[][] {
  const groups: number[][] = [];
  let previous: Groupable | undefined;
  for (const photo of photos) {
    const current = groups.at(-1);
    if (current && previous && belongsAfter(previous, photo)) {
      current.push(photo.id);
    } else {
      groups.push([photo.id]);
    }
    previous = photo;
  }
  return groups;
}

export function withGroups<P extends { id: number; takenAt: string | null }>(
  photos: P[],
  measurements: Map<number, Measurement>,
): (P & {
  group: number;
  measurement: Measurement | null;
  suggested: Omit<Suggestion, "photoId"> | null;
})[] {
  const groupOf = new Map<number, number>();
  const suggestions = new Map<number, Omit<Suggestion, "photoId">>();
  const groupable = photos.map(({ id, takenAt }) => ({
    id,
    takenAt,
    dhash: measurements.get(id)?.dhash ?? null,
  }));
  for (const group of groupPhotos(groupable)) {
    for (const id of group) groupOf.set(id, group[0] ?? id);
    const suggestion = suggest(
      group.map((photoId) => ({
        photoId,
        measurement: measurements.get(photoId) ?? null,
      })),
    );
    if (suggestion) {
      const { photoId, ...rest } = suggestion;
      suggestions.set(photoId, rest);
    }
  }
  return photos.map((photo) => ({
    ...photo,
    group: groupOf.get(photo.id) ?? photo.id,
    measurement: measurements.get(photo.id) ?? null,
    suggested: suggestions.get(photo.id) ?? null,
  }));
}
