import { describe, expect, it } from "vitest";
import type { LibrarySettings } from "../../shared/api.js";
import {
  type KnownLibraries,
  Libraries,
  LibraryBusy,
  type SecretStore,
  type Session,
  type SettingsStore,
  type SystemSettings,
} from "./libraries.js";
import type { ResolvedSettings } from "./settings.js";

class FakeStore implements SettingsStore {
  systemPath = "/home/someone/.config/lightbox/settings.json";
  writable = true;
  system: SystemSettings = { copies: { exports: [] }, presets: [], keys: {} };
  known: KnownLibraries = { libraries: [], lastLibrary: null };
  readonly libraries = new Map<string, LibrarySettings>();

  async readSystem() {
    return this.system;
  }

  async writeSystem(settings: SystemSettings) {
    this.system = settings;
  }

  async isSystemWritable() {
    return this.writable;
  }

  async readKnown() {
    return this.known;
  }

  async writeKnown(known: KnownLibraries) {
    this.known = known;
  }

  async readLibrary(folder: string) {
    return this.libraries.get(folder) ?? { makesCopies: true };
  }

  async writeLibrary(folder: string, settings: LibrarySettings) {
    this.libraries.set(folder, settings);
  }
}

class FakeSecrets implements SecretStore {
  stored: string | null = null;
  async read() {
    return this.stored;
  }
  async has() {
    return this.stored !== null;
  }
  async save(secret: string) {
    this.stored = secret;
  }
  async remove() {
    this.stored = null;
  }
}

class FakeSession implements Session {
  busy = false;
  stopped = false;

  constructor(
    readonly folder: string,
    readonly settings: ResolvedSettings,
  ) {}

  isBusy() {
    return this.busy;
  }

  stop() {
    this.stopped = true;
  }
}

function setup() {
  const store = new FakeStore();
  const secrets = new FakeSecrets();
  const opened: FakeSession[] = [];
  const libraries = new Libraries(
    store,
    async (folder, settings) => {
      const session = new FakeSession(folder, settings);
      opened.push(session);
      return session;
    },
    secrets,
  );
  return { store, secrets, opened, libraries };
}

const japan = { folder: "/photos/Japan", makesCopies: false };

describe("Libraries", () => {
  it("keeps one model and one key for every library, and forgets the key with the model", async () => {
    const { secrets, libraries } = setup();
    const model = { type: "anthropic" as const, model: "claude-haiku-5-5" };
    await libraries.saveModel(model);
    await libraries.saveModelKey("sk-test");
    expect(await libraries.view()).toMatchObject({
      model,
      modelKeyStored: true,
    });
    await libraries.deleteModel();
    expect(secrets.stored).toBeNull();
    expect(await libraries.view()).toMatchObject({
      model: null,
      modelKeyStored: false,
    });
  });

  it("refuses to change a settings file it cannot write, and still opens libraries", async () => {
    const { store, secrets, libraries } = setup();
    store.writable = false;
    secrets.stored = "sk-test";
    await expect(libraries.saveKeys({ pick: ["p"] })).rejects.toThrow(
      store.systemPath,
    );
    await expect(libraries.deleteModel()).rejects.toThrow(store.systemPath);
    expect(secrets.stored).toBe("sk-test");
    await libraries.open(japan);
    expect(store.known.lastLibrary).toBe("/photos/Japan");
    expect(await libraries.view()).toMatchObject({
      managedSettings: store.systemPath,
    });
  });

  it("remembers opened libraries and reopens the last one", async () => {
    const { store, libraries } = setup();
    await libraries.open(japan);
    await libraries.open({ ...japan, folder: "/photos/India" });
    expect(store.known.libraries).toEqual(["/photos/Japan", "/photos/India"]);

    const restarted = new Libraries(
      store,
      async (folder, settings) => new FakeSession(folder, settings),
      new FakeSecrets(),
    );
    await restarted.openLast();
    expect(restarted.current()?.folder).toBe("/photos/India");
  });

  it("keeps a library running in the background when another is opened", async () => {
    const { opened, libraries } = setup();
    await libraries.open(japan);
    await libraries.open({ ...japan, folder: "/photos/India" });
    await libraries.open(japan);
    expect(opened.map((session) => session.folder)).toEqual([
      "/photos/Japan",
      "/photos/India",
    ]);
    expect(opened.some((session) => session.stopped)).toBe(false);
  });

  it("is busy while a library in the background is busy", async () => {
    const { opened, libraries } = setup();
    await libraries.open(japan);
    await libraries.open({ ...japan, folder: "/photos/India" });
    expect(libraries.isBusy()).toBe(false);
    if (opened[0]) opened[0].busy = true;
    expect(libraries.isBusy()).toBe(true);
  });

  it("restarts a library whose settings changed", async () => {
    const { store, opened, libraries } = setup();
    store.system.copies = { mirror: "/media/T7", exports: [] };
    await libraries.open(japan);
    await libraries.saveLibrarySettings({ ...japan, makesCopies: true });
    expect(opened[0]?.stopped).toBe(true);
    expect(libraries.current()?.settings.mirror).toBe("/media/T7/Japan");
  });

  it("restarts the open library when the copies or the model change", async () => {
    const { opened, libraries } = setup();
    await libraries.open({ ...japan, makesCopies: true });
    await libraries.saveCopies({ mirror: "/media/T7", exports: [] });
    expect(libraries.current()?.settings.mirror).toBe("/media/T7/Japan");
    const model = { type: "anthropic" as const, model: "claude-haiku-5-5" };
    await libraries.saveModel(model);
    expect(libraries.current()?.settings.provider).toEqual(model);
    expect(opened).toHaveLength(3);
  });

  it("lists whether each library makes copies", async () => {
    const { libraries } = setup();
    await libraries.open(japan);
    await libraries.open({ folder: "/photos/India", makesCopies: true });
    expect((await libraries.view()).libraries).toMatchObject([
      { name: "Japan", makesCopies: false },
      { name: "India", makesCopies: true },
    ]);
  });

  it("refuses to change the settings of a library that is copying", async () => {
    const { store, opened, libraries } = setup();
    store.system.copies = { mirror: "/media/T7", exports: [] };
    await libraries.open(japan);
    if (opened[0]) opened[0].busy = true;
    await expect(
      libraries.saveLibrarySettings({ ...japan, makesCopies: true }),
    ).rejects.toBeInstanceOf(LibraryBusy);
  });
});
