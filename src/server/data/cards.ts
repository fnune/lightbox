import { readFile, statfs } from "node:fs/promises";
import { join } from "node:path";
import type { Card } from "../../shared/api.js";
import { exists } from "./local-files.js";

export async function findCards(): Promise<Card[]> {
  const mountinfo = await readFile("/proc/self/mountinfo", "utf8");
  const volumes = diskMountPoints(mountinfo);
  const hasPhotos = await Promise.all(
    volumes.map((volume) => exists(join(volume, "DCIM"))),
  );
  return Promise.all(
    volumes.filter((_, index) => hasPhotos[index]).map(describeCard),
  );
}

async function describeCard(path: string): Promise<Card> {
  const { blocks, bfree, bsize } = await statfs(path);
  return {
    path,
    usedBytes: (blocks - bfree) * bsize,
    totalBytes: blocks * bsize,
  };
}

export function diskMountPoints(mountinfo: string): string[] {
  return mountinfo
    .split("\n")
    .map((line) => line.split(" "))
    .filter((fields) => {
      const source = fields[fields.indexOf("-") + 2];
      return source?.startsWith("/dev/") ?? false;
    })
    .map((fields) => unescapeMountPath(fields[4] ?? ""));
}

function unescapeMountPath(path: string): string {
  return path.replace(/\\([0-7]{3})/g, (_, octal: string) =>
    String.fromCharCode(Number.parseInt(octal, 8)),
  );
}
