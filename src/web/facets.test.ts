import { describe, expect, it } from "vitest";
import type { PhotoDetails, PhotoView } from "../shared/api";
import {
  facetsFrom,
  isFiltered,
  matchesFacets,
  toggled,
  valuesOf,
} from "./facets";

const details: PhotoDetails = {
  camera: "X-T4",
  lens: "XF23mmF2 R WR",
  aperture: 2,
  exposureTime: 1 / 250,
  iso: 160,
  focalLength: 23,
  latitude: null,
  longitude: null,
};

function photo(id: number, changes: Partial<PhotoDetails> = {}): PhotoView {
  return {
    id,
    name: `DSCF000${id}`,
    folder: "2027-01-03",
    takenAt: "2027-01-03T10:00:00",
    rating: null,
    editSource: "none",
    editVersion: 0,
    rotation: 0,
    flipped: false,
    cropRatio: 1,
    hasRaw: false,
    kind: "jpeg",
    details: { ...details, ...changes },
    place:
      (changes.latitude ?? details.latitude) === null
        ? null
        : {
            latitude: changes.latitude ?? details.latitude ?? 0,
            longitude: changes.longitude ?? details.longitude ?? 0,
            isSet: false,
          },
    group: id,
    measurement: null,
    suggested: null,
    modelSuggested: null,
  };
}

const photos = [
  photo(1),
  photo(2, { focalLength: 56, lens: "XF56mmF1.2 R" }),
  photo(3, { camera: "iPhone 15", lens: null, focalLength: 6.9 }),
];

describe("facets", () => {
  it("lists each value with how many photos have it, in a natural order", () => {
    expect(valuesOf("focalLength", photos, {})).toEqual([
      { value: "7 mm", count: 1 },
      { value: "23 mm", count: 1 },
      { value: "56 mm", count: 1 },
    ]);
    expect(valuesOf("lens", photos, {}).at(-1)).toEqual({
      value: "Unknown",
      count: 1,
    });
  });

  it("matches any chosen value of a column, and every column", () => {
    const chosen = { camera: ["X-T4"], focalLength: ["23 mm", "7 mm"] };
    expect(
      photos.filter((each) => matchesFacets(each, chosen)).map(({ id }) => id),
    ).toEqual([1]);
  });

  it("counts a column within the other columns' choices, so its own values stay visible", () => {
    const chosen = { camera: ["X-T4"], focalLength: ["23 mm"] };
    expect(valuesOf("focalLength", photos, chosen)).toEqual([
      { value: "23 mm", count: 1 },
      { value: "56 mm", count: 1 },
    ]);
  });

  it("keeps a chosen value listed when nothing matches it any more", () => {
    expect(valuesOf("camera", photos, { camera: ["X100V"] })).toContainEqual({
      value: "X100V",
      count: 0,
    });
  });

  it("toggles values and drops a column with none left", () => {
    const chosen = toggled({}, "iso", "ISO 160");
    expect(chosen).toEqual({ iso: ["ISO 160"] });
    expect(isFiltered(toggled(chosen, "iso", "ISO 160"))).toBe(false);
  });

  it("reads choices back from the address, ignoring anything else", () => {
    expect(facetsFrom('{"camera":["X-T4"],"colour":["red"],"iso":[]}')).toEqual(
      {
        camera: ["X-T4"],
      },
    );
    expect(facetsFrom("not json")).toEqual({});
  });
});
