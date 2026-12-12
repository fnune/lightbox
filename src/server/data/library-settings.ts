import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  type LibrarySettings,
  librarySettingsSchema,
  presetSchema,
  profileSchema,
} from "../../shared/api.js";
import { keyBindingsSchema } from "../../shared/keys.js";
import { exists } from "./local-files.js";

const systemSettingsSchema = z
  .object({
    profiles: z.array(profileSchema).default([]),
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
  return readJson(
    path,
    renamed(withoutImmich(systemSettingsSchema), "presets", "profiles"),
    {},
  );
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
  return readJson(
    librarySettingsPath(folder),
    renamed(without(librarySettingsSchema, "album"), "preset", "profile"),
    {},
  );
}

export async function writeLibrarySettings(
  folder: string,
  settings: LibrarySettings,
): Promise<void> {
  await writeJson(librarySettingsPath(folder), settings);
}

function withoutKey(contents: unknown, key: string): unknown {
  if (typeof contents !== "object" || contents === null) return contents;
  const { [key]: _, ...rest } = contents as Record<string, unknown>;
  return rest;
}

export function without<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  key: string,
): z.ZodType<T, z.ZodTypeDef, unknown> {
  return z.preprocess((contents) => withoutKey(contents, key), schema);
}

function withoutImmich<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): z.ZodType<T, z.ZodTypeDef, unknown> {
  return z.preprocess((contents) => {
    if (typeof contents !== "object" || contents === null) return contents;
    const { profiles } = contents as { profiles?: unknown };
    if (!Array.isArray(profiles)) return contents;
    return {
      ...contents,
      profiles: profiles.map((profile) => withoutKey(profile, "immich")),
    };
  }, schema);
}

export function renamed<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  before: string,
  after: string,
): z.ZodType<T, z.ZodTypeDef, unknown> {
  return z.preprocess((contents) => {
    if (typeof contents !== "object" || contents === null) return contents;
    if (!(before in contents) || after in contents) return contents;
    const { [before]: value, ...rest } = contents as Record<string, unknown>;
    return { ...rest, [after]: value };
  }, schema);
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
    throw new Error(`Cannot read the settings in ${path}`, { cause: error });
  }
}

async function writeJson(path: string, contents: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const partial = `${path}.partial`;
  await writeFile(partial, `${JSON.stringify(contents, null, 2)}\n`);
  await rename(partial, path);
}
