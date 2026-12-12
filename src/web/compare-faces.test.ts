import { describe, expect, it } from "vitest";
import type { Face } from "../shared/measurements";
import { sameFaceAcross } from "./compare-faces";

function face(left: number, top: number, size: number): Face {
  return {
    left,
    top,
    width: size,
    height: size * 1.5,
    score: 0.9,
    landmarks: [],
    sharpness: 1,
    focus: null,
  };
}

describe("the same face across a group", () => {
  it("follows the person in every frame, not a portrait on the wall", () => {
    const man = face(0.7, 0.3, 0.08);
    const portrait = face(0.2, 0.5, 0.05);
    const turned = face(0.72, 0.32, 0.04);
    expect(
      sameFaceAcross([
        [man, portrait],
        [portrait, turned],
      ]),
    ).toEqual([man, turned]);
  });

  it("shows no face in a frame where that face is missing", () => {
    const man = face(0.7, 0.3, 0.08);
    const stranger = face(0.1, 0.1, 0.03);
    expect(sameFaceAcross([[man], [man], [stranger]])).toEqual([
      man,
      man,
      undefined,
    ]);
  });

  it("shows nothing when no frame has a face", () => {
    expect(sameFaceAcross([[], []])).toEqual([undefined, undefined]);
  });
});
