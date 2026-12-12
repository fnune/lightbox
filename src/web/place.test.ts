import { describe, expect, it } from "vitest";
import { type Place, placeFrom, searchOf, startingPlace } from "./place";

describe("place in the address", () => {
  it("reads back what it wrote", () => {
    const place: Place = {
      view: "grid",
      filter: "great",
      facets: { camera: ["X-T4"] },
      photo: "2026-12-10_17-42-08_DSCF8473",
    };
    expect(placeFrom(searchOf(place))).toEqual(place);
  });

  it("starts at the first unrated photo without an address", () => {
    expect(placeFrom("")).toEqual(startingPlace);
  });

  it("ignores values it does not know", () => {
    expect(placeFrom("?view=map&filter=maybe&photo=")).toEqual(startingPlace);
  });

  it("leaves the photo out when none is chosen", () => {
    expect(
      searchOf({ view: "compare", filter: "all", facets: {}, photo: null }),
    ).toBe("?view=compare&filter=all");
  });
});
