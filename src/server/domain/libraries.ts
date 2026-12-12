import {
  type LibrariesView,
  type LibrarySettings,
  type OpenLibraryRequest,
  type Preset,
  type SecretService,
  secretServices,
} from "../../shared/api.js";
import type { KeyBindings } from "../../shared/keys.js";
import {
  libraryName,
  type ResolvedSettings,
  resolveSettings,
} from "./settings.js";

export interface SystemSettings {
  presets: Preset[];
  libraries: string[];
  lastLibrary: string | null;
  keys: KeyBindings;
}

export interface SettingsStore {
  readSystem(): Promise<SystemSettings>;
  writeSystem(settings: SystemSettings): Promise<void>;
  readLibrary(folder: string): Promise<LibrarySettings>;
  writeLibrary(folder: string, settings: LibrarySettings): Promise<void>;
}

export interface SecretStore {
  read(preset: string, service: SecretService): Promise<string | null>;
  has(preset: string, service: SecretService): Promise<boolean>;
  save(preset: string, service: SecretService, secret: string): Promise<void>;
  remove(preset: string, service: SecretService): Promise<void>;
}

export interface Session {
  isBusy(): boolean;
  stop(): void;
}

export type OpenSession<S extends Session> = (
  folder: string,
  settings: ResolvedSettings,
) => Promise<S>;

export class LibraryBusy extends Error {}

export class Libraries<S extends Session> {
  private readonly sessions = new Map<
    string,
    { session: S; settings: string }
  >();
  private currentFolder: string | null = null;

  constructor(
    private readonly store: SettingsStore,
    private readonly openSession: OpenSession<S>,
    private readonly secrets: SecretStore,
  ) {}

  current(): S | null {
    if (this.currentFolder === null) return null;
    return this.sessions.get(this.currentFolder)?.session ?? null;
  }

  async openLast(): Promise<void> {
    const { lastLibrary } = await this.store.readSystem();
    if (lastLibrary !== null) await this.activate(lastLibrary);
  }

  async view(): Promise<LibrariesView> {
    const system = await this.store.readSystem();
    const libraries = await Promise.all(
      system.libraries.map(async (folder) => {
        const settings = await this.store
          .readLibrary(folder)
          .catch((): LibrarySettings => ({}));
        return {
          folder,
          name: libraryName(folder),
          preset: settings.preset ?? null,
          album: settings.album ?? null,
        };
      }),
    );
    return {
      current: this.currentFolder,
      libraries,
      presets: system.presets,
      storedSecrets: await this.storedSecrets(system.presets),
      keys: system.keys,
    };
  }

  async open({ folder, preset, album }: OpenLibraryRequest): Promise<void> {
    const system = await this.store.readSystem();
    if (
      preset !== null &&
      !system.presets.some(({ name }) => name === preset)
    ) {
      throw new Error(`There is no preset named ${preset}`);
    }
    await this.store.writeLibrary(folder, {
      ...(preset === null ? {} : { preset }),
      ...(album === null ? {} : { album }),
    });
    await this.activate(folder);
  }

  async savePreset(preset: Preset): Promise<void> {
    const system = await this.store.readSystem();
    const others = system.presets.filter(({ name }) => name !== preset.name);
    await this.store.writeSystem({ ...system, presets: [...others, preset] });
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  async saveKeys(keys: KeyBindings): Promise<void> {
    const system = await this.store.readSystem();
    await this.store.writeSystem({ ...system, keys });
  }

  async saveSecret(
    preset: string,
    service: SecretService,
    secret: string | null,
  ): Promise<void> {
    if (secret === null) await this.secrets.remove(preset, service);
    else await this.secrets.save(preset, service, secret);
  }

  private async storedSecrets(
    presets: Preset[],
  ): Promise<Record<string, SecretService[]>> {
    const stored: Record<string, SecretService[]> = {};
    for (const { name } of presets) {
      stored[name] = [];
      for (const service of secretServices) {
        const has = await this.secrets.has(name, service).catch(() => false);
        if (has) stored[name].push(service);
      }
    }
    return stored;
  }

  async deletePreset(name: string): Promise<void> {
    for (const service of secretServices) {
      await this.secrets.remove(name, service).catch(() => {});
    }
    const system = await this.store.readSystem();
    await this.store.writeSystem({
      ...system,
      presets: system.presets.filter((preset) => preset.name !== name),
    });
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  private async activate(folder: string): Promise<void> {
    const system = await this.store.readSystem();
    const settings = resolveSettings(
      folder,
      await this.store.readLibrary(folder),
      system.presets,
    );
    const fingerprint = JSON.stringify(settings);
    const open = this.sessions.get(folder);
    if (open?.settings !== fingerprint) {
      if (open?.session.isBusy()) {
        throw new LibraryBusy(
          `${settings.name} is still copying files. Change its settings when it is done`,
        );
      }
      open?.session.stop();
      this.sessions.set(folder, {
        session: await this.openSession(folder, settings),
        settings: fingerprint,
      });
    }
    this.currentFolder = folder;
    await this.store.writeSystem({
      ...system,
      libraries: system.libraries.includes(folder)
        ? system.libraries
        : [...system.libraries, folder],
      lastLibrary: folder,
    });
  }
}
