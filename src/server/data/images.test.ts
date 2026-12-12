import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { renderEdit } from "./images.js";

let folder: string;
let source: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lightbox-images-"));
  source = join(folder, "source.jpg");
  await sharp({
    create: { width: 400, height: 200, channels: 3, background: "#808080" },
  })
    .jpeg()
    .toFile(source);
});

afterAll(() => rm(folder, { recursive: true }));

async function sizeOf(contents: Buffer) {
  const { width, height } = await sharp(contents).metadata();
  return { width, height };
}

describe("renderEdit", () => {
  it("keeps the full size when no size is asked for", async () => {
    expect(await sizeOf(await renderEdit(source, untouched, 90))).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("crops first, so the longest side of a cropped photo is the size asked for", async () => {
    const edit = {
      ...untouched,
      crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
    };
    expect(await sizeOf(await renderEdit(source, edit, 90, 100))).toEqual({
      width: 100,
      height: 100,
    });
  });

  it("never enlarges a photo smaller than the size asked for", async () => {
    expect(await sizeOf(await renderEdit(source, untouched, 90, 2048))).toEqual(
      { width: 400, height: 200 },
    );
  });

  it("tags the result as sRGB", async () => {
    const { icc } = await sharp(
      await renderEdit(source, untouched, 90),
    ).metadata();
    expect(icc?.toString("latin1").replace(/\0/g, "")).toContain("sRGB");
  });
});

describe("renderEdit of a large photo", () => {
  it("still crops the asked size out of a photo shrunk before editing", async () => {
    const large = join(folder, "large.jpg");
    await sharp({
      create: { width: 6000, height: 4000, channels: 3, background: "#808080" },
    })
      .jpeg()
      .toFile(large);
    const edit = {
      ...untouched,
      crop: { x: 0.4, y: 0.4, width: 0.1, height: 0.15 },
    };
    expect(await sizeOf(await renderEdit(large, edit, 90, 300))).toEqual({
      width: 300,
      height: 300,
    });
  });
});
