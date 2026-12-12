import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { modelRetoucher } from "./model-retoucher.js";
import type { Question, VisionModel } from "./vision-model.js";

let folder: string;
let preview: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lightbox-retoucher-"));
  preview = join(folder, "preview.jpg");
  await sharp({
    create: { width: 3000, height: 2000, channels: 3, background: "#806040" },
  })
    .jpeg()
    .toFile(preview);
});

afterAll(() => rm(folder, { recursive: true }));

function fakeModel(answer: Record<string, unknown>) {
  const questions: Question<never>[] = [];
  const model: VisionModel = {
    name: "fake",
    isLocal: true,
    async ask(question) {
      questions.push(question as Question<never>);
      return question.answer.parse(answer);
    },
  };
  return { model, questions };
}

const values = {
  exposure: 0.3,
  contrast: 0.1,
  highlights: -0.2,
  shadows: 0.2,
  warmth: 0.1,
  tint: 0,
  saturation: 0,
  straighten: 0,
};

describe("modelRetoucher", () => {
  it("sends one small copy of the photo, the current values and the whole conversation", async () => {
    const { model, questions } = fakeModel({ reply: "Brighter.", ...values });
    const retoucher = modelRetoucher(model, async () => preview);
    await retoucher.discuss(1, { ...untouched, exposure: 0.1 }, [
      { from: "person", text: "Brighter please" },
      { from: "model", text: "Raised exposure." },
      { from: "person", text: "A bit more" },
    ]);
    const [question] = questions;
    expect(question?.images).toHaveLength(1);
    const { width } = await sharp(question?.images[0]).metadata();
    expect(width).toBe(1024);
    expect(question?.text).toContain('"exposure":0.1');
    expect(question?.text).toContain(
      "Photographer: Brighter please\nYou: Raised exposure.\nPhotographer: A bit more",
    );
  });

  it("keeps the crop and holds every value within its slider", async () => {
    const { model } = fakeModel({
      reply: " Much brighter. ",
      ...values,
      exposure: 9,
      straighten: -40,
      saturation: 0.123,
    });
    const crop = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
    const answer = await modelRetoucher(model, async () => preview).discuss(
      1,
      { ...untouched, crop },
      [{ from: "person", text: "Brighter" }],
    );
    expect(answer.reply).toBe("Much brighter.");
    expect(answer.edit).toMatchObject({
      exposure: 2,
      straighten: -10,
      saturation: 0.12,
      crop,
    });
  });
});
