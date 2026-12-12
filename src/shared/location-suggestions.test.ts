import { describe, expect, it } from "vitest";
import { suggestLocations, type Timed } from "./location-suggestions.js";

const madrid = { latitude: 40.4168, longitude: -3.7038 };
const lisbon = { latitude: 38.7223, longitude: -9.1393 };

function photo(
  id: number,
  takenAt: string | null,
  place: Timed["place"] = null,
): Timed {
  return { id, name: `DSCF${id}`, takenAt, place };
}

describe("suggestLocations", () => {
  it("suggests the nearest photo in time that has a location", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", lisbon),
      photo(2, "2027-01-03T10:50:00", madrid),
      photo(3, "2027-01-03T11:00:00"),
    ];
    expect(suggestLocations([photos[2] as Timed], photos)).toEqual([
      {
        sourceId: 2,
        sourceName: "DSCF2",
        ...madrid,
        photoIds: [3],
        gap: { side: "before", milliseconds: 10 * 60 * 1000 },
      },
    ]);
  });

  it("looks at photos after the selection too", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00"),
      photo(2, "2027-01-03T10:30:00", madrid),
    ];
    expect(suggestLocations([photos[0] as Timed], photos)[0]?.gap).toEqual({
      side: "after",
      milliseconds: 30 * 60 * 1000,
    });
  });

  it("gives one suggestion per cluster, with the photos it covers", () => {
    const photos = [
      photo(1, "2027-01-03T08:00:00", lisbon),
      photo(2, "2027-01-03T08:05:00"),
      photo(3, "2027-01-03T08:06:00"),
      photo(4, "2027-01-03T12:00:00", madrid),
      photo(5, "2027-01-03T12:03:00"),
    ];
    const suggestions = suggestLocations(
      photos.filter(({ id }) => [2, 3, 5].includes(id)),
      photos,
    );
    expect(
      suggestions.map(({ sourceId, photoIds }) => [sourceId, photoIds]),
    ).toEqual([
      [1, [2, 3]],
      [4, [5]],
    ]);
  });

  it("gives no suggestion when the nearest located photo is over two hours away", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", madrid),
      photo(2, "2027-01-03T12:00:01"),
    ];
    expect(suggestLocations([photos[1] as Timed], photos)).toEqual([]);
  });

  it("accepts a photo exactly two hours away", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", madrid),
      photo(2, "2027-01-03T12:00:00"),
    ];
    expect(suggestLocations([photos[1] as Timed], photos)).toHaveLength(1);
  });

  it("skips photos with no capture time and ignores photos that already have a location", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", madrid),
      photo(2, null),
      photo(3, "2027-01-03T10:01:00", lisbon),
    ];
    expect(suggestLocations(photos, photos)).toEqual([]);
  });
});
