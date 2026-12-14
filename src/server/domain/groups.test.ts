import { describe, expect, it } from "vitest";
import type { Measurement } from "../../shared/measurements.js";
import {
  askedFramesPerGroup,
  burstGapSeconds,
  captureSeconds,
  closeCalls,
  type Groupable,
  groupKey,
  groupPhotos,
  hashDistance,
  similarHashBits,
  withGroups,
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

function measured(changes: Partial<Measurement> = {}): Measurement {
  return {
    width: 6000,
    height: 4000,
    sharpness: 1000,
    region: "frame",
    anisotropy: 1,
    blurAngle: 0,
    noise: 2,
    noiseFloor: 0,
    highlights: 0,
    shadows: 0,
    faces: [],
    dhash: scene,
    ...changes,
  };
}

function taken(id: number, time: string) {
  return { id, takenAt: `2027-01-03T${time}` };
}

const frames = new Map([
  [1, measured({ sharpness: 1000 })],
  [2, measured({ sharpness: 400 })],
  [3, measured({ sharpness: 1000 })],
]);

describe("captureSeconds without a time", () => {
  it("has no time for a missing or unreadable capture time", () => {
    expect(captureSeconds(null)).toBeNull();
    expect(captureSeconds("yesterday")).toBeNull();
  });
});

describe("groupKey", () => {
  it("names a group by its photos in the order taken", () => {
    expect(groupKey([4, 5, 9])).toBe("4,5,9");
  });
});

describe("withGroups", () => {
  it("labels each photo with the first photo of its group", () => {
    const photos = [
      taken(1, "10:00:00"),
      taken(2, "10:00:01"),
      taken(3, "10:05:00"),
    ];
    expect(
      withGroups(photos, frames, new Map()).map(({ id, group }) => [id, group]),
    ).toEqual([
      [1, 1],
      [2, 1],
      [3, 3],
    ]);
  });

  it("suggests the sharpest frame of a measured group", () => {
    const photos = [taken(1, "10:00:00"), taken(2, "10:00:01")];
    const [first, second] = withGroups(photos, frames, new Map());
    expect(first?.suggested).toEqual({
      reason: "Sharpest of 2",
      closeCall: false,
    });
    expect(second?.suggested).toBeNull();
  });

  it("suggests nothing for a photo on its own or a group not yet measured", () => {
    const [alone] = withGroups([taken(1, "10:00:00")], frames, new Map());
    expect(alone?.suggested).toBeNull();
    const [unmeasured] = withGroups(
      [taken(1, "10:00:00"), taken(2, "10:00:01")],
      new Map(),
      new Map(),
    );
    expect(unmeasured?.suggested).toBeNull();
    expect(unmeasured?.measurement).toBeNull();
  });

  it("keeps the measurement of each photo", () => {
    const [first] = withGroups([taken(1, "10:00:00")], frames, new Map());
    expect(first?.measurement).toBe(frames.get(1));
  });

  it("shows the model's answer on the frame it chose instead of asking again", () => {
    const photos = [taken(1, "10:00:00"), taken(3, "10:00:01")];
    const answers = new Map([
      [
        groupKey([1, 3]),
        { photoId: 3, reason: "Eyes are open", model: "a-model" },
      ],
    ]);
    const [first, second] = withGroups(photos, frames, answers);
    expect(first?.modelSuggested).toBeNull();
    expect(second?.modelSuggested).toEqual({
      reason: "Eyes are open",
      model: "a-model",
    });
    expect(closeCalls(photos, frames, answers)).toEqual([]);
  });
});

describe("closeCalls", () => {
  it("lists a group whose two best frames score alike", () => {
    const photos = [taken(1, "10:00:00"), taken(3, "10:00:01")];
    const calls = closeCalls(photos, frames, new Map());
    expect(calls).toHaveLength(1);
    expect(calls[0]?.key).toBe("1,3");
    expect(calls[0]?.members.map(({ photoId }) => photoId).sort()).toEqual([
      1, 3,
    ]);
  });

  it("does not list a group with a clear best frame", () => {
    const photos = [taken(1, "10:00:00"), taken(2, "10:00:01")];
    expect(closeCalls(photos, frames, new Map())).toEqual([]);
  });

  it(`asks about the ${askedFramesPerGroup} best frames of a long burst, best first`, () => {
    const ids = [1, 2, 3, 4, 5, 6];
    const burst = new Map(
      ids.map((id) => [id, measured({ sharpness: 1000 - id })]),
    );
    const photos = ids.map((id) => taken(id, `10:00:0${id}`));
    const [call] = closeCalls(photos, burst, new Map());
    expect(call?.key).toBe("1,2,3,4,5,6");
    expect(call?.members.map(({ photoId }) => photoId)).toEqual([1, 2, 3, 4]);
  });
});
