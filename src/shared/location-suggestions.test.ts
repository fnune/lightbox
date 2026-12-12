import { describe, expect, it } from "vitest";
import { locationGroups, type Timed } from "./location-suggestions.js";

const madrid = { latitude: 40.4168, longitude: -3.7038 };
const lisbon = { latitude: 38.7223, longitude: -9.1393 };

function photo(
  id: number,
  takenAt: string | null,
  place: Timed["place"] = null,
): Timed {
  return { id, name: `DSCF${id}`, takenAt, place };
}

function without(photos: Timed[]): Timed[] {
  return photos.filter(({ place }) => place === null);
}

describe("locationGroups", () => {
  it("suggests the nearest photo in time that has a location", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", lisbon),
      photo(2, "2027-01-03T10:50:00", madrid),
      photo(3, "2027-01-03T11:00:00"),
    ];
    expect(locationGroups(without(photos), photos)).toEqual([
      {
        photoIds: [3],
        firstTakenAt: "2027-01-03T11:00:00",
        lastTakenAt: "2027-01-03T11:00:00",
        suggestion: {
          sourceId: 2,
          sourceName: "DSCF2",
          ...madrid,
          gap: { side: "before", milliseconds: 10 * 60 * 1000 },
        },
      },
    ]);
  });

  it("looks at photos after the group too", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00"),
      photo(2, "2027-01-03T10:30:00", madrid),
    ];
    expect(locationGroups(without(photos), photos)[0]?.suggestion?.gap).toEqual(
      { side: "after", milliseconds: 30 * 60 * 1000 },
    );
  });

  it("splits photos taken more than half an hour apart into groups, each with its own suggestion or none", () => {
    const photos = [
      photo(1, "2026-12-12T11:08:51"),
      photo(2, "2026-12-12T11:08:55"),
      photo(3, "2026-12-12T14:02:13"),
      photo(4, "2026-12-12T14:14:40"),
      photo(5, "2026-12-12T17:08:03"),
      photo(6, "2026-12-12T17:11:06"),
      photo(7, "2026-12-12T17:11:48", madrid),
    ];
    expect(
      locationGroups(without(photos), photos).map(
        ({ photoIds, suggestion }) => [photoIds, suggestion?.sourceId ?? null],
      ),
    ).toEqual([
      [[1, 2], null],
      [[3, 4], null],
      [[5, 6], 7],
    ]);
  });

  it("measures the distance to a group from its nearest end", () => {
    const photos = [
      photo(1, "2027-01-03T08:00:00", lisbon),
      photo(2, "2027-01-03T09:50:00"),
      photo(3, "2027-01-03T10:15:00"),
      photo(4, "2027-01-03T10:20:00", madrid),
    ];
    expect(
      locationGroups(without(photos), photos)[0]?.suggestion?.sourceId,
    ).toBe(4);
  });

  it("says a located photo taken within the group was taken among them", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00"),
      photo(2, "2027-01-03T10:05:00", madrid),
      photo(3, "2027-01-03T10:10:00"),
    ];
    expect(locationGroups(without(photos), photos)[0]?.suggestion?.gap).toEqual(
      { side: "among", milliseconds: 0 },
    );
  });

  it("gives no suggestion when the nearest located photo is over two hours away", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", madrid),
      photo(2, "2027-01-03T12:00:01"),
    ];
    expect(locationGroups(without(photos), photos)[0]?.suggestion).toBeNull();
  });

  it("accepts a photo exactly two hours away", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", madrid),
      photo(2, "2027-01-03T12:00:00"),
    ];
    expect(
      locationGroups(without(photos), photos)[0]?.suggestion,
    ).not.toBeNull();
  });

  it("puts photos with no capture time in a last group without a suggestion, and leaves out photos that have a location", () => {
    const photos = [
      photo(1, "2027-01-03T10:00:00", madrid),
      photo(2, null),
      photo(3, "2027-01-03T10:01:00"),
    ];
    expect(
      locationGroups(photos, photos).map(({ photoIds, suggestion }) => [
        photoIds,
        suggestion?.sourceId ?? null,
      ]),
    ).toEqual([
      [[3], 1],
      [[2], null],
    ]);
  });
});
