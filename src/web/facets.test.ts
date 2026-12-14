import { describe, expect, it } from "vitest";
import type { PhotoDetails, PhotoView } from "../shared/api";
import {
  type FacetKey,
  facetKeys,
  facets,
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

function changed(base: PhotoView, changes: Partial<PhotoView>): PhotoView {
  return { ...base, ...changes };
}

function valueNames(key: FacetKey, each: PhotoView[]) {
  return valuesOf(key, each, {}).map(({ value }) => value);
}

const face = { left: 0, top: 0, width: 0.1, height: 0.1 };
const measured = (faces: number) =>
  ({ faces: Array.from({ length: faces }, () => face) }) as never;

describe("facet values", () => {
  it("names the day and lists known days before unknown ones", () => {
    const later = changed(photo(2), { takenAt: "2027-01-05T09:00:00" });
    const undated = changed(photo(3), { takenAt: null });
    const [first, second, third] = valueNames("day", [
      undated,
      later,
      photo(1),
    ]);
    expect(first).toContain("3 Jan 2027");
    expect(second).toContain("5 Jan 2027");
    expect(third).toBe("Unknown");
  });

  it("calls a malformed day unknown", () => {
    const broken = changed(photo(1), { takenAt: "garbage" });
    expect(valueNames("day", [broken])).toEqual(["Unknown"]);
  });

  it("rounds the focal length and orders lengths numerically, unknown last", () => {
    const missing = photo(3, { focalLength: null });
    expect(
      valueNames("focalLength", [
        missing,
        photo(1, { focalLength: 100 }),
        photo(2, { focalLength: 9 }),
      ]),
    ).toEqual(["9 mm", "100 mm", "Unknown"]);
  });

  it("writes apertures, shutter speeds and ISOs the way photographers read them", () => {
    const wide = photo(1, { aperture: 1.8, exposureTime: 2, iso: 3200 });
    const narrow = photo(2, { aperture: 11, exposureTime: 1 / 500, iso: 100 });
    const unknown = photo(3, { aperture: null, exposureTime: null, iso: null });
    const all = [wide, narrow, unknown];
    expect(valueNames("aperture", all)).toEqual(["f/1.8", "f/11", "Unknown"]);
    expect(valueNames("shutter", all)).toEqual(["1/500 s", "2 s", "Unknown"]);
    expect(valueNames("iso", all)).toEqual(["ISO 100", "ISO 3200", "Unknown"]);
  });

  it("is Unknown for a photo without details", () => {
    const bare = changed(photo(1), { details: null });
    for (const key of [
      "camera",
      "lens",
      "focalLength",
      "aperture",
      "shutter",
      "iso",
    ] as const) {
      expect(valueNames(key, [bare])).toEqual(["Unknown"]);
    }
  });

  it("lists cameras with known names first, then alphabetically", () => {
    const bare = changed(photo(4), { details: null });
    expect(
      valueNames("camera", [bare, photo(1), photo(2, { camera: "A7" })]),
    ).toEqual(["A7", "X-T4", "Unknown"]);
  });

  it("counts faces from none to three or more, and keeps unmeasured photos last", () => {
    const counts = [3, 0, 5, 2, 1].map((faces, index) =>
      changed(photo(index), { measurement: measured(faces) }),
    );
    const unmeasured = photo(9);
    expect(valuesOf("faces", [unmeasured, ...counts], {})).toEqual([
      { value: "No faces", count: 1 },
      { value: "One face", count: 1 },
      { value: "Two faces", count: 1 },
      { value: "Three or more", count: 2 },
      { value: "Not measured", count: 1 },
    ]);
  });

  it("separates photos with a location from those without", () => {
    const placed = photo(1, { latitude: 35, longitude: 139 });
    const unplaced = photo(2);
    expect(valuesOf("location", [unplaced, placed], {})).toEqual([
      { value: "With location", count: 1 },
      { value: "Without location", count: 1 },
    ]);
  });

  it("lists photo kinds in the order JPEG, RAW, video", () => {
    const raw = changed(photo(2), { kind: "raw" });
    const video = changed(photo(3), { kind: "video" });
    expect(valueNames("kind", [video, raw, photo(1)])).toEqual([
      "JPEG",
      "RAW only",
      "Video",
    ]);
  });

  it("lists edits from none to the original", () => {
    const sources = [
      "original",
      "claude",
      "manual",
      "automatic",
      "none",
    ] as const;
    const edited = sources.map((editSource, index) =>
      changed(photo(index), { editSource }),
    );
    expect(valueNames("edit", edited)).toEqual([
      "No edit",
      "Auto edit",
      "Edited",
      "AI edit",
      "Edit off",
    ]);
  });

  it("labels every facet", () => {
    for (const key of facetKeys) expect(facets[key].label).toBeTruthy();
  });
});

describe("facet choices", () => {
  it("matches everything when a column has no values chosen", () => {
    expect(matchesFacets(photo(1), { camera: [] })).toBe(true);
    expect(matchesFacets(photo(1), {})).toBe(true);
  });

  it("is filtered only when some column has a value", () => {
    expect(isFiltered({})).toBe(false);
    expect(isFiltered({ camera: [] })).toBe(false);
    expect(isFiltered({ camera: ["X-T4"] })).toBe(true);
  });

  it("adds a value to a column and keeps the other columns", () => {
    expect(
      toggled({ camera: ["X-T4"], iso: ["ISO 160"] }, "camera", "A7"),
    ).toEqual({
      iso: ["ISO 160"],
      camera: ["X-T4", "A7"],
    });
  });

  it("removes one value and keeps the rest of its column", () => {
    expect(toggled({ camera: ["X-T4", "A7"] }, "camera", "X-T4")).toEqual({
      camera: ["A7"],
    });
  });

  it("ignores a choice that is not a list of strings, and a value that is not an object", () => {
    expect(facetsFrom('{"camera":"X-T4","iso":[1]}')).toEqual({});
    expect(facetsFrom("42")).toEqual({});
    expect(facetsFrom("null")).toEqual({});
    expect(facetsFrom(null)).toEqual({});
    expect(facetsFrom("")).toEqual({});
  });
});
