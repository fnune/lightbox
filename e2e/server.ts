import { mkdir, mkdtemp } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeCard } from "./card.js";
import {
  fakeEdit,
  fakeEditReply,
  fakeModel,
  fakeReason,
} from "./fake-model.js";

const workspace = await mkdtemp(join(tmpdir(), "lightbox-e2e-"));
process.env.XDG_CONFIG_HOME = join(workspace, "config");
process.env.XDG_STATE_HOME = join(workspace, "state");

const [
  { exiftoolCaptureTimes },
  { localFiles },
  { writeSystemSettings, systemSettingsPath },
  { SqliteLibrary },
  { importCard },
  { startLightbox },
] = await Promise.all([
  import("../src/server/data/exiftool.js"),
  import("../src/server/data/local-files.js"),
  import("../src/server/data/library-settings.js"),
  import("../src/server/data/sqlite-library.js"),
  import("../src/server/domain/importer.js"),
  import("../src/server/server.js"),
]);

const card = join(workspace, "card");
const library = join(workspace, "Japan");
await writeCard(card);
await mkdir(join(workspace, "exports"));
await mkdir(join(library, ".lightbox"), { recursive: true });
const catalog = new SqliteLibrary(join(library, ".lightbox", "library.sqlite"));
await importCard(
  card,
  {
    files: localFiles,
    captureTimes: exiftoolCaptureTimes,
    catalog,
    now: () => new Date(),
    libraryRoot: library,
  },
  () => {},
);
catalog.close();

const requests: { authorization: string | null }[] = [];

async function body(request: IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of request) text += chunk;
  return text;
}

const model = createServer(async (request, response) => {
  if (request.url === "/requests") {
    response.end(JSON.stringify(requests));
    return;
  }
  const asked = await body(request);
  requests.push({ authorization: request.headers.authorization ?? null });
  const answer = asked.includes("help a photographer edit")
    ? { reply: fakeEditReply, ...fakeEdit }
    : { frame: 2, reason: fakeReason };
  response.setHeader("content-type", "application/json");
  response.end(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(answer) } }],
    }),
  );
});
await new Promise<void>((resolve) => model.listen(0, "127.0.0.2", resolve));
const modelAddress = `http://127.0.0.2:${(model.address() as AddressInfo).port}`;

await writeSystemSettings(systemSettingsPath(), {
  copies: {
    exports: [
      {
        name: "Web",
        folder: join(workspace, "exports"),
        longestSide: 1600,
        quality: 85,
      },
    ],
  },
  model: {
    type: "openai-compatible",
    baseUrl: `${modelAddress}/v1`,
    model: fakeModel,
  },
  keys: {},
  presets: [],
});

let storedKey: string | null = null;

const root = (path: string) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

const lightbox = await startLightbox({
  port: 0,
  secrets: {
    read: async () => storedKey,
    has: async () => storedKey !== null,
    save: async (secret) => {
      storedKey = secret;
    },
    remove: async () => {
      storedKey = null;
    },
  },
  webRoot: root("dist/web"),
  faceModel: root("models/yunet/face_detection_yunet_2023mar.onnx"),
  openFolder: () => {},
});
await lightbox.libraries.open({
  folder: library,
  makesCopies: true,
});

console.log(
  JSON.stringify({ address: lightbox.address, model: modelAddress, workspace }),
);
