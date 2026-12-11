import type { PhotoView, Rating } from "../shared/api";
import type { Action } from "../shared/keys";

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
