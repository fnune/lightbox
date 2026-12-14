import { type ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, Menu, shell } from "electron";
import { addressIn, isOwnPage } from "./server-address.js";

const serverMain = fileURLToPath(new URL("../server/main.js", import.meta.url));

interface Server {
  process: ChildProcess;
  address: string;
}

function startServer(): Promise<Server> {
  const server = spawn(
    "node",
    ["--disable-warning=ExperimentalWarning", serverMain, "--port", "0"],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("exit", (code) =>
      reject(new Error(`The server stopped with code ${code} as it started.`)),
    );
    if (server.stdout === null) return;
    createInterface({ input: server.stdout }).on("line", (line) => {
      console.log(line);
      const address = addressIn(line);
      if (address !== null) resolve({ process: server, address });
    });
  });
}

function stopServer(server: Server): Promise<void> {
  if (server.process.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    server.process.once("exit", () => resolve());
    server.process.kill("SIGTERM");
  });
}

async function isBusy(address: string): Promise<boolean> {
  try {
    const response = await fetch(`${address}/api/busy`);
    const { busy } = (await response.json()) as { busy: boolean };
    return busy;
  } catch {
    return false;
  }
}

async function confirmQuit(window: BrowserWindow): Promise<boolean> {
  const { response } = await dialog.showMessageBox(window, {
    type: "question",
    buttons: ["Keep working", "Quit"],
    defaultId: 0,
    cancelId: 0,
    message: "Lightbox is still working",
    detail:
      "It is importing, copying, exporting or asking a model. Quitting stops it, and starting it again later carries on where it stopped.",
  });
  return response === 1;
}

function openWindow(address: string): BrowserWindow {
  const window = new BrowserWindow({
    title: "Lightbox",
    width: 1600,
    height: 1000,
    show: false,
    backgroundColor: "#161616",
  });
  window.once("ready-to-show", () => {
    window.maximize();
    window.show();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (isOwnPage(url, address)) return;
    event.preventDefault();
    void shell.openExternal(url);
  });

  let quitting = false;
  window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    void (async () => {
      if ((await isBusy(address)) && !(await confirmQuit(window))) return;
      quitting = true;
      window.close();
    })();
  });

  void window.loadURL(address);
  return window;
}

async function start(): Promise<void> {
  await app.whenReady();
  Menu.setApplicationMenu(null);
  const server = await startServer();
  const window = openWindow(server.address);
  app.on("second-instance", () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("window-all-closed", () => {
    void stopServer(server).finally(() => app.quit());
  });
  server.process.once("exit", (code) => {
    if (window.isDestroyed()) return;
    dialog.showErrorBox(
      "Lightbox stopped",
      `Its server stopped with code ${code}. Open Lightbox again, and start again any import or export that was running.`,
    );
    app.exit(1);
  });
}

if (app.requestSingleInstanceLock()) {
  start().catch((error: unknown) => {
    dialog.showErrorBox(
      "Lightbox could not start",
      error instanceof Error ? error.message : String(error),
    );
    app.exit(1);
  });
} else {
  app.quit();
}
