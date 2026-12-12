import type { Coordinates } from "./coordinates.js";

export const suggestionReach = 2 * 60 * 60 * 1000;
export const groupBreak = 30 * 60 * 1000;

export interface Timed {
  id: number;
  name: string;
  takenAt: string | null;
  place: Coordinates | null;
}

export interface LocationSuggestion extends Coordinates {
  sourceId: number;
  sourceName: string;
  gap: { side: "before" | "after" | "among"; milliseconds: number };
}

export interface LocationGroup {
  photoIds: number[];
  firstTakenAt: string | null;
  lastTakenAt: string | null;
  suggestion: LocationSuggestion | null;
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

export function locationGroups(
  chosen: Timed[],
  photos: Timed[],
): LocationGroup[] {
  const sources = photos.flatMap((photo) => {
    const time = timeOf(photo.takenAt);
    return photo.place && time !== null
      ? [{ photo, place: photo.place, time }]
      : [];
  });
  const targets = chosen.filter((photo) => photo.place === null);
  const timed = targets
    .flatMap((photo) => {
      const time = timeOf(photo.takenAt);
      return time === null ? [] : [{ photo, time }];
    })
    .sort((a, b) => a.time - b.time || a.photo.id - b.photo.id);
  const runs: { photo: Timed; time: number }[][] = [];
  for (const entry of timed) {
    const run = runs.at(-1);
    const previous = run?.at(-1);
    if (run && previous && entry.time - previous.time <= groupBreak)
      run.push(entry);
    else runs.push([entry]);
  }
  const groups: LocationGroup[] = runs.map((run) => {
    const first = run[0] as { photo: Timed; time: number };
    const last = run.at(-1) as { photo: Timed; time: number };
    let nearest: { source: (typeof sources)[number]; distance: number } | null =
      null;
    for (const source of sources) {
      const distance =
        source.time < first.time
          ? first.time - source.time
          : source.time > last.time
            ? source.time - last.time
            : 0;
      if (
        distance <= suggestionReach &&
        (nearest === null || distance < nearest.distance)
      )
        nearest = { source, distance };
    }
    const suggestion: LocationSuggestion | null = nearest && {
      sourceId: nearest.source.photo.id,
      sourceName: nearest.source.photo.name,
      latitude: nearest.source.place.latitude,
      longitude: nearest.source.place.longitude,
      gap: {
        side:
          nearest.source.time < first.time
            ? "before"
            : nearest.source.time > last.time
              ? "after"
              : "among",
        milliseconds: nearest.distance,
      },
    };
    return {
      photoIds: run.map(({ photo }) => photo.id),
      firstTakenAt: first.photo.takenAt,
      lastTakenAt: last.photo.takenAt,
      suggestion,
    };
  });
  const untimed = targets.filter((photo) => timeOf(photo.takenAt) === null);
  if (untimed.length > 0)
    groups.push({
      photoIds: untimed.map(({ id }) => id),
      firstTakenAt: null,
      lastTakenAt: null,
      suggestion: null,
    });
  return groups;
}
