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
    const { lastLibrary } = await this.store.readSystem();
    if (lastLibrary !== null) await this.activate(lastLibrary);
  }

  async view(): Promise<Omit<LibrariesView, "home">> {
    const system = await this.store.readSystem();
    const libraries = await Promise.all(
      system.libraries.map(async (folder) => {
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
    await this.store.writeSystem({ ...system, copies });
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  async saveModel(model: Provider): Promise<void> {
    const system = await this.store.readSystem();
    await this.store.writeSystem({ ...system, model });
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  async deleteModel(): Promise<void> {
    await this.secrets.remove().catch(() => {});
    const { model: _, ...system } = await this.store.readSystem();
    await this.store.writeSystem(system);
    if (this.currentFolder !== null) await this.activate(this.currentFolder);
  }

  async saveKeys(keys: KeyBindings): Promise<void> {
    const system = await this.store.readSystem();
    await this.store.writeSystem({ ...system, keys });
  }

  async saveModelKey(secret: string | null): Promise<void> {
    if (secret === null) await this.secrets.remove();
    else await this.secrets.save(secret);
  }

  async savePreset(preset: Preset): Promise<void> {
    const system = await this.store.readSystem();
    const others = system.presets.filter(({ name }) => name !== preset.name);
    await this.store.writeSystem({
      ...system,
      presets: [...others, preset].sort((a, b) => a.name.localeCompare(b.name)),
    });
  }

  async deletePreset(name: string): Promise<void> {
    const system = await this.store.readSystem();
    await this.store.writeSystem({
      ...system,
      presets: system.presets.filter((preset) => preset.name !== name),
    });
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
    await this.store.writeSystem({
      ...system,
      libraries: system.libraries.includes(folder)
        ? system.libraries
        : [...system.libraries, folder],
      lastLibrary: folder,
    });
  }
}
