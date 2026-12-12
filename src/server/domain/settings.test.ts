import { describe, expect, it } from "vitest";
import type { Copies, Provider } from "../../shared/api.js";
import { resolveSettings } from "./settings.js";

const copies: Copies = {
  mirror: "/run/media/fausto/T7/Photos",
  exports: [
    {
      name: "Full",
      folder: "/home/fausto/Exports",
      longestSide: null,
      quality: 95,
    },
  ],
};

const ollama: Provider = {
  type: "openai-compatible",
  baseUrl: "http://localhost:11434/v1",
  model: "qwen2.5vl:3b",
};

describe("resolveSettings", () => {
  it("puts each library in its own folder of the global copies", () => {
    const settings = resolveSettings(
      "/home/fausto/Pictures/Japan",
      { makesCopies: true },
      { copies },
    );
    expect(settings.mirror).toBe("/run/media/fausto/T7/Photos/Japan");
    expect(settings.exports[0]?.folder).toBe("/home/fausto/Exports/Japan");
    expect(settings.exports[0]?.root).toBe("/home/fausto/Exports");
  });

  it("copies and exports nothing for a library that does not make copies", () => {
    const settings = resolveSettings(
      "/tmp/test",
      { makesCopies: false },
      { copies, model: ollama },
    );
    expect(settings).toMatchObject({ mirror: null, exports: [] });
  });

  it("copies only to the places that are set", () => {
    const settings = resolveSettings(
      "/tmp/test",
      { makesCopies: true },
      { copies: { exports: [] } },
    );
    expect(settings).toMatchObject({ mirror: null, exports: [] });
  });

  it("uses the global model whether or not the library makes copies", () => {
    for (const makesCopies of [true, false]) {
      expect(
        resolveSettings("/tmp/test", { makesCopies }, { copies, model: ollama })
          .provider,
      ).toEqual(ollama);
    }
  });

  it("has no model until one is set", () => {
    expect(
      resolveSettings("/tmp/test", { makesCopies: true }, { copies }).provider,
    ).toBeNull();
  });
});
