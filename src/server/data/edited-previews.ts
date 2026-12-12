import { createHash } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import type { DustCorrection } from "../../shared/dust.js";
import type { Edit } from "../../shared/edit.js";
import { exists } from "./local-files.js";

export type PreviewSize = "full" | "thumbnail";

export const longestSides: Record<PreviewSize, number | null> = {
  full: null,
  thumbnail: 800,
};

export type RenderEdit = (
  source: string,
  edit: Edit,
  longestSide: number | null,
  orientation: number,
  dust: DustCorrection[],
) => Promise<Buffer>;

export function cacheName(
  photoId: number,
  size: PreviewSize,
  edit: Edit,
  dust: DustCorrection[] = [],
): string {
  const key = createHash("sha256")
    .update(JSON.stringify(dust.length === 0 ? edit : [edit, dust]))
    .digest("hex")
    .slice(0, 16);
  return `${photoId}-${size}-${key}.jpg`;
}

export class EditedPreviews {
  private readonly rendering = new Map<string, Promise<Buffer>>();

  constructor(
    private readonly directory: string,
    private readonly render: RenderEdit,
  ) {}

  get(
    photoId: number,
    source: string,
    edit: Edit,
    size: PreviewSize,
    orientation = 1,
    dust: DustCorrection[] = [],
  ): Promise<Buffer> {
    const name = cacheName(photoId, size, edit, dust);
    const current = this.rendering.get(name);
    if (current) return current;
    const started = this.load(
      name,
      photoId,
      source,
      edit,
      size,
      orientation,
      dust,
    ).finally(() => this.rendering.delete(name));
    this.rendering.set(name, started);
    return started;
  }

  private async load(
    name: string,
    photoId: number,
    source: string,
    edit: Edit,
    size: PreviewSize,
    orientation: number,
    dust: DustCorrection[],
  ): Promise<Buffer> {
    const target = join(this.directory, name);
    if (await exists(target)) return readFile(target);
    const contents = await this.render(
      source,
      edit,
      longestSides[size],
      orientation,
      dust,
    );
    await mkdir(this.directory, { recursive: true });
    const partial = `${target}.partial`;
    await writeFile(partial, contents);
    await rename(partial, target);
    await this.forgetOthers(photoId, size, name);
    return contents;
  }

  private async forgetOthers(
    photoId: number,
    size: PreviewSize,
    keep: string,
  ): Promise<void> {
    const prefix = `${photoId}-${size}-`;
    for (const name of await readdir(this.directory)) {
      if (name.startsWith(prefix) && name.endsWith(".jpg") && name !== keep) {
        await rm(join(this.directory, name), { force: true });
      }
    }
  }
}
