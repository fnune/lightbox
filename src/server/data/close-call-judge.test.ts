import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Measurement } from "../../shared/measurements.js";
import { contactSheet, describeFrame, modelJudge } from "./close-call-judge.js";
import type { Question, VisionModel } from "./vision-model.js";

let folder: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lightbox-judge-"));
  for (const name of ["a", "b"]) {
    await sharp({
      create: { width: 600, height: 400, channels: 3, background: "#777" },
    })
      .jpeg()
      .toFile(join(folder, `${name}.jpg`));
  }
});

afterAll(() => rm(folder, { recursive: true }));

const measurement: Measurement = {
  width: 600,
  height: 400,
  sharpness: 812.4,
  region: "faces",
  anisotropy: 4,
  blurAngle: 0,
  noise: 2.04,
  noiseFloor: 0,
  highlights: 0.031,
  shadows: 0,
  faces: [],
  dhash: "0000000000000000",
};

describe("the close-call judge", () => {
  it("describes a frame's measurements in words a model can weigh", () => {
    expect(describeFrame(1, measurement)).toBe(
      "Frame 2: sharpness 812 on faces, noise 2.0, 3% blown highlights, 0 faces, shaken.",
    );
  });

  it("puts the frames side by side in one picture", async () => {
    const sheet = await contactSheet([
      join(folder, "a.jpg"),
      join(folder, "b.jpg"),
    ]);
    expect(await sharp(sheet).metadata()).toMatchObject({
      width: 512 * 2 + 8,
      height: 512,
    });
  });

  it("sends one picture and one line per frame, and passes the answer on", async () => {
    const questions: Question<never>[] = [];
    const model: VisionModel = {
      name: "fake",
      isLocal: false,
      async ask(question) {
        questions.push(question as Question<never>);
        return question.answer.parse({ frame: 2, reason: "Eyes open" });
      },
    };
    const judge = modelJudge(model, folder, (id) =>
      id === 1 ? "a.jpg" : "b.jpg",
    );
    const answer = await judge.choose([
      { photoId: 1, measurement },
      { photoId: 2, measurement },
    ]);
    expect(answer).toEqual({ frame: 2, reason: "Eyes open" });
    expect(questions[0]?.images).toHaveLength(1);
    expect(questions[0]?.text.split("\n")).toHaveLength(2);
  });

  it("refuses a photo without a JPEG", async () => {
    const model: VisionModel = {
      name: "fake",
      isLocal: true,
      ask: async () => {
        throw new Error("not asked");
      },
    };
    await expect(
      modelJudge(model, folder, () => null).choose([
        { photoId: 7, measurement },
      ]),
    ).rejects.toThrow("Photo 7 has no JPEG.");
  });
});
