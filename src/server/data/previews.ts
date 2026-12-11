import { execFile } from "node:child_process";
import { mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp, { type Sharp } from "sharp";
import { exists } from "./local-files.js";

const run = promisify(execFile);
const longestSide = 2560;

export class Previews {
  private readonly rendering = new Map<string, Promise<string>>();

  constructor(private readonly directory: string) {}

  path(photoId: number, jpeg: string): Promise<string> {
    return this.cached(`${photoId}.jpg`, async () => sharp(jpeg).rotate());
  }

  rawPath(photoId: number, raw: string): Promise<string> {
    return this.cached(`${photoId}-raw.jpg`, async () =>
      sharp(await developRaw(raw)),
    );
  }

  private cached(name: string, decode: () => Promise<Sharp>): Promise<string> {
    const current = this.rendering.get(name);
    if (current) return current;
    const started = this.render(name, decode).finally(() =>
      this.rendering.delete(name),
    );
    this.rendering.set(name, started);
    return started;
  }

  private async render(
    name: string,
    decode: () => Promise<Sharp>,
  ): Promise<string> {
    const target = join(this.directory, name);
    if (await exists(target)) return target;
    await mkdir(this.directory, { recursive: true });
    const partial = `${target}.partial`;
    const image = await decode();
    await image
      .resize(longestSide, longestSide, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 88 })
      .toFile(partial);
    await rename(partial, target);
    return target;
  }
}

async function developRaw(path: string): Promise<Buffer> {
  try {
    const { stdout } = await run(
      "dcraw_emu",
      ["-w", "-h", "-T", "-Z", "-", path],
      { encoding: "buffer", maxBuffer: 512 * 1024 * 1024 },
    );
    return stdout;
  } catch (error) {
    throw new Error(`LibRaw could not develop ${path}`, { cause: error });
  }
}
