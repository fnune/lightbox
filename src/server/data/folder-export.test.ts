import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { folderExport, partialFolder } from "./folder-export.js";

const run = promisify(execFile);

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
  dust: [],
  longestSide: 32,
  quality: 85,
  isGreat: true,
  location: null,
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

  it("writes the location a person set into an edited copy and a plain copy", async () => {
    const { target, files } = await setUp();
    const place = { latitude: -33.8688, longitude: 151.2093 };
    const edited = join(target, "edited.jpg");
    await files.write({ ...request(edited), location: place });
    const plain = join(target, "plain.jpg");
    await files.write({
      ...request(plain),
      edit: untouched,
      longestSide: null,
      location: place,
    });
    for (const path of [edited, plain]) {
      const { stdout } = await run("exiftool", [
        "-json",
        "-n",
        "-GPSLatitude",
        "-GPSLongitude",
        "-GPSLatitudeRef",
        "-GPSLongitudeRef",
        path,
      ]);
      expect(JSON.parse(stdout)[0]).toMatchObject({
        GPSLatitude: -33.8688,
        GPSLongitude: 151.2093,
        GPSLatitudeRef: "S",
        GPSLongitudeRef: "E",
      });
    }
  });

  it("writes no location when none was set", async () => {
    const { target, files } = await setUp();
    const path = join(target, "out.jpg");
    await files.write(request(path));
    const { stdout } = await run("exiftool", ["-json", "-GPSLatitude", path]);
    expect(JSON.parse(stdout)[0].GPSLatitude).toBeUndefined();
  });
});

describe("folder export of sensor dust", () => {
  async function dustySource(library: string, name: string) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#8cb4e0"/><circle cx="200" cy="150" r="9" fill="#6c94c0"/></svg>`;
    await sharp(Buffer.from(svg))
      .jpeg({ quality: 100 })
      .toFile(join(library, name));
  }

  async function centre(path: string) {
    const { data, info } = await sharp(path)
      .raw()
      .toBuffer({ resolveWithObject: true });
    return data[(150 * info.width + 200) * info.channels] ?? 0;
  }

  const dust = [
    {
      x: 200 / 399,
      y: 150 / 299,
      radius: 0.02,
      transmission: [0, 1, 2].map(() => Array(8).fill(0.75)),
    },
  ];

  it("corrects measured dust, even when nothing else changes", async () => {
    const { library, target, files } = await setUp();
    await dustySource(library, "dusty.jpg");
    const path = join(target, "out.jpg");
    await files.write({
      ...request(path),
      jpegPath: "dusty.jpg",
      edit: untouched,
      longestSide: null,
      dust,
    });
    expect(Math.abs((await centre(path)) - 0x8c)).toBeLessThan(6);
  });

  it("copies the photo as it is when no dust applies", async () => {
    const { library, target, files } = await setUp();
    const path = join(target, "out.jpg");
    await files.write({
      ...request(path),
      edit: untouched,
      longestSide: null,
      dust: [],
    });
    expect(await sharp(path).raw().toBuffer()).toEqual(
      await sharp(join(library, "photo.jpg")).raw().toBuffer(),
    );
  });
});
