import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  exiftoolCaptureTimes,
  exiftoolDetails,
  exiftoolDetailsMany,
  exiftoolFocusPoint,
  focusPointFrom,
} from "./exiftool.js";

const run = promisify(execFile);

const imageSide = 8;
let folder = "";

async function photo(name: string, tags: string[]): Promise<string> {
  const path = join(folder, name);
  await sharp({
    create: {
      width: imageSide,
      height: imageSide,
      channels: 3,
      background: "#808080",
    },
  })
    .jpeg()
    .toFile(path);
  if (tags.length > 0) {
    await run("exiftool", ["-overwrite_original", ...tags, path]);
  }
  return path;
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lightbox-exiftool-"));
});

afterAll(async () => {
  await rm(folder, { recursive: true });
});

describe("focusPointFrom", () => {
  it("turns Fujifilm's focus pixel into a share of the frame", () => {
    expect(
      focusPointFrom({
        FocusPixel: "1560 3120",
        ExifImageWidth: 6240,
        ExifImageHeight: 4160,
      }),
    ).toEqual({ x: 0.25, y: 0.75 });
  });

  it("follows the photo when the camera was held upright", () => {
    expect(
      focusPointFrom({
        FocusPixel: "1560 3120",
        ExifImageWidth: 6240,
        ExifImageHeight: 4160,
        Orientation: 6,
      }),
    ).toEqual({ x: 0.25, y: 0.25 });
  });

  it("has no focus point when the camera did not record one", () => {
    expect(
      focusPointFrom({ ExifImageWidth: 6240, ExifImageHeight: 4160 }),
    ).toBeNull();
  });

  it("follows the photo when the camera was held the other way up", () => {
    expect(
      focusPointFrom({
        FocusPixel: "1560 3120",
        ExifImageWidth: 6240,
        ExifImageHeight: 4160,
        Orientation: 8,
      }),
    ).toEqual({ x: 0.75, y: 0.75 });
  });

  it("follows the photo when the camera was upside down", () => {
    expect(
      focusPointFrom({
        FocusPixel: "1560 3120",
        ExifImageWidth: 6240,
        ExifImageHeight: 4160,
        Orientation: 3,
      }),
    ).toEqual({ x: 0.75, y: 0.25 });
  });

  it("falls back to the image size when the Exif size is missing", () => {
    expect(
      focusPointFrom({ FocusPixel: "10 20", ImageWidth: 40, ImageHeight: 40 }),
    ).toEqual({ x: 0.25, y: 0.5 });
  });

  it("has no focus point without the size of the frame to measure it against", () => {
    expect(focusPointFrom({ FocusPixel: "10 20" })).toBeNull();
  });

  it("has no focus point when the focus pixel is not two numbers", () => {
    expect(
      focusPointFrom({
        FocusPixel: "none",
        ExifImageWidth: 40,
        ExifImageHeight: 40,
      }),
    ).toBeNull();
  });
});

describe("exiftoolCaptureTimes", () => {
  it("reads the time the shutter was pressed", async () => {
    const path = await photo("taken.jpg", [
      "-DateTimeOriginal=2027:01:03 10:20:30",
      "-CreateDate=2027:01:03 11:00:00",
    ]);
    expect(await exiftoolCaptureTimes.read(path)).toBe("2027-01-03T10:20:30");
  });

  it("falls back to the creation date when there is no capture time", async () => {
    const path = await photo("created.jpg", [
      "-CreateDate=2027:01:03 11:00:00",
    ]);
    expect(await exiftoolCaptureTimes.read(path)).toBe("2027-01-03T11:00:00");
  });

  it("has no time for a file that carries none", async () => {
    expect(
      await exiftoolCaptureTimes.read(await photo("bare.jpg", [])),
    ).toBeNull();
  });

  it("fails for a file that is not there, naming the file", async () => {
    await expect(
      exiftoolCaptureTimes.read(join(folder, "missing.jpg")),
    ).rejects.toThrow(/missing\.jpg/);
  });
});

describe("exiftoolDetails", () => {
  const settings = [
    "-Make=FUJIFILM",
    "-Model=X-T5",
    "-LensModel=XF 35mm F1.4 R",
    "-FNumber=1.4",
    "-ExposureTime=0.004",
    "-ISO=400",
    "-FocalLength=35",
    "-GPSLatitude=41.5",
    "-GPSLatitudeRef=N",
    "-GPSLongitude=2.25",
    "-GPSLongitudeRef=E",
  ];

  it("reads the camera, lens, exposure and place of a photo", async () => {
    const path = await photo("details.jpg", settings);
    expect(await exiftoolDetails(path)).toEqual({
      camera: "FUJIFILM X-T5",
      lens: "XF 35mm F1.4 R",
      aperture: 1.4,
      exposureTime: 0.004,
      iso: 400,
      focalLength: 35,
      latitude: 41.5,
      longitude: 2.25,
    });
  });

  it("leaves out what the camera did not record", async () => {
    expect(await exiftoolDetails(await photo("plain.jpg", []))).toEqual({
      camera: null,
      lens: null,
      aperture: null,
      exposureTime: null,
      iso: null,
      focalLength: null,
      latitude: null,
      longitude: null,
    });
  });

  it("does not repeat the brand when the model already starts with it", async () => {
    const path = await photo("brand.jpg", [
      "-Make=Canon",
      "-Model=Canon EOS R5",
    ]);
    expect((await exiftoolDetails(path)).camera).toBe("Canon EOS R5");
  });

  it("keeps only the first word of a long make", async () => {
    const path = await photo("make.jpg", [
      "-Make=NIKON CORPORATION",
      "-Model=Z 6",
    ]);
    expect((await exiftoolDetails(path)).camera).toBe("NIKON Z 6");
  });

  it("names the camera by its make alone when there is no model", async () => {
    const path = await photo("make-only.jpg", ["-Make=Leica"]);
    expect((await exiftoolDetails(path)).camera).toBe("Leica");
  });

  it("names the camera by its model alone when there is no make", async () => {
    const path = await photo("model-only.jpg", ["-Model=Q3"]);
    expect((await exiftoolDetails(path)).camera).toBe("Q3");
  });
});

describe("exiftoolDetailsMany", () => {
  it("reads many photos at once and keys them by path", async () => {
    const first = await photo("many-1.jpg", ["-Make=Sony", "-ISO=100"]);
    const second = await photo("many-2.jpg", ["-Make=Nikon", "-ISO=800"]);
    const details = await exiftoolDetailsMany([first, second]);
    expect(details.get(first)).toMatchObject({ camera: "Sony", iso: 100 });
    expect(details.get(second)).toMatchObject({ camera: "Nikon", iso: 800 });
  });

  it("reads nothing for no photos without starting exiftool", async () => {
    expect(await exiftoolDetailsMany([])).toEqual(new Map());
  });

  it("still returns the files it could read when another is missing", async () => {
    const good = await photo("many-good.jpg", ["-Make=Sony"]);
    const details = await exiftoolDetailsMany([
      good,
      join(folder, "many-missing.jpg"),
    ]);
    expect(details.get(good)).toMatchObject({ camera: "Sony" });
  });

  it("fails when none of the files can be read", async () => {
    await expect(
      exiftoolDetailsMany([join(folder, "none-1.jpg")]),
    ).rejects.toThrow();
  });
});

describe("exiftoolFocusPoint", () => {
  it("has no focus point for a photo from a camera that records none", async () => {
    const path = await photo("focus.jpg", [
      "-ExifImageWidth=8",
      "-ExifImageHeight=8",
    ]);
    expect(await exiftoolFocusPoint(path)).toBeNull();
  });
});
