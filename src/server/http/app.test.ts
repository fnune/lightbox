import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Rating } from "../../shared/api.js";
import { type AppDependencies, createApp, type LibraryRoutes } from "./app.js";

const libraries: AppDependencies["libraries"] = {
  view: async () => ({
    current: null,
    libraries: [],
    copies: { exports: [] },
    model: null,
    modelKeyStored: false,
    presets: [],
    keys: {},
  }),
  open: async () => {},
  pickFolder: async () => null,
  saveLibrarySettings: async () => {},
  saveCopies: async () => {},
  saveModel: async () => {},
  deleteModel: async () => {},
  savePreset: async () => {},
  deletePreset: async () => {},
  saveModelKey: async () => {},
  saveKeys: async () => {},
};

function setup(video: string | null = null) {
  const ratings: [number, Rating | null][] = [];
  const routes: LibraryRoutes = {
    photos: () => [],
    rate: async (id, rating) => {
      ratings.push([id, rating]);
      return id === 1;
    },
    rateMany: async () => {},
    setLocations: async () => {},
    undo: () => null,
    redo: () => null,
    edit: async () => null,
    changeEdit: async () => null,
    automaticEdit: async () => null,
    discussEdit: async () => "no model",
    changeEdits: async () => {},
    originalPreviewPath: async () => null,
    originalOrientation: async () => 1,
    editedPreview: async () => null,
    videoPath: (id) => (id === 3 ? video : null),
    startExporting: () => true,
    openExport: () => true,
    startExportingOnce: () => "started",
    openOneOffExport: () => true,
    startRefining: () => false,
    startAsking: () => "no model",
    status: async () => {
      throw new Error("not used");
    },
    startImport: async () => "started",
    openCard: async () => true,
    rawPreviewPath: async () => null,
    details: async () => null,
    dust: async () => {
      throw new Error("not used");
    },
    markDust: async () => {},
    leaveDust: async () => {},
    dustCoverage: async () => ({ photos: 0, healed: 0 }),
  };
  return { app: createApp({ libraries, library: () => routes }), ratings };
}

function rate(id: number, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost:4747/api/photos/${id}/rating`, {
    method: "PUT",
    headers: { host: "localhost:4747", ...headers },
    body: JSON.stringify(body),
  });
}

describe("the HTTP API", () => {
  it("asks for a library before anything else", async () => {
    const { app } = setup();
    const closed = createApp({ libraries, library: () => null });
    expect((await closed.request(rate(1, { rating: "yes" }))).status).toBe(409);
    expect((await app.request(rate(1, { rating: "yes" }))).status).toBe(204);
  });

  it("rates a photo", async () => {
    const { app, ratings } = setup();
    expect((await app.request(rate(1, { rating: "great" }))).status).toBe(204);
    expect(ratings).toEqual([[1, "great"]]);
  });

  it("rejects ratings it does not know", async () => {
    const { app, ratings } = setup();
    expect((await app.request(rate(1, { rating: "maybe" }))).status).toBe(400);
    expect(ratings).toEqual([]);
  });

  it("refuses requests sent by other websites", async () => {
    const { app, ratings } = setup();
    const request = rate(
      1,
      { rating: "no" },
      { origin: "https://example.com" },
    );
    expect((await app.request(request)).status).toBe(403);
    expect(ratings).toEqual([]);
  });

  it("serves a video in the ranges a player asks for", async () => {
    const folder = await mkdtemp(join(tmpdir(), "lightbox-video-"));
    const path = join(folder, "DSCF0003.mov");
    await writeFile(path, "0123456789");
    const { app } = setup(path);
    const get = (range?: string) =>
      app.request(
        new Request("http://localhost:4747/api/photos/3/video", {
          headers: { host: "localhost:4747", ...(range ? { range } : {}) },
        }),
      );
    const whole = await get();
    expect(whole.status).toBe(200);
    expect(await whole.text()).toBe("0123456789");
    const middle = await get("bytes=2-4");
    expect(middle.status).toBe(206);
    expect(middle.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(await middle.text()).toBe("234");
    expect(await (await get("bytes=7-")).text()).toBe("789");
    expect(await (await get("bytes=-2")).text()).toBe("89");
    expect((await get("bytes=10-")).status).toBe(416);
    await rm(folder, { recursive: true });
  });

  it("refuses a foreign name that resolves to this computer", async () => {
    const { app } = setup();
    const request = rate(1, { rating: "no" }, { host: "example.com" });
    expect((await app.request(request)).status).toBe(403);
  });

  it("refuses copies that give two exports one name", async () => {
    const { app } = setup();
    const target = { longestSide: null, quality: 90 };
    const response = await app.request(
      new Request("http://localhost:4747/api/copies", {
        method: "PUT",
        headers: { host: "localhost:4747" },
        body: JSON.stringify({
          exports: [
            { name: "Web", folder: "/a", ...target },
            { name: "Web", folder: "/b", ...target },
          ],
        }),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: expect.stringContaining("Give each export its own name"),
    });
  });
});
