import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { loadFaceDetector } from "./data/face-detector.js";
import { pickFolder } from "./data/folder-picker.js";
import {
  isWritable,
  knownLibrariesPath,
  readKnownLibraries,
  readLibrarySettings,
  readSystemSettings,
  systemSettingsPath,
  writeKnownLibraries,
  writeLibrarySettings,
  writeSystemSettings,
} from "./data/library-settings.js";
import { readLogEnd } from "./data/log-file.js";
import { Libraries, type SecretStore } from "./domain/libraries.js";
import { createApp } from "./http/app.js";
import { type LibrarySession, openLibrary } from "./open-library.js";

const logShown = 256 * 1024;

export interface LightboxOptions {
  port: number;
  secrets: SecretStore;
  webRoot: string;
  faceModel: string;
  openFolder(path: string): void;
  log?: string | null;
}

export interface RunningLightbox {
  address: string;
  libraries: Libraries<LibrarySession>;
  close(): Promise<void>;
}

export async function startLightbox({
  port,
  secrets,
  webRoot,
  faceModel,
  openFolder,
  log = null,
}: LightboxOptions): Promise<RunningLightbox> {
  const settingsPath = systemSettingsPath();
  const knownPath = knownLibrariesPath();
  const faceDetector = loadFaceDetector(faceModel);
  faceDetector.catch((error: unknown) => {
    console.error("Photos cannot be measured", error);
  });

  const libraries = new Libraries(
    {
      systemPath: settingsPath,
      readSystem: () => readSystemSettings(settingsPath),
      writeSystem: (settings) => writeSystemSettings(settingsPath, settings),
      isSystemWritable: () => isWritable(settingsPath),
      readKnown: () => readKnownLibraries(knownPath),
      writeKnown: (known) => writeKnownLibraries(knownPath, known),
      readLibrary: readLibrarySettings,
      writeLibrary: writeLibrarySettings,
    },
    (folder, settings) =>
      openLibrary(folder, settings, openFolder, faceDetector, () =>
        secrets.read(),
      ),
    secrets,
  );

  const app = createApp({
    libraries: {
      view: async () => ({ ...(await libraries.view()), home: homedir() }),
      isBusy: () => libraries.isBusy(),
      open: (request) => libraries.open(request),
      pickFolder,
      saveLibrarySettings: (request) => libraries.saveLibrarySettings(request),
      saveCopies: (copies) => libraries.saveCopies(copies),
      saveModel: (model) => libraries.saveModel(model),
      deleteModel: () => libraries.deleteModel(),
      savePreset: (preset) => libraries.savePreset(preset),
      deletePreset: (name) => libraries.deletePreset(name),
      saveModelKey: (secret) => libraries.saveModelKey(secret),
      saveKeys: (keys) => libraries.saveKeys(keys),
    },
    library: () => libraries.current()?.routes ?? null,
    log:
      log === null
        ? null
        : {
            path: log,
            read: () => readLogEnd(log, logShown),
            open: () => openFolder(log),
          },
  });
  app.use("*", serveStatic({ root: webRoot }));

  await libraries.openLast().catch((error: unknown) => {
    console.error("Could not reopen the last library", error);
  });

  const server = await new Promise<ReturnType<typeof serve>>(
    (resolve, reject) => {
      const listening = serve(
        { fetch: app.fetch, hostname: "127.0.0.1", port },
        () => resolve(listening),
      );
      listening.once("error", reject);
    },
  );
  const { port: bound } = server.address() as AddressInfo;
  return {
    address: `http://localhost:${bound}`,
    libraries,
    close: () =>
      new Promise((resolve) => {
        libraries.current()?.stop();
        server.close(() => resolve());
      }),
  };
}
