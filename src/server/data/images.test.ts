import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { renderEdit, visibleDust } from "./images.js";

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

describe("renderEdit with spots", () => {
  async function dustySky(name: string, width: number, height: number) {
    const path = join(folder, name);
    const dot = Math.round(width * 0.02);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#8cb4e0"/><circle cx="${width / 2}" cy="${height / 2}" r="${dot}" fill="#202830"/></svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.replace(".jpg", ".png"));
    await sharp(path.replace(".jpg", ".png"))
      .jpeg({ quality: 100 })
      .toFile(path);
    return path;
  }

  async function centre(contents: Buffer) {
    const { data, info } = await sharp(contents)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at =
      (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) *
      info.channels;
    return data[at] ?? 0;
  }

  const spots = [{ x: 0.5, y: 0.5, radius: 0.03 }];

  it("heals a dark dot in the sky", async () => {
    const dusty = await dustySky("dust.jpg", 600, 400);
    expect(await centre(await renderEdit(dusty, untouched, 95))).toBeLessThan(
      80,
    );
    const healed = await centre(
      await renderEdit(dusty, { ...untouched, spots }, 95),
    );
    expect(Math.abs(healed - 0x8c)).toBeLessThan(8);
  });

  it("scales the spot with a photo that is shrunk before editing", async () => {
    const dusty = await dustySky("dust-large.jpg", 5000, 3000);
    const healed = await centre(
      await renderEdit(dusty, { ...untouched, spots }, 95, 500),
    );
    expect(Math.abs(healed - 0x8c)).toBeLessThan(8);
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

describe("renderEdit of a photo tagged with an orientation", () => {
  async function dustyWithOrientation(orientation: number, name: string) {
    const width = 300;
    const height = 200;
    const dot = { x: 80, y: 50, r: 8 };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#8cb4e0"/><circle cx="${dot.x}" cy="${dot.y}" r="${dot.r}" fill="#202830"/></svg>`;
    const path = join(folder, name);
    await sharp(Buffer.from(svg))
      .withMetadata({ orientation })
      .jpeg({ quality: 100 })
      .toFile(path);
    return path;
  }

  const spots = [{ x: 80 / 300, y: 50 / 200, radius: 0.03 }];

  async function darkest(contents: Buffer) {
    const { data } = await sharp(contents)
      .raw()
      .toBuffer({ resolveWithObject: true });
    let lowest = 255;
    for (let at = 0; at < data.length; at += 3) {
      lowest = Math.min(lowest, data[at] ?? 255);
    }
    return lowest;
  }

  it("heals the same sensor position whether the photo is turned or not", async () => {
    for (const orientation of [1, 6, 8, 3]) {
      const path = await dustyWithOrientation(
        orientation,
        `o${orientation}.jpg`,
      );
      expect(await darkest(await renderEdit(path, untouched, 95))).toBeLessThan(
        80,
      );
      const healed = await renderEdit(path, { ...untouched, spots }, 95);
      expect(await darkest(healed)).toBeGreaterThan(0x8c - 12);
    }
  });
});

describe("visibleDust", () => {
  async function sky(name: string, orientation: number, dotted: boolean) {
    const width = 600;
    const height = 400;
    const dot = dotted
      ? `<circle cx="180" cy="100" r="9" fill="#6c94c0"/>`
      : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#8cb4e0"/>${dot}</svg>`;
    const path = join(folder, name);
    await sharp(Buffer.from(svg))
      .withMetadata({ orientation })
      .jpeg({ quality: 100 })
      .toFile(path);
    return path;
  }

  const spot = { x: 180 / 600, y: 100 / 400, radius: 0.02 };

  it("keeps the dust that shows and drops the dust that does not", async () => {
    expect(await visibleDust(await sky("v1.jpg", 1, true), [spot])).toEqual([
      spot,
    ]);
    expect(await visibleDust(await sky("v2.jpg", 1, false), [spot])).toEqual(
      [],
    );
  });

  it("finds the same sensor position in a photo that is turned", async () => {
    for (const orientation of [3, 6, 8]) {
      const path = await sky(`v-o${orientation}.jpg`, orientation, true);
      expect(await visibleDust(path, [spot])).toEqual([spot]);
    }
  });

  it("asks nothing of a photo when there is no dust", async () => {
    expect(await visibleDust(join(folder, "missing.jpg"), [])).toEqual([]);
  });
});
