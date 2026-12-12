import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { SqliteLibrary } from "../data/sqlite-library.js";
import { History } from "./history.js";

let library: SqliteLibrary;
let history: History;

beforeEach(() => {
  library = new SqliteLibrary(":memory:");
  for (const [stem, sha256] of [
    ["DSCF0001", "a"],
    ["DSCF0002", "b"],
  ] as const) {
    library.add(
      {
        source: "",
        size: 1,
        location: { folder: "2027-01-03", stem },
        extension: ".jpg",
        sha256,
      },
      "2027-01-03T10:00:00",
    );
  }
  history = new History(library);
});

afterEach(() => library.close());

const rating = (photoId: number) =>
  library.photos().find((photo) => photo.id === photoId)?.rating;

describe("History", () => {
  it("undoes and redoes a rating", async () => {
    await history.track("Rating", [1], () => library.rate(1, "yes"));
    expect(history.undo()).toEqual({ label: "Rating", photoIds: [1] });
    expect(rating(1)).toBeNull();
    expect(history.redo()).toEqual({ label: "Rating", photoIds: [1] });
    expect(rating(1)).toBe("yes");
  });

  it("undoes the latest change first", async () => {
    await history.track("Rating", [1], () => library.rate(1, "yes"));
    await history.track("Rating", [1], () => library.rate(1, "great"));
    history.undo();
    expect(rating(1)).toBe("yes");
    history.undo();
    expect(rating(1)).toBeNull();
    expect(history.undo()).toBeNull();
  });

  it("undoes a change to several photos in one step", async () => {
    await history.track("Pick and reject the rest", [1, 2], () => {
      library.rate(1, "yes");
      library.rate(2, "no");
    });
    history.undo();
    expect([rating(1), rating(2)]).toEqual([null, null]);
  });

  it("brings back an edit it replaced", async () => {
    const manual = { ...untouched, exposure: 0.3 };
    library.saveEdit(1, { source: "manual", edit: manual });
    await history.track("Edit", [1], () =>
      library.saveEdit(1, {
        source: "manual",
        edit: { ...manual, exposure: -1 },
      }),
    );
    history.undo();
    expect(library.edit(1)).toEqual({ source: "manual", edit: manual });
  });

  it("forgets what was undone once something new is done", async () => {
    await history.track("Rating", [1], () => library.rate(1, "yes"));
    history.undo();
    await history.track("Rating", [2], () => library.rate(2, "no"));
    expect(history.redo()).toBeNull();
    expect(rating(1)).toBeNull();
  });

  it("records nothing when nothing changed", async () => {
    await history.track("Rating", [1], () => library.rate(1, null));
    expect(history.undo()).toBeNull();
  });

  it("undoes and redoes setting a location", async () => {
    const place = { latitude: 40.4168, longitude: -3.7038 };
    await history.track("Set location", [1, 2], () => {
      library.setLocation(1, place);
      library.setLocation(2, place);
    });
    expect(library.photos().map((photo) => photo.place?.isSet)).toEqual([
      true,
      true,
    ]);
    history.undo();
    expect(library.photos().map((photo) => photo.place)).toEqual([null, null]);
    history.redo();
    expect(library.photos()[0]?.place).toMatchObject(place);
  });
});
