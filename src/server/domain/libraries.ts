import type {
  Copies,
  LibrariesView,
  LibrarySettings,
  LibrarySettingsRequest,
  OpenLibraryRequest,
  Preset,
  Provider,
} from "../../shared/api.js";
import type { KeyBindings } from "../../shared/keys.js";
import {
  libraryName,
  type ResolvedSettings,
  resolveSettings,
} from "./settings.js";

export interface SystemSettings {
  copies: Copies;
  model?: Provider | undefined;
  presets: Preset[];
  keys: KeyBindings;
}

export interface KnownLibraries {
  libraries: string[];
  lastLibrary: string | null;
}

export interface SettingsStore {
  systemPath: string;
  readSystem(): Promise<SystemSettings>;
  writeSystem(settings: SystemSettings): Promise<void>;
  isSystemWritable(): Promise<boolean>;
  readKnown(): Promise<KnownLibraries>;
  writeKnown(known: KnownLibraries): Promise<void>;
  readLibrary(folder: string): Promise<LibrarySettings>;
  writeLibrary(folder: string, settings: LibrarySettings): Promise<void>;
}

export interface SecretStore {
  read(): Promise<string | null>;
  has(): Promise<boolean>;
  save(secret: string): Promise<void>;
  remove(): Promise<void>;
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

export class SettingsManaged extends Error {}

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

  isBusy(): boolean {
    return [...this.sessions.values()].some(({ session }) => session.isBusy());
  }

  async openLast(): Promise<void> {
    const { lastLibrary } = await this.store.readKnown();
    if (lastLibrary !== null) await this.activate(lastLibrary);
  }

  async view(): Promise<Omit<LibrariesView, "home">> {
    const system = await this.store.readSystem();
    const known = await this.store.readKnown();
    const libraries = await Promise.all(
      known.libraries.map(async (folder) => {
        const settings = await this.store
          .readLibrary(folder)
          .catch((): LibrarySettings => ({ makesCopies: true }));
        return {
          folder,
          name: libraryName(folder),
          makesCopies: settings.makesCopies,
        };
      }),
    );
    return {
      current: this.currentFolder,
      libraries,
      copies: system.copies,
      model: system.model ?? null,
      modelKeyStored: await this.secrets.has().catch(() => false),
      presets: system.presets,
      keys: system.keys,
      managedSettings: (await this.store.isSystemWritable())
        ? null
        : this.store.systemPath,
    };
  }

  async open({ folder, makesCopies }: OpenLibraryRequest): Promise<void> {
    await this.store.writeLibrary(folder, { makesCopies });
    await this.activate(folder);
  }

  async saveLibrarySettings({
    folder,
    makesCopies,
  }: LibrarySettingsRequest): Promise<void> {
    await this.store.writeLibrary(folder, { makesCopies });
    if (folder === this.currentFolder) await this.activate(folder);
  }

  async saveCopies(copies: Copies): Promise<void> {
    const system = await this.store.readSystem();
    await this.writeSystem({ ...system, copies });
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  async saveModel(model: Provider): Promise<void> {
    const system = await this.store.readSystem();
    await this.writeSystem({ ...system, model });
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  async deleteModel(): Promise<void> {
    const { model: _, ...system } = await this.store.readSystem();
    await this.writeSystem(system);
    await this.secrets.remove().catch(() => {});
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  async saveKeys(keys: KeyBindings): Promise<void> {
    const system = await this.store.readSystem();
    await this.writeSystem({ ...system, keys });
  }

  async saveModelKey(secret: string | null): Promise<void> {
    if (secret === null) await this.secrets.remove();
    else await this.secrets.save(secret);
  }

  async savePreset(preset: Preset): Promise<void> {
    const system = await this.store.readSystem();
    const others = system.presets.filter(({ name }) => name !== preset.name);
    await this.writeSystem({
      ...system,
      presets: [...others, preset].sort((a, b) => a.name.localeCompare(b.name)),
    });
  }

  async deletePreset(name: string): Promise<void> {
    const system = await this.store.readSystem();
    await this.writeSystem({
      ...system,
      presets: system.presets.filter((preset) => preset.name !== name),
    });
  }

  private async writeSystem(settings: SystemSettings): Promise<void> {
    if (!(await this.store.isSystemWritable())) {
      throw new SettingsManaged(
        `Lightbox cannot change ${this.store.systemPath}. Change it where that file is made, such as your Nix configuration.`,
      );
    }
    await this.store.writeSystem(settings);
  }

  private async activate(folder: string): Promise<void> {
    const system = await this.store.readSystem();
    const settings = resolveSettings(
      folder,
      await this.store.readLibrary(folder),
      system,
    );
    const fingerprint = JSON.stringify(settings);
    const open = this.sessions.get(folder);
    if (open?.settings !== fingerprint) {
      if (open?.session.isBusy()) {
        throw new LibraryBusy(
          `${settings.name} is still copying files. Change its settings when it finishes.`,
        );
      }
      open?.session.stop();
      this.sessions.set(folder, {
        session: await this.openSession(folder, settings),
        settings: fingerprint,
      });
    }
    this.currentFolder = folder;
    const known = await this.store.readKnown();
    await this.store.writeKnown({
      libraries: known.libraries.includes(folder)
        ? known.libraries
        : [...known.libraries, folder],
      lastLibrary: folder,
    });
  }
}
