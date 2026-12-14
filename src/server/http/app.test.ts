import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Rating } from "../../shared/api.js";
import { untouched } from "../../shared/edit.js";
import { type AppDependencies, createApp, type LibraryRoutes } from "./app.js";

const libraries: AppDependencies["libraries"] = {
  view: async () => ({
    current: null,
    home: "/home/someone",
    libraries: [],
    copies: { exports: [] },
    model: null,
    modelKeyStored: false,
    presets: [],
    keys: {},
    managedSettings: null,
  }),
  isBusy: () => false,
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

function setup(
  video: string | null = null,
  changes: Partial<LibraryRoutes> = {},
  appChanges: Partial<AppDependencies> = {},
) {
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
    ...changes,
  };
  return {
    app: createApp({ libraries, library: () => routes, ...appChanges }),
    ratings,
  };
}

function rate(
  id: number | string,
  body: unknown,
  headers: Record<string, string> = {},
) {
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

  it("answers a photo address without a number as a bad request", async () => {
    const { app, ratings } = setup();
    for (const id of ["abc", "0", "1.5", "-1"]) {
      const response = await app.request(rate(id, { rating: "yes" }));
      expect(response.status).toBe(400);
    }
    expect(ratings).toEqual([]);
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

const origin = "http://localhost:4747";

function call(
  app: Hono,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return app.request(
    new Request(`${origin}${path}`, {
      method,
      headers: { host: "localhost:4747", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

function recordingLibraries() {
  const calls: [string, unknown][] = [];
  const record =
    (name: string) =>
    async (...args: unknown[]) => {
      calls.push([name, args.length === 1 ? args[0] : args]);
    };
  const recorded: AppDependencies["libraries"] = {
    ...libraries,
    open: record("open"),
    saveLibrarySettings: record("saveLibrarySettings"),
    saveCopies: record("saveCopies"),
    saveModel: record("saveModel"),
    deleteModel: record("deleteModel"),
    saveModelKey: record("saveModelKey"),
    savePreset: record("savePreset"),
    deletePreset: record("deletePreset"),
    saveKeys: record("saveKeys"),
    pickFolder: async (start) => {
      calls.push(["pickFolder", start]);
      return "/chosen";
    },
  };
  return {
    calls,
    app: createApp({ libraries: recorded, library: () => null }),
  };
}

describe("the HTTP API for libraries and settings", () => {
  it("lists libraries and says whether the app is busy", async () => {
    const { app } = setup();
    expect(
      await (await call(app, "GET", "/api/libraries")).json(),
    ).toMatchObject({
      home: "/home/someone",
    });
    expect(await (await call(app, "GET", "/api/busy")).json()).toEqual({
      busy: false,
    });
  });

  it("opens a library with its settings", async () => {
    const { app, calls } = recordingLibraries();
    const request = { folder: "/photos", makesCopies: false };
    expect(
      (await call(app, "POST", "/api/libraries/open", request)).status,
    ).toBe(204);
    expect(calls).toEqual([["open", request]]);
  });

  it("asks for a folder when a library to open is not an absolute path", async () => {
    const { app, calls } = recordingLibraries();
    const response = await call(app, "POST", "/api/libraries/open", {
      folder: "photos",
      makesCopies: true,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Choose a folder for the library.",
    });
    expect(calls).toEqual([]);
  });

  it("treats a body that is not JSON as a bad request, not a crash", async () => {
    const { app } = recordingLibraries();
    const response = await app.request(
      new Request(`${origin}/api/libraries/open`, {
        method: "POST",
        headers: { host: "localhost:4747" },
        body: "{not json",
      }),
    );
    expect(response.status).toBe(400);
  });

  it("picks a folder starting where the person asked, or nowhere", async () => {
    const { app, calls } = recordingLibraries();
    const picked = await call(app, "POST", "/api/folders/pick", {
      start: "/media",
    });
    expect(await picked.json()).toEqual({ folder: "/chosen" });
    await call(app, "POST", "/api/folders/pick", {});
    await call(app, "POST", "/api/folders/pick");
    expect(calls).toEqual([
      ["pickFolder", "/media"],
      ["pickFolder", null],
      ["pickFolder", null],
    ]);
  });

  it("saves the settings of a library", async () => {
    const { app, calls } = recordingLibraries();
    const request = { folder: "/photos", makesCopies: true };
    expect(
      (await call(app, "PUT", "/api/libraries/settings", request)).status,
    ).toBe(204);
    expect(calls).toEqual([["saveLibrarySettings", request]]);
  });

  it("names the setting that is wrong when library settings are refused", async () => {
    const { app, calls } = recordingLibraries();
    const response = await call(app, "PUT", "/api/libraries/settings", {
      folder: "photos",
      makesCopies: true,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: expect.stringMatching(/^folder: /),
    });
    expect(calls).toEqual([]);
  });

  it("saves copies", async () => {
    const { app, calls } = recordingLibraries();
    const copies = { mirror: "/disk", exports: [] };
    expect((await call(app, "PUT", "/api/copies", copies)).status).toBe(204);
    expect(calls).toEqual([["saveCopies", copies]]);
  });

  it("saves a model and deletes it", async () => {
    const { app, calls } = recordingLibraries();
    const model = { type: "anthropic", model: "a-model" };
    expect((await call(app, "PUT", "/api/model", model)).status).toBe(204);
    expect((await call(app, "DELETE", "/api/model")).status).toBe(204);
    expect(calls).toEqual([
      ["saveModel", model],
      ["deleteModel", []],
    ]);
  });

  it("refuses a model of a kind it does not know", async () => {
    const { app, calls } = recordingLibraries();
    const response = await call(app, "PUT", "/api/model", { type: "other" });
    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("saves the key of a model and removes it", async () => {
    const { app, calls } = recordingLibraries();
    expect(
      (await call(app, "PUT", "/api/model/key", { secret: " sk-1 " })).status,
    ).toBe(204);
    expect((await call(app, "DELETE", "/api/model/key")).status).toBe(204);
    expect(calls).toEqual([
      ["saveModelKey", "sk-1"],
      ["saveModelKey", null],
    ]);
  });

  it("asks for a key when the one sent is blank", async () => {
    const { app, calls } = recordingLibraries();
    const response = await call(app, "PUT", "/api/model/key", { secret: "  " });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Choose a key first." });
    expect(calls).toEqual([]);
  });

  it("saves a preset and deletes one by a name with spaces", async () => {
    const { app, calls } = recordingLibraries();
    const preset = { name: "Warm light", values: { warmth: 0.5 } };
    expect((await call(app, "PUT", "/api/presets", preset)).status).toBe(204);
    expect(
      (await call(app, "DELETE", "/api/presets/Warm%20light")).status,
    ).toBe(204);
    expect(calls).toEqual([
      ["savePreset", preset],
      ["deletePreset", "Warm light"],
    ]);
  });

  it("refuses a preset without a name", async () => {
    const { app } = recordingLibraries();
    const response = await call(app, "PUT", "/api/presets", {
      name: " ",
      values: {},
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: expect.stringMatching(/^name: /),
    });
  });

  it("saves key bindings and refuses ones it cannot read", async () => {
    const { app, calls } = recordingLibraries();
    expect((await call(app, "PUT", "/api/keys", {})).status).toBe(204);
    expect(calls).toEqual([["saveKeys", {}]]);
    const refused = await call(app, "PUT", "/api/keys", ["x"]);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({
      error: "Those keys are not valid. Reload and try again.",
    });
  });
});

describe("the HTTP API for the log", () => {
  it("has no log file to show or open when none is kept", async () => {
    const { app } = setup();
    expect(await (await call(app, "GET", "/api/log")).json()).toEqual({
      path: null,
      text: "",
    });
    const opened = await call(app, "POST", "/api/log/open");
    expect(opened.status).toBe(404);
    expect(await opened.json()).toEqual({
      error: "Nothing is logged to a file.",
    });
  });

  it("shows the log and opens its file", async () => {
    let opens = 0;
    const log = {
      path: "/state/lightbox.log",
      read: async () => "started",
      open: () => {
        opens += 1;
      },
    };
    const { app } = setup(null, {}, { log });
    expect(await (await call(app, "GET", "/api/log")).json()).toEqual({
      path: "/state/lightbox.log",
      text: "started",
    });
    expect((await call(app, "POST", "/api/log/open")).status).toBe(204);
    expect(opens).toBe(1);
  });
});

describe("the HTTP API when something fails", () => {
  async function failing(error: Error) {
    const broken = createApp({
      libraries: {
        ...libraries,
        view: async () => {
          throw error;
        },
      },
      library: () => null,
    });
    const { error: logged } = console;
    const seen: unknown[][] = [];
    console.error = (...args: unknown[]) => {
      seen.push(args);
    };
    try {
      return { response: await call(broken, "GET", "/api/libraries"), seen };
    } finally {
      console.error = logged;
    }
  }

  it("answers with the message of the error and logs the request", async () => {
    const { response, seen } = await failing(new Error("The disk is full"));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "The disk is full" });
    expect(seen[0]?.[0]).toBe("GET /api/libraries");
  });

  it("tells the person to try again when the error has no message", async () => {
    const { response } = await failing(new Error(""));
    expect(await response.json()).toEqual({
      error: "Something went wrong. Try again.",
    });
  });
});

describe("the HTTP API for photos", () => {
  const closed = createApp({ libraries, library: () => null });

  it.each([
    ["GET", "/api/status"],
    ["GET", "/api/photos"],
    ["GET", "/api/photos/1/original"],
    ["GET", "/api/photos/1/details"],
    ["PUT", "/api/edits"],
    ["PUT", "/api/ratings"],
    ["POST", "/api/undo"],
    ["POST", "/api/import"],
    ["POST", "/api/export"],
    ["POST", "/api/refine"],
  ])("asks for a library before %s %s", async (method, path) => {
    const response = await call(
      closed,
      method,
      path,
      method === "GET" ? undefined : {},
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Open a library first." });
  });

  it("lists the photos and the status of the library", async () => {
    const status = { name: "library" } as never;
    const { app } = setup(null, { status: async () => status });
    expect(await (await call(app, "GET", "/api/photos")).json()).toEqual([]);
    expect(await (await call(app, "GET", "/api/status")).json()).toEqual(
      status,
    );
  });

  describe("previews", () => {
    let folder = "";
    const contents = Buffer.from("not really a jpeg");

    async function previews() {
      folder = await mkdtemp(join(tmpdir(), "lightbox-previews-"));
      const path = join(folder, "preview.jpg");
      await writeFile(path, contents);
      return path;
    }

    it("serves the original and the RAW preview as JPEGs the browser may keep", async () => {
      const path = await previews();
      const { app } = setup(null, {
        originalPreviewPath: async (id) => (id === 1 ? path : null),
        rawPreviewPath: async (id) => (id === 1 ? path : null),
      });
      for (const kind of ["original", "raw"]) {
        const response = await call(app, "GET", `/api/photos/1/${kind}`);
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("image/jpeg");
        expect(response.headers.get("cache-control")).toBe(
          "private, max-age=3600",
        );
        expect(Buffer.from(await response.arrayBuffer())).toEqual(contents);
      }
      await rm(folder, { recursive: true });
    });

    it("says which preview is missing", async () => {
      const { app } = setup();
      const original = await call(app, "GET", "/api/photos/9/original");
      expect(original.status).toBe(404);
      expect(await original.json()).toEqual({
        error: "That photo is not in the library. Reload to refresh.",
      });
      const raw = await call(app, "GET", "/api/photos/9/raw");
      expect(raw.status).toBe(404);
      expect(await raw.json()).toEqual({ error: "This photo has no RAW." });
    });

    it("renders the edited preview in full unless a thumbnail is asked for", async () => {
      const sizes: string[] = [];
      const { app } = setup(null, {
        editedPreview: async (_, size) => {
          sizes.push(size);
          return contents;
        },
      });
      await call(app, "GET", "/api/photos/1/edited");
      await call(app, "GET", "/api/photos/1/edited?size=thumbnail");
      await call(app, "GET", "/api/photos/1/edited?size=huge");
      expect(sizes).toEqual(["full", "thumbnail", "full"]);
    });

    it("says when the photo to preview is not in the library", async () => {
      const { app } = setup();
      expect((await call(app, "GET", "/api/photos/1/edited")).status).toBe(404);
    });
  });

  describe("videos", () => {
    it("says when a photo has no video", async () => {
      const { app } = setup();
      const response = await call(app, "GET", "/api/photos/9/video");
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: "That video is not in the library.",
      });
    });

    it.each([
      ["DSCF0003.mov", "video/mp4"],
      ["DSCF0003.MP4", "video/mp4"],
      ["DSCF0003.m4v", "video/mp4"],
      ["DSCF0003.avi", "video/x-msvideo"],
    ])("serves %s as %s", async (name, type) => {
      const folder = await mkdtemp(join(tmpdir(), "lightbox-video-"));
      const path = join(folder, name);
      await writeFile(path, "0123456789");
      const { app } = setup(path);
      const response = await call(app, "GET", "/api/photos/3/video");
      expect(response.headers.get("content-type")).toBe(type);
      expect(response.headers.get("accept-ranges")).toBe("bytes");
      expect(response.headers.get("content-length")).toBe("10");
      await response.arrayBuffer();
      await rm(folder, { recursive: true });
    });

    it("answers a range that runs past the end with what is left, and ignores a range it cannot read", async () => {
      const folder = await mkdtemp(join(tmpdir(), "lightbox-video-"));
      const path = join(folder, "DSCF0003.mov");
      await writeFile(path, "0123456789");
      const { app } = setup(path);
      const get = (range: string) =>
        call(app, "GET", "/api/photos/3/video", undefined, { range });
      const past = await get("bytes=5-100");
      expect(past.status).toBe(206);
      expect(past.headers.get("content-range")).toBe("bytes 5-9/10");
      expect(await past.text()).toBe("56789");
      const tail = await get("bytes=-100");
      expect(tail.headers.get("content-range")).toBe("bytes 0-9/10");
      await tail.arrayBuffer();
      const unreadable = await get("items=1-2");
      expect(unreadable.status).toBe(200);
      expect(await unreadable.text()).toBe("0123456789");
      const backwards = await get("bytes=5-2");
      expect(backwards.status).toBe(416);
      expect(backwards.headers.get("content-range")).toBe("bytes */10");
      await rm(folder, { recursive: true });
    });
  });

  describe("details and edits", () => {
    const missing = {
      error: "That photo is not in the library. Reload to refresh.",
    };
    const edit = { source: "manual" as const, edit: untouched };

    it("shows the details of a photo, or says it is gone", async () => {
      const details = {
        camera: "Fujifilm X-T5",
        lens: null,
        aperture: 2,
        exposureTime: null,
        iso: 200,
        focalLength: null,
        latitude: null,
        longitude: null,
      };
      const { app } = setup(null, {
        details: async (id) => (id === 1 ? details : null),
      });
      expect(
        await (await call(app, "GET", "/api/photos/1/details")).json(),
      ).toEqual(details);
      const gone = await call(app, "GET", "/api/photos/2/details");
      expect(gone.status).toBe(404);
      expect(await gone.json()).toEqual(missing);
    });

    it("shows the edit of a photo and the one chosen automatically", async () => {
      const { app } = setup(null, {
        edit: async (id) => (id === 1 ? edit : null),
        automaticEdit: async (id) => (id === 1 ? untouched : null),
      });
      expect(
        await (await call(app, "GET", "/api/photos/1/edit")).json(),
      ).toEqual(edit);
      expect(
        await (await call(app, "GET", "/api/photos/1/automatic")).json(),
      ).toEqual(untouched);
      expect((await call(app, "GET", "/api/photos/2/edit")).status).toBe(404);
      expect((await call(app, "GET", "/api/photos/2/automatic")).status).toBe(
        404,
      );
    });

    it("changes the edit of a photo", async () => {
      const changes: [number, unknown][] = [];
      const { app } = setup(null, {
        changeEdit: async (id, request) => {
          changes.push([id, request]);
          return id === 1 ? edit : null;
        },
      });
      const request = { source: "manual", edit: untouched };
      expect(
        await (await call(app, "PUT", "/api/photos/1/edit", request)).json(),
      ).toEqual(edit);
      expect(
        (await call(app, "PUT", "/api/photos/2/edit", { source: "original" }))
          .status,
      ).toBe(404);
      expect(changes).toEqual([
        [1, request],
        [2, { source: "original" }],
      ]);
    });

    it("refuses an edit of a source it does not know", async () => {
      const { app } = setup();
      const response = await call(app, "PUT", "/api/photos/1/edit", {
        source: "magic",
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Could not read that edit. Reload and try again.",
      });
    });

    it("changes the edits of many photos at once", async () => {
      const seen: unknown[] = [];
      const { app } = setup(null, {
        changeEdits: async (request) => {
          seen.push(request);
        },
      });
      const response = await call(app, "PUT", "/api/edits", {
        photoIds: [1, 2],
        changes: { exposure: 0.5 },
      });
      expect(response.status).toBe(204);
      expect(seen).toEqual([
        { photoIds: [1, 2], automatic: false, changes: { exposure: 0.5 } },
      ]);
    });

    it("says what is wrong with edits it refuses", async () => {
      const { app } = setup();
      const response = await call(app, "PUT", "/api/edits", {
        photoIds: [],
        changes: {},
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: expect.stringMatching(/^photoIds: /),
      });
    });
  });

  describe("discussing an edit", () => {
    const chat = {
      edit: untouched,
      messages: [{ from: "person", text: "Make it warmer" }],
    };

    it("asks for a message before it asks the model", async () => {
      const { app } = setup();
      const response = await call(app, "POST", "/api/photos/1/edit/discuss", {
        ...chat,
        messages: [],
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Write what you want changed.",
      });
    });

    it("sends people to the model settings when no model is set up", async () => {
      const { app } = setup();
      const response = await call(
        app,
        "POST",
        "/api/photos/1/edit/discuss",
        chat,
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "No model is set up. Choose one in Model settings.",
      });
    });

    it("explains that a photo without a JPEG cannot be edited", async () => {
      const { app } = setup(null, { discussEdit: async () => "no photo" });
      const response = await call(
        app,
        "POST",
        "/api/photos/1/edit/discuss",
        chat,
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: "Photos without a JPEG cannot be edited.",
      });
    });

    it("returns the reply of the model with the edit it chose", async () => {
      const answer = { reply: "Warmer.", edit: untouched };
      const asked: [number, unknown][] = [];
      const { app } = setup(null, {
        discussEdit: async (id, sent) => {
          asked.push([id, sent]);
          return answer;
        },
      });
      const response = await call(
        app,
        "POST",
        "/api/photos/4/edit/discuss",
        chat,
      );
      expect(await response.json()).toEqual(answer);
      expect(asked).toEqual([[4, chat]]);
    });
  });

  describe("ratings, locations and history", () => {
    it("says when a photo to rate is not in the library", async () => {
      const { app } = setup();
      const response = await call(app, "PUT", "/api/photos/2/rating", {
        rating: null,
      });
      expect(response.status).toBe(404);
    });

    it("refuses a rating without the rating key", async () => {
      const { app, ratings } = setup();
      expect((await call(app, "PUT", "/api/photos/1/rating", {})).status).toBe(
        400,
      );
      expect(ratings).toEqual([]);
    });

    it("rates many photos under one label", async () => {
      const seen: unknown[] = [];
      const { app } = setup(null, {
        rateMany: async (request) => {
          seen.push(request);
        },
      });
      const request = {
        label: "Rate 2 photos",
        ratings: [
          { photoId: 1, rating: "yes" },
          { photoId: 2, rating: null },
        ],
      };
      expect((await call(app, "PUT", "/api/ratings", request)).status).toBe(
        204,
      );
      expect(seen).toEqual([request]);
    });

    it("refuses many ratings with none in them", async () => {
      const { app } = setup();
      const response = await call(app, "PUT", "/api/ratings", {
        label: "Rate",
        ratings: [],
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Could not read those ratings. Reload and try again.",
      });
    });

    it("sets and clears the location of photos", async () => {
      const seen: unknown[] = [];
      const { app } = setup(null, {
        setLocations: async (request) => {
          seen.push(request);
        },
      });
      const placed = {
        photoIds: [1],
        location: { latitude: 41.5, longitude: 2.25 },
      };
      const cleared = { photoIds: [1], location: null };
      expect((await call(app, "PUT", "/api/locations", placed)).status).toBe(
        204,
      );
      expect((await call(app, "PUT", "/api/locations", cleared)).status).toBe(
        204,
      );
      expect(seen).toEqual([placed, cleared]);
    });

    it("refuses a latitude beyond the poles", async () => {
      const { app } = setup();
      const response = await call(app, "PUT", "/api/locations", {
        photoIds: [1],
        location: { latitude: 91, longitude: 0 },
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Could not read that location. Reload and try again.",
      });
    });

    it("answers undo and redo with what was reverted, or with nothing to revert", async () => {
      const reverted = { label: "Rate 2 photos", photoIds: [1, 2] };
      const { app } = setup(null, { undo: () => reverted, redo: () => null });
      expect(await (await call(app, "POST", "/api/undo")).json()).toEqual(
        reverted,
      );
      expect((await call(app, "POST", "/api/redo")).status).toBe(204);
      const { app: other } = setup(null, {
        undo: () => null,
        redo: () => reverted,
      });
      expect((await call(other, "POST", "/api/undo")).status).toBe(204);
      expect(await (await call(other, "POST", "/api/redo")).json()).toEqual(
        reverted,
      );
    });
  });

  describe("importing", () => {
    it("starts an import of a card", async () => {
      const cards: string[] = [];
      const { app } = setup(null, {
        startImport: async (card) => {
          cards.push(card);
          return "started";
        },
      });
      expect(
        (await call(app, "POST", "/api/import", { card: "/media/card" }))
          .status,
      ).toBe(202);
      expect(cards).toEqual(["/media/card"]);
    });

    it.each([
      ["busy", 409, "An import is already running."],
      [
        "unknown card",
        404,
        "That card is not connected any more. Insert it again.",
      ],
    ] as const)("answers %s with %i", async (result, status, error) => {
      const { app } = setup(null, { startImport: async () => result });
      const response = await call(app, "POST", "/api/import", { card: "/c" });
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error });
    });

    it("asks for a card before importing", async () => {
      const { app } = setup();
      const response = await call(app, "POST", "/api/import", {});
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Choose a card to import.",
      });
    });

    it("opens a card that is connected and says when it is not", async () => {
      const { app } = setup(null, { openCard: async (card) => card === "/c" });
      expect(
        (await call(app, "POST", "/api/cards/open", { card: "/c" })).status,
      ).toBe(204);
      expect(
        (await call(app, "POST", "/api/cards/open", { card: "/d" })).status,
      ).toBe(404);
      expect((await call(app, "POST", "/api/cards/open", {})).status).toBe(400);
    });
  });

  describe("exporting", () => {
    it("starts the exports of the library, or points to Copies when it has none", async () => {
      const { app } = setup();
      expect((await call(app, "POST", "/api/export")).status).toBe(202);
      const { app: none } = setup(null, { startExporting: () => false });
      const response = await call(none, "POST", "/api/export");
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "This library has no exports set up. Add one in Copies.",
      });
    });

    const request = {
      photoIds: [1],
      folder: "/out",
      longestSide: null,
      quality: 90,
    };

    it("starts a one-off export", async () => {
      const seen: unknown[] = [];
      const { app } = setup(null, {
        startExportingOnce: (sent) => {
          seen.push(sent);
          return "started";
        },
      });
      expect(
        (await call(app, "POST", "/api/export-once", request)).status,
      ).toBe(202);
      expect(seen).toEqual([request]);
    });

    it.each([
      ["busy", "Another export is still running."],
      ["nothing to export", "Photos without a JPEG cannot be exported."],
    ] as const)(
      "answers a one-off export that is %s",
      async (result, error) => {
        const { app } = setup(null, { startExportingOnce: () => result });
        const response = await call(app, "POST", "/api/export-once", request);
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({ error });
      },
    );

    it("asks for photos, a folder and a size before a one-off export", async () => {
      const { app } = setup();
      const response = await call(app, "POST", "/api/export-once", {
        ...request,
        folder: "out",
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Choose photos, a folder and a size.",
      });
    });

    it("opens the folder of the last one-off export, if there was one", async () => {
      const { app } = setup();
      expect((await call(app, "POST", "/api/export-once/open")).status).toBe(
        204,
      );
      const { app: none } = setup(null, { openOneOffExport: () => false });
      const response = await call(none, "POST", "/api/export-once/open");
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: "Nothing has been exported yet.",
      });
    });

    it("opens an export by a name with spaces, and says when it does not exist", async () => {
      const names: string[] = [];
      const { app } = setup(null, {
        openExport: (name) => {
          names.push(name);
          return name === "Web photos";
        },
      });
      expect(
        (await call(app, "POST", "/api/exports/Web%20photos/open")).status,
      ).toBe(204);
      const response = await call(app, "POST", "/api/exports/Print/open");
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: "That export does not exist.",
      });
      expect(names).toEqual(["Web photos", "Print"]);
    });
  });

  describe("the model", () => {
    it("starts refining, or sends people to the model settings", async () => {
      const { app } = setup(null, { startRefining: () => true });
      expect((await call(app, "POST", "/api/refine")).status).toBe(202);
      const { app: none } = setup();
      const response = await call(none, "POST", "/api/refine");
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "No model is set up. Choose one in Model settings.",
      });
    });

    it("passes on how many groups the person confirmed", async () => {
      const seen: (number | null)[] = [];
      const { app } = setup(null, {
        startAsking: (confirmed) => {
          seen.push(confirmed);
          return "started";
        },
      });
      expect(
        (await call(app, "POST", "/api/close-calls/ask", { confirmed: 3 }))
          .status,
      ).toBe(202);
      expect(
        (await call(app, "POST", "/api/close-calls/ask", { confirmed: null }))
          .status,
      ).toBe(202);
      expect(seen).toEqual([3, null]);
    });

    it("asks the person to check when the number of groups changed", async () => {
      const { app } = setup(null, { startAsking: () => "confirm" });
      const response = await call(app, "POST", "/api/close-calls/ask", {
        confirmed: 3,
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "The number of groups changed. Check it and ask again.",
      });
    });

    it("sends people to the model settings when there is no model to ask", async () => {
      const { app } = setup();
      const response = await call(app, "POST", "/api/close-calls/ask", {
        confirmed: null,
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "No model is set up. Choose one in Model settings.",
      });
    });

    it("refuses a negative number of groups", async () => {
      const { app } = setup();
      const response = await call(app, "POST", "/api/close-calls/ask", {
        confirmed: -1,
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Choose how many groups to ask about.",
      });
    });
  });
});
