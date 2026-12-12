import { basename, join } from "node:path";
import type { Copies, LibrarySettings, Provider } from "../../shared/api.js";

export interface ResolvedSettings {
  name: string;
  mirror: string | null;
  exports: {
    name: string;
    root: string;
    folder: string;
    longestSide: number | null;
    quality: number;
  }[];
  provider: Provider | null;
}

export interface GlobalSettings {
  copies: Copies;
  model?: Provider | undefined;
}

export function libraryName(folder: string): string {
  return basename(folder);
}

export function resolveSettings(
  folder: string,
  library: LibrarySettings,
  { copies, model }: GlobalSettings,
): ResolvedSettings {
  const name = libraryName(folder);
  const target = library.makesCopies ? copies : { exports: [] };
  const mirror = "mirror" in target ? target.mirror : undefined;
  return {
    name,
    mirror: mirror ? join(mirror, name) : null,
    exports: target.exports.map((exportTarget) => ({
      name: exportTarget.name,
      root: exportTarget.folder,
      folder: join(exportTarget.folder, name),
      longestSide: exportTarget.longestSide,
      quality: exportTarget.quality,
    })),
    provider: model ?? null,
  };
}
