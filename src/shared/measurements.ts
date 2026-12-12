import { z } from "zod";

export const measurementVersion = 8;

const point = z.tuple([z.number(), z.number()]);

export const faceSchema = z.object({
  left: z.number(),
  top: z.number(),
  width: z.number(),
  height: z.number(),
  score: z.number(),
  landmarks: z.array(point),
  sharpness: z.number(),
  focus: z.number().nullable(),
});
export type Face = z.infer<typeof faceSchema>;

export const measurementSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sharpness: z.number(),
  region: z.enum(["faces", "focus", "frame"]),
  anisotropy: z.number(),
  blurAngle: z.number(),
  noise: z.number(),
  noiseFloor: z.number(),
  highlights: z.number(),
  shadows: z.number(),
  faces: z.array(faceSchema),
  dhash: z.string().regex(/^[0-9a-f]{16}$/),
});
export type Measurement = z.infer<typeof measurementSchema>;
