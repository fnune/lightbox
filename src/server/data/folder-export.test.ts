import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { folderExport, partialFolder } from "./folder-export.js";

async function setUp() {
  const root = await mkdtemp(join(tmpdir(), "lightbox-export-"));
  const library = join(root, "library");
  const target = join(root, "target");
  await mkdir(library);
  await mkdir(target);
  await sharp({
    create: { width: 64, height: 48, channels: 3, background: "#808080" },
  })
    .jpeg()
    .toFile(join(library, "photo.jpg"));
  return { library, target, files: folderExport(library) };
}

const request = (path: string) => ({
  jpegPath: "photo.jpg",
  edit: { ...untouched, exposure: 0.5 },
  longestSide: 32,
  quality: 85,
  isGreat: true,
  path,
  expected: null,
});

describe("folder export", () => {
  it("writes the edited photo at the target size and leaves no partial files", async () => {
    const { target, files } = await setUp();
    const path = join(target, "out.jpg");
    const written = await files.write(request(path));
    expect(written).toHaveProperty("sha256");
    const { width } = await sharp(path).metadata();
    expect(width).toBe(32);
    expect(await readdir(target)).toEqual(["out.jpg"]);
    expect(await readdir(target)).not.toContain(partialFolder);
  });

  it("refuses to overwrite a file it did not write", async () => {
    const { target, files } = await setUp();
    const path = join(target, "out.jpg");
    await writeFile(path, "someone else's");
    expect(await files.write(request(path))).toEqual({ conflict: true });
    expect(await readFile(path, "utf8")).toBe("someone else's");
  });

  it("overwrites its own file", async () => {
    const { target, files } = await setUp();
    const path = join(target, "out.jpg");
    const first = await files.write(request(path));
    if (!("sha256" in first)) throw new Error("No first write.");
    const second = await files.write({
      ...request(path),
      expected: first.sha256,
      isGreat: false,
    });
    expect(second).toHaveProperty("sha256");
    expect(second).not.toEqual(first);
  });
});
