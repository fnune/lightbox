import { z } from "zod";
import type { Coordinates } from "./coordinates.js";
import type { DustCorrection } from "./dust.js";
import {
  type Edit,
  type EditSource,
  editSchema,
  maxSpots,
  type Rotation,
  type Spot,
  spotSchema,
  toneSchema,
} from "./edit.js";
import type { KeyBindings } from "./keys.js";
import type { Measurement } from "./measurements.js";
import type { ModelAnswer, Suggestion } from "./suggestions.js";
import { turnSchema } from "./turning.js";

export const ratingSchema = z.enum(["yes", "no", "great"]);
export type Rating = z.infer<typeof ratingSchema>;

export const ratingRequestSchema = z.object({
  rating: ratingSchema.nullable(),
});

export const ratingsRequestSchema = z.object({
  label: z.string().min(1).max(80),
  ratings: z
    .array(
      z.object({ photoId: z.number().int(), rating: ratingSchema.nullable() }),
    )
    .min(1)
    .max(500),
});
export type RatingsRequest = z.infer<typeof ratingsRequestSchema>;

export const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const locationsRequestSchema = z.object({
  photoIds: z.array(z.number().int()).min(1).max(5000),
  location: locationSchema.nullable(),
});
export type LocationsRequest = z.infer<typeof locationsRequestSchema>;

export const cardRequestSchema = z.object({ card: z.string() });

export const askRequestSchema = z.object({
  confirmed: z.number().int().min(0).nullable(),
});

const command = z.array(z.string().min(1)).nonempty();

export const secretRequestSchema = z.object({
  secret: z.string().trim().min(1),
});
export const providerSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("anthropic"),
      model: z.string().trim().min(1),
      keyCommand: command.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("openai-compatible"),
      baseUrl: z.string().url(),
      model: z.string().trim().min(1),
      keyCommand: command.optional(),
    })
    .strict(),
]);
export type Provider = z.infer<typeof providerSchema>;

export const exportTargetSchema = z
  .object({
    name: z.string().trim().min(1),
    folder: z.string().startsWith("/"),
    longestSide: z.number().int().min(256).max(20000).nullable(),
    quality: z.number().int().min(50).max(100),
  })
  .strict();
export type ExportTarget = z.infer<typeof exportTargetSchema>;

export const oneOffExportSchema = z
  .object({
    photoIds: z.array(z.number().int().positive()).min(1),
    folder: z.string().startsWith("/"),
    longestSide: exportTargetSchema.shape.longestSide,
    quality: exportTargetSchema.shape.quality,
  })
  .strict();
export type OneOffExportRequest = z.infer<typeof oneOffExportSchema>;

export const copiesSchema = z
  .object({
    mirror: z.string().startsWith("/").optional(),
    exports: z
      .array(exportTargetSchema)
      .refine(
        (targets) =>
          new Set(targets.map(({ name }) => name)).size === targets.length,
        "Give each export its own name",
      )
      .refine(
        (targets) =>
          new Set(targets.map(({ folder }) => folder)).size === targets.length,
        "Give each export its own folder",
      )
      .default([]),
  })
  .strict();
export type Copies = z.infer<typeof copiesSchema>;

export const presetSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    values: toneSchema.partial(),
  })
  .strict();
export type Preset = z.infer<typeof presetSchema>;

export const librarySettingsSchema = z
  .object({
    makesCopies: z.boolean().default(true),
  })
  .strict();
export type LibrarySettings = z.infer<typeof librarySettingsSchema>;

export const librarySettingsRequestSchema = z.object({
  folder: z.string().startsWith("/"),
  makesCopies: z.boolean(),
});
export type LibrarySettingsRequest = z.infer<
  typeof librarySettingsRequestSchema
>;

export const openLibraryRequestSchema = z.object({
  folder: z.string().startsWith("/"),
  makesCopies: z.boolean(),
});
export type OpenLibraryRequest = z.infer<typeof openLibraryRequestSchema>;

export interface LibrarySummary {
  folder: string;
  name: string;
  makesCopies: boolean;
}

export interface LibrariesView {
  current: string | null;
  libraries: LibrarySummary[];
  copies: Copies;
  model: Provider | null;
  modelKeyStored: boolean;
  presets: Preset[];
  keys: KeyBindings;
}

export interface PhotoDetails {
  camera: string | null;
  lens: string | null;
  aperture: number | null;
  exposureTime: number | null;
  iso: number | null;
  focalLength: number | null;
  latitude: number | null;
  longitude: number | null;
}

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const dustRequestSchema = z
  .object({
    spots: z.array(spotSchema).max(maxSpots),
    from: daySchema,
    to: daySchema,
  })
  .refine(({ from, to }) => from <= to, "The span ends before it starts");
export type DustRequest = z.infer<typeof dustRequestSchema>;

export const leaveDustRequestSchema = z.object({ leave: z.boolean() });

export interface PhotoDust {
  camera: string | null;
  spots: Spot[];
  applied: DustCorrection[];
  leaves: boolean;
  from: string | null;
  to: string | null;
  photos: number;
  measured: number | null;
}

export const editChatSchema = z
  .object({
    edit: editSchema,
    messages: z
      .array(
        z.object({
          from: z.enum(["person", "model"]),
          text: z.string().trim().min(1).max(2000),
        }),
      )
      .min(1)
      .max(40),
  })
  .strict();
export type EditChat = z.infer<typeof editChatSchema>;

export interface EditChatAnswer {
  reply: string;
  edit: Edit;
}

export const editRequestSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("manual"), edit: editSchema }),
  z.object({ source: z.literal("automatic") }),
  z.object({ source: z.literal("original") }),
  z.object({ source: z.literal("restored") }),
]);
export type EditRequest = z.infer<typeof editRequestSchema>;

export const editsRequestSchema = z.object({
  photoIds: z.array(z.number().int()).min(1).max(5000),
  automatic: z.boolean().default(false),
  changes: editSchema.partial(),
  turn: turnSchema.optional(),
});
export type EditsRequest = z.infer<typeof editsRequestSchema>;
export type EditChanges = z.infer<typeof editsRequestSchema>["changes"];

export interface PhotoPlace extends Coordinates {
  isSet: boolean;
}

export type PhotoKind = "jpeg" | "raw" | "video";

export interface PhotoView {
  id: number;
  name: string;
  folder: string;
  takenAt: string | null;
  rating: Rating | null;
  editSource: EditSource;
  editVersion: number;
  rotation: Rotation;
  flipped: boolean;
  hasRaw: boolean;
  kind: PhotoKind;
  details: PhotoDetails | null;
  place: PhotoPlace | null;
  group: number;
  measurement: Measurement | null;
  suggested: Omit<Suggestion, "photoId"> | null;
  modelSuggested: Omit<ModelAnswer, "photoId"> | null;
}

export type CatalogPhoto = Omit<
  PhotoView,
  "group" | "measurement" | "suggested" | "modelSuggested"
>;

export interface PhotoEdit {
  source: EditSource;
  edit: Edit;
}

export type ImportPhase = "checking" | "copying" | "done" | "failed";

export interface ImportProgress {
  card: string;
  phase: ImportPhase;
  filesDone: number;
  filesTotal: number;
  bytesDone: number;
  bytesTotal: number;
  imported: number;
  alreadyImported: number;
  error: string | null;
}

export interface TaskProgress {
  isRunning: boolean;
  done: number;
  total: number;
  problem: string | null;
}

export interface Card {
  path: string;
  usedBytes: number;
  totalBytes: number;
}

export interface LibraryStatus {
  name: string;
  folder: string;
  cards: Card[];
  files: number;
  filesInOnePlace: number;
  mirror: "not configured" | "disconnected" | "connected";
  mirrorProblem: string | null;
  mirrorWaiting: number;
  activeImport: ImportProgress | null;
  exporting:
    | (TaskProgress & {
        writes: number;
        removals: number;
        targets: {
          name: string;
          folder: string;
          isConnected: boolean;
          writes: number;
          removals: number;
        }[];
      })
    | null;
  exportingOnce: (TaskProgress & { folder: string | null }) | null;
  refining:
    | (TaskProgress & { waiting: number; model: string; isLocal: boolean })
    | null;
  measuring: TaskProgress & { waiting: number };
  reading: TaskProgress & { waiting: number };
  asking:
    | (TaskProgress & { waiting: number; model: string; isLocal: boolean })
    | null;
}
