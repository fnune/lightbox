import { basename, join } from "node:path";
import type { LibrarySettings, Profile, Provider } from "../../shared/api.js";

export const legacyClaudeModel = "claude-opus-5-5";

type Command = [string, ...string[]];

export interface ResolvedSettings {
  name: string;
  profile: string | null;
  mirror: string | null;
  exports: {
    name: string;
    root: string;
    folder: string;
    longestSide: number | null;
    quality: number;
  }[];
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
  profiles: Profile[],
): ResolvedSettings {
  const name = libraryName(folder);
  const profile = profiles.find(({ name }) => name === library.profile) ?? null;
  const backup = profile?.backup;
  const immich = profile?.immich;
  return {
    name,
    profile: profile?.name ?? null,
    mirror: profile?.mirror ? join(profile.mirror, name) : null,
    exports: (profile?.exports ?? []).map((target) => ({
      name: target.name,
      root: target.folder,
      folder: join(target.folder, name),
      longestSide: target.longestSide,
      quality: target.quality,
    })),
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
    provider: providerOf(profile),
  };
}

function providerOf(profile: Profile | null): Provider | null {
  if (profile?.provider) return profile.provider;
  if (profile?.claude) {
    return {
      type: "anthropic",
      model: legacyClaudeModel,
      keyCommand: profile.claude.keyCommand,
    };
  }
  return null;
}
