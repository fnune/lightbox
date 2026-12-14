import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readLogEnd } from "./log-file.js";

describe("the end of the log", () => {
  it("starts at a whole line when the log is longer than asked", async () => {
    const folder = await mkdtemp(join(tmpdir(), "log-"));
    const path = join(folder, "lightbox.log");
    await writeFile(path, "first line\nsecond line\nthird\n");
    expect(await readLogEnd(path, 15)).toBe("third\n");
    expect(await readLogEnd(path, 1000)).toBe(
      "first line\nsecond line\nthird\n",
    );
  });

  it("is empty before anything was logged", async () => {
    const folder = await mkdtemp(join(tmpdir(), "log-"));
    expect(await readLogEnd(join(folder, "lightbox.log"), 100)).toBe("");
  });
});
