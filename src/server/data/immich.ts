import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { type Gallery, GalleryUnreachable } from "../domain/publisher.js";
import type { Secret } from "./secret.js";

const uploadSchema = z.object({
  id: z.string(),
  status: z.enum(["created", "duplicate"]),
});
const albumSchema = z.object({ id: z.string(), albumName: z.string() });
const addedSchema = z.array(
  z.object({ success: z.boolean(), error: z.string().optional() }),
);
const uploadTimeout = 10 * 60_000;

export function immichGallery(url: string, key: Secret): Gallery {
  const albums = new Map<string, string>();

  async function send(
    method: string,
    path: string,
    body?: FormData | object,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const apiKey = await key();
    const isForm = body instanceof FormData;
    let response: Response;
    try {
      response = await fetch(`${url.replace(/\/$/, "")}/api${path}`, {
        method,
        headers: {
          accept: "application/json",
          "x-api-key": apiKey,
          ...(body && !isForm ? { "content-type": "application/json" } : {}),
          ...headers,
        },
        body: body === undefined ? null : isForm ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(uploadTimeout),
      });
    } catch (error) {
      throw new GalleryUnreachable(`Could not reach ${url}`, { cause: error });
    }
    if ([502, 503, 504].includes(response.status)) {
      throw new GalleryUnreachable(`${url} is not available right now`);
    }
    if (!response.ok) {
      const reason = (await response.text()).slice(0, 300);
      throw new Error(
        `Immich refused ${method} ${path} (${response.status}): ${reason}`,
      );
    }
    return response;
  }

  async function albumId(name: string): Promise<string> {
    const known = albums.get(name);
    if (known !== undefined) return known;
    const query = new URLSearchParams({ name, isOwned: "true" });
    const found = z
      .array(albumSchema)
      .parse(await (await send("GET", `/albums?${query}`)).json())
      .find((album) => album.albumName === name);
    const album =
      found ??
      albumSchema.parse(
        await (await send("POST", "/albums", { albumName: name })).json(),
      );
    albums.set(name, album.id);
    return album.id;
  }

  return {
    async upload(path, { name, takenAt, isFavorite }) {
      const contents = await readFile(path);
      const time = takenAt === null ? new Date() : new Date(`${takenAt}Z`);
      const form = new FormData();
      form.set("assetData", new Blob([new Uint8Array(contents)]), name);
      form.set("filename", name);
      form.set("fileCreatedAt", time.toISOString());
      form.set("fileModifiedAt", time.toISOString());
      form.set("isFavorite", String(isFavorite));
      const checksum = createHash("sha1").update(contents).digest("hex");
      const response = await send("POST", "/assets", form, {
        "x-immich-checksum": checksum,
      });
      const { id, status } = uploadSchema.parse(await response.json());
      return { assetId: id, isNew: status === "created" };
    },

    async setFavorite(assetId, isFavorite) {
      await send("PUT", `/assets/${assetId}`, { isFavorite });
    },

    async addToAlbum(album, assetId) {
      const id = await albumId(album);
      const response = await send("PUT", `/albums/${id}/assets`, {
        ids: [assetId],
      });
      const [result] = addedSchema.parse(await response.json());
      if (result && !result.success && result.error !== "duplicate") {
        throw new Error(
          `Immich did not add the photo to ${album}: ${result.error ?? "no reason given"}`,
        );
      }
    },

    async moveToTrash(assetId) {
      await send("DELETE", "/assets", { ids: [assetId], force: false });
    },
  };
}
