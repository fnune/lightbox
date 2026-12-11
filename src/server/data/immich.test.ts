import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GalleryUnreachable } from "../domain/publisher.js";
import { immichGallery } from "./immich.js";

interface Received {
  method: string;
  url: string;
  key: string | undefined;
  body: string;
}

let server: Server;
let url: string;
let received: Received[];
let answers: Record<string, [number, unknown]>;
let directory: string;

beforeEach(async () => {
  received = [];
  answers = {};
  directory = await mkdtemp(join(tmpdir(), "lightbox-"));
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const { method = "", url: path = "" } = request;
    received.push({
      method,
      url: path,
      key: request.headers["x-api-key"]?.toString(),
      body: Buffer.concat(chunks).toString("latin1"),
    });
    const [status, body] = answers[`${method} ${path.split("?")[0]}`] ?? [
      404,
      {},
    ];
    response.writeHead(status, { "content-type": "application/json" });
    response.end(status === 204 ? undefined : JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  server.close();
  await rm(directory, { recursive: true, force: true });
});

const key = async () => "secret";

describe("immichGallery", () => {
  it("uploads with the original name and the favorite mark", async () => {
    answers["POST /api/assets"] = [201, { id: "a", status: "created" }];
    const path = join(directory, "photo.jpg");
    await writeFile(path, "pixels");
    const result = await immichGallery(url, key).upload(path, {
      name: "DSCF0001.jpg",
      takenAt: "2027-01-03T10:00:00",
      isFavorite: true,
    });
    expect(result).toEqual({ assetId: "a", isNew: true });
    expect(received[0]?.key).toBe("secret");
    expect(received[0]?.body).toContain('filename="DSCF0001.jpg"');
    expect(received[0]?.body).toContain("2027-01-03T10:00:00.000Z");
    expect(received[0]?.body).toMatch(/name="isFavorite"\r\n\r\ntrue/);
  });

  it("creates the album once and only if it is missing", async () => {
    answers["GET /api/albums"] = [200, []];
    answers["POST /api/albums"] = [201, { id: "india", albumName: "India" }];
    answers["PUT /api/albums/india/assets"] = [200, [{ success: true }]];
    const gallery = immichGallery(url, key);
    await gallery.addToAlbum("India", "a");
    await gallery.addToAlbum("India", "b");
    expect(received.map(({ method }) => method)).toEqual([
      "GET",
      "POST",
      "PUT",
      "PUT",
    ]);
  });

  it("accepts a photo that is already in the album", async () => {
    answers["GET /api/albums"] = [200, [{ id: "india", albumName: "India" }]];
    answers["PUT /api/albums/india/assets"] = [
      200,
      [{ success: false, error: "duplicate" }],
    ];
    await immichGallery(url, key).addToAlbum("India", "a");
  });

  it("never deletes for good", async () => {
    answers["DELETE /api/assets"] = [204, null];
    await immichGallery(url, key).moveToTrash("a");
    expect(JSON.parse(received[0]?.body ?? "")).toEqual({
      ids: ["a"],
      force: false,
    });
  });

  it("tells being offline apart from being refused", async () => {
    answers["PUT /api/assets/a"] = [403, { message: "Missing permission" }];
    const gallery = immichGallery(url, key);
    await expect(gallery.setFavorite("a", true)).rejects.toThrow(
      "Missing permission",
    );
    await new Promise((resolve) => server.close(resolve));
    await expect(gallery.setFavorite("a", true)).rejects.toBeInstanceOf(
      GalleryUnreachable,
    );
  });
});
