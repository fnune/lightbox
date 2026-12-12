import sharp from "sharp";
import { z } from "zod/v4";
import { type Edit, maxStraighten } from "../../shared/edit.js";
import type { Retoucher } from "../domain/refiner.js";
import type { VisionModel } from "./vision-model.js";

const suggestionSchema = z.object({
  exposure: z.number(),
  warmth: z.number(),
  tint: z.number(),
  highlights: z.number(),
  shadows: z.number(),
  straighten: z.number(),
});

const strongest = 0.5;

const instructions = `You make slight corrections to travel photos so that a whole album looks consistent. The photos are JPEGs from a Fujifilm X-T4 and already have the look of a film simulation: keep that look.

Return these numbers. Zero changes nothing, and most photos need little.
- exposure: stops, from -0.5 to 0.5
- warmth: from -0.5 (cooler) to 0.5 (warmer)
- tint: from -0.5 (greener) to 0.5 (more magenta)
- highlights: from -0.5 (recover) to 0.5 (brighter)
- shadows: from -0.5 (deeper) to 0.5 (open up)
- straighten: degrees clockwise to turn the photo so that it is level, from -5 to 5. Use 0 unless a horizon or building is clearly tilted by accident.

Keep the mood of the light: sunsets stay warm, night stays dark, silhouettes stay dark. Skin should look natural.`;

export function modelRetoucher(
  model: VisionModel,
  previewPath: (photoId: number) => Promise<string>,
): Retoucher {
  return {
    async refine(photoId, current) {
      const image = await sharp(await previewPath(photoId))
        .resize(1024, 1024, { fit: "inside" })
        .jpeg({ quality: 85 })
        .toBuffer();
      const { crop, ...numbers } = current;
      const suggestion = await model.ask({
        system: instructions,
        images: [image],
        text: `This is the unedited photo. An automatic correction suggests ${JSON.stringify(numbers)}. Return the numbers you would use.`,
        answer: suggestionSchema,
      });
      return withinLimits(suggestion, current);
    },
  };
}

export function withinLimits(
  suggestion: z.infer<typeof suggestionSchema>,
  current: Edit,
): Edit {
  const limit = (value: number, most: number) =>
    Math.round(Math.min(most, Math.max(-most, value)) * 100) / 100 || 0;
  return {
    exposure: limit(suggestion.exposure, strongest),
    warmth: limit(suggestion.warmth, strongest),
    tint: limit(suggestion.tint, strongest),
    highlights: limit(suggestion.highlights, strongest),
    shadows: limit(suggestion.shadows, strongest),
    straighten: limit(suggestion.straighten, maxStraighten / 2),
    contrast: current.contrast,
    saturation: current.saturation,
    crop: current.crop,
  };
}
