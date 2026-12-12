import { execFile } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Previews } from "./previews.js";

const run = promisify(execFile);
let folder: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lightbox-previews-"));
  await sharp({
    create: { width: 4000, height: 3000, channels: 3, background: "#456" },
  })
    .jpeg()
    .toFile(join(folder, "large.jpg"));
  await run("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc=size=320x240:rate=10",
    "-t",
    "0.5",
    "-pix_fmt",
    "yuv420p",
    join(folder, "clip.mov"),
  ]);
});

afterAll(() => rm(folder, { recursive: true }));

describe("Previews", () => {
  it("makes a smaller copy once, and serves it again from the cache", async () => {
    const previews = new Previews(join(folder, "cache"));
    const [first, second] = await Promise.all([
      previews.path(1, join(folder, "large.jpg")),
      previews.path(1, join(folder, "large.jpg")),
    ]);
    expect(first).toBe(second);
    expect(await sharp(first).metadata()).toMatchObject({
      width: 2560,
      height: 1920,
    });
    const written = (await stat(first)).mtimeMs;
    await previews.path(1, join(folder, "large.jpg"));
    expect((await stat(first)).mtimeMs).toBe(written);
  });

  it("takes a frame from a video, even one shorter than a second", async () => {
    const previews = new Previews(join(folder, "cache"));
    const path = await previews.videoPath(2, join(folder, "clip.mov"));
    expect(await sharp(path).metadata()).toMatchObject({
      width: 320,
      height: 240,
    });
  });
});
