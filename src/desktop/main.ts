import { type ChildProcess, spawn } from "node:child_process";
import {
  createWriteStream,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  type WriteStream,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  type MenuItemConstructorOptions,
  shell,
} from "electron";
import { addressIn, isOwnPage } from "./server-address.js";
import {
  howItStopped,
  logLimit,
  nodeOf,
  stateFolder,
  type WindowState,
  windowStateOf,
} from "./state.js";
import { isResetZoom } from "./zoom-keys.js";

const serverMain = fileURLToPath(new URL("../server/main.js", import.meta.url));
const icon = fileURLToPath(new URL("../../web/lightbox.png", import.meta.url));
const second = 1000;
const stopWait = 5 * second;
const busyWait = 2 * second;
const anyPort = 0;

const folder = stateFolder(process.env, homedir());
const logPath = join(folder, "lightbox.log");
const windowPath = join(folder, "window.json");

interface Server {
  process: ChildProcess;
  address: string;
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function openLog(): WriteStream {
  mkdirSync(folder, { recursive: true });
  if ((statSync(logPath, { throwIfNoEntry: false })?.size ?? 0) > logLimit)
    renameSync(logPath, `${logPath}.1`);
  const log = createWriteStream(logPath, { flags: "a" });
  log.write(`\nLightbox started at ${new Date().toISOString()}\n`);
  return log;
}

function startServer(log: WriteStream, port: number): Promise<Server> {
  const server = spawn(
    nodeOf(process.env),
    [
      "--disable-warning=ExperimentalWarning",
      serverMain,
      "--port",
      String(port),
      "--log",
      logPath,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  server.stderr?.on("data", (chunk: Buffer) => {
    process.stderr.write(chunk);
    log.write(chunk);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("exit", (code, signal) =>
      reject(
        new Error(
          `It stopped while starting, ${howItStopped(code, signal)}. The log at ${logPath} says why.`,
        ),
      ),
    );
    if (server.stdout === null) return;
    createInterface({ input: server.stdout }).on("line", (line) => {
      console.log(line);
      log.write(`${line}\n`);
      const address = addressIn(line);
      if (address !== null) resolve({ process: server, address });
    });
  });
}

function hasStopped(server: Server): boolean {
  return server.process.exitCode !== null || server.process.signalCode !== null;
}

function stopServer(server: Server): Promise<void> {
  if (hasStopped(server)) return Promise.resolve();
  return new Promise((resolve) => {
    const kill = setTimeout(() => server.process.kill("SIGKILL"), stopWait);
    server.process.once("exit", () => {
      clearTimeout(kill);
      resolve();
    });
    server.process.kill("SIGTERM");
  });
}

async function isBusy(address: string): Promise<boolean | null> {
  try {
    const response = await fetch(`${address}/api/busy`, {
      signal: AbortSignal.timeout(busyWait),
    });
    const { busy } = (await response.json()) as { busy: boolean };
    return busy;
  } catch {
    return null;
  }
}

async function confirmQuit(
  window: BrowserWindow,
  busy: boolean | null,
): Promise<boolean> {
  const { response } = await dialog.showMessageBox(window, {
    type: "question",
    buttons: ["Keep working", "Quit"],
    defaultId: 0,
    cancelId: 0,
    message:
      busy === null ? "Lightbox is not answering" : "Lightbox is still working",
    detail:
      busy === null
        ? "It may be in the middle of an import or export. If you quit, it carries on the next time you open it."
        : "Something is still running. If you quit, it carries on the next time you open it.",
  });
  return response === 1;
}

function readWindowState(): WindowState {
  return windowStateOf(readText(windowPath));
}

function saveWindowState(state: WindowState): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(windowPath, JSON.stringify(state));
}

function stateOf(window: BrowserWindow, address: string): WindowState {
  const bounds = window.getNormalBounds();
  const page = new URL(window.webContents.getURL());
  return {
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    maximized: window.isMaximized(),
    showsMenuBar: window.isMenuBarVisible(),
    port: Number(new URL(address).port),
    page: isOwnPage(page.href, address)
      ? `${page.pathname}${page.search}`
      : undefined,
  };
}

function setMenu(window: BrowserWindow): void {
  const view: MenuItemConstructorOptions[] = [
    { role: "reload" },
    { role: "toggleDevTools" },
    { type: "separator" },
    {
      role: "resetZoom",
      accelerator: "CommandOrControl+Shift+0",
      registerAccelerator: false,
    },
    { role: "zoomIn" },
    { role: "zoomIn", accelerator: "CommandOrControl+=", visible: false },
    { role: "zoomOut" },
    { type: "separator" },
    { role: "togglefullscreen" },
    {
      label: "Menu bar",
      type: "checkbox",
      checked: window.isMenuBarVisible(),
      accelerator: "CommandOrControl+Shift+M",
      click: (item) => window.setMenuBarVisibility(item.checked),
    },
  ];
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: "Lightbox", submenu: [{ role: "quit" }] },
      { label: "View", submenu: view },
    ]),
  );
}

function openWindow(server: Server, state: WindowState): BrowserWindow {
  const { address } = server;
  const window = new BrowserWindow({
    title: "Lightbox",
    icon,
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    show: false,
    autoHideMenuBar: false,
    backgroundColor: "#161616",
  });
  window.setMenuBarVisibility(state.showsMenuBar);
  setMenu(window);
  window.once("ready-to-show", () => {
    if (state.maximized) window.maximize();
    window.show();
  });

  window.webContents.on("before-input-event", (event, input) => {
    if (!isResetZoom(input)) return;
    event.preventDefault();
    window.webContents.setZoomLevel(0);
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
      if (!hasStopped(server)) {
        const busy = await isBusy(address);
        if (busy !== false && !(await confirmQuit(window, busy))) return;
      }
      saveWindowState(stateOf(window, address));
      quitting = true;
      window.close();
    })();
  });

  void window.loadURL(new URL(state.page ?? "/", address).href);
  return window;
}

async function start(): Promise<void> {
  await app.whenReady();
  const log = openLog();
  const state = readWindowState();
  const server = await startServer(log, state.port ?? anyPort).catch(
    (error: unknown) => {
      if (state.port === undefined) throw error;
      return startServer(log, anyPort);
    },
  );
  const window = openWindow(server, state);
  window.webContents.once("did-finish-load", () => {
    const { gpu_compositing, webgl } = app.getGPUFeatureStatus();
    log.write(`Graphics: compositing ${gpu_compositing}, WebGL ${webgl}\n`);
  });
  app.on("second-instance", () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("window-all-closed", () => {
    void stopServer(server).finally(() => {
      log.end();
      app.quit();
    });
  });
  server.process.once("exit", (code, signal) => {
    log.write(`Lightbox stopped ${howItStopped(code, signal)}\n`);
    if (window.isDestroyed()) return;
    dialog.showErrorBox(
      "Lightbox stopped",
      `It stopped unexpectedly, ${howItStopped(code, signal)}. The log at ${logPath} says why. Open it again, then restart any import or export that was running.`,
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
