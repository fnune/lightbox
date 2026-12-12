import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  readLibrarySettings,
  readSystemSettings,
  writeLibrarySettings,
} from "./library-settings.js";

describe("settings files from before profiles were named so", () => {
  it("reads presets as profiles", async () => {
    const folder = await mkdtemp(join(tmpdir(), "lightbox-settings-"));
    const path = join(folder, "settings.json");
    await writeFile(
      path,
      JSON.stringify({ presets: [{ name: "Travel" }], libraries: [] }),
    );
    const settings = await readSystemSettings(path);
    expect(settings.profiles).toEqual([{ name: "Travel" }]);
  });

  it("reads a library's preset as its profile and forgets its Immich album", async () => {
    const folder = await mkdtemp(join(tmpdir(), "lightbox-library-"));
    await writeFile(
      join(folder, "lightbox.json"),
      JSON.stringify({ preset: "Travel", album: "Japan" }),
    );
    const settings = await readLibrarySettings(folder);
    expect(settings).toEqual({ profile: "Travel" });
    await writeLibrarySettings(folder, settings);
    expect(
      JSON.parse(await readFile(join(folder, "lightbox.json"), "utf8")),
    ).toEqual({ profile: "Travel" });
  });

  it("still reads settings from before Immich was removed", async () => {
    const path = join(
      await mkdtemp(join(tmpdir(), "lightbox-settings-")),
      "settings.json",
    );
    await writeFile(
      path,
      JSON.stringify({
        profiles: [
          { name: "Travel", immich: { url: "https://photos.example.com" } },
        ],
      }),
    );
    expect((await readSystemSettings(path)).profiles).toEqual([
      { name: "Travel" },
    ]);
  });
});
