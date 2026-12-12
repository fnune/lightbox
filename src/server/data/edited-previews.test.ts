import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { EditedPreviews } from "./edited-previews.js";

function setUp() {
  const renders: { edit: unknown; longestSide: number | null }[] = [];
  return mkdtemp(join(tmpdir(), "lightbox-edited-")).then((directory) => ({
    directory,
    renders,
    previews: new EditedPreviews(directory, async (_, edit, longestSide) => {
      renders.push({ edit, longestSide });
      return Buffer.from(JSON.stringify(edit));
    }),
  }));
}

describe("edited previews", () => {
  it("renders an edit once and reads it back after", async () => {
    const { previews, renders } = await setUp();
    const edit = { ...untouched, exposure: 0.2 };
    await previews.get(1, "source.jpg", edit, "full");
    const again = await previews.get(1, "source.jpg", edit, "full");
    expect(renders).toHaveLength(1);
    expect(JSON.parse(again.toString()).exposure).toBe(0.2);
  });

  it("renders thumbnails small", async () => {
    const { previews, renders } = await setUp();
    await previews.get(1, "source.jpg", untouched, "thumbnail");
    expect(renders[0]?.longestSide).toBe(800);
  });

  it("renders again when the edit changes, and keeps only the newest", async () => {
    const { directory, previews, renders } = await setUp();
    await previews.get(1, "source.jpg", untouched, "full");
    await previews.get(1, "source.jpg", { ...untouched, tint: 0.1 }, "full");
    await previews.get(2, "other.jpg", untouched, "full");
    expect(renders).toHaveLength(3);
    const names = await readdir(directory);
    expect(names.filter((name) => name.startsWith("1-full-"))).toHaveLength(1);
    expect(names.filter((name) => name.startsWith("2-full-"))).toHaveLength(1);
  });
});
