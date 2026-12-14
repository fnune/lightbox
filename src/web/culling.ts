import type { PhotoView, Rating } from "../shared/api";
import type { Action } from "../shared/keys";
import {
  detailBeyondNoise,
  hasSoftFace,
  scoreGroup,
  shakenAnisotropy,
  typicalNoise,
} from "../shared/suggestions";
import { type Facets, matchesFacets } from "./facets";

export type RatingFilter = "unrated" | "all" | Rating;

export interface Where {
  rating: RatingFilter;
  facets: Facets;
}

export type Filter = RatingFilter | Where;

export const filters: {
  filter: RatingFilter;
  label: string;
  action: Action;
}[] = [
  { filter: "all", label: "All", action: "showAll" },
  { filter: "unrated", label: "Unrated", action: "showUnrated" },
  { filter: "yes", label: "Picks", action: "showPicks" },
  { filter: "great", label: "Great", action: "showGreat" },
  { filter: "no", label: "Rejects", action: "showRejects" },
];

export const ratingActions: Partial<
  Record<Action, { rating: Rating | null; thenNext: boolean }>
> = {
  pick: { rating: "yes", thenNext: false },
  pickNext: { rating: "yes", thenNext: true },
  great: { rating: "great", thenNext: false },
  greatNext: { rating: "great", thenNext: true },
  reject: { rating: "no", thenNext: false },
  rejectNext: { rating: "no", thenNext: true },
  clear: { rating: null, thenNext: false },
  clearNext: { rating: null, thenNext: true },
};

export const groupActions: Partial<
  Record<Action, { action: GroupAction; thenNext: boolean; label: string }>
> = {
  pickOnly: {
    action: "pickOnly",
    thenNext: false,
    label: "Pick this, reject the rest",
  },
  pickOnlyNext: {
    action: "pickOnly",
    thenNext: true,
    label: "Pick this, reject the rest",
  },
  greatOnly: {
    action: "greatOnly",
    thenNext: false,
    label: "Mark this great, reject the rest",
  },
  greatOnlyNext: {
    action: "greatOnly",
    thenNext: true,
    label: "Mark this great, reject the rest",
  },
  rejectGroup: {
    action: "rejectGroup",
    thenNext: false,
    label: "Reject the group",
  },
  rejectGroupNext: {
    action: "rejectGroup",
    thenNext: true,
    label: "Reject the group",
  },
  clearGroup: {
    action: "clearGroup",
    thenNext: false,
    label: "Clear the group",
  },
  clearGroupNext: {
    action: "clearGroup",
    thenNext: true,
    label: "Clear the group",
  },
};

export function ratingLabel(rating: Rating | null): string {
  if (rating === null) return "Unrated";
  return { yes: "Pick", great: "Great", no: "Reject" }[rating];
}

export function matchesRating(photo: PhotoView, rating: RatingFilter): boolean {
  if (rating === "all") return true;
  return rating === "unrated" ? photo.rating === null : photo.rating === rating;
}

export function matches(photo: PhotoView, filter: Filter): boolean {
  if (typeof filter === "string") return matchesRating(photo, filter);
  return (
    matchesRating(photo, filter.rating) && matchesFacets(photo, filter.facets)
  );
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

export function stepsAway(
  photos: PhotoView[],
  currentId: number | null,
  step: 1 | -1,
  steps: number,
  filter: Filter,
): number | null {
  let reached = currentId;
  for (let taken = 0; taken < steps; taken++) {
    const next = neighbour(photos, reached, step, filter);
    if (next === null) break;
    reached = next;
  }
  return reached === currentId ? null : reached;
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

function groupsOf(photos: PhotoView[]): PhotoView[][] {
  const groups = new Map<number, PhotoView[]>();
  for (const photo of photos) {
    groups.set(photo.group, [...(groups.get(photo.group) ?? []), photo]);
  }
  return [...groups.values()];
}

function bestFirst(members: PhotoView[]): PhotoView[] {
  const scores = new Map(
    scoreGroup(
      members.flatMap(({ id, measurement }) =>
        measurement ? [{ photoId: id, measurement }] : [],
      ),
    ).map(({ photoId, score }) => [photoId, score]),
  );
  const pick = pickOf(members)?.photo.id;
  const rank = (photo: PhotoView) =>
    photo.id === pick
      ? Number.POSITIVE_INFINITY
      : (scores.get(photo.id) ?? Number.NEGATIVE_INFINITY);
  return [...members].sort((a, b) => rank(b) - rank(a));
}

export function orderForGrid(photos: PhotoView[]): PhotoView[] {
  return groupsOf(photos).flatMap(bestFirst);
}

export type GridSection =
  | { kind: "photo"; photo: PhotoView }
  | {
      kind: "group";
      members: PhotoView[];
      size: number;
      pick: GroupPick | null;
    };

export function gridSections(
  shown: PhotoView[],
  all: PhotoView[],
): GridSection[] {
  const groups = new Map(
    groupsOf(all).map((members) => [members[0]?.group, members]),
  );
  return groupsOf(shown).map((members) => {
    const whole = groups.get(members[0]?.group) ?? members;
    const [only] = members;
    if (whole.length < 2 && only) return { kind: "photo", photo: only };
    return { kind: "group", members, size: whole.length, pick: pickOf(whole) };
  });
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
  sharpnessRank: number | null;
  softFace: boolean;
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
  const detail = detailBeyondNoise(measurement);
  const typical = typicalNoise(measured.map(({ noise }) => noise));
  return {
    position: members.findIndex((member) => member.id === photo.id) + 1,
    size: members.length,
    sharpnessRank:
      measured.length > 1
        ? 1 +
          measured.filter((other) => detailBeyondNoise(other) > detail).length
        : null,
    softFace: hasSoftFace(measurement),
    shaken: measurement.anisotropy > shakenAnisotropy,
    noise: members.length > 1 ? measurement.noise / typical : null,
    faces: measurement.faces.length,
    blown: measurement.highlights,
    black: measurement.shadows,
  };
}

export type GroupAction =
  | "pickOnly"
  | "greatOnly"
  | "rejectGroup"
  | "clearGroup";

export interface RatingChange {
  photoId: number;
  rating: Rating | null;
}

export function groupRatings(
  members: PhotoView[],
  current: PhotoView,
  action: GroupAction,
): RatingChange[] {
  const wanted = (photo: PhotoView): Rating | null => {
    if (action === "clearGroup") return null;
    if (photo.id === current.id && action !== "rejectGroup") {
      return action === "pickOnly" ? "yes" : "great";
    }
    return photo.rating === null ? "no" : photo.rating;
  };
  return members.flatMap((photo) => {
    const rating = wanted(photo);
    return rating === photo.rating ? [] : [{ photoId: photo.id, rating }];
  });
}

export function groupNeighbour(
  photos: PhotoView[],
  currentId: number | null,
  step: 1 | -1,
  filter: Filter,
): number | null {
  const start = photos.findIndex((photo) => photo.id === currentId);
  const group = photos[start]?.group;
  for (let index = start + step; index >= 0; index += step) {
    const photo = photos[index];
    if (!photo) return null;
    if (photo.group === group || !matches(photo, filter)) continue;
    const first = photos.find(
      (member) => member.group === photo.group && matches(member, filter),
    );
    return first?.id ?? photo.id;
  }
  return null;
}

export function endOf(
  photos: PhotoView[],
  end: "first" | "last",
  filter: Filter,
): number | null {
  const shown = photos.filter((photo) => matches(photo, filter));
  return (end === "first" ? shown[0] : shown.at(-1))?.id ?? null;
}
