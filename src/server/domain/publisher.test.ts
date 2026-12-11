import { describe, expect, it } from "vitest";
import { type Edit, untouched } from "../../shared/edit.js";
import {
  type Gallery,
  GalleryUnreachable,
  type Publication,
  type PublishablePhoto,
  type PublisherDependencies,
  publish,
  waitingPhotos,
} from "./publisher.js";

function setup() {
  const events: string[] = [];
  const photos: PublishablePhoto[] = [1, 2].map((id) => ({
    id,
    name: `DSCF000${id}`,
    jpegPath: `day/DSCF000${id}.jpg`,
    takenAt: null,
    isFavorite: id === 2,
    publication: null,
  }));
  const edits = new Map<number, Edit>();
  let uploads = 0;
  let failure: Error | null = null;
  const gallery: Gallery = {
    async upload(path, { isFavorite }) {
      if (failure) throw failure;
      uploads += 1;
      events.push(`upload ${path}${isFavorite ? " favorite" : ""}`);
      return { assetId: `asset-${uploads}`, isNew: true };
    },
    async setFavorite(assetId, isFavorite) {
      events.push(`favorite ${assetId} ${isFavorite}`);
    },
    async addToAlbum(album, assetId) {
      events.push(`${album} + ${assetId}`);
    },
    async moveToTrash(assetId) {
      events.push(`trash ${assetId}`);
    },
  };
  const dependencies: PublisherDependencies = {
    gallery,
    album: "India",
    records: {
      keptPhotos: () => photos,
      recordPublication: (id: number, publication: Publication) => {
        const photo = photos.find((candidate) => candidate.id === id);
        if (photo) photo.publication = publication;
      },
    },
    renderer: { withRendered: (path, _edit, use) => use(path) },
    editFor: async (id) => edits.get(id) ?? untouched,
    knownEdit: (id) => edits.get(id) ?? untouched,
  };
  return {
    events,
    photos,
    edits,
    dependencies,
    failWith: (error: Error | null) => {
      failure = error;
    },
  };
}

const ignore = () => {};

describe("publish", () => {
  it("uploads kept photos to the album, great ones as favorites", async () => {
    const { events, dependencies } = setup();
    await publish(dependencies, ignore);
    expect(events).toEqual([
      "upload day/DSCF0001.jpg",
      "India + asset-1",
      "upload day/DSCF0002.jpg favorite",
      "India + asset-2",
    ]);
  });

  it("does nothing the second time", async () => {
    const { events, dependencies } = setup();
    await publish(dependencies, ignore);
    events.length = 0;
    expect(waitingPhotos(dependencies)).toEqual([]);
    await publish(dependencies, ignore);
    expect(events).toEqual([]);
  });

  it("replaces its own upload when the edit changed", async () => {
    const { events, edits, dependencies } = setup();
    await publish(dependencies, ignore);
    events.length = 0;
    edits.set(1, { ...untouched, exposure: 0.3 });
    await publish(dependencies, ignore);
    expect(events).toEqual([
      "upload day/DSCF0001.jpg",
      "India + asset-3",
      "trash asset-1",
    ]);
  });

  it("never trashes a photo that was in the gallery before", async () => {
    const { events, edits, photos, dependencies } = setup();
    await publish(dependencies, ignore);
    const photo = photos[0]!;
    photo.publication = { ...photo.publication!, isOurs: false };
    events.length = 0;
    edits.set(1, { ...untouched, exposure: 0.3 });
    await publish(dependencies, ignore);
    expect(events).not.toContain("trash asset-1");
  });

  it("updates the favorite without uploading again", async () => {
    const { events, photos, dependencies } = setup();
    await publish(dependencies, ignore);
    events.length = 0;
    photos[0]!.isFavorite = true;
    await publish(dependencies, ignore);
    expect(events).toEqual(["favorite asset-1 true"]);
  });

  it("stops at once when the gallery is out of reach", async () => {
    const { photos, dependencies, failWith } = setup();
    failWith(new GalleryUnreachable("offline"));
    await expect(publish(dependencies, ignore)).rejects.toThrow("offline");
    expect(photos.every((photo) => photo.publication === null)).toBe(true);
  });

  it("goes on with the other photos when one is refused", async () => {
    const { dependencies, failWith } = setup();
    failWith(new Error("too large"));
    await expect(publish(dependencies, ignore)).rejects.toThrow(
      "2 of 2 photos were not published. DSCF0001: too large",
    );
  });
});
