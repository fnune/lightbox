import { join } from "node:path";
import sharp from "sharp";
import { clippedShares } from "../../shared/exposure.js";
import type { Face, Measurement } from "../../shared/measurements.js";
import type { Measurer } from "../domain/measuring.js";
import { exiftoolFocusPoint, type FocusPoint } from "./exiftool.js";
import type { FaceDetector } from "./face-detector.js";
import {
  differenceHash,
  directionalEnergy,
  faceFocus,
  type Luminance,
  laplacianVariance,
  measureNoise,
  type Region,
  wholeFrame,
} from "./image-measures.js";

export const measuredSide = 1024;
const focusWindow = 0.2;
const largestAnisotropy = 100;

export interface DecodedPhoto {
  rgb: Buffer;
  luminance: Luminance;
  width: number;
  height: number;
}

export async function decodeForMeasuring(path: string): Promise<DecodedPhoto> {
  const metadata = await sharp(path).metadata();
  const turned = (metadata.orientation ?? 1) >= 5;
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
    width: (turned ? metadata.height : metadata.width) ?? info.width,
    height: (turned ? metadata.width : metadata.height) ?? info.height,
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

export function faceRegion(
  image: Luminance,
  face: Omit<Face, "sharpness" | "focus">,
): Region {
  return {
    left: face.left * image.width,
    top: face.top * image.height,
    width: face.width * image.width,
    height: face.height * image.height,
  };
}

function largest(faces: Face[]): Face | undefined {
  return [...faces].sort((a, b) => b.width * b.height - a.width * a.height)[0];
}

export function createMeasurer(
  libraryRoot: string,
  faceDetector: Promise<FaceDetector>,
): Measurer {
  return {
    async measure(jpegPath): Promise<Measurement> {
      const path = join(libraryRoot, jpegPath);
      const [{ rgb, luminance, width, height }, focus, detector] =
        await Promise.all([
          decodeForMeasuring(path),
          exiftoolFocusPoint(path).catch(() => null),
          faceDetector,
        ]);
      const detected = await detector.detect(
        rgb,
        luminance.width,
        luminance.height,
      );
      const faces = detected.map((face) => ({
        ...face,
        sharpness: laplacianVariance(luminance, faceRegion(luminance, face)),
        focus: faceFocus(luminance, faceRegion(luminance, face)),
      }));
      const subject = largest(faces);
      const region = subject
        ? faceRegion(luminance, subject)
        : focus
          ? focusRegion(luminance, focus)
          : wholeFrame(luminance);
      const { anisotropy, weakestAngle } = directionalEnergy(luminance, region);
      const { highlights, shadows } = clippedShares(rgb, 3);
      const noise = measureNoise(luminance);
      return {
        width,
        height,
        sharpness: subject?.sharpness ?? laplacianVariance(luminance, region),
        region: subject ? "faces" : focus ? "focus" : "frame",
        anisotropy: Math.min(largestAnisotropy, anisotropy),
        blurAngle: weakestAngle,
        noise: noise.sigma,
        noiseFloor: noise.floor,
        highlights,
        shadows,
        faces,
        dhash: differenceHash(luminance),
      };
    },
  };
}
