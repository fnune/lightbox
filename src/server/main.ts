import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { desktopKeyring } from "./data/keyring.js";
import { startLightbox } from "./server.js";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "4747" },
    open: { type: "boolean", default: false },
    log: { type: "string" },
  },
});

const port = Number(values.port);
const address = `http://localhost:${port}`;

function launch(target: string, fallback: string): void {
  spawn("xdg-open", [target], { detached: true, stdio: "ignore" })
    .on("error", () => console.log(fallback))
    .unref();
}

function openBrowser(): void {
  if (values.open) launch(address, `Open ${address} in a browser`);
}

try {
  const running = await startLightbox({
    port,
    secrets: desktopKeyring,
    webRoot: fileURLToPath(new URL("../../web", import.meta.url)),
    faceModel: fileURLToPath(
      new URL(
        "../../models/yunet/face_detection_yunet_2023mar.onnx",
        import.meta.url,
      ),
    ),
    openFolder: (path) => launch(path, `Open ${path} in a file manager`),
    log: values.log ?? null,
  });
  console.log(`Lightbox is open at ${running.address}`);
  openBrowser();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  console.log(`Port ${port} is in use. Lightbox may be running already`);
  openBrowser();
  process.exitCode = values.open ? 0 : 1;
}
