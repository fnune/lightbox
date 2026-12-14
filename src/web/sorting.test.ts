import { describe, expect, it } from "vitest";
import type { PhotoView, Rating } from "../shared/api.js";
import { sortPhotos } from "./sorting.js";

function photo(
  id: number,
  group: number,
  rating: Rating | null,
  name = `DSCF${id}`,
): PhotoView {
  return {
    id,
    rating,
    name,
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

const ids = (photos: PhotoView[]) => photos.map(({ id }) => id);

const inTimeOrder = [
  photo(1, 1, "no"),
  photo(2, 2, "yes"),
  photo(3, 2, "no"),
  photo(4, 3, null),
  photo(5, 4, "great"),
  photo(6, 4, "no"),
];

describe("sortPhotos", () => {
  it("keeps the order taken, oldest first", () => {
    expect(
      ids(sortPhotos(inTimeOrder, { by: "time", direction: "forward" })),
    ).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("reverses whole groups for newest first, keeping their frames in order", () => {
    expect(
      ids(sortPhotos(inTimeOrder, { by: "time", direction: "backward" })),
    ).toEqual([5, 6, 4, 2, 3, 1]);
  });

  it("places a group by its best rated frame, best first", () => {
    expect(
      ids(sortPhotos(inTimeOrder, { by: "rating", direction: "forward" })),
    ).toEqual([5, 6, 2, 3, 4, 1]);
  });

  it("puts rejects first for worst first, ties in the order taken", () => {
    const tied = [...inTimeOrder, photo(7, 5, "no")];
    expect(
      ids(sortPhotos(tied, { by: "rating", direction: "backward" })),
    ).toEqual([1, 7, 4, 2, 3, 5, 6]);
  });

  it("sorts names with their numbers in numeric order", () => {
    const named = [
      photo(1, 1, null, "IMG_10"),
      photo(2, 2, null, "IMG_9"),
      photo(3, 3, null, "IMG_100"),
    ];
    expect(
      ids(sortPhotos(named, { by: "name", direction: "forward" })),
    ).toEqual([2, 1, 3]);
    expect(
      ids(sortPhotos(named, { by: "name", direction: "backward" })),
    ).toEqual([3, 1, 2]);
  });
});
