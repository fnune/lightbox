import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeForMeasuring } from "./measurer.js";

let folder: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lightbox-measurer-"));
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function jpeg(name: string, orientation: number): Promise<string> {
  const path = join(folder, name);
  await sharp({
    create: { width: 60, height: 40, channels: 3, background: "#888" },
  })
    .withMetadata({ orientation })
    .jpeg()
    .toFile(path);
  return path;
}

describe("decodeForMeasuring", () => {
  it("gives the size of the photo as it is shown", async () => {
    const decoded = await decodeForMeasuring(await jpeg("level.jpg", 1));
    expect([decoded.width, decoded.height]).toEqual([60, 40]);
  });

  it("swaps the sides of a photo taken upright", async () => {
    const decoded = await decodeForMeasuring(await jpeg("upright.jpg", 6));
    expect([decoded.width, decoded.height]).toEqual([40, 60]);
  });
});
