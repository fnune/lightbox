import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { isUntouched } from "../../shared/edit.js";
import type { ExportFiles, ExportWrite, Written } from "../domain/exporter.js";
import { copyMetadata, renderEdit, visibleDust } from "./images.js";
import { exists } from "./local-files.js";

const run = promisify(execFile);

export const partialFolder = ".lightbox-partial";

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
    async write(request: ExportWrite): Promise<Written> {
      const current = await sha256(request.path);
      if (current !== null && current !== request.expected) {
        return { conflict: true };
      }
      const partials = join(dirname(request.path), partialFolder);
      await mkdir(partials, { recursive: true });
      const partial = join(partials, basename(request.path));
      try {
        await render(join(libraryRoot, request.jpegPath), request, partial);
        const written = await sha256(partial);
        if (written === null) throw new Error("The render was not written.");
        if (written !== current) await rename(partial, request.path);
        return { sha256: written };
      } finally {
        await rm(partial, { force: true });
        await rm(partials, { recursive: true, force: true }).catch(() => {});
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
  const edit = {
    ...request.edit,
    spots: [
      ...request.edit.spots,
      ...(await visibleDust(source, request.dust)),
    ],
  };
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
