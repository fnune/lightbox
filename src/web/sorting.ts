import { useCallback, useState } from "react";
import type { PhotoView, Rating } from "../shared/api.js";

export const sortKeys = ["time", "rating", "name"] as const;
export type SortKey = (typeof sortKeys)[number];
export const directions = ["forward", "backward"] as const;
export type Direction = (typeof directions)[number];
export interface Sort {
  by: SortKey;
  direction: Direction;
}

export const defaultSort: Sort = { by: "time", direction: "forward" };

export const sortLabels: Record<SortKey, string> = {
  time: "Time taken",
  rating: "Rating",
  name: "File name",
};

export const directionLabels: Record<SortKey, Record<Direction, string>> = {
  time: { forward: "Oldest first", backward: "Newest first" },
  rating: { forward: "Best first", backward: "Worst first" },
  name: { forward: "A to Z", backward: "Z to A" },
};

const ratingRanks: Record<Rating | "unrated", number> = {
  great: 0,
  yes: 1,
  unrated: 2,
  no: 3,
};

const names = new Intl.Collator(undefined, { numeric: true });

function groupsInOrder(photos: PhotoView[]): PhotoView[][] {
  const groups = new Map<number, PhotoView[]>();
  for (const photo of photos) {
    groups.set(photo.group, [...(groups.get(photo.group) ?? []), photo]);
  }
  return [...groups.values()];
}

function bestRank(members: PhotoView[]): number {
  return Math.min(
    ...members.map(({ rating }) => ratingRanks[rating ?? "unrated"]),
  );
}

function firstName(members: PhotoView[]): string {
  return [...members.map(({ name }) => name)].sort(names.compare)[0] ?? "";
}

const compareGroups: Record<
  Exclude<SortKey, "time">,
  (a: PhotoView[], b: PhotoView[]) => number
> = {
  rating: (a, b) => bestRank(a) - bestRank(b),
  name: (a, b) => names.compare(firstName(a), firstName(b)),
};

export function sortPhotos(photos: PhotoView[], sort: Sort): PhotoView[] {
  const forward = sort.direction === "forward";
  if (sort.by === "time") {
    return forward ? photos : groupsInOrder(photos).reverse().flat();
  }
  const compare = compareGroups[sort.by];
  return groupsInOrder(photos)
    .sort((a, b) => (forward ? compare(a, b) : compare(b, a)))
    .flat();
}

const storageKey = "lightbox.sort";

function storedSort(): Sort {
  try {
    const stored: Partial<Sort> = JSON.parse(
      localStorage.getItem(storageKey) ?? "{}",
    );
    const by = sortKeys.find((key) => key === stored.by);
    const direction = directions.find((way) => way === stored.direction);
    return by && direction ? { by, direction } : defaultSort;
  } catch {
    return defaultSort;
  }
}

export function useStoredSort(): [Sort, (sort: Sort) => void] {
  const [sort, setSort] = useState<Sort>(storedSort);
  const choose = useCallback((next: Sort) => {
    localStorage.setItem(storageKey, JSON.stringify(next));
    setSort(next);
  }, []);
  return [sort, choose];
}
