import type { PhotoView } from "../shared/api";
import { aperture, editLabel, kindLabel, shutter } from "./wording";

export const facetKeys = [
  "day",
  "camera",
  "lens",
  "focalLength",
  "aperture",
  "shutter",
  "iso",
  "faces",
  "location",
  "edit",
  "kind",
] as const;
export type FacetKey = (typeof facetKeys)[number];

export type Facets = Partial<Record<FacetKey, string[]>>;

export interface FacetValue {
  value: string;
  count: number;
}

const unknown = "Unknown";

interface Facet {
  label: string;
  valueOf(photo: PhotoView): string;
  order(photo: PhotoView): number | string;
}

const known = (text: string | null | undefined) =>
  text == null ? "1" : `0${text}`;

const byNumber =
  (read: (photo: PhotoView) => number | null | undefined) =>
  (photo: PhotoView) =>
    read(photo) ?? Number.POSITIVE_INFINITY;

export const facets: Record<FacetKey, Facet> = {
  day: {
    label: "Day",
    valueOf: (photo) => (photo.takenAt ? dayOf(photo.takenAt) : unknown),
    order: (photo) => known(photo.takenAt?.slice(0, 10)),
  },
  camera: {
    label: "Camera",
    valueOf: (photo) => photo.details?.camera ?? unknown,
    order: (photo) => known(photo.details?.camera),
  },
  lens: {
    label: "Lens",
    valueOf: (photo) => photo.details?.lens ?? unknown,
    order: (photo) => known(photo.details?.lens),
  },
  focalLength: {
    label: "Focal length",
    valueOf: (photo) => {
      const focal = photo.details?.focalLength;
      return focal == null ? unknown : `${Math.round(focal)} mm`;
    },
    order: byNumber((photo) => photo.details?.focalLength),
  },
  aperture: {
    label: "Aperture",
    valueOf: (photo) => {
      const value = photo.details?.aperture;
      return value == null ? unknown : aperture(value);
    },
    order: byNumber((photo) => photo.details?.aperture),
  },
  shutter: {
    label: "Shutter",
    valueOf: (photo) => {
      const value = photo.details?.exposureTime;
      return value == null ? unknown : shutter(value);
    },
    order: byNumber((photo) => photo.details?.exposureTime),
  },
  iso: {
    label: "ISO",
    valueOf: (photo) => {
      const value = photo.details?.iso;
      return value == null ? unknown : `ISO ${Math.round(value)}`;
    },
    order: byNumber((photo) => photo.details?.iso),
  },
  faces: {
    label: "Faces",
    valueOf: (photo) => {
      if (photo.measurement === null) return "Not measured";
      const faces = photo.measurement.faces.length;
      if (faces === 0) return "No faces";
      if (faces === 1) return "One face";
      return faces === 2 ? "Two faces" : "Three or more";
    },
    order: (photo) =>
      photo.measurement === null
        ? Number.POSITIVE_INFINITY
        : Math.min(photo.measurement.faces.length, 3),
  },
  location: {
    label: "Location",
    valueOf: (photo) =>
      photo.details?.latitude == null ? "Without location" : "With location",
    order: (photo) => (photo.details?.latitude == null ? 1 : 0),
  },
  kind: {
    label: "Type",
    valueOf: (photo) => kindLabel(photo.kind) ?? "JPEG",
    order: (photo) => ["jpeg", "raw", "video"].indexOf(photo.kind),
  },
  edit: {
    label: "Edit",
    valueOf: (photo) => editLabel(photo.editSource) ?? "No edit",
    order: (photo) =>
      ["none", "automatic", "manual", "claude", "original"].indexOf(
        photo.editSource,
      ),
  },
};

function dayOf(takenAt: string): string {
  const [year, month, day] = takenAt.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return unknown;
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function matchesFacets(
  photo: PhotoView,
  chosen: Facets,
  except: FacetKey | null = null,
): boolean {
  return facetKeys.every((key) => {
    const values = chosen[key];
    if (key === except || !values || values.length === 0) return true;
    return values.includes(facets[key].valueOf(photo));
  });
}

export function valuesOf(
  key: FacetKey,
  photos: PhotoView[],
  chosen: Facets,
): FacetValue[] {
  const counts = new Map<string, { count: number; order: number | string }>();
  for (const photo of photos) {
    if (!matchesFacets(photo, chosen, key)) continue;
    const value = facets[key].valueOf(photo);
    const known = counts.get(value);
    counts.set(value, {
      count: (known?.count ?? 0) + 1,
      order: known?.order ?? facets[key].order(photo),
    });
  }
  for (const value of chosen[key] ?? []) {
    if (!counts.has(value)) {
      counts.set(value, { count: 0, order: Number.POSITIVE_INFINITY });
    }
  }
  return [...counts.entries()]
    .sort(
      ([a, left], [b, right]) =>
        compare(left.order, right.order) || a.localeCompare(b),
    )
    .map(([value, { count }]) => ({ value, count }));
}

function compare(left: number | string, right: number | string): number {
  if (typeof left === "number" && typeof right === "number") {
    return left === right ? 0 : left < right ? -1 : 1;
  }
  return String(left).localeCompare(String(right));
}

export function toggled(chosen: Facets, key: FacetKey, value: string): Facets {
  const values = chosen[key] ?? [];
  const next = values.includes(value)
    ? values.filter((each) => each !== value)
    : [...values, value];
  const { [key]: _, ...rest } = chosen;
  return next.length === 0 ? rest : { ...rest, [key]: next };
}

export function isFiltered(chosen: Facets): boolean {
  return facetKeys.some((key) => (chosen[key]?.length ?? 0) > 0);
}

export function facetsFrom(text: string | null): Facets {
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return {};
    const chosen: Facets = {};
    for (const key of facetKeys) {
      const values = (parsed as Record<string, unknown>)[key];
      if (Array.isArray(values) && values.every((v) => typeof v === "string")) {
        if (values.length > 0) chosen[key] = values;
      }
    }
    return chosen;
  } catch {
    return {};
  }
}
