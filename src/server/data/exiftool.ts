import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { PhotoDetails } from "../../shared/api.js";
import type { ReadDetails } from "../domain/details.js";
import type { CaptureTimes } from "../domain/importer.js";

const run = promisify(execFile);

const outputSchema = z
  .array(
    z.object({
      DateTimeOriginal: z.string().optional(),
      CreateDate: z.string().optional(),
    }),
  )
  .length(1);

export const exiftoolCaptureTimes: CaptureTimes = {
  async read(path) {
    const { stdout } = await run("exiftool", [
      "-json",
      "-dateFormat",
      "%Y-%m-%dT%H:%M:%S",
      "-api",
      "QuickTimeUTC",
      "-DateTimeOriginal",
      "-CreateDate",
      path,
    ]);
    const [tags] = outputSchema.parse(JSON.parse(stdout));
    return tags?.DateTimeOriginal ?? tags?.CreateDate ?? null;
  },
};

const number = z.number().optional();
const text = z.union([z.string(), z.number()]).transform(String).optional();
const detailsSchema = z
  .array(
    z.object({
      Make: text,
      Model: text,
      SerialNumber: text,
      BodySerialNumber: text,
      LensModel: text,
      FNumber: number,
      ExposureTime: number,
      ISO: number,
      FocalLength: number,
      GPSLatitude: number,
      GPSLongitude: number,
    }),
  )
  .length(1);

const manyDetailsSchema = z.array(
  detailsSchema.element.extend({ SourceFile: z.string() }),
);

export async function exiftoolDetailsMany(
  paths: string[],
): Promise<Map<string, ReadDetails>> {
  if (paths.length === 0) return new Map();
  const { stdout } = await run(
    "exiftool",
    ["-json", "-n", ...detailTags, ...paths],
    { maxBuffer: 64 * 1024 * 1024 },
  ).catch((error: { stdout?: string }) => {
    if (error.stdout) return { stdout: error.stdout };
    throw error;
  });
  return new Map(
    manyDetailsSchema
      .parse(JSON.parse(stdout))
      .map(({ SourceFile, ...tags }) => [SourceFile, detailsOf(tags)]),
  );
}

const detailTags = [
  "-Make",
  "-Model",
  "-SerialNumber",
  "-BodySerialNumber",
  "-LensModel",
  "-FNumber",
  "-ExposureTime",
  "-ISO",
  "-FocalLength",
  "-GPSLatitude",
  "-GPSLongitude",
];

export async function exiftoolDetails(path: string): Promise<PhotoDetails> {
  const { stdout } = await run("exiftool", [
    "-json",
    "-n",
    ...detailTags,
    path,
  ]);
  const [tags = {}] = detailsSchema.parse(JSON.parse(stdout));
  const { serial: _, ...details } = detailsOf(tags);
  return details;
}

function serialOf(tags: z.infer<typeof detailsSchema>[number]): string | null {
  const serial = (tags.BodySerialNumber ?? tags.SerialNumber ?? "").trim();
  return serial === "" || /^0+$/.test(serial) ? null : serial;
}

function detailsOf(tags: z.infer<typeof detailsSchema>[number]): ReadDetails {
  return {
    serial: serialOf(tags),
    camera: cameraName(tags.Make, tags.Model),
    lens: tags.LensModel ?? null,
    aperture: tags.FNumber ?? null,
    exposureTime: tags.ExposureTime ?? null,
    iso: tags.ISO ?? null,
    focalLength: tags.FocalLength ?? null,
    latitude: tags.GPSLatitude ?? null,
    longitude: tags.GPSLongitude ?? null,
  };
}

function cameraName(
  make: string | undefined,
  model: string | undefined,
): string | null {
  if (model === undefined) return make ?? null;
  if (make === undefined) return model;
  const brand = make.split(" ")[0] ?? make;
  return model.toLowerCase().startsWith(brand.toLowerCase())
    ? model
    : `${brand} ${model}`;
}

const focusSchema = z
  .array(
    z.object({
      FocusPixel: z.string().optional(),
      ExifImageWidth: number,
      ExifImageHeight: number,
      ImageWidth: number,
      ImageHeight: number,
      Orientation: number,
    }),
  )
  .length(1);

export interface FocusPoint {
  x: number;
  y: number;
}

export async function exiftoolFocusPoint(
  path: string,
): Promise<FocusPoint | null> {
  const { stdout } = await run("exiftool", [
    "-json",
    "-n",
    "-FocusPixel",
    "-ExifImageWidth",
    "-ExifImageHeight",
    "-ImageWidth",
    "-ImageHeight",
    "-Orientation",
    path,
  ]);
  const [tags = {}] = focusSchema.parse(JSON.parse(stdout));
  return focusPointFrom(tags);
}

export function focusPointFrom(tags: {
  FocusPixel?: string;
  ExifImageWidth?: number;
  ExifImageHeight?: number;
  ImageWidth?: number;
  ImageHeight?: number;
  Orientation?: number;
}): FocusPoint | null {
  const [x, y] = (tags.FocusPixel ?? "").split(" ").map(Number);
  const width = tags.ExifImageWidth ?? tags.ImageWidth;
  const height = tags.ExifImageHeight ?? tags.ImageHeight;
  if (
    x === undefined ||
    y === undefined ||
    Number.isNaN(x) ||
    Number.isNaN(y)
  ) {
    return null;
  }
  if (!width || !height) return null;
  const u = x / width;
  const v = y / height;
  switch (tags.Orientation) {
    case 3:
      return { x: 1 - u, y: 1 - v };
    case 6:
      return { x: 1 - v, y: u };
    case 8:
      return { x: v, y: 1 - u };
    default:
      return { x: u, y: v };
  }
}
