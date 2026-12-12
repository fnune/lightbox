import type { PhotoView, Rating } from "../shared/api";
import type { Action } from "../shared/keys";
import { detailBeyondNoise, shakenAnisotropy } from "../shared/suggestions";

export type Filter = "unrated" | "all" | Rating;

export const filters: { filter: Filter; label: string }[] = [
  { filter: "unrated", label: "Unrated" },
  { filter: "yes", label: "Picks" },
  { filter: "great", label: "Great" },
  { filter: "no", label: "Rejects" },
  { filter: "all", label: "All" },
];

export const ratingActions: Partial<Record<Action, Rating | null>> = {
  pick: "yes",
  great: "great",
  reject: "no",
  clear: null,
};

export function ratingLabel(rating: Rating | null): string {
  if (rating === null) return "Unrated";
  return { yes: "Pick", great: "Great", no: "Reject" }[rating];
}

export function matches(photo: PhotoView, filter: Filter): boolean {
  if (filter === "all") return true;
  return filter === "unrated" ? photo.rating === null : photo.rating === filter;
}

export function neighbour(
  photos: PhotoView[],
  currentId: number | null,
  step: 1 | -1,
  filter: Filter,
): number | null {
  const start = photos.findIndex((photo) => photo.id === currentId);
  for (let index = start + step; index >= 0; index += step) {
    const photo = photos[index];
    if (!photo) return null;
    if (matches(photo, filter)) return photo.id;
  }
  return null;
}

export function count(photos: PhotoView[], filter: Filter): number {
  return photos.filter((photo) => matches(photo, filter)).length;
}

export function groupMembers(
  photos: PhotoView[],
  photo: PhotoView,
): PhotoView[] {
  return photos.filter((other) => other.group === photo.group);
}

export function suggestedIn(members: PhotoView[]): PhotoView | undefined {
  return members.find((member) => member.suggested !== null);
}

export function stepInGroup(
  members: PhotoView[],
  currentId: number,
  step: 1 | -1,
): number | null {
  const index = members.findIndex((member) => member.id === currentId);
  return members[index + step]?.id ?? null;
}

export interface Comparison {
  position: number;
  size: number;
  sharpness: number | null;
  shaken: boolean;
  noise: number | null;
  faces: number;
  blown: number;
  black: number;
}

export function compareInGroup(
  photo: PhotoView,
  members: PhotoView[],
): Comparison | null {
  const measurement = photo.measurement;
  if (measurement === null) return null;
  const measured = members.flatMap((member) =>
    member.measurement ? [member.measurement] : [],
  );
  const sharpest = Math.max(...measured.map(detailBeyondNoise));
  const quietest = Math.min(...measured.map(({ noise }) => noise));
  return {
    position: members.findIndex((member) => member.id === photo.id) + 1,
    size: members.length,
    sharpness:
      members.length > 1 && sharpest > 0
        ? detailBeyondNoise(measurement) / sharpest
        : null,
    shaken: measurement.anisotropy > shakenAnisotropy,
    noise:
      members.length > 1 && quietest > 0 ? measurement.noise / quietest : null,
    faces: measurement.faces.length,
    blown: measurement.highlights,
    black: measurement.shadows,
  };
}
