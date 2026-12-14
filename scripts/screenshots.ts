import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium, type Page } from "@playwright/test";
import sharp from "sharp";
import type { PhotoView, Rating } from "../src/shared/api.js";

const run = promisify(execFile);
const root = (path: string) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

const sources = [
  "red-dress",
  "horseman",
  "green-radio",
  "poodles",
  "bicycle",
  "white-shirt",
  "plates",
  "headphones",
  "train",
  "sculpture",
  "black-dress",
  "tea-set",
  "calculator",
  "typewriter",
  "statue",
  "green-dish",
  "orange-vase",
  "tea-table",
  "horse-heads",
  "stained-glass",
  "winged-bronze",
  "green-jug",
] as const;

type Source = (typeof sources)[number];
type Look = "sharp" | "soft" | "shaken" | "dark";
type Settings = [aperture: string, shutter: string, iso: number];

interface Frame {
  source: Source;
  taken: string;
  look: Look;
  shift: [x: number, y: number];
  tilt: number;
  exposure: number;
  settings: Settings;
}

type Place = [latitude: number, longitude: number];
const museum: Place = [48.2077, 16.3816];
const places: Partial<Record<Source, Place>> = {
  horseman: [55.6782, 12.5793],
  statue: [55.6776, 12.5786],
  bicycle: [55.6834, 12.5878],
  train: [52.5219, 13.4132],
};
const focalLength = 56;
const lens = "XF56mmF1.2 R";

function single(source: Source, taken: string, settings: Settings): Frame {
  return {
    source,
    taken,
    look: "sharp",
    shift: [0, 0],
    tilt: 0,
    exposure: 1,
    settings,
  };
}

const burstMoves: Pick<Frame, "shift" | "tilt" | "exposure">[] = [
  { shift: [0, 0], tilt: 0, exposure: 1 },
  { shift: [2, -1], tilt: 0.4, exposure: 0.96 },
  { shift: [-1, 2], tilt: -0.3, exposure: 1.04 },
  { shift: [1, 1], tilt: 0.2, exposure: 0.92 },
];

function burst(
  source: Source,
  taken: string,
  settings: Settings,
  looks: Look[],
): Frame[] {
  const [hours, minutes, seconds] = taken.split(":").map(Number);
  return looks.map((look, index) => {
    const second = (seconds ?? 0) + Math.floor(index / 2);
    const move = burstMoves[index % burstMoves.length] ?? burstMoves[0];
    return {
      ...single(source, taken, settings),
      ...move,
      look,
      taken: [hours, minutes, second]
        .map((part) => String(part).padStart(2, "0"))
        .join(":"),
    };
  });
}

const threeFrames: Look[] = ["soft", "sharp", "shaken"];

const settings: Record<Source, Settings> = {
  "red-dress": ["2.2", "1/50", 1600],
  horseman: ["8", "1/1000", 160],
  "green-radio": ["2", "1/60", 800],
  poodles: ["2.8", "1/250", 400],
  bicycle: ["5.6", "1/500", 200],
  "white-shirt": ["2", "1/125", 1250],
  plates: ["4", "1/60", 1000],
  headphones: ["2.8", "1/100", 640],
  train: ["8", "1/15", 400],
  sculpture: ["2.8", "1/60", 250],
  "black-dress": ["2.8", "1/15", 1600],
  "tea-set": ["5.6", "1/25", 1600],
  calculator: ["2.8", "1/80", 800],
  typewriter: ["3.6", "1/100", 320],
  statue: ["8", "1/800", 160],
  "green-dish": ["2.2", "1/350", 320],
  "orange-vase": ["1.7", "1/240", 320],
  "tea-table": ["2.8", "1/30", 1600],
  "horse-heads": ["2.8", "1/40", 1600],
  "stained-glass": ["5.6", "1/10", 1600],
  "winged-bronze": ["5", "1/25", 1600],
  "green-jug": ["5", "1/60", 160],
};

const bursts: Partial<Record<Source, Look[]>> = {
  "red-dress": threeFrames,
  poodles: threeFrames,
  bicycle: ["dark", "sharp", "shaken"],
  "green-jug": threeFrames,
};

const order: Source[] = [
  "horseman",
  "poodles",
  "green-radio",
  "white-shirt",
  "bicycle",
  "plates",
  "train",
  "headphones",
  "sculpture",
  "statue",
  "black-dress",
  "tea-set",
  "calculator",
  "typewriter",
  "red-dress",
  "green-dish",
  "orange-vase",
  "tea-table",
  "horse-heads",
  "stained-glass",
  "winged-bronze",
  "green-jug",
];

function clock(index: number): string {
  const seconds = 11 * 3600 + 2 * 60 + 10 + index * 275;
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60]
    .map((part) => String(Math.floor(part)).padStart(2, "0"))
    .join(":");
}

const frames: Frame[] = order.flatMap((source, index) => {
  const looks = bursts[source];
  return looks
    ? burst(source, clock(index), settings[source], looks)
    : [single(source, clock(index), settings[source])];
});

const compared: Source = "bicycle";
const [opening, culledToo] = order.filter(
  (source) => bursts[source] && source !== compared,
);
if (!opening || !culledToo)
  throw new Error("Two bursts besides the compared one are needed.");

function original(source: Source): Promise<Buffer> {
  return readFile(root(`docs/screenshots/sources/${source}.jpg`));
}

function shake(length: number) {
  const zeros = Array.from({ length }, () => 0);
  const row = Array.from({ length }, () => 1 / length);
  return { width: length, height: 3, kernel: [...zeros, ...row, ...zeros] };
}

const margin = 0.04;
const shiftSteps = 2;
const longestSide = 2400;

async function develop(bytes: Buffer, frame: Frame): Promise<Buffer> {
  const { data, info } = await sharp(bytes)
    .rotate(frame.tilt)
    .toBuffer({ resolveWithObject: true });
  const width = Math.round(info.width * (1 - margin));
  const height = Math.round(info.height * (1 - margin));
  const step = (info.width - width) / 2 / (shiftSteps + 1);
  const [x, y] = frame.shift;
  const crop = {
    left: Math.round((info.width - width) / 2 + x * step),
    top: Math.round((info.height - height) / 2 + y * step),
    width,
    height,
  };
  let shot = sharp(await sharp(data).extract(crop).toBuffer())
    .resize({ width: longestSide, height: longestSide, fit: "inside" })
    .linear(frame.exposure, 0);
  if (frame.look === "soft") shot = shot.blur(3);
  if (frame.look === "shaken") shot = shot.convolve(shake(21));
  if (frame.look === "dark") shot = shot.linear(0.55, 0);
  return shot.jpeg({ quality: 90 }).toBuffer();
}

function tags(frame: Frame): string[] {
  const [aperture, shutter, iso] = frame.settings;
  const [latitude, longitude] = places[frame.source] ?? museum;
  return [
    `-DateTimeOriginal=2027:06:14 ${frame.taken}`,
    "-Make=FUJIFILM",
    "-Model=X-T4",
    `-FNumber=${aperture}`,
    `-ExposureTime=${shutter}`,
    `-ISO=${iso}`,
    `-FocalLength=${focalLength}`,
    `-LensModel=${lens}`,
    `-GPSLatitude=${latitude}`,
    "-GPSLatitudeRef=N",
    `-GPSLongitude=${longitude}`,
    "-GPSLongitudeRef=E",
  ];
}

async function writeCard(card: string): Promise<void> {
  const folder = join(card, "DCIM", "100_FUJI");
  await mkdir(folder, { recursive: true });
  const paths = frames.map((_, index) =>
    join(folder, `DSCF${String(index + 1).padStart(4, "0")}.JPG`),
  );
  await Promise.all(
    frames.map(async (frame, index) =>
      writeFile(
        paths[index] ?? "",
        await develop(await original(frame.source), frame),
      ),
    ),
  );
  const argfile = `${card}.args`;
  await writeFile(
    argfile,
    frames
      .flatMap((frame, index) => [...tags(frame), paths[index], "-execute"])
      .join("\n"),
  );
  await run("exiftool", [
    "-@",
    argfile,
    "-common_args",
    "-quiet",
    "-overwrite_original",
  ]);
}

async function startApp(workspace: string) {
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
  const library = join(workspace, "Summer trips");
  await writeCard(card);
  await mkdir(join(library, ".lightbox"), { recursive: true });
  const catalog = new SqliteLibrary(
    join(library, ".lightbox", "library.sqlite"),
  );
  await importCard(
    card,
    {
      files: localFiles,
      captureTimes: exiftoolCaptureTimes,
      catalog,
      now: () => new Date("2027-06-14T18:00:00"),
      libraryRoot: library,
    },
    () => {},
  );
  catalog.close();
  const exports = join(workspace, "Exports");
  await mkdir(join(exports, "Full"), { recursive: true });
  await mkdir(join(exports, "Web"), { recursive: true });
  await writeSystemSettings(systemSettingsPath(), {
    copies: {
      exports: [
        {
          name: "Full",
          folder: join(exports, "Full"),
          longestSide: null,
          quality: 95,
        },
        {
          name: "Web",
          folder: join(exports, "Web"),
          longestSide: 2048,
          quality: 85,
        },
      ],
    },
    keys: {},
    presets: [
      { name: "Golden hour", values: { warmth: 0.25, saturation: 0.15 } },
      { name: "Soft matte", values: { contrast: -0.2, shadows: 0.25 } },
    ],
  });
  const lightbox = await startLightbox({
    port: 0,
    secrets: {
      read: async () => null,
      has: async () => false,
      save: async () => {},
      remove: async () => {},
    },
    webRoot: root("dist/web"),
    faceModel: root("models/yunet/face_detection_yunet_2023mar.onnx"),
    openFolder: () => {},
  });
  await lightbox.libraries.open({
    folder: library,
    makesCopies: true,
  });
  return lightbox;
}

async function measured(address: string): Promise<PhotoView[]> {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    const status = await (await fetch(`${address}/api/status`)).json();
    if (
      status.measuring.done === frames.length &&
      !status.measuring.isRunning
    ) {
      return (await fetch(`${address}/api/photos`)).json();
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Measuring did not finish.");
}

async function rate(address: string, photo: PhotoView, rating: Rating) {
  await fetch(`${address}/api/photos/${photo.id}/rating`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rating }),
  });
}

const darkest = 30;

async function shoot(page: Page, name: string, shows: string) {
  await page.locator(shows).first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() =>
    [...document.images].every(
      (image) => image.complete && image.naturalWidth > 0 && !image.hidden,
    ),
  );
  await page.evaluate(() => document.fonts.ready);
  const path = root(`docs/screenshots/${name}.jpg`);
  await page.screenshot({ path, type: "jpeg", quality: 88 });
  const { channels } = await sharp(path).stats();
  const brightness =
    channels.slice(0, 3).reduce((sum, { mean }) => sum + mean, 0) / 3;
  if (brightness < darkest) {
    throw new Error(
      `${name}.jpg came out nearly black, so its photos had not loaded.`,
    );
  }
}

const workspace = await mkdtemp(join(tmpdir(), "lightbox-screenshots-"));
await mkdir(root("docs/screenshots"), { recursive: true });
const lightbox = await startApp(workspace);
const browser = await chromium.launch();
try {
  const photos = await measured(lightbox.address);
  const numbered = (index: number) => {
    const photo = photos.find(
      (each) => each.name === `DSCF${String(index + 1).padStart(4, "0")}`,
    );
    if (!photo) throw new Error(`No photo ${index + 1}.`);
    return photo;
  };
  const shot = (source: Source) =>
    numbered(
      frames.findIndex(
        (frame) => frame.source === source && frame.look === "sharp",
      ),
    );
  const culled = (source: Source): [PhotoView, Rating][] =>
    frames.flatMap((frame, index) =>
      frame.source === source
        ? [[numbered(index), frame.look === "sharp" ? "yes" : "no"]]
        : [],
    );
  const ratings: [PhotoView, Rating][] = [
    [shot("horseman"), "great"],
    [shot("green-radio"), "yes"],
    [shot("plates"), "yes"],
    [shot("headphones"), "great"],
    [shot("sculpture"), "yes"],
    ...culled(opening),
    ...culled(culledToo),
  ];
  for (const [photo, rating] of ratings) {
    await rate(lightbox.address, photo, rating);
  }

  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  await page.goto(lightbox.address);
  await page.getByRole("button", { name: "All", exact: false }).last().click();
  await page.keyboard.press("g");
  await page.locator(`[data-photo="${shot(opening).id}"]`).click();
  await shoot(page, "grid", ".grid .cell img");
  await page.locator(`[data-photo="${shot(compared).id}"]`).click();

  await page.keyboard.press("c");
  const candidate = page.locator(
    `.candidate[data-photo="${shot(compared).id}"] .candidate-photo`,
  );
  await candidate.waitFor();
  const box = await candidate.boundingBox();
  if (!box) throw new Error("The compared photo has no size.");
  await page.mouse.move(box.x + box.width * 0.383, box.y + box.height * 0.605);
  await page.keyboard.down("Alt");
  await page.keyboard.down("z");
  await shoot(page, "compare", ".candidate-photo img");
  await page.keyboard.up("z");
  await page.keyboard.up("Alt");

  await page.keyboard.press("c");
  await page.locator(`[data-photo="${shot("horseman").id}"]`).click();
  await page.keyboard.press("e");
  await page.locator(".dock .settings").waitFor();
  await page.locator(".dock .map-tiles img").first().waitFor();
  await shoot(page, "photo", ".stage-photo img");
  await page.close();
} finally {
  await browser.close();
  await lightbox.close();
  await rm(workspace, { recursive: true, force: true });
}
