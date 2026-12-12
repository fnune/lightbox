import { describe, expect, it } from "vitest";
import type { Rating } from "../../shared/api.js";
import { type AppDependencies, createApp, type LibraryRoutes } from "./app.js";

const libraries: AppDependencies["libraries"] = {
  view: async () => ({
    current: null,
    libraries: [],
    profiles: [],
    presets: [],
    storedSecrets: {},
    keys: {},
  }),
  open: async () => {},
  pickFolder: async () => null,
  saveProfile: async () => {},
  deleteProfile: async () => {},
  savePreset: async () => {},
  deletePreset: async () => {},
  saveSecret: async () => {},
  saveKeys: async () => {},
};

function setup() {
  const ratings: [number, Rating | null][] = [];
  const routes: LibraryRoutes = {
    photos: () => [],
    rate: async (id, rating) => {
      ratings.push([id, rating]);
      return id === 1;
    },
    rateMany: async () => {},
    undo: () => null,
    redo: () => null,
    edit: async () => null,
    changeEdit: async () => null,
    automaticEdit: async () => null,
    changeEdits: async () => {},
    originalPreviewPath: async () => null,
    editedPreview: async () => null,
    startExporting: () => true,
    openExport: () => true,
    startPublishing: () => false,
    startRefining: () => false,
    startAsking: () => "no model",
    status: async () => {
      throw new Error("not used");
    },
    startImport: async () => "started",
    openCard: async () => true,
    rawPreviewPath: async () => null,
    details: async () => null,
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

  it("refuses a foreign name that resolves to this computer", async () => {
    const { app } = setup();
    const request = rate(1, { rating: "no" }, { host: "example.com" });
    expect((await app.request(request)).status).toBe(403);
  });
});
