import { describe, expect, it } from "vitest";
import type { Preset } from "../../shared/api.js";
import { resolveSettings } from "./settings.js";

const travel: Preset = {
  name: "Travel",
  mirror: "/run/media/fausto/T7/Photos",
  backup: { remote: "pcloud:Pictures/", bandwidth: "1M" },
  immich: { url: "https://photos.example.com", keyCommand: ["rbw", "get"] },
  claude: { keyCommand: ["rbw", "get", "anthropic"] },
};

describe("resolveSettings", () => {
  it("puts each library in its own folder of the preset's destinations", () => {
    const settings = resolveSettings(
      "/home/fausto/Pictures/Japan",
      { preset: "Travel" },
      [travel],
    );
    expect(settings.mirror).toBe("/run/media/fausto/T7/Photos/Japan");
    expect(settings.backup).toEqual({
      remote: "pcloud:Pictures/Japan",
      bandwidth: "1M",
    });
  });

  it("names the album after the library unless the library names one", () => {
    const folder = "/home/fausto/Pictures/Japan";
    expect(
      resolveSettings(folder, { preset: "Travel" }, [travel]).immich?.album,
    ).toBe("Japan");
    expect(
      resolveSettings(folder, { preset: "Travel", album: "Japan 2027" }, [
        travel,
      ]).immich?.album,
    ).toBe("Japan 2027");
  });

  it("copies and publishes nothing without a preset", () => {
    const settings = resolveSettings("/tmp/test", {}, [travel]);
    expect(settings).toMatchObject({
      mirror: null,
      backup: null,
      immich: null,
      claude: null,
    });
  });

  it("treats a preset that was deleted as no preset", () => {
    expect(
      resolveSettings("/tmp/test", { preset: "Gone" }, [travel]).mirror,
    ).toBeNull();
  });
});
