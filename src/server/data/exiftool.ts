import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { PhotoDetails } from "../../shared/api.js";
import type { CaptureTimes } from "../domain/importer.js";

const run = promisify(execFile);

const outputSchema = z
  .array(z.object({ DateTimeOriginal: z.string().optional() }))
  .length(1);

export const exiftoolCaptureTimes: CaptureTimes = {
  async read(path) {
    const { stdout } = await run("exiftool", [
      "-json",
      "-dateFormat",
      "%Y-%m-%dT%H:%M:%S",
      "-DateTimeOriginal",
      path,
    ]);
    return outputSchema.parse(JSON.parse(stdout))[0]?.DateTimeOriginal ?? null;
  },
};

const number = z.number().optional();
const text = z.union([z.string(), z.number()]).transform(String).optional();
const detailsSchema = z
  .array(
    z.object({
      Make: text,
      Model: text,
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

export async function exiftoolDetails(path: string): Promise<PhotoDetails> {
  const { stdout } = await run("exiftool", [
    "-json",
    "-n",
    "-Make",
    "-Model",
    "-LensModel",
    "-FNumber",
    "-ExposureTime",
    "-ISO",
    "-FocalLength",
    "-GPSLatitude",
    "-GPSLongitude",
    path,
  ]);
  const [tags = {}] = detailsSchema.parse(JSON.parse(stdout));
  return {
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
