import { execFile } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import {
  type Edit,
  isUntouched,
  luma,
  straightenedScale,
  toneTables,
} from "../../shared/edit.js";
import type { Renderer } from "../domain/publisher.js";

const run = promisify(execFile);

function toByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

function saturatePixels(data: Buffer, saturation: number): void {
  const scale = 1 + saturation;
  for (let offset = 0; offset < data.length; offset += 3) {
    const red = data[offset] ?? 0;
    const green = data[offset + 1] ?? 0;
    const blue = data[offset + 2] ?? 0;
    const level = luma.red * red + luma.green * green + luma.blue * blue;
    data[offset] = toByte(level + (red - level) * scale);
    data[offset + 1] = toByte(level + (green - level) * scale);
    data[offset + 2] = toByte(level + (blue - level) * scale);
  }
}

export async function renderEdit(
  source: string,
  edit: Edit,
  quality: number,
  longestSide: number | null = null,
): Promise<Buffer> {
  const decoded = sharp(source).rotate();
  const sized =
    longestSide === null
      ? decoded
      : decoded.resize(longestSide, longestSide, {
          fit: "inside",
          withoutEnlargement: true,
        });
  const { data, info } = await sized
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;

  const { red, green, blue } = toneTables(edit);
  const bytes = [red, green, blue].map((table) =>
    Uint8Array.from(table, (value) => Math.round(value * 255)),
  );
  const [redBytes, greenBytes, blueBytes] = bytes;
  if (!redBytes || !greenBytes || !blueBytes)
    throw new Error("No tone tables.");
  for (let offset = 0; offset < data.length; offset += 3) {
    data[offset] = redBytes[data[offset] ?? 0] ?? 0;
    data[offset + 1] = greenBytes[data[offset + 1] ?? 0] ?? 0;
    data[offset + 2] = blueBytes[data[offset + 2] ?? 0] ?? 0;
  }
  if (edit.saturation !== 0) saturatePixels(data, edit.saturation);

  let pixels = { data, width, height };
  if (edit.straighten !== 0) {
    const turned = await sharp(data, { raw: { width, height, channels: 3 } })
      .rotate(edit.straighten)
      .raw()
      .toBuffer({ resolveWithObject: true });
    pixels = {
      data: turned.data,
      width: turned.info.width,
      height: turned.info.height,
    };
  }

  const scale = straightenedScale(width, height, edit.straighten);
  const level = {
    width: Math.floor(width * scale),
    height: Math.floor(height * scale),
  };
  const crop = edit.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const left =
    Math.floor((pixels.width - level.width) / 2) +
    Math.round(crop.x * level.width);
  const top =
    Math.floor((pixels.height - level.height) / 2) +
    Math.round(crop.y * level.height);

  return sharp(pixels.data, {
    raw: { width: pixels.width, height: pixels.height, channels: 3 },
  })
    .extract({
      left,
      top,
      width: Math.min(
        Math.max(1, Math.round(crop.width * level.width)),
        pixels.width - left,
      ),
      height: Math.min(
        Math.max(1, Math.round(crop.height * level.height)),
        pixels.height - top,
      ),
    })
    .withIccProfile("srgb")
    .jpeg({ quality, chromaSubsampling: "4:4:4" })
    .toBuffer();
}

export async function samplePixels(source: string): Promise<Uint8Array> {
  return sharp(source)
    .rotate()
    .resize(300, 300, { fit: "inside" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
}

export function createRenderer(libraryRoot: string): Renderer {
  return {
    async withRendered(jpegPath, edit, use) {
      const original = join(libraryRoot, jpegPath);
      const directory = await mkdtemp(join(tmpdir(), "lightbox-"));
      const target = join(directory, "photo.jpg");
      try {
        if (isUntouched(edit)) {
          await copyFile(original, target);
        } else {
          await writeFile(target, await renderEdit(original, edit, 95));
          await copyMetadata(original, target);
        }
        return await use(target);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}

export async function copyMetadata(
  original: string,
  target: string,
): Promise<void> {
  const { width, height } = await sharp(target).metadata();
  await run("exiftool", [
    "-quiet",
    "-overwrite_original",
    "-TagsFromFile",
    original,
    "-EXIF:all",
    "-MakerNotes=",
    "-IFD1:all=",
    "-EXIF:Orientation#=1",
    "-EXIF:ColorSpace#=1",
    `-ExifImageWidth=${width}`,
    `-ExifImageHeight=${height}`,
    target,
  ]);
}
