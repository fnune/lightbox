import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  access,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Files, FoundFile, OnBytes } from "../domain/importer.js";

export const localFiles: Files = {
  async list(directory) {
    const entries = await readdir(directory, {
      recursive: true,
      withFileTypes: true,
    });
    const paths = entries
      .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
      .map((entry) => join(entry.parentPath, entry.name))
      .sort();
    return Promise.all(
      paths.map(
        async (path): Promise<FoundFile> => ({
          path,
          size: (await stat(path)).size,
        }),
      ),
    );
  },

  hash: hashFile,

  async copyVerified(source, target, sha256, onBytes) {
    if (await exists(target)) {
      if ((await hashFile(target)) === sha256) return;
      throw new Error(
        `${target} already exists with different contents. It was not replaced.`,
      );
    }
    await mkdir(dirname(target), { recursive: true });
    const partial = `${target}.partial`;
    try {
      await pipeline(counted(source, onBytes), createWriteStream(partial));
      await flush(partial);
      if ((await hashFile(partial)) !== sha256) {
        throw new Error(
          `The copy of ${basename(source)} does not match the original. Import again.`,
        );
      }
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  },
};

export async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function hashFile(path: string, onBytes?: OnBytes): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(counted(path, onBytes), hash);
  return hash.digest("hex");
}

function counted(path: string, onBytes: OnBytes | undefined) {
  const stream = createReadStream(path);
  if (onBytes) {
    stream.on("data", (chunk) => onBytes(chunk.length));
  }
  return stream;
}

async function flush(path: string): Promise<void> {
  const handle = await open(path, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
