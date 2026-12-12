import { z } from "zod";

const slight = z.number().min(-1).max(1);
const fraction = z.number().min(0).max(1);

export const cropSchema = z
  .object({
    x: fraction,
    y: fraction,
    width: z.number().min(0.05).max(1),
    height: z.number().min(0.05).max(1),
  })
  .refine(
    ({ x, y, width, height }) => x + width <= 1.0001 && y + height <= 1.0001,
    "The crop reaches outside the photo",
  );
export type Crop = z.infer<typeof cropSchema>;

export const maxExposure = 2;

export const toneSchema = z.object({
  exposure: z.number().min(-maxExposure).max(maxExposure),
  contrast: slight.default(0),
  highlights: slight,
  shadows: slight,
  warmth: slight,
  tint: slight,
  saturation: slight.default(0),
});
export type Tone = z.infer<typeof toneSchema>;

export const maxStraighten = 10;

export const editSchema = toneSchema.extend({
  straighten: z.number().min(-maxStraighten).max(maxStraighten),
  crop: cropSchema.nullable(),
});
export type Edit = z.infer<typeof editSchema>;

export const editSourceSchema = z.enum([
  "automatic",
  "manual",
  "claude",
  "original",
]);
export type EditSource = z.infer<typeof editSourceSchema>;

export const untouched: Edit = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  warmth: 0,
  tint: 0,
  saturation: 0,
  straighten: 0,
  crop: null,
};

export function isUntouched(edit: Edit): boolean {
  const { crop, ...numbers } = edit;
  return crop === null && Object.values(numbers).every((value) => value === 0);
}

export interface ToneTables {
  red: number[];
  green: number[];
  blue: number[];
}

export function toneTables(tone: Tone, steps = 256): ToneTables {
  const table = (balance: number) =>
    Array.from({ length: steps }, (_, step) =>
      adjust(step / (steps - 1), tone, 2 ** (tone.exposure + balance)),
    );
  return {
    red: table(0.3 * tone.warmth),
    green: table(-0.2 * tone.tint),
    blue: table(-0.3 * tone.warmth),
  };
}

function adjust(value: number, tone: Tone, gain: number): number {
  const exposed = fromLinear(1 - (1 - toLinear(value)) ** gain);
  const shadows = 0.9 * tone.shadows * exposed * (1 - exposed) ** 3;
  const highlights = 0.9 * tone.highlights * (1 - exposed) * exposed ** 3;
  const toned = clamp(exposed + shadows + highlights);
  const curved = toned * toned * (3 - 2 * toned);
  return clamp(toned + tone.contrast * (curved - toned));
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export const luma = { red: 0.2126, green: 0.7152, blue: 0.0722 };

export function saturate(
  red: number,
  green: number,
  blue: number,
  saturation: number,
): [number, number, number] {
  const level = luma.red * red + luma.green * green + luma.blue * blue;
  const scale = 1 + saturation;
  return [
    clamp(level + (red - level) * scale),
    clamp(level + (green - level) * scale),
    clamp(level + (blue - level) * scale),
  ];
}

export function toLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function fromLinear(value: number): number {
  return value <= 0.0031308
    ? value * 12.92
    : 1.055 * value ** (1 / 2.4) - 0.055;
}

export function straightenedScale(
  width: number,
  height: number,
  degrees: number,
): number {
  const angle = (Math.abs(degrees) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return Math.min(
    width / (width * cos + height * sin),
    height / (width * sin + height * cos),
  );
}
