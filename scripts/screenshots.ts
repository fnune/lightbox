import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium, type Page } from "@playwright/test";
import sharp from "sharp";
import type { PhotoView, Rating } from "../src/shared/api.js";

const run = promisify(execFile);
const root = (path: string) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

const commons = "https://upload.wikimedia.org/wikipedia/commons";

const sources = {
  blanket: {
    url: `${commons}/0/0f/Smiling_woman_in_blanket_%28Unsplash%29.jpg`,
    sha1: "e4340762b4e76bf81c1532e4134d2f911410ac41",
  },
  skimboard: {
    url: `${commons}/1/11/Children_playing_on_the_beach.jpg`,
    sha1: "4b062af762503d5489824150ef7cdf48bcf9e6bb",
  },
  hike: {
    url: `${commons}/a/a3/A_group_of_friends_on_a_casual_hike.jpg`,
    sha1: "92d3be3a831c7c53d2f5814c80c9354b94c5880b",
  },
  lake: {
    url: `${commons}/7/75/Lake_Mountain_Landscape.jpg`,
    sha1: "60eab74e7704db6375f1426fb11421ba29d7603e",
  },
  trail: {
    url: `${commons}/6/62/Bierstadt_Lake_Trail%2C_Rocky_Mountain_National_Park%2C_2009.jpg`,
    sha1: "715eb222e4451717517d89f60d4c58786e3aea0f",
  },
  dam: {
    url: `${commons}/5/58/Mountain_lake_dam.jpg`,
    sha1: "a5db448a338812f7559662d51e3ae5dd4cf49a8d",
  },
  headscarf: {
    url: `${commons}/8/8e/Smiling_older_woman_in_a_patterned_headscarf_in_Santa_Luc%C3%ADa%2C_Maracaibo%2C_Venezuela.jpg`,
    sha1: "87ca2ff7ea9b03d775639702d9e9d3728f0b20f2",
  },
  rockpool: {
    url: `${commons}/6/66/Children_playing_at_the_beach.JPG`,
    sha1: "e6e4aca4f8fb30840529db8cae3fe24e9e65afe7",
  },
} as const;

type Source = keyof typeof sources;
type Look = "sharp" | "soft" | "shaken" | "dark";

interface Frame {
  source: Source;
  taken: string;
  look: Look;
  shift: number;
  settings: [aperture: string, shutter: string, iso: number, focal: number];
  place?: [latitude: number, longitude: number];
}

const frames: Frame[] = [
  {
    source: "lake",
    taken: "08:12:00",
    look: "sharp",
    shift: 0,
    settings: ["8", "1/250", 160, 23],
  },
  {
    source: "trail",
    taken: "09:40:10",
    look: "sharp",
    shift: 0,
    settings: ["8", "1/500", 160, 18],
    place: [40.3436, -105.6536],
  },
  {
    source: "hike",
    taken: "10:05:00",
    look: "soft",
    shift: 0,
    settings: ["5.6", "1/320", 200, 35],
  },
  {
    source: "hike",
    taken: "10:05:01",
    look: "sharp",
    shift: 1,
    settings: ["5.6", "1/320", 200, 35],
  },
  {
    source: "hike",
    taken: "10:05:01",
    look: "shaken",
    shift: 2,
    settings: ["5.6", "1/320", 200, 35],
  },
  {
    source: "dam",
    taken: "11:30:00",
    look: "sharp",
    shift: 0,
    settings: ["11", "1/400", 160, 16],
  },
  {
    source: "blanket",
    taken: "12:15:00",
    look: "sharp",
    shift: 0,
    settings: ["2", "1/250", 400, 56],
  },
  {
    source: "blanket",
    taken: "12:15:00",
    look: "soft",
    shift: 1,
    settings: ["2", "1/250", 400, 56],
  },
  {
    source: "blanket",
    taken: "12:15:01",
    look: "shaken",
    shift: 2,
    settings: ["2", "1/250", 400, 56],
  },
  {
    source: "blanket",
    taken: "12:15:02",
    look: "dark",
    shift: 3,
    settings: ["2", "1/250", 400, 56],
  },
  {
    source: "headscarf",
    taken: "13:02:00",
    look: "sharp",
    shift: 0,
    settings: ["2.8", "1/200", 320, 50],
  },
  {
    source: "skimboard",
    taken: "15:44:00",
    look: "shaken",
    shift: 0,
    settings: ["4", "1/1000", 200, 90],
  },
  {
    source: "skimboard",
    taken: "15:44:00",
    look: "sharp",
    shift: 1,
    settings: ["4", "1/1000", 200, 90],
  },
  {
    source: "skimboard",
    taken: "15:44:01",
    look: "soft",
    shift: 2,
    settings: ["4", "1/1000", 200, 90],
  },
  {
    source: "rockpool",
    taken: "16:10:00",
    look: "sharp",
    shift: 0,
    settings: ["5.6", "1/500", 200, 33],
  },
];

async function download(url: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, {
      headers: { "user-agent": "lightbox-screenshots" },
    });
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    if (attempt === 6) {
      throw new Error(`${url} answered ${response.status}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 15_000));
  }
}

async function original(cache: string, source: Source): Promise<Buffer> {
  const { url, sha1 } = sources[source];
  const path = join(cache, `${sha1}.jpg`);
  const cached = await readFile(path).catch(() => null);
  const bytes = cached ?? (await download(url));
  const actual = createHash("sha1").update(bytes).digest("hex");
  if (actual !== sha1) throw new Error(`${url} changed: SHA-1 ${actual}.`);
  if (!cached) await writeFile(path, bytes);
  return bytes;
}

function shake(length: number) {
  const zeros = Array.from({ length }, () => 0);
  const row = Array.from({ length }, () => 1 / length);
  return { width: length, height: 3, kernel: [...zeros, ...row, ...zeros] };
}

async function develop(bytes: Buffer, frame: Frame): Promise<Buffer> {
  const image = sharp(bytes).rotate();
  const { width = 0, height = 0 } = await image.metadata();
  const step = Math.round(Math.min(width, height) * 0.006);
  const crop = {
    left: frame.shift * step,
    top: frame.shift * step,
    width: width - 3 * step,
    height: height - 3 * step,
  };
  let shot = sharp(await image.extract(crop).toBuffer()).resize({
    width: 2400,
    height: 2400,
    fit: "inside",
  });
  if (frame.look === "soft") shot = shot.blur(3);
  if (frame.look === "shaken") shot = shot.convolve(shake(21));
  if (frame.look === "dark") shot = shot.linear(0.55, 0);
  return shot.jpeg({ quality: 90 }).toBuffer();
}

async function writeCard(card: string, cache: string): Promise<void> {
  const folder = join(card, "DCIM", "100_DEMO");
  await mkdir(folder, { recursive: true });
  for (const [index, frame] of frames.entries()) {
    const path = join(folder, `IMG_${String(index + 1).padStart(4, "0")}.JPG`);
    await writeFile(
      path,
      await develop(await original(cache, frame.source), frame),
    );
    const [aperture, shutter, iso, focal] = frame.settings;
    await run("exiftool", [
      "-quiet",
      "-overwrite_original",
      `-DateTimeOriginal=2027:06:14 ${frame.taken}`,
      `-FNumber=${aperture}`,
      `-ExposureTime=${shutter}`,
      `-ISO=${iso}`,
      `-FocalLength=${focal}`,
      `-LensModel=${focal}mm`,
      ...(frame.place
        ? [
            `-GPSLatitude=${Math.abs(frame.place[0])}`,
            `-GPSLatitudeRef=${frame.place[0] < 0 ? "S" : "N"}`,
            `-GPSLongitude=${Math.abs(frame.place[1])}`,
            `-GPSLongitudeRef=${frame.place[1] < 0 ? "W" : "E"}`,
          ]
        : []),
      path,
    ]);
  }
}

async function startApp(workspace: string) {
  process.env.XDG_CONFIG_HOME = join(workspace, "config");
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
  const library = join(workspace, "Mountain weekend");
  await writeCard(card, join(homedir(), ".cache", "lightbox-screenshots"));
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
    profiles: [
      {
        name: "Home",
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
    ],
    libraries: [],
    lastLibrary: null,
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
    profile: "Home",
    album: null,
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

async function shoot(page: Page, name: string) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() =>
    [...document.images].every(
      (image) => image.complete && image.naturalWidth > 0 && !image.hidden,
    ),
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: root(`docs/screenshots/${name}.jpg`),
    type: "jpeg",
    quality: 88,
  });
}

const workspace = await mkdtemp(join(tmpdir(), "lightbox-screenshots-"));
await mkdir(join(homedir(), ".cache", "lightbox-screenshots"), {
  recursive: true,
});
await mkdir(root("docs/screenshots"), { recursive: true });
const lightbox = await startApp(workspace);
const browser = await chromium.launch();
try {
  const photos = await measured(lightbox.address);
  const named = (index: number) => {
    const photo = photos.find(
      (each) => each.name === `IMG_${String(index).padStart(4, "0")}`,
    );
    if (!photo) throw new Error(`No photo ${index}.`);
    return photo;
  };
  await rate(lightbox.address, named(1), "yes");
  await rate(lightbox.address, named(2), "yes");
  await rate(lightbox.address, named(4), "great");
  await rate(lightbox.address, named(3), "no");
  await rate(lightbox.address, named(5), "no");
  await rate(lightbox.address, named(6), "yes");

  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.goto(lightbox.address);
  await page.getByRole("button", { name: "All", exact: false }).last().click();
  await page.keyboard.press("g");
  await page.locator(`[data-photo="${named(8).id}"]`).click();
  await shoot(page, "grid");

  await page.keyboard.press("c");
  await shoot(page, "compare");

  await page.keyboard.press("c");
  await page.locator(`[data-photo="${named(2).id}"]`).click();
  await page.keyboard.press("e");
  await page.locator(".dock .settings").waitFor();
  await page.locator(".dock .map-tiles img").first().waitFor();
  await shoot(page, "photo");

  await page.keyboard.press("g");
  await page.locator(`[data-photo="${named(1).id}"]`).click();
  for (const index of [2, 4, 6]) {
    await page
      .locator(`[data-photo="${named(index).id}"]`)
      .click({ modifiers: ["ControlOrMeta"] });
  }
  await page.keyboard.press("d");
  await page.locator(".editor-heading").waitFor();
  await page
    .locator(".presets")
    .getByRole("button", { name: "Golden hour", exact: true })
    .click();
  const contrast = page
    .locator(".editor-panel label", { hasText: "Contrast" })
    .locator("input");
  await contrast.focus();
  for (let step = 0; step < 12; step += 1) {
    await page.keyboard.press("ArrowRight");
  }
  await shoot(page, "editing");

  await page.keyboard.press("Enter");
  await page.locator(".editor").waitFor({ state: "hidden" });
  await page.keyboard.press("Escape");
  await fetch(`${lightbox.address}/api/export`, { method: "POST" });
  for (let attempt = 0; attempt < 240; attempt += 1) {
    const { exporting } = await (
      await fetch(`${lightbox.address}/api/status`)
    ).json();
    if (!exporting.isRunning && exporting.writes === 0) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await rate(lightbox.address, named(7), "yes");
  await page.reload();
  await page.getByRole("button", { name: "Activity" }).click();
  await page.locator(".exports").waitFor();
  await page.getByText("1 to export").first().waitFor();
  await shoot(page, "exports");
  await page.close();
} finally {
  await browser.close();
  await lightbox.close();
  await rm(workspace, { recursive: true, force: true });
}
