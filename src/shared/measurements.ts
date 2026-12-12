import { z } from "zod";

export const measurementVersion = 1;

export const measurementSchema = z.object({
  sharpness: z.number(),
  region: z.enum(["faces", "focus", "frame"]),
  anisotropy: z.number(),
  blurAngle: z.number(),
  noise: z.number(),
  highlights: z.number(),
  shadows: z.number(),
});
export type Measurement = z.infer<typeof measurementSchema>;
