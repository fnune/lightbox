import { describe, expect, it } from "vitest";
import {
  burstGapSeconds,
  captureSeconds,
  type Groupable,
  groupPhotos,
  hashDistance,
  similarHashBits,
} from "./groups.js";

const scene = "f0f0f0f0f0f0f0f0";
const nearlyTheScene = "f0f0f0f0f0f0f0f3";
const otherScene = "0f0f0f0f0f0f0f0f";

function photo(
  id: number,
  time: string,
  dhash: string | null = scene,
): Groupable {
  return { id, takenAt: `2027-01-03T${time}`, dhash };
}

describe("hashDistance", () => {
  it("counts the bits that differ", () => {
    expect(hashDistance(scene, nearlyTheScene)).toBe(2);
    expect(hashDistance(scene, otherScene)).toBe(64);
  });
});

describe("captureSeconds", () => {
  it("reads camera times, with fractions of a second from bursts", () => {
    expect(
      (captureSeconds("2027:01:03 10:00:01.25") ?? 0) -
        (captureSeconds("2027:01:03 10:00:00") ?? 0),
    ).toBe(1.25);
    expect(captureSeconds("2027-01-03T10:00:05")).toBe(
      (captureSeconds("2027:01:03 10:00:00") ?? 0) + 5,
    );
    expect(captureSeconds(null)).toBeNull();
  });
});

describe("groupPhotos", () => {
  it("groups a burst of the same scene", () => {
    expect(
      groupPhotos([
        photo(1, "10:00:00"),
        photo(2, "10:00:01", nearlyTheScene),
        photo(3, "10:00:02"),
      ]),
    ).toEqual([[1, 2, 3]]);
  });

  it(`starts a new group after a pause longer than ${burstGapSeconds} seconds`, () => {
    expect(groupPhotos([photo(1, "10:00:00"), photo(2, "10:00:04")])).toEqual([
      [1],
      [2],
    ]);
  });

  it(`starts a new group when more than ${similarHashBits} of 64 bits differ`, () => {
    expect(
      groupPhotos([photo(1, "10:00:00"), photo(2, "10:00:01", otherScene)]),
    ).toEqual([[1], [2]]);
  });

  it("chains a slow pan, frame by frame", () => {
    expect(
      groupPhotos([
        photo(1, "10:00:00", "0000000000000000"),
        photo(2, "10:00:02", "00000000000000ff"),
        photo(3, "10:00:04", "000000000000ffff"),
      ]),
    ).toEqual([[1, 2, 3]]);
  });

  it("keeps photos without a capture time or a hash on their own", () => {
    expect(
      groupPhotos([
        photo(1, "10:00:00"),
        photo(2, "10:00:01", null),
        { id: 3, takenAt: null, dhash: scene },
      ]),
    ).toEqual([[1], [2], [3]]);
  });
});
