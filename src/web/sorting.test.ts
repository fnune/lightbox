import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoView, Rating } from "../shared/api.js";
import {
  defaultSort,
  directionLabels,
  directions,
  type Sort,
  sortKeys,
  sortLabels,
  sortPhotos,
  useStoredSort,
} from "./sorting.js";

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

describe("sortPhotos edge cases", () => {
  it("returns nothing for no photos", () => {
    for (const by of sortKeys) {
      for (const direction of directions) {
        expect(sortPhotos([], { by, direction })).toEqual([]);
      }
    }
  });

  it("ranks an unrated frame between a yes and a no", () => {
    const mixed = [
      photo(1, 1, "no"),
      photo(2, 2, null),
      photo(3, 3, "yes"),
      photo(4, 4, "great"),
    ];
    expect(
      ids(sortPhotos(mixed, { by: "rating", direction: "forward" })),
    ).toEqual([4, 3, 2, 1]);
  });

  it("places a group by the first name among its frames", () => {
    const named = [
      photo(1, 1, null, "B"),
      photo(2, 1, null, "A"),
      photo(3, 2, null, "AA"),
    ];
    expect(
      ids(sortPhotos(named, { by: "name", direction: "forward" })),
    ).toEqual([1, 2, 3]);
    expect(
      ids(sortPhotos(named, { by: "name", direction: "backward" })),
    ).toEqual([3, 1, 2]);
  });

  it("does not change the photos it is given", () => {
    const before = ids(inTimeOrder);
    sortPhotos(inTimeOrder, { by: "time", direction: "backward" });
    sortPhotos(inTimeOrder, { by: "rating", direction: "backward" });
    expect(ids(inTimeOrder)).toEqual(before);
  });
});

describe("sort labels", () => {
  it("name every key and give each two different directions", () => {
    for (const by of sortKeys) {
      expect(sortLabels[by]).toBeTruthy();
      expect(directionLabels[by].forward).not.toBe(
        directionLabels[by].backward,
      );
    }
  });
});

describe("the stored sort", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function render() {
    let hook: ReturnType<typeof useStoredSort> | undefined;
    function Probe() {
      hook = useStoredSort();
      return null;
    }
    renderToString(createElement(Probe));
    if (!hook) throw new Error("The hook did not run");
    return hook;
  }

  it("starts oldest first when nothing is stored", () => {
    expect(render()[0]).toEqual(defaultSort);
  });

  it("starts from the stored sort", () => {
    const stored: Sort = { by: "name", direction: "backward" };
    store.set("lightbox.sort", JSON.stringify(stored));
    expect(render()[0]).toEqual(stored);
  });

  it("falls back to the default for a half-stored or unknown sort", () => {
    store.set("lightbox.sort", JSON.stringify({ by: "name" }));
    expect(render()[0]).toEqual(defaultSort);
    store.set(
      "lightbox.sort",
      JSON.stringify({ by: "size", direction: "forward" }),
    );
    expect(render()[0]).toEqual(defaultSort);
  });

  it("falls back to the default when the stored text is not JSON", () => {
    store.set("lightbox.sort", "not json");
    expect(render()[0]).toEqual(defaultSort);
  });

  it("remembers the chosen sort", () => {
    const next: Sort = { by: "rating", direction: "backward" };
    render()[1](next);
    expect(JSON.parse(store.get("lightbox.sort") ?? "null")).toEqual(next);
  });
});
