import { basename, join } from "node:path";
import type { LibrarySettings, Preset } from "../../shared/api.js";

type Command = [string, ...string[]];

export interface ResolvedSettings {
  name: string;
  mirror: string | null;
  backup: { remote: string; bandwidth: string | undefined } | null;
  immich: { url: string; album: string; keyCommand: Command } | null;
  claude: { keyCommand: Command } | null;
}

export function libraryName(folder: string): string {
  return basename(folder);
}

export function resolveSettings(
  folder: string,
  library: LibrarySettings,
  presets: Preset[],
): ResolvedSettings {
  const name = libraryName(folder);
  const preset = presets.find(({ name }) => name === library.preset) ?? null;
  const backup = preset?.backup;
  const immich = preset?.immich;
  return {
    name,
    mirror: preset?.mirror ? join(preset.mirror, name) : null,
    backup: backup
      ? {
          remote: `${backup.remote.replace(/\/+$/, "")}/${name}`,
          bandwidth: backup.bandwidth,
        }
      : null,
    immich: immich
      ? {
          url: immich.url,
          album: library.album ?? name,
          keyCommand: immich.keyCommand,
        }
      : null,
    claude: preset?.claude ?? null,
  };
}
