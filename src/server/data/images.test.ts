import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { measureDust, renderEdit } from "./images.js";

let folder: string;
let source: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lightbox-images-"));
  source = join(folder, "source.jpg");
  await sharp({
    create: { width: 400, height: 200, channels: 3, background: "#808080" },
  })
    .jpeg()
    .toFile(source);
});

afterAll(() => rm(folder, { recursive: true }));

async function sizeOf(contents: Buffer) {
  const { width, height } = await sharp(contents).metadata();
  return { width, height };
}

describe("renderEdit", () => {
  it("keeps the full size when no size is asked for", async () => {
    expect(await sizeOf(await renderEdit(source, untouched, 90))).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("crops first, so the longest side of a cropped photo is the size asked for", async () => {
    const edit = {
      ...untouched,
      crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
    };
    expect(await sizeOf(await renderEdit(source, edit, 90, 100))).toEqual({
      width: 100,
      height: 100,
    });
  });

  it("never enlarges a photo smaller than the size asked for", async () => {
    expect(await sizeOf(await renderEdit(source, untouched, 90, 2048))).toEqual(
      { width: 400, height: 200 },
    );
  });

  it("tags the result as sRGB", async () => {
    const { icc } = await sharp(
      await renderEdit(source, untouched, 90),
    ).metadata();
    expect(icc?.toString("latin1").replace(/\0/g, "")).toContain("sRGB");
  });
});

describe("renderEdit with spots", () => {
  async function dustySky(name: string, width: number, height: number) {
    const path = join(folder, name);
    const dot = Math.round(width * 0.02);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#8cb4e0"/><circle cx="${width / 2}" cy="${height / 2}" r="${dot}" fill="#202830"/></svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.replace(".jpg", ".png"));
    await sharp(path.replace(".jpg", ".png"))
      .jpeg({ quality: 100 })
      .toFile(path);
    return path;
  }

  async function centre(contents: Buffer) {
    const { data, info } = await sharp(contents)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at =
      (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) *
      info.channels;
    return data[at] ?? 0;
  }

  const spots = [{ x: 0.5, y: 0.5, radius: 0.03 }];

  it("heals a dark dot in the sky", async () => {
    const dusty = await dustySky("dust.jpg", 600, 400);
    expect(await centre(await renderEdit(dusty, untouched, 95))).toBeLessThan(
      80,
    );
    const healed = await centre(
      await renderEdit(dusty, { ...untouched, spots }, 95),
    );
    expect(Math.abs(healed - 0x8c)).toBeLessThan(8);
  });

  it("scales the spot with a photo that is shrunk before editing", async () => {
    const dusty = await dustySky("dust-large.jpg", 5000, 3000);
    const healed = await centre(
      await renderEdit(dusty, { ...untouched, spots }, 95, 500),
    );
    expect(Math.abs(healed - 0x8c)).toBeLessThan(8);
  });
});

describe("renderEdit of a large photo", () => {
  it("still crops the asked size out of a photo shrunk before editing", async () => {
    const large = join(folder, "large.jpg");
    await sharp({
      create: { width: 6000, height: 4000, channels: 3, background: "#808080" },
    })
      .jpeg()
      .toFile(large);
    const edit = {
      ...untouched,
      crop: { x: 0.4, y: 0.4, width: 0.1, height: 0.15 },
    };
    expect(await sizeOf(await renderEdit(large, edit, 90, 300))).toEqual({
      width: 300,
      height: 300,
    });
  });
});

describe("renderEdit of a photo tagged with an orientation", () => {
  async function dustyWithOrientation(orientation: number, name: string) {
    const width = 300;
    const height = 200;
    const dot = { x: 80, y: 50, r: 8 };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#8cb4e0"/><circle cx="${dot.x}" cy="${dot.y}" r="${dot.r}" fill="#202830"/></svg>`;
    const path = join(folder, name);
    await sharp(Buffer.from(svg))
      .withMetadata({ orientation })
      .jpeg({ quality: 100 })
      .toFile(path);
    return path;
  }

  const spots = [{ x: 80 / 300, y: 50 / 200, radius: 0.03 }];

  async function darkest(contents: Buffer) {
    const { data } = await sharp(contents)
      .raw()
      .toBuffer({ resolveWithObject: true });
    let lowest = 255;
    for (let at = 0; at < data.length; at += 3) {
      lowest = Math.min(lowest, data[at] ?? 255);
    }
    return lowest;
  }

  it("heals the same sensor position whether the photo is turned or not", async () => {
    for (const orientation of [1, 6, 8, 3]) {
      const path = await dustyWithOrientation(
        orientation,
        `o${orientation}.jpg`,
      );
      expect(await darkest(await renderEdit(path, untouched, 95))).toBeLessThan(
        80,
      );
      const healed = await renderEdit(path, { ...untouched, spots }, 95);
      expect(await darkest(healed)).toBeGreaterThan(0x8c - 12);
    }
  });
});

describe("measureDust", () => {
  async function sky(name: string, orientation: number, brightness: number) {
    const width = 600;
    const height = 400;
    const base = Math.round(brightness * 255);
    const dust = Math.round(base * 0.8);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="rgb(${base},${base},${base})"/><circle cx="180" cy="100" r="9" fill="rgb(${dust},${dust},${dust})"/></svg>`;
    const path = join(folder, name);
    await sharp(Buffer.from(svg))
      .withMetadata({ orientation })
      .jpeg({ quality: 100 })
      .toFile(path);
    return path;
  }

  const clicked = { x: 188 / 600, y: 104 / 400, radius: 0.02 };

  it("snaps the click to the dust and measures it across photos, whatever their orientation", async () => {
    const photos = await Promise.all(
      [1, 3, 6, 8, 1, 3].map(async (orientation, index) => ({
        source: await sky(`m${index}.jpg`, orientation, 0.4 + index * 0.08),
        aperture: 2.8,
      })),
    );
    const { spot, profile } = await measureDust(clicked, photos, true);
    expect(Math.abs(spot.x * 599 - 180)).toBeLessThan(3);
    expect(Math.abs(spot.y * 399 - 100)).toBeLessThan(3);
    expect(profile.photos).toBe(6);
    expect(Math.min(...(profile.all?.transmission[0] ?? []))).toBeLessThan(0.9);
  });

  it("keeps the spot when it is already snapped", async () => {
    const photos = [
      { source: await sky("k0.jpg", 1, 0.5), aperture: null },
      { source: await sky("k1.jpg", 1, 0.6), aperture: null },
    ];
    expect((await measureDust(clicked, photos, false)).spot).toEqual(clicked);
  });

  it("measures nothing where there are no photos", async () => {
    expect((await measureDust(clicked, [], true)).profile.photos).toBe(0);
  });

  it("removes the dust from a render by dividing it out", async () => {
    const path = await sky("render.jpg", 1, 0.6);
    const photos = [path, await sky("render2.jpg", 1, 0.5)].map((source) => ({
      source,
      aperture: null,
    }));
    const { spot, profile } = await measureDust(clicked, photos, true);
    const centre = async (contents: Buffer) => {
      const { data, info } = await sharp(contents)
        .raw()
        .toBuffer({ resolveWithObject: true });
      return data[(100 * info.width + 180) * info.channels] ?? 0;
    };
    const dust = [{ ...spot, transmission: profile.all?.transmission ?? null }];
    const before = await centre(await renderEdit(path, untouched, 95));
    const after = await centre(
      await renderEdit(path, untouched, 95, null, null, dust),
    );
    expect(Math.abs(after - 153)).toBeLessThan(Math.abs(before - 153));
    expect(Math.abs(after - 153)).toBeLessThan(6);
  });
});

describe("renderEdit of a turned photo", () => {
  async function marked(name: string) {
    const path = join(folder, name);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#808080"/><rect x="0" y="0" width="100" height="50" fill="#ff0000"/></svg>`;
    await sharp(Buffer.from(svg)).jpeg({ quality: 100 }).toFile(path);
    return path;
  }

  async function reddest(contents: Buffer) {
    const { data, info } = await sharp(contents)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const corners = {
      topLeft: [0, 0],
      topRight: [info.width - 1, 0],
      bottomLeft: [0, info.height - 1],
      bottomRight: [info.width - 1, info.height - 1],
    } as const;
    const redness = (x: number, y: number) =>
      (data[(y * info.width + x) * info.channels] ?? 0) -
      (data[(y * info.width + x) * info.channels + 1] ?? 0);
    return Object.entries(corners).sort(
      ([, [ax = 0, ay = 0]], [, [bx = 0, by = 0]]) =>
        redness(bx, by) - redness(ax, ay),
    )[0]?.[0];
  }

  it("swaps the width and the height of a photo turned a quarter", async () => {
    const path = await marked("turned.jpg");
    for (const rotation of [90, 270] as const) {
      expect(
        await sizeOf(await renderEdit(path, { ...untouched, rotation }, 90)),
      ).toEqual({ width: 200, height: 400 });
    }
    expect(
      await sizeOf(await renderEdit(path, { ...untouched, rotation: 180 }, 90)),
    ).toEqual({ width: 400, height: 200 });
  });

  it("puts the marker where the turn takes it", async () => {
    const path = await marked("marker.jpg");
    const where = async (rotation: 0 | 90 | 180 | 270, flipped: boolean) =>
      reddest(await renderEdit(path, { ...untouched, rotation, flipped }, 95));
    expect(await where(0, false)).toBe("topLeft");
    expect(await where(90, false)).toBe("topRight");
    expect(await where(180, false)).toBe("bottomRight");
    expect(await where(270, false)).toBe("bottomLeft");
    expect(await where(0, true)).toBe("topRight");
    expect(await where(90, true)).toBe("topLeft");
  });

  it("crops the turned photo, so the crop is of what is shown", async () => {
    const path = await marked("crop.jpg");
    const contents = await renderEdit(
      path,
      {
        ...untouched,
        rotation: 90,
        crop: { x: 0, y: 0, width: 1, height: 0.5 },
      },
      90,
    );
    expect(await sizeOf(contents)).toEqual({ width: 200, height: 200 });
  });

  it("heals a spot where it is on the sensor, whatever the turn", async () => {
    const path = join(folder, "dust-turned.jpg");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#8cb4e0"/><circle cx="180" cy="100" r="12" fill="#202830"/></svg>`;
    await sharp(Buffer.from(svg)).jpeg({ quality: 100 }).toFile(path);
    const edit = {
      ...untouched,
      rotation: 90 as const,
      spots: [{ x: 0.3, y: 0.25, radius: 0.03 }],
    };
    const { data, info } = await sharp(await renderEdit(path, edit, 95))
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at =
      (Math.round(100) * info.width + Math.round(400 - 180)) * info.channels;
    expect(Math.abs((data[at] ?? 0) - 0x8c)).toBeLessThan(10);
  });
});
