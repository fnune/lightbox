import { basename, join } from "node:path";
import type { LibrarySettings, Preset, Provider } from "../../shared/api.js";

export const legacyClaudeModel = "claude-opus-5-5";

type Command = [string, ...string[]];

export interface ResolvedSettings {
  name: string;
  preset: string | null;
  mirror: string | null;
  backup: { remote: string; bandwidth: string | undefined } | null;
  immich: {
    url: string;
    album: string;
    keyCommand: Command | undefined;
  } | null;
  provider: Provider | null;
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
    preset: preset?.name ?? null,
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
    provider: providerOf(preset),
  };
}

function providerOf(preset: Preset | null): Provider | null {
  if (preset?.provider) return preset.provider;
  if (preset?.claude) {
    return {
      type: "anthropic",
      model: legacyClaudeModel,
      keyCommand: preset.claude.keyCommand,
    };
  }
  return null;
}
