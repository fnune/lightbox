import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  copiesSchema,
  type LibrarySettings,
  librarySettingsSchema,
  presetSchema,
  providerSchema,
} from "../../shared/api.js";
import { keyBindingsSchema } from "../../shared/keys.js";
import { exists } from "./local-files.js";

const systemSettingsSchema = z
  .object({
    copies: copiesSchema.default({}),
    model: providerSchema.optional(),
    presets: z.array(presetSchema).default([]),
    libraries: z.array(z.string().startsWith("/")).default([]),
    lastLibrary: z.string().nullable().default(null),
    keys: keyBindingsSchema,
  })
  .strict();
export type SystemSettings = z.infer<typeof systemSettingsSchema>;

export function systemSettingsPath(): string {
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(config, "lightbox", "settings.json");
}

export async function readSystemSettings(
  path: string,
): Promise<SystemSettings> {
  return readJson(path, systemSettingsSchema, {});
}

export async function writeSystemSettings(
  path: string,
  settings: SystemSettings,
): Promise<void> {
  await writeJson(path, settings);
}

function librarySettingsPath(folder: string): string {
  return join(folder, "lightbox.json");
}

export async function readLibrarySettings(
  folder: string,
): Promise<LibrarySettings> {
  return readJson(librarySettingsPath(folder), librarySettingsSchema, {});
}

export async function writeLibrarySettings(
  folder: string,
  settings: LibrarySettings,
): Promise<void> {
  await writeJson(librarySettingsPath(folder), settings);
}

async function readJson<T>(
  path: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  empty: unknown,
): Promise<T> {
  try {
    const contents = (await exists(path))
      ? JSON.parse(await readFile(path, "utf8"))
      : empty;
    return schema.parse(contents);
  } catch (error) {
    throw new Error(
      `Could not read the settings in ${path}. Check the file or delete it to start over.`,
      { cause: error },
    );
  }
}

async function writeJson(path: string, contents: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const partial = `${path}.partial`;
  await writeFile(partial, `${JSON.stringify(contents, null, 2)}\n`);
  await rename(partial, path);
}
