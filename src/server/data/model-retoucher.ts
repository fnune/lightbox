import sharp from "sharp";
import { z } from "zod/v4";
import {
  type Edit,
  maxExposure,
  maxStraighten,
  whiteBalanceRange,
} from "../../shared/edit.js";
import type { EditMessage, Retoucher } from "../domain/refiner.js";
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

const replySchema = z.object({
  reply: z.string(),
  exposure: z.number(),
  contrast: z.number(),
  highlights: z.number(),
  shadows: z.number(),
  warmth: z.number(),
  tint: z.number(),
  saturation: z.number(),
  straighten: z.number(),
});

const discussion = `You help a photographer edit one photo. The image is the photo before any edit. They tell you what they want, and you answer with one or two plain sentences saying what you changed, and the full set of values for the edit.

The values, where zero changes nothing:
- exposure: stops, from -2 to 2
- contrast, highlights, shadows, saturation: from -1 to 1
- warmth: from -2 (cooler) to 2 (warmer)
- tint: from -2 (greener) to 2 (more magenta)
- straighten: degrees clockwise, from -10 to 10

Change only what they ask for, and keep the rest of the current values. Small steps are usually enough: 0.1 is visible.`;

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
      const { crop, spots, ...numbers } = current;
      const suggestion = await model.ask({
        system: instructions,
        images: [image],
        text: `This is the unedited photo. An automatic correction suggests ${JSON.stringify(numbers)}. Return the numbers you would use.`,
        answer: suggestionSchema,
      });
      return withinLimits(suggestion, current);
    },

    async discuss(photoId, current, messages) {
      const image = await sharp(await previewPath(photoId))
        .resize(1024, 1024, { fit: "inside" })
        .jpeg({ quality: 85 })
        .toBuffer();
      const { crop, spots, ...numbers } = current;
      const answer = await model.ask({
        system: discussion,
        images: [image],
        text: discussionText(numbers, messages),
        answer: replySchema,
      });
      return { reply: answer.reply.trim(), edit: inRange(answer, current) };
    },
  };
}

export function discussionText(
  numbers: Omit<Edit, "crop" | "spots">,
  messages: EditMessage[],
): string {
  const conversation = messages
    .map(
      ({ from, text }) =>
        `${from === "person" ? "Photographer" : "You"}: ${text}`,
    )
    .join("\n");
  return `The current values are ${JSON.stringify(numbers)}.\n\n${conversation}`;
}

export function inRange(
  answer: Omit<z.infer<typeof replySchema>, "reply">,
  current: Edit,
): Edit {
  const limit = (value: number, most: number) =>
    Math.round(Math.min(most, Math.max(-most, value)) * 100) / 100 || 0;
  return {
    exposure: limit(answer.exposure, maxExposure),
    contrast: limit(answer.contrast, 1),
    highlights: limit(answer.highlights, 1),
    shadows: limit(answer.shadows, 1),
    warmth: limit(answer.warmth, whiteBalanceRange),
    tint: limit(answer.tint, whiteBalanceRange),
    saturation: limit(answer.saturation, 1),
    straighten: limit(answer.straighten, maxStraighten),
    crop: current.crop,
    spots: current.spots,
    rotation: current.rotation,
    flipped: current.flipped,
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
    spots: current.spots,
    rotation: current.rotation,
    flipped: current.flipped,
  };
}
