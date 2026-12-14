import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isWritable,
  readKnownLibraries,
  readLibrarySettings,
  readSystemSettings,
  writeKnownLibraries,
  writeLibrarySettings,
  writeSystemSettings,
} from "./library-settings.js";

async function scratch(name: string): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), "lightbox-settings-")), name);
}

describe("the app's settings file", () => {
  it("starts with no copies and no model", async () => {
    const settings = await readSystemSettings(await scratch("settings.json"));
    expect(settings.copies).toEqual({ exports: [] });
    expect(settings.model).toBeUndefined();
  });

  it("keeps the copies and the model it was given", async () => {
    const path = await scratch("settings.json");
    const settings = await readSystemSettings(path);
    await writeSystemSettings(path, {
      ...settings,
      copies: { mirror: "/media/T7", exports: [] },
      model: { type: "anthropic", model: "claude-haiku-5-5" },
    });
    expect(await readSystemSettings(path)).toMatchObject({
      copies: { mirror: "/media/T7", exports: [] },
      model: { type: "anthropic", model: "claude-haiku-5-5" },
    });
  });

  it("exports at full size unless told a size, at a quality that suits the size", async () => {
    const path = await scratch("settings.json");
    await writeFile(
      path,
      JSON.stringify({
        copies: {
          exports: [
            { name: "Full", folder: "/a" },
            { name: "Web", folder: "/b", longestSide: 2048 },
            { name: "Print", folder: "/c", quality: 100 },
          ],
        },
      }),
    );
    expect((await readSystemSettings(path)).copies.exports).toEqual([
      { name: "Full", folder: "/a", longestSide: null, quality: 95 },
      { name: "Web", folder: "/b", longestSide: 2048, quality: 85 },
      { name: "Print", folder: "/c", longestSide: null, quality: 100 },
    ]);
  });

  it("refuses two exports with the same name", async () => {
    const path = await scratch("settings.json");
    const target = { longestSide: null, quality: 90 };
    await writeFile(
      path,
      JSON.stringify({
        copies: {
          exports: [
            { name: "Web", folder: "/a", ...target },
            { name: "Web", folder: "/b", ...target },
          ],
        },
      }),
    );
    await expect(readSystemSettings(path)).rejects.toThrow(
      "Could not read the settings",
    );
  });

  it("refuses two exports with the same folder", async () => {
    const path = await scratch("settings.json");
    const target = { longestSide: null, quality: 90 };
    await writeFile(
      path,
      JSON.stringify({
        copies: {
          exports: [
            { name: "Web", folder: "/a", ...target },
            { name: "Full", folder: "/a", ...target },
          ],
        },
      }),
    );
    await expect(readSystemSettings(path)).rejects.toThrow(
      "Could not read the settings",
    );
  });
});

describe("the list of known libraries", () => {
  it("keeps the libraries opened and the last one outside the settings", async () => {
    const path = await scratch("libraries.json");
    const settingsPath = await scratch("settings.json");
    await writeKnownLibraries(path, {
      libraries: ["/photos/Japan"],
      lastLibrary: "/photos/Japan",
    });
    expect(await readKnownLibraries(path)).toEqual({
      libraries: ["/photos/Japan"],
      lastLibrary: "/photos/Japan",
    });
    expect(await readSystemSettings(settingsPath)).toEqual({
      copies: { exports: [] },
      presets: [],
      keys: {},
    });
  });
});

describe("whether the settings can be changed", () => {
  it("can write a settings file that does not exist yet", async () => {
    expect(await isWritable(await scratch("settings.json"))).toBe(true);
  });

  it("cannot write a settings file without write permission", async () => {
    const path = await scratch("settings.json");
    await writeFile(path, "{}");
    await chmod(path, 0o444);
    expect(await isWritable(path)).toBe(false);
  });
});

describe("a library's settings file", () => {
  it("makes copies unless it says otherwise", async () => {
    const folder = await mkdtemp(join(tmpdir(), "lightbox-library-"));
    expect(await readLibrarySettings(folder)).toEqual({ makesCopies: true });
  });

  it("keeps a switch that is off", async () => {
    const folder = await mkdtemp(join(tmpdir(), "lightbox-library-"));
    await writeLibrarySettings(folder, { makesCopies: false });
    expect(
      JSON.parse(await readFile(join(folder, "lightbox.json"), "utf8")),
    ).toEqual({ makesCopies: false });
    expect(await readLibrarySettings(folder)).toEqual({ makesCopies: false });
  });
});
