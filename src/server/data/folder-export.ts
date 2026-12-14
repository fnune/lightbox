import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { isUntouched } from "../../shared/edit.js";
import type { ExportFiles, ExportWrite, Written } from "../domain/exporter.js";
import { copyMetadata, renderEdit } from "./images.js";
import { exists } from "./local-files.js";

const run = promisify(execFile);

const partialSuffix = ".lightbox-partial";

function partialOf(path: string): string {
  return join(dirname(path), `.${basename(path)}${partialSuffix}`);
}

async function clearPartials(folder: string): Promise<void> {
  const names = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const name of names) {
    if (name.startsWith(".") && name.endsWith(partialSuffix)) {
      await rm(join(folder, name), { force: true });
    }
  }
}

async function sha256(path: string): Promise<string | null> {
  try {
    return createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
  } catch {
    return null;
  }
}

export function folderExport(libraryRoot: string): ExportFiles {
  return {
    exists,
    sha256,
    remove: (path) => rm(path, { force: true }),
    clearPartials,
    async write(request: ExportWrite): Promise<Written> {
      const current = await sha256(request.path);
      if (current !== null && current !== request.expected) {
        return { conflict: true };
      }
      await mkdir(dirname(request.path), { recursive: true });
      const partial = partialOf(request.path);
      try {
        await render(join(libraryRoot, request.jpegPath), request, partial);
        const written = await sha256(partial);
        if (written === null)
          throw new Error("Could not write the exported photo.");
        if (written !== current) await rename(partial, request.path);
        return { sha256: written };
      } finally {
        await rm(partial, { force: true });
      }
    },
  };
}

function locationTags(location: ExportWrite["location"]): string[] {
  if (location === null) return [];
  const { latitude, longitude } = location;
  return [
    `-GPSLatitude=${Math.abs(latitude)}`,
    `-GPSLatitudeRef=${latitude < 0 ? "S" : "N"}`,
    `-GPSLongitude=${Math.abs(longitude)}`,
    `-GPSLongitudeRef=${longitude < 0 ? "W" : "E"}`,
  ];
}

async function render(
  source: string,
  request: ExportWrite,
  partial: string,
): Promise<void> {
  const { edit } = request;
  if (isUntouched(edit) && request.longestSide === null) {
    await copyFile(source, partial);
  } else {
    await writeFile(
      partial,
      await renderEdit(source, edit, request.quality, request.longestSide),
    );
    await copyMetadata(source, partial);
  }
  await run("exiftool", [
    "-quiet",
    "-overwrite_original",
    `-XMP:Rating=${request.isGreat ? 5 : 0}`,
    ...locationTags(request.location),
    partial,
  ]);
}
