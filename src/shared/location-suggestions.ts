import type { Coordinates } from "./coordinates.js";

export const suggestionReach = 2 * 60 * 60 * 1000;

export interface Timed {
  id: number;
  name: string;
  takenAt: string | null;
  place: Coordinates | null;
}

export interface LocationSuggestion extends Coordinates {
  sourceId: number;
  sourceName: string;
  photoIds: number[];
  gap: { side: "before" | "after" | "among"; milliseconds: number };
}

export function timeOf(takenAt: string | null): number | null {
  const parts = takenAt?.match(
    /^(\d{4})[-:](\d{2})[-:](\d{2})[T ](\d{2}):(\d{2}):(\d{2})/,
  );
  if (!parts) return null;
  const [year, month, day, hours, minutes, seconds] = parts
    .slice(1)
    .map(Number);
  return Date.UTC(
    year ?? 0,
    (month ?? 1) - 1,
    day ?? 1,
    hours,
    minutes,
    seconds,
  );
}

export function suggestLocations(
  chosen: Timed[],
  photos: Timed[],
): LocationSuggestion[] {
  const sources = photos.flatMap((photo) => {
    const time = timeOf(photo.takenAt);
    return photo.place && time !== null ? [{ photo, time }] : [];
  });
  const clusters = new Map<
    number,
    {
      photo: Timed;
      place: Coordinates;
      targets: { id: number; time: number }[];
    }
  >();
  for (const target of chosen) {
    const time = timeOf(target.takenAt);
    if (target.place || time === null) continue;
    let nearest: { photo: Timed; distance: number } | null = null;
    for (const source of sources) {
      const distance = Math.abs(source.time - time);
      if (
        distance <= suggestionReach &&
        (nearest === null || distance < nearest.distance)
      ) {
        nearest = { photo: source.photo, distance };
      }
    }
    if (nearest?.photo.place == null) continue;
    const cluster = clusters.get(nearest.photo.id) ?? {
      photo: nearest.photo,
      place: nearest.photo.place,
      targets: [],
    };
    cluster.targets.push({ id: target.id, time });
    clusters.set(nearest.photo.id, cluster);
  }
  return [...clusters.values()]
    .map(({ photo, place, targets }) => {
      const sourceTime = timeOf(photo.takenAt) ?? 0;
      const first = Math.min(...targets.map(({ time }) => time));
      const last = Math.max(...targets.map(({ time }) => time));
      const gap =
        sourceTime < first
          ? { side: "before" as const, milliseconds: first - sourceTime }
          : sourceTime > last
            ? { side: "after" as const, milliseconds: sourceTime - last }
            : { side: "among" as const, milliseconds: 0 };
      return {
        sourceId: photo.id,
        sourceName: photo.name,
        latitude: place.latitude,
        longitude: place.longitude,
        photoIds: targets.map(({ id }) => id),
        gap,
        first,
      };
    })
    .sort((a, b) => a.first - b.first)
    .map(({ first: _first, ...suggestion }) => suggestion);
}
