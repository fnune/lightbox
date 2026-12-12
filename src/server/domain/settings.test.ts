import { describe, expect, it } from "vitest";
import type { Profile } from "../../shared/api.js";
import { resolveSettings } from "./settings.js";

const travel: Profile = {
  name: "Travel",
  mirror: "/run/media/fausto/T7/Photos",
  backup: { remote: "pcloud:Pictures/", bandwidth: "1M" },
  immich: { url: "https://photos.example.com", keyCommand: ["rbw", "get"] },
  claude: { keyCommand: ["rbw", "get", "anthropic"] },
};

describe("resolveSettings", () => {
  it("reads the old claude setting as Anthropic with the model it used", () => {
    expect(
      resolveSettings("/tmp/Japan", { profile: "Travel" }, [travel]).provider,
    ).toEqual({
      type: "anthropic",
      model: "claude-opus-5-5",
      keyCommand: ["rbw", "get", "anthropic"],
    });
  });

  it("takes the provider over the old claude setting", () => {
    const ollama = {
      type: "openai-compatible" as const,
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5vl:3b",
    };
    expect(
      resolveSettings("/tmp/Japan", { profile: "Travel" }, [
        { ...travel, provider: ollama },
      ]).provider,
    ).toEqual(ollama);
  });

  it("puts each library in its own folder of the profile's destinations", () => {
    const settings = resolveSettings(
      "/home/fausto/Pictures/Japan",
      { profile: "Travel" },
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
      resolveSettings(folder, { profile: "Travel" }, [travel]).immich?.album,
    ).toBe("Japan");
    expect(
      resolveSettings(folder, { profile: "Travel", album: "Japan 2027" }, [
        travel,
      ]).immich?.album,
    ).toBe("Japan 2027");
  });

  it("copies and publishes nothing without a profile", () => {
    const settings = resolveSettings("/tmp/test", {}, [travel]);
    expect(settings).toMatchObject({
      mirror: null,
      backup: null,
      immich: null,
      provider: null,
    });
  });

  it("treats a profile that was deleted as no profile", () => {
    expect(
      resolveSettings("/tmp/test", { profile: "Gone" }, [travel]).mirror,
    ).toBeNull();
  });
});
