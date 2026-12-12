import { join } from "node:path";
import sharp from "sharp";
import { clippedShares } from "../../shared/exposure.js";
import type { Measurement } from "../../shared/measurements.js";
import type { Measurer } from "../domain/measuring.js";
import { exiftoolFocusPoint, type FocusPoint } from "./exiftool.js";
import {
  directionalEnergy,
  type Luminance,
  laplacianVariance,
  noiseSigma,
  type Region,
  wholeFrame,
} from "./image-measures.js";

export const measuredSide = 1024;
const focusWindow = 0.2;
const largestAnisotropy = 100;

export interface DecodedPhoto {
  rgb: Buffer;
  luminance: Luminance;
}

export async function decodeForMeasuring(path: string): Promise<DecodedPhoto> {
  const { data, info } = await sharp(path, { failOn: "error" })
    .rotate()
    .resize(measuredSide, measuredSide, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = info.width * info.height;
  const luminance = new Float32Array(pixels);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    luminance[pixel] =
      0.299 * (data[pixel * 3] ?? 0) +
      0.587 * (data[pixel * 3 + 1] ?? 0) +
      0.114 * (data[pixel * 3 + 2] ?? 0);
  }
  return {
    rgb: data,
    luminance: { data: luminance, width: info.width, height: info.height },
  };
}

export function focusRegion(image: Luminance, focus: FocusPoint): Region {
  const side = Math.min(image.width, image.height) * focusWindow;
  return {
    left: focus.x * image.width - side / 2,
    top: focus.y * image.height - side / 2,
    width: side,
    height: side,
  };
}

export function createMeasurer(libraryRoot: string): Measurer {
  return {
    async measure(jpegPath): Promise<Measurement> {
      const path = join(libraryRoot, jpegPath);
      const [{ rgb, luminance }, focus] = await Promise.all([
        decodeForMeasuring(path),
        exiftoolFocusPoint(path).catch(() => null),
      ]);
      const region = focus
        ? focusRegion(luminance, focus)
        : wholeFrame(luminance);
      const { anisotropy, weakestAngle } = directionalEnergy(luminance, region);
      const { highlights, shadows } = clippedShares(rgb, 3);
      return {
        sharpness: laplacianVariance(luminance, region),
        region: focus ? "focus" : "frame",
        anisotropy: Math.min(largestAnisotropy, anisotropy),
        blurAngle: weakestAngle,
        noise: noiseSigma(luminance),
        highlights,
        shadows,
      };
    },
  };
}
