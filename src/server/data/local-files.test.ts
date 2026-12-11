import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localFiles } from "./local-files.js";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "lightbox-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function sha256(contents: string): string {
  return createHash("sha256").update(contents).digest("hex");
}

describe("copyVerified", () => {
  it("copies into a folder that does not exist yet", async () => {
    const source = join(directory, "a.jpg");
    const target = join(directory, "day", "a.jpg");
    await writeFile(source, "photo");
    await localFiles.copyVerified(source, target, sha256("photo"));
    expect(await readFile(target, "utf8")).toBe("photo");
  });

  it("leaves nothing behind when the copy does not match", async () => {
    const source = join(directory, "a.jpg");
    const day = join(directory, "day");
    await writeFile(source, "damaged");
    await expect(
      localFiles.copyVerified(source, join(day, "a.jpg"), sha256("photo")),
    ).rejects.toThrow("does not match");
    expect(await readdir(day)).toEqual([]);
  });

  it("never overwrites a different file", async () => {
    const source = join(directory, "a.jpg");
    const target = join(directory, "b.jpg");
    await writeFile(source, "new");
    await writeFile(target, "old");
    await expect(
      localFiles.copyVerified(source, target, sha256("new")),
    ).rejects.toThrow("already exists");
    expect(await readFile(target, "utf8")).toBe("old");
  });

  it("accepts a target that an interrupted import already finished", async () => {
    const source = join(directory, "a.jpg");
    const target = join(directory, "b.jpg");
    await writeFile(source, "photo");
    await writeFile(target, "photo");
    await localFiles.copyVerified(source, target, sha256("photo"));
    expect(await readFile(target, "utf8")).toBe("photo");
  });
});
