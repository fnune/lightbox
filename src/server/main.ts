import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { loadFaceDetector } from "./data/face-detector.js";
import { pickFolder } from "./data/folder-picker.js";
import { desktopKeyring } from "./data/keyring.js";
import {
  readLibrarySettings,
  readSystemSettings,
  systemSettingsPath,
  writeLibrarySettings,
  writeSystemSettings,
} from "./data/library-settings.js";
import { Libraries } from "./domain/libraries.js";
import { createApp } from "./http/app.js";
import { openLibrary } from "./open-library.js";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "4747" },
    open: { type: "boolean", default: false },
  },
});

const port = Number(values.port);
const address = `http://localhost:${port}`;
const settingsPath = systemSettingsPath();

function launch(target: string, fallback: string): void {
  spawn("xdg-open", [target], { detached: true, stdio: "ignore" })
    .on("error", () => console.log(fallback))
    .unref();
}

const libraries = new Libraries(
  {
    readSystem: () => readSystemSettings(settingsPath),
    writeSystem: (settings) => writeSystemSettings(settingsPath, settings),
    readLibrary: readLibrarySettings,
    writeLibrary: writeLibrarySettings,
  },
  (folder, settings) =>
    openLibrary(
      folder,
      settings,
      (path) => launch(path, `Open ${path} in a file manager`),
      faceDetector,
      (service) =>
        settings.preset === null
          ? Promise.resolve(null)
          : desktopKeyring.read(settings.preset, service),
    ),
  desktopKeyring,
);

const faceModel = fileURLToPath(
  new URL(
    "../../models/yunet/face_detection_yunet_2023mar.onnx",
    import.meta.url,
  ),
);
const faceDetector = loadFaceDetector(faceModel).catch((error: unknown) => {
  console.error("Photos are measured without faces", error);
  return null;
});

const app = createApp({
  libraries: {
    view: () => libraries.view(),
    open: (request) => libraries.open(request),
    pickFolder,
    savePreset: (preset) => libraries.savePreset(preset),
    deletePreset: (name) => libraries.deletePreset(name),
    saveSecret: (preset, service, secret) =>
      libraries.saveSecret(preset, service, secret),
    saveKeys: (keys) => libraries.saveKeys(keys),
  },
  library: () => libraries.current()?.routes ?? null,
});

const webRoot = fileURLToPath(new URL("../../web", import.meta.url));
app.use("*", serveStatic({ root: webRoot }));

function openBrowser(): void {
  if (values.open) launch(address, `Open ${address} in a browser`);
}

await libraries.openLast().catch((error: unknown) => {
  console.error("Could not reopen the last library", error);
});

const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, () => {
  console.log(`Lightbox is open at ${address}`);
  openBrowser();
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.log(`Port ${port} is in use. Lightbox may be running already`);
  openBrowser();
  process.exitCode = values.open ? 0 : 1;
});
