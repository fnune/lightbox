import type { PhotoView, Rating } from "../shared/api";
import type { Action } from "../shared/keys";
import {
  detailBeyondNoise,
  shakenAnisotropy,
  typicalNoise,
} from "../shared/suggestions";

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

export type PickKind = "best" | "unsure" | "model";

export interface GroupPick {
  photo: PhotoView;
  kind: PickKind;
  reason: string;
  model: string | null;
}

export function pickOf(members: PhotoView[]): GroupPick | null {
  const answered = members.find((member) => member.modelSuggested !== null);
  if (answered?.modelSuggested) {
    return {
      photo: answered,
      kind: "model",
      reason: answered.modelSuggested.reason,
      model: answered.modelSuggested.model,
    };
  }
  const suggested = suggestedIn(members);
  if (!suggested?.suggested) return null;
  return {
    photo: suggested,
    kind: suggested.suggested.closeCall ? "unsure" : "best",
    reason: suggested.suggested.reason,
    model: null,
  };
}

export interface GroupMark {
  position: number;
  size: number;
  pick: GroupPick | null;
}

export function groupMarks(photos: PhotoView[]): Map<number, GroupMark> {
  const groups = new Map<number, PhotoView[]>();
  for (const photo of photos) {
    groups.set(photo.group, [...(groups.get(photo.group) ?? []), photo]);
  }
  const marks = new Map<number, GroupMark>();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const pick = pickOf(members);
    members.forEach((photo, index) => {
      marks.set(photo.id, {
        position: index + 1,
        size: members.length,
        pick: pick?.photo.id === photo.id ? pick : null,
      });
    });
  }
  return marks;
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
  const typical = typicalNoise(measured.map(({ noise }) => noise));
  return {
    position: members.findIndex((member) => member.id === photo.id) + 1,
    size: members.length,
    sharpness:
      members.length > 1 && sharpest > 0
        ? detailBeyondNoise(measurement) / sharpest
        : null,
    shaken: measurement.anisotropy > shakenAnisotropy,
    noise: members.length > 1 ? measurement.noise / typical : null,
    faces: measurement.faces.length,
    blown: measurement.highlights,
    black: measurement.shadows,
  };
}
