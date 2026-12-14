import { describe, expect, it } from "vitest";
import type { PhotoView, Rating } from "../shared/api.js";
import type { Measurement } from "../shared/measurements.js";
import {
  compareInGroup,
  endOf,
  gridSections,
  groupMembers,
  groupNeighbour,
  groupRatings,
  neighbour,
  orderForGrid,
  pickOf,
  stepInGroup,
  stepsAway,
  suggestedIn,
} from "./culling.js";

function photo(id: number, rating: Rating | null): PhotoView {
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
    group: id,
    measurement: null,
    suggested: null,
    modelSuggested: null,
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

function measured(changes: Partial<Measurement>): Measurement {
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
    dhash: "0000000000000000",
    ...changes,
  };
}

describe("groups", () => {
  const burst = [
    {
      ...photo(1, null),
      group: 1,
      measurement: measured({ sharpness: 580, noiseFloor: 80 }),
    },
    {
      ...photo(2, null),
      group: 1,
      measurement: measured({ noise: 4, noiseFloor: 320, anisotropy: 9 }),
      suggested: { reason: "Sharpest of 2", closeCall: false },
    },
    { ...photo(3, null), group: 3, measurement: measured({}) },
  ];

  it("finds the frames of a burst and the one suggested", () => {
    const members = groupMembers(burst, burst[0] as PhotoView);
    expect(members.map(({ id }) => id)).toEqual([1, 2]);
    expect(suggestedIn(members)?.id).toBe(2);
    expect(stepInGroup(members, 2, 1)).toBeNull();
    expect(stepInGroup(members, 2, -1)).toBe(1);
  });

  it("compares a frame with the rest of its burst", () => {
    const members = groupMembers(burst, burst[0] as PhotoView);
    expect(compareInGroup(burst[0] as PhotoView, members)).toMatchObject({
      position: 1,
      size: 2,
      sharpnessRank: 2,
      softFace: false,
      noise: 2 / 3,
      shaken: false,
    });
    expect(compareInGroup(burst[1] as PhotoView, members)).toMatchObject({
      sharpnessRank: 1,
      noise: 4 / 3,
      shaken: true,
    });
  });
});

describe("picks", () => {
  const sharp = {
    ...photo(1, null),
    group: 1,
    suggested: { reason: "Sharpest of 2", closeCall: true },
  };
  const bright = { ...photo(2, null), group: 1 };
  const alone = { ...photo(3, null), group: 3 };

  it("marks the local pick as unsure when the runner-up is close", () => {
    expect(pickOf([sharp, bright])).toMatchObject({
      photo: { id: 1 },
      kind: "unsure",
    });
  });

  it("prefers the model's answer to the local pick", () => {
    const answered = {
      ...bright,
      modelSuggested: { reason: "Eyes open", model: "claude-haiku-5-5" },
    };
    expect(pickOf([sharp, answered])).toMatchObject({
      photo: { id: 2 },
      kind: "model",
      model: "claude-haiku-5-5",
    });
  });

  it("puts a group's pick first, unmeasured frames last, and keeps groups in capture order", () => {
    const blurred = {
      ...photo(4, null),
      group: 1,
      measurement: measured({ sharpness: 10 }),
    };
    const ordered = orderForGrid([blurred, alone, bright, sharp]);
    expect(ordered.map(({ id }) => id)).toEqual([1, 4, 2, 3]);
  });

  it("shows a group as one section with its pick, and a single photo on its own", () => {
    const sections = gridSections([sharp, alone], [sharp, bright, alone]);
    expect(sections).toMatchObject([
      { kind: "group", size: 2, pick: { kind: "unsure" } },
      { kind: "photo", photo: { id: 3 } },
    ]);
  });
});

describe("group actions", () => {
  const burst = [
    { ...photo(1, null), group: 1 },
    { ...photo(2, "great"), group: 1 },
    { ...photo(3, null), group: 1 },
  ];
  const [first, second] = burst as [PhotoView, PhotoView, PhotoView];

  it("picks this frame and rejects the unrated rest, keeping other ratings", () => {
    expect(groupRatings(burst, first, "pickOnly")).toEqual([
      { photoId: 1, rating: "yes" },
      { photoId: 3, rating: "no" },
    ]);
  });

  it("rejects only the unrated frames of the group", () => {
    expect(groupRatings(burst, second, "rejectGroup")).toEqual([
      { photoId: 1, rating: "no" },
      { photoId: 3, rating: "no" },
    ]);
  });

  it("clears every rating in the group", () => {
    expect(groupRatings(burst, first, "clearGroup")).toEqual([
      { photoId: 2, rating: null },
    ]);
  });

  it("moves to the first frame of the next group and of the previous one", () => {
    const shot = [...burst, { ...photo(4, null), group: 4 }];
    expect(groupNeighbour(shot, 2, 1, "all")).toBe(4);
    expect(groupNeighbour(shot, 4, -1, "all")).toBe(1);
    expect(groupNeighbour(shot, 4, 1, "all")).toBeNull();
  });

  it("finds the first and last photo the filter shows", () => {
    expect(endOf(photos, "first", "unrated")).toBe(1);
    expect(endOf(photos, "last", "unrated")).toBe(3);
  });
});

describe("stepsAway", () => {
  it("moves several photos at once, skipping those the filter hides", () => {
    expect(stepsAway(photos, 1, 1, 2, "all")).toBe(3);
    expect(stepsAway(photos, 1, 1, 2, "unrated")).toBe(3);
  });

  it("stops at the end instead of not moving", () => {
    expect(stepsAway(photos, 2, 1, 8, "all")).toBe(4);
    expect(stepsAway(photos, 4, 1, 8, "all")).toBeNull();
  });
});
