import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { Hono } from "hono";
import {
  askRequestSchema,
  type Copies,
  cardRequestSchema,
  copiesSchema,
  type EditChat,
  type EditChatAnswer,
  type EditRequest,
  type EditsRequest,
  editChatSchema,
  editRequestSchema,
  editsRequestSchema,
  type LibrariesView,
  type LibrarySettingsRequest,
  type LibraryStatus,
  type LocationsRequest,
  type LogView,
  librarySettingsRequestSchema,
  locationsRequestSchema,
  type OneOffExportRequest,
  type OpenLibraryRequest,
  oneOffExportSchema,
  openLibraryRequestSchema,
  type PhotoDetails,
  type PhotoEdit,
  type PhotoView,
  type Preset,
  type Provider,
  pickFolderRequestSchema,
  presetSchema,
  providerSchema,
  type Rating,
  type RatingsRequest,
  ratingRequestSchema,
  ratingsRequestSchema,
  secretRequestSchema,
} from "../../shared/api.js";
import type { Edit } from "../../shared/edit.js";
import { type KeyBindings, keyBindingsSchema } from "../../shared/keys.js";
import type { Reverted } from "../domain/history.js";

export interface LibraryRoutes {
  photos(): PhotoView[];
  rate(photoId: number, rating: Rating | null): Promise<boolean>;
  rateMany(request: RatingsRequest): Promise<void>;
  setLocations(request: LocationsRequest): Promise<void>;
  edit(photoId: number): Promise<PhotoEdit | null>;
  automaticEdit(photoId: number): Promise<Edit | null>;
  discussEdit(
    photoId: number,
    chat: EditChat,
  ): Promise<EditChatAnswer | "no model" | "no photo">;
  changeEdit(photoId: number, request: EditRequest): Promise<PhotoEdit | null>;
  changeEdits(request: EditsRequest): Promise<void>;
  undo(): Reverted | null;
  redo(): Reverted | null;
  originalPreviewPath(photoId: number): Promise<string | null>;
  rawPreviewPath(photoId: number): Promise<string | null>;
  videoPath(photoId: number): string | null;
  editedPreview(
    photoId: number,
    size: "full" | "thumbnail",
  ): Promise<Buffer | null>;
  details(photoId: number): Promise<PhotoDetails | null>;
  status(): Promise<LibraryStatus>;
  startImport(card: string): Promise<"started" | "busy" | "unknown card">;
  openCard(card: string): Promise<boolean>;
  startExporting(): boolean;
  openExport(name: string): boolean;
  startExportingOnce(
    request: OneOffExportRequest,
  ): "started" | "busy" | "nothing to export";
  openOneOffExport(): boolean;
  startRefining(): boolean;
  startAsking(confirmed: number | null): "started" | "confirm" | "no model";
}

export interface LibraryManagement {
  view(): Promise<LibrariesView>;
  isBusy(): boolean;
  open(request: OpenLibraryRequest): Promise<void>;
  pickFolder(start: string | null): Promise<string | null>;
  saveLibrarySettings(request: LibrarySettingsRequest): Promise<void>;
  saveCopies(copies: Copies): Promise<void>;
  saveModel(model: Provider): Promise<void>;
  deleteModel(): Promise<void>;
  saveModelKey(secret: string | null): Promise<void>;
  savePreset(preset: Preset): Promise<void>;
  deletePreset(name: string): Promise<void>;
  saveKeys(keys: KeyBindings): Promise<void>;
}

export interface LogAccess {
  path: string;
  read(): Promise<string>;
  open(): void;
}

export interface AppDependencies {
  libraries: LibraryManagement;
  library(): LibraryRoutes | null;
  log?: LogAccess | null;
}

export function createApp({
  libraries,
  library,
  log = null,
}: AppDependencies): Hono {
  const app = new Hono();

  app.onError((error, context) => {
    console.error(`${context.req.method} ${context.req.path}`, error);
    return context.json(
      { error: error.message || "Something went wrong. Try again." },
      500,
    );
  });

  app.use("/api/*", async (context, next) => {
    const origin = context.req.header("origin");
    if (
      !isLocal(`http://${context.req.header("host") ?? ""}`) ||
      (origin !== undefined && !isLocal(origin))
    ) {
      return context.json(
        { error: "Only this computer can open Lightbox." },
        403,
      );
    }
    return next();
  });

  app.get("/api/libraries", async (context) =>
    context.json(await libraries.view()),
  );

  app.get("/api/busy", (context) => context.json({ busy: libraries.isBusy() }));

  app.get("/api/log", async (context) =>
    context.json<LogView>(
      log
        ? { path: log.path, text: await log.read() }
        : { path: null, text: "" },
    ),
  );

  app.post("/api/log/open", (context) => {
    if (log === null)
      return context.json({ error: "Nothing is logged to a file." }, 404);
    log.open();
    return context.body(null, 204);
  });

  app.post("/api/libraries/open", async (context) => {
    const request = openLibraryRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success) {
      return context.json({ error: "Choose a folder for the library." }, 400);
    }
    await libraries.open(request.data);
    return context.body(null, 204);
  });

  app.post("/api/folders/pick", async (context) => {
    const body = pickFolderRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    const start = body.success ? (body.data.start ?? null) : null;
    return context.json({ folder: await libraries.pickFolder(start) });
  });

  app.put("/api/libraries/settings", async (context) => {
    const request = librarySettingsRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success) {
      return context.json({ error: describeProblem(request.error) }, 400);
    }
    await libraries.saveLibrarySettings(request.data);
    return context.body(null, 204);
  });

  app.put("/api/copies", async (context) => {
    const copies = copiesSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!copies.success) {
      return context.json({ error: describeProblem(copies.error) }, 400);
    }
    await libraries.saveCopies(copies.data);
    return context.body(null, 204);
  });

  app.put("/api/model", async (context) => {
    const model = providerSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!model.success) {
      return context.json({ error: describeProblem(model.error) }, 400);
    }
    await libraries.saveModel(model.data);
    return context.body(null, 204);
  });

  app.delete("/api/model", async (context) => {
    await libraries.deleteModel();
    return context.body(null, 204);
  });

  app.put("/api/presets", async (context) => {
    const preset = presetSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!preset.success) {
      return context.json({ error: describeProblem(preset.error) }, 400);
    }
    await libraries.savePreset(preset.data);
    return context.body(null, 204);
  });

  app.delete("/api/presets/:name", async (context) => {
    await libraries.deletePreset(context.req.param("name"));
    return context.body(null, 204);
  });

  app.put("/api/keys", async (context) => {
    const keys = keyBindingsSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!keys.success)
      return context.json(
        { error: "Those keys are not valid. Reload and try again." },
        400,
      );
    await libraries.saveKeys(keys.data);
    return context.body(null, 204);
  });

  app.put("/api/model/key", async (context) => {
    const request = secretRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success)
      return context.json({ error: "Choose a key first." }, 400);
    await libraries.saveModelKey(request.data.secret);
    return context.body(null, 204);
  });

  app.delete("/api/model/key", async (context) => {
    await libraries.saveModelKey(null);
    return context.body(null, 204);
  });

  const routes = new Hono<{ Variables: { library: LibraryRoutes } }>();

  routes.use("*", async (context, next) => {
    const current = library();
    if (current === null) {
      return context.json({ error: "Open a library first." }, 409);
    }
    context.set("library", current);
    return next();
  });

  routes.get("/status", async (context) =>
    context.json(await context.var.library.status()),
  );

  routes.use("/photos/:id/*", async (context, next) => {
    if (!/^[1-9]\d*$/.test(context.req.param("id") ?? ""))
      return context.json(
        { error: "That is not a photo. Reload to refresh." },
        400,
      );
    await next();
  });

  routes.get("/photos", (context) =>
    context.json(context.var.library.photos()),
  );

  routes.get("/photos/:id/original", async (context) => {
    const id = Number(context.req.param("id"));
    const path = await context.var.library.originalPreviewPath(id);
    if (path === null)
      return context.json(
        { error: "That photo is not in the library. Reload to refresh." },
        404,
      );
    return jpeg(await readFile(path));
  });

  routes.get("/photos/:id/video", async (context) => {
    const id = Number(context.req.param("id"));
    const path = context.var.library.videoPath(id);
    if (path === null)
      return context.json({ error: "That video is not in the library." }, 404);
    return video(path, context.req.header("range"));
  });

  routes.get("/photos/:id/raw", async (context) => {
    const id = Number(context.req.param("id"));
    const path = await context.var.library.rawPreviewPath(id);
    if (path === null)
      return context.json({ error: "This photo has no RAW." }, 404);
    return jpeg(await readFile(path));
  });

  routes.get("/photos/:id/edited", async (context) => {
    const id = Number(context.req.param("id"));
    const size =
      context.req.query("size") === "thumbnail" ? "thumbnail" : "full";
    const contents = await context.var.library.editedPreview(id, size);
    if (contents === null)
      return context.json(
        { error: "That photo is not in the library. Reload to refresh." },
        404,
      );
    return jpeg(contents);
  });

  routes.get("/photos/:id/details", async (context) => {
    const id = Number(context.req.param("id"));
    const details = await context.var.library.details(id);
    return details === null
      ? context.json(
          { error: "That photo is not in the library. Reload to refresh." },
          404,
        )
      : context.json(details);
  });

  routes.get("/photos/:id/edit", async (context) => {
    const edit = await context.var.library.edit(
      Number(context.req.param("id")),
    );
    return edit === null
      ? context.json(
          { error: "That photo is not in the library. Reload to refresh." },
          404,
        )
      : context.json(edit);
  });

  routes.get("/photos/:id/automatic", async (context) => {
    const edit = await context.var.library.automaticEdit(
      Number(context.req.param("id")),
    );
    return edit === null
      ? context.json(
          { error: "That photo is not in the library. Reload to refresh." },
          404,
        )
      : context.json(edit);
  });

  routes.post("/photos/:id/edit/discuss", async (context) => {
    const chat = editChatSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!chat.success) {
      return context.json({ error: "Write what you want changed." }, 400);
    }
    const answer = await context.var.library.discussEdit(
      Number(context.req.param("id")),
      chat.data,
    );
    if (answer === "no model") {
      return context.json(
        { error: "No model is set up. Choose one in Model settings." },
        409,
      );
    }
    if (answer === "no photo") {
      return context.json(
        { error: "Photos without a JPEG cannot be edited." },
        404,
      );
    }
    return context.json(answer);
  });

  routes.put("/photos/:id/edit", async (context) => {
    const request = editRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success)
      return context.json(
        { error: "Could not read that edit. Reload and try again." },
        400,
      );
    const edit = await context.var.library.changeEdit(
      Number(context.req.param("id")),
      request.data,
    );
    return edit === null
      ? context.json(
          { error: "That photo is not in the library. Reload to refresh." },
          404,
        )
      : context.json(edit);
  });

  routes.put("/photos/:id/rating", async (context) => {
    const request = ratingRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success)
      return context.json(
        { error: "Could not read that rating. Reload and try again." },
        400,
      );
    const id = Number(context.req.param("id"));
    return (await context.var.library.rate(id, request.data.rating))
      ? context.body(null, 204)
      : context.json(
          { error: "That photo is not in the library. Reload to refresh." },
          404,
        );
  });

  routes.put("/edits", async (context) => {
    const request = editsRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success) {
      return context.json({ error: describeProblem(request.error) }, 400);
    }
    await context.var.library.changeEdits(request.data);
    return context.body(null, 204);
  });

  routes.put("/ratings", async (context) => {
    const request = ratingsRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success) {
      return context.json(
        { error: "Could not read those ratings. Reload and try again." },
        400,
      );
    }
    await context.var.library.rateMany(request.data);
    return context.body(null, 204);
  });

  routes.put("/locations", async (context) => {
    const request = locationsRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success) {
      return context.json(
        { error: "Could not read that location. Reload and try again." },
        400,
      );
    }
    await context.var.library.setLocations(request.data);
    return context.body(null, 204);
  });

  routes.post("/undo", (context) => {
    const reverted = context.var.library.undo();
    return reverted ? context.json(reverted) : context.body(null, 204);
  });

  routes.post("/redo", (context) => {
    const reverted = context.var.library.redo();
    return reverted ? context.json(reverted) : context.body(null, 204);
  });

  routes.post("/import", async (context) => {
    const request = cardRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success)
      return context.json({ error: "Choose a card to import." }, 400);
    const result = await context.var.library.startImport(request.data.card);
    if (result === "started") return context.body(null, 202);
    return result === "busy"
      ? context.json({ error: "An import is already running." }, 409)
      : context.json(
          { error: "That card is not connected any more. Insert it again." },
          404,
        );
  });

  routes.post("/cards/open", async (context) => {
    const request = cardRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success)
      return context.json({ error: "Choose a card to import." }, 400);
    return (await context.var.library.openCard(request.data.card))
      ? context.body(null, 204)
      : context.json(
          { error: "That card is not connected any more. Insert it again." },
          404,
        );
  });

  routes.post("/export", (context) =>
    context.var.library.startExporting()
      ? context.body(null, 202)
      : context.json(
          { error: "This library has no exports set up. Add one in Copies." },
          409,
        ),
  );

  routes.post("/export-once", async (context) => {
    const request = oneOffExportSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success) {
      return context.json(
        { error: "Choose photos, a folder and a size." },
        400,
      );
    }
    const started = context.var.library.startExportingOnce(request.data);
    if (started === "busy") {
      return context.json({ error: "Another export is still running." }, 409);
    }
    if (started === "nothing to export") {
      return context.json(
        { error: "Photos without a JPEG cannot be exported." },
        409,
      );
    }
    return context.body(null, 202);
  });

  routes.post("/export-once/open", (context) =>
    context.var.library.openOneOffExport()
      ? context.body(null, 204)
      : context.json({ error: "Nothing has been exported yet." }, 404),
  );

  routes.post("/exports/:name/open", (context) =>
    context.var.library.openExport(context.req.param("name"))
      ? context.body(null, 204)
      : context.json({ error: "That export does not exist." }, 404),
  );

  routes.post("/refine", (context) =>
    context.var.library.startRefining()
      ? context.body(null, 202)
      : context.json(
          { error: "No model is set up. Choose one in Model settings." },
          409,
        ),
  );

  routes.post("/close-calls/ask", async (context) => {
    const request = askRequestSchema.safeParse(
      await context.req.json().catch(() => null),
    );
    if (!request.success) {
      return context.json(
        { error: "Choose how many groups to ask about." },
        400,
      );
    }
    const result = context.var.library.startAsking(request.data.confirmed);
    if (result === "started") return context.body(null, 202);
    return result === "confirm"
      ? context.json(
          {
            error: "The number of groups changed. Check it and ask again.",
          },
          409,
        )
      : context.json(
          { error: "No model is set up. Choose one in Model settings." },
          409,
        );
  });

  app.route("/api", routes);

  return app;
}

function describeProblem(error: {
  issues: { path: PropertyKey[]; message: string }[];
}): string {
  return error.issues
    .map(
      (issue) =>
        `${issue.path.map(String).join(".") || "settings"}: ${issue.message}`,
    )
    .join("; ");
}

async function video(path: string, range: string | undefined) {
  const { size } = await stat(path);
  const type = /\.(mov|mp4|m4v)$/i.test(path) ? "video/mp4" : "video/x-msvideo";
  const asked = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (!asked) {
    return new Response(
      Readable.toWeb(createReadStream(path)) as ReadableStream,
      {
        headers: {
          "content-type": type,
          "content-length": String(size),
          "accept-ranges": "bytes",
        },
      },
    );
  }
  const start = asked[1]
    ? Number(asked[1])
    : Math.max(0, size - Number(asked[2]));
  const end =
    asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${size}` },
    });
  }
  return new Response(
    Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream,
    {
      status: 206,
      headers: {
        "content-type": type,
        "content-length": String(end - start + 1),
        "content-range": `bytes ${start}-${end}/${size}`,
        "accept-ranges": "bytes",
      },
    },
  );
}

function jpeg(contents: Buffer): Response {
  return new Response(new Uint8Array(contents), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=3600",
    },
  });
}

function isLocal(url: string): boolean {
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}
