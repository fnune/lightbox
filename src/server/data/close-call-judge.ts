import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod/v4";
import type { Measurement } from "../../shared/measurements.js";
import type { Judge } from "../domain/close-calls.js";
import type { VisionModel } from "./vision-model.js";

const frameSide = 512;
const gap = 8;

const answerSchema = z.object({
  frame: z.number().int().min(1),
  reason: z.string().min(1).max(120),
});

const instructions = `You help a photographer choose the best frame among a few nearly identical photos of the same moment. Measurements already say which frames are sharp and well exposed, and here they are too close to decide. Judge what they cannot: eyes open or closed, expressions, gestures, the moment, composition.

The frames are numbered from left to right in one picture. Return the number of the best frame and a reason of a few words that a photographer would understand, such as "Eyes open" or "Both people smiling".`;

export function describeFrame(index: number, measurement: Measurement): string {
  const faces = measurement.faces.length;
  return `Frame ${index + 1}: sharpness ${Math.round(measurement.sharpness)} on ${measurement.region}, noise ${measurement.noise.toFixed(1)}, ${Math.round(measurement.highlights * 100)}% blown highlights, ${faces} ${faces === 1 ? "face" : "faces"}${measurement.anisotropy > 3 ? ", shaken" : ""}.`;
}

export async function contactSheet(paths: string[]): Promise<Buffer> {
  const frames = await Promise.all(
    paths.map((path, index) =>
      sharp(path)
        .rotate()
        .resize(frameSide, frameSide, { fit: "contain", background: "#000" })
        .composite([
          {
            input: Buffer.from(
              `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72"><rect width="72" height="72" fill="#000"/><text x="36" y="54" font-size="52" font-family="sans-serif" fill="#fff" text-anchor="middle">${index + 1}</text></svg>`,
            ),
            top: 0,
            left: 0,
          },
        ])
        .png()
        .toBuffer(),
    ),
  );
  return sharp({
    create: {
      width: frames.length * frameSide + (frames.length - 1) * gap,
      height: frameSide,
      channels: 3,
      background: "#000",
    },
  })
    .composite(
      frames.map((input, index) => ({
        input,
        top: 0,
        left: index * (frameSide + gap),
      })),
    )
    .jpeg({ quality: 82 })
    .toBuffer();
}

export function modelJudge(
  model: VisionModel,
  libraryRoot: string,
  jpegPath: (photoId: number) => string | null,
): Judge {
  return {
    model: model.name,
    isLocal: model.isLocal,
    async choose(frames) {
      const paths = frames.map(({ photoId }) => {
        const path = jpegPath(photoId);
        if (path === null) throw new Error(`Photo ${photoId} has no JPEG.`);
        return join(libraryRoot, path);
      });
      return model.ask({
        system: instructions,
        images: [await contactSheet(paths)],
        text: frames
          .map(({ measurement }, index) => describeFrame(index, measurement))
          .join("\n"),
        answer: answerSchema,
      });
    },
  };
}
