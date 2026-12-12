import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import {
  correctDust,
  type DustCorrection,
  type DustProfile,
  type DustSample,
  measureProfile,
  snapDust,
  windowAround,
} from "../../shared/dust.js";
import {
  type Edit,
  luma,
  type Spot,
  straightenedScale,
  toneTables,
} from "../../shared/edit.js";
import { healSpots } from "../../shared/healing.js";
import { orientedSpots, turnsSides } from "../../shared/orientation.js";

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

const outputSharpening = 0.5;

interface Pixels {
  data: Buffer;
  width: number;
  height: number;
}

async function turnedPixels(pixels: Pixels, edit: Edit): Promise<Pixels> {
  if (edit.rotation === 0 && !edit.flipped) return pixels;
  const raw = {
    width: pixels.width,
    height: pixels.height,
    channels: 3,
  } as const;
  const rotated =
    edit.rotation === 0
      ? pixels
      : await sharp(pixels.data, { raw })
          .rotate(edit.rotation)
          .raw()
          .toBuffer({ resolveWithObject: true })
          .then(({ data, info }) => ({
            data,
            width: info.width,
            height: info.height,
          }));
  if (!edit.flipped) return rotated;
  const { data, info } = await sharp(rotated.data, {
    raw: { width: rotated.width, height: rotated.height, channels: 3 },
  })
    .flop()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export async function renderEdit(
  source: string,
  edit: Edit,
  quality: number,
  longestSide: number | null = null,
  knownOrientation: number | null = null,
  dust: DustCorrection[] = [],
): Promise<Buffer> {
  const orientation = knownOrientation ?? (await orientationOf(source));
  const decoded = sharp(source).rotate();
  const kept = Math.min(edit.crop?.width ?? 1, edit.crop?.height ?? 1);
  const enough =
    longestSide === null ? null : Math.ceil((2 * longestSide) / kept);
  const { data, info } = await (enough === null
    ? decoded
    : decoded.resize(enough, enough, {
        fit: "inside",
        withoutEnlargement: true,
      })
  )
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const raw = { data, width, height, channels: 3 } as const;
  correctDust(raw, orientedSpots(dust, orientation, { width, height }));
  healSpots(raw, orientedSpots(edit.spots, orientation, { width, height }));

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

  const upright = await turnedPixels({ data, width, height }, edit);
  let pixels = upright;
  if (edit.straighten !== 0) {
    const turned = await sharp(upright.data, {
      raw: { width: upright.width, height: upright.height, channels: 3 },
    })
      .rotate(edit.straighten)
      .raw()
      .toBuffer({ resolveWithObject: true });
    pixels = {
      data: turned.data,
      width: turned.info.width,
      height: turned.info.height,
    };
  }

  const scale = straightenedScale(
    upright.width,
    upright.height,
    edit.straighten,
  );
  const level = {
    width: Math.floor(upright.width * scale),
    height: Math.floor(upright.height * scale),
  };
  const crop = edit.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const left =
    Math.floor((pixels.width - level.width) / 2) +
    Math.round(crop.x * level.width);
  const top =
    Math.floor((pixels.height - level.height) / 2) +
    Math.round(crop.y * level.height);

  const cropped = {
    width: Math.min(
      Math.max(1, Math.round(crop.width * level.width)),
      pixels.width - left,
    ),
    height: Math.min(
      Math.max(1, Math.round(crop.height * level.height)),
      pixels.height - top,
    ),
  };
  const extracted = sharp(pixels.data, {
    raw: { width: pixels.width, height: pixels.height, channels: 3 },
  }).extract({ left, top, ...cropped });
  const shrinks =
    longestSide !== null &&
    Math.max(cropped.width, cropped.height) > longestSide;
  const sized = shrinks
    ? extracted
        .resize(longestSide, longestSide, { fit: "inside" })
        .sharpen({ sigma: outputSharpening })
    : extracted;
  return sized
    .withIccProfile("srgb")
    .jpeg({ quality, chromaSubsampling: "4:4:4" })
    .toBuffer();
}

const dustAnalysisSide = 1200;
const dustReading = 4;

async function dustWindow(
  source: string,
  spot: Spot,
  aperture: number | null,
): Promise<DustSample | null> {
  const { data, info } = await sharp(source)
    .resize(dustAnalysisSide, dustAnalysisSide, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return windowAround(
    { data, width: info.width, height: info.height, channels: 3 },
    spot,
    aperture,
  );
}

export interface DustReading {
  source: string;
  aperture: number | null;
}

export interface MeasuredDust {
  spot: Spot;
  profile: DustProfile;
}

export async function measureDust(
  spot: Spot,
  photos: DustReading[],
  snaps: boolean,
): Promise<MeasuredDust> {
  const samples: DustSample[] = [];
  for (let start = 0; start < photos.length; start += dustReading) {
    const read = await Promise.all(
      photos
        .slice(start, start + dustReading)
        .map(({ source, aperture }) => dustWindow(source, spot, aperture)),
    );
    for (const sample of read) if (sample) samples.push(sample);
  }
  const found = snaps ? snapDust(samples, spot) : spot;
  return { spot: found, profile: measureProfile(samples, found) };
}

export async function orientedSizeOf(
  source: string,
): Promise<{ width: number; height: number }> {
  const {
    width = 1,
    height = 1,
    orientation = 1,
  } = await sharp(source).metadata();
  return turnsSides(orientation)
    ? { width: height, height: width }
    : { width, height };
}

export async function orientationOf(source: string): Promise<number> {
  return (await sharp(source).metadata()).orientation ?? 1;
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
