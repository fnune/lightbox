import { describe, expect, it } from "vitest";
import type {
  LibrarySettings,
  Profile,
  SecretService,
} from "../../shared/api.js";
import {
  Libraries,
  LibraryBusy,
  type SecretStore,
  type Session,
  type SettingsStore,
  type SystemSettings,
} from "./libraries.js";
import type { ResolvedSettings } from "./settings.js";

class FakeStore implements SettingsStore {
  system: SystemSettings = {
    profiles: [],
    presets: [],
    libraries: [],
    lastLibrary: null,
    keys: {},
  };
  readonly libraries = new Map<string, LibrarySettings>();

  async readSystem() {
    return this.system;
  }

  async writeSystem(settings: SystemSettings) {
    this.system = settings;
  }

  async readLibrary(folder: string) {
    return this.libraries.get(folder) ?? {};
  }

  async writeLibrary(folder: string, settings: LibrarySettings) {
    this.libraries.set(folder, settings);
  }
}

class FakeSecrets implements SecretStore {
  readonly stored = new Map<string, string>();
  async read(profile: string, service: SecretService) {
    return this.stored.get(`${profile}/${service}`) ?? null;
  }
  async has(profile: string, service: SecretService) {
    return this.stored.has(`${profile}/${service}`);
  }
  async save(profile: string, service: SecretService, secret: string) {
    this.stored.set(`${profile}/${service}`, secret);
  }
  async remove(profile: string, service: SecretService) {
    this.stored.delete(`${profile}/${service}`);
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

const travel: Profile = { name: "Travel", mirror: "/media/T7" };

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

const japan = { folder: "/photos/Japan", profile: null, album: null };

describe("Libraries", () => {
  it("lists which keys of a profile are in the keyring and forgets them with it", async () => {
    const { secrets, libraries } = setup();
    await libraries.saveProfile(travel);
    await libraries.saveSecret("Travel", "model", "sk-test");
    expect((await libraries.view()).storedSecrets).toEqual({
      Travel: ["model"],
    });
    await libraries.deleteProfile("Travel");
    expect(secrets.stored.size).toBe(0);
  });

  it("remembers opened libraries and reopens the last one", async () => {
    const { store, libraries } = setup();
    await libraries.open(japan);
    await libraries.open({ ...japan, folder: "/photos/India" });
    expect(store.system.libraries).toEqual(["/photos/Japan", "/photos/India"]);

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

  it("restarts a library whose settings changed", async () => {
    const { store, opened, libraries } = setup();
    store.system.profiles = [travel];
    await libraries.open(japan);
    await libraries.open({ ...japan, profile: "Travel" });
    expect(opened[0]?.stopped).toBe(true);
    expect(libraries.current()?.settings.mirror).toBe("/media/T7/Japan");
  });

  it("refuses to change the settings of a library that is copying", async () => {
    const { store, opened, libraries } = setup();
    store.system.profiles = [travel];
    await libraries.open(japan);
    if (opened[0]) opened[0].busy = true;
    await expect(
      libraries.open({ ...japan, profile: "Travel" }),
    ).rejects.toBeInstanceOf(LibraryBusy);
  });

  it("refuses a profile that does not exist", async () => {
    const { libraries } = setup();
    await expect(
      libraries.open({ ...japan, profile: "Travel" }),
    ).rejects.toThrow("no profile named Travel");
  });
});
