import { describe, expect, it } from "vitest";
import type { PhotoView, Rating } from "../shared/api.js";
import { neighbour } from "./culling.js";

function photo(id: number, rating: Rating | null): PhotoView {
  return {
    id,
    rating,
    name: `DSCF${id}`,
    folder: "day",
    takenAt: null,
    editSource: "automatic",
    editVersion: 0,
    published: false,
    hasRaw: false,
    group: id,
    measurement: null,
    suggested: null,
  };
}

const photos = [
  photo(1, null),
  photo(2, "no"),
  photo(3, null),
  photo(4, "yes"),
];

describe("neighbour", () => {
  it("jumps over photos the filter hides", () => {
    expect(neighbour(photos, 1, 1, "unrated")).toBe(3);
    expect(neighbour(photos, 3, -1, "unrated")).toBe(1);
  });

  it("moves on from a photo that its new rating just hid", () => {
    expect(neighbour(photos, 2, 1, "unrated")).toBe(3);
  });

  it("stops at both ends", () => {
    expect(neighbour(photos, 1, -1, "all")).toBeNull();
    expect(neighbour(photos, 4, 1, "all")).toBeNull();
  });

  it("starts at the first match when nothing is selected", () => {
    expect(neighbour(photos, null, 1, "yes")).toBe(4);
  });
});
