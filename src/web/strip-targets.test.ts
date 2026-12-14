import { describe, expect, it } from "vitest";
import type { PhotoView, Rating } from "../shared/api.js";
import { nothingHeld } from "./keybar.js";
import { stripTargets } from "./strip-targets.js";

function photo(id: number, group: number, rating: Rating | null): PhotoView {
  return {
    id,
    rating,
    name: `DSCF${id}`,
    folder: "day",
    takenAt: null,
    editSource: "none",
    editVersion: 0,
    rotation: 0,
    flipped: false,
    cropRatio: 1,
    hasRaw: false,
    kind: "jpeg",
    details: null,
    place: null,
    group,
    measurement: null,
    suggested: null,
    modelSuggested: null,
  };
}

const photos = [
  photo(1, 1, null),
  photo(2, 2, "no"),
  photo(3, 2, null),
  photo(4, 2, null),
  photo(5, 3, "yes"),
];

const nothing = nothingHeld;

describe("stripTargets", () => {
  it("marks nothing without a modifier, since the arrows go next door", () => {
    expect(stripTargets(photos, 3, "all", nothing)).toEqual(new Map());
  });

  it("marks only where a rating with Shift moves on to", () => {
    expect(
      stripTargets(photos, 3, "all", {
        alt: false,
        shift: true,
        control: false,
      }),
    ).toEqual(new Map([[4, "next"]]));
  });

  it("marks the first photo of the groups on either side with Alt", () => {
    expect(
      stripTargets(photos, 3, "all", {
        alt: true,
        shift: false,
        control: false,
      }),
    ).toEqual(
      new Map([
        [1, "previousGroup"],
        [5, "nextGroup"],
      ]),
    );
  });

  it("marks only the next group with Alt and Shift", () => {
    expect(
      stripTargets(photos, 3, "all", {
        alt: true,
        shift: true,
        control: false,
      }),
    ).toEqual(new Map([[5, "nextGroup"]]));
  });

  it("skips photos the filter hides", () => {
    expect(
      stripTargets(photos, 1, "unrated", {
        alt: false,
        shift: true,
        control: false,
      }),
    ).toEqual(new Map([[3, "next"]]));
  });

  it("marks nothing past the ends", () => {
    expect(
      stripTargets(photos, 5, "all", {
        alt: false,
        shift: true,
        control: false,
      }),
    ).toEqual(new Map());
  });
});
