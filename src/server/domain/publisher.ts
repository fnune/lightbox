import { type Edit, isUntouched } from "../../shared/edit.js";
import type { Report } from "./background-task.js";

export interface PublishablePhoto {
  id: number;
  name: string;
  jpegPath: string;
  takenAt: string | null;
  isFavorite: boolean;
  publication: Publication | null;
}

export interface Publication {
  assetId: string;
  contents: string;
  isFavorite: boolean;
  isOurs: boolean;
}

export interface PublicationRecords {
  keptPhotos(): PublishablePhoto[];
  recordPublication(photoId: number, publication: Publication): void;
}

export interface Gallery {
  upload(
    path: string,
    details: { name: string; takenAt: string | null; isFavorite: boolean },
  ): Promise<{ assetId: string; isNew: boolean }>;
  setFavorite(assetId: string, isFavorite: boolean): Promise<void>;
  addToAlbum(album: string, assetId: string): Promise<void>;
  moveToTrash(assetId: string): Promise<void>;
}

export class GalleryUnreachable extends Error {}

export interface Renderer {
  withRendered<Result>(
    jpegPath: string,
    edit: Edit,
    use: (path: string) => Promise<Result>,
  ): Promise<Result>;
}

export interface PublisherDependencies {
  records: PublicationRecords;
  gallery: Gallery;
  renderer: Renderer;
  editFor(photoId: number): Promise<Edit>;
  knownEdit(photoId: number): Edit | null;
  album: string;
}

export function waitingPhotos(
  dependencies: Pick<PublisherDependencies, "records" | "knownEdit">,
): PublishablePhoto[] {
  return dependencies.records.keptPhotos().filter((photo) => {
    const { publication } = photo;
    if (publication === null) return true;
    if (publication.isFavorite !== photo.isFavorite) return true;
    const edit = dependencies.knownEdit(photo.id);
    return edit === null || publication.contents !== describe(edit);
  });
}

export async function publish(
  dependencies: PublisherDependencies,
  report: Report,
): Promise<void> {
  const waiting = waitingPhotos(dependencies);
  const failures: string[] = [];
  for (const [index, photo] of waiting.entries()) {
    report(index, waiting.length);
    try {
      await publishPhoto(photo, dependencies);
    } catch (error) {
      if (error instanceof GalleryUnreachable) throw error;
      failures.push(
        `${photo.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  report(waiting.length, waiting.length);
  if (failures.length > 0) {
    throw new Error(
      `${failures.length} of ${waiting.length} photos were not published. ${failures[0]}`,
    );
  }
}

async function publishPhoto(
  photo: PublishablePhoto,
  dependencies: PublisherDependencies,
): Promise<void> {
  const { gallery, renderer, records, album } = dependencies;
  const { publication: previous, isFavorite } = photo;
  const edit = await dependencies.editFor(photo.id);
  const contents = describe(edit);

  if (previous !== null && previous.contents === contents) {
    if (previous.isFavorite !== isFavorite) {
      await gallery.setFavorite(previous.assetId, isFavorite);
      records.recordPublication(photo.id, { ...previous, isFavorite });
    }
    return;
  }

  const { assetId, isNew } = await renderer.withRendered(
    photo.jpegPath,
    edit,
    (path) =>
      gallery.upload(path, {
        name: `${photo.name}.jpg`,
        takenAt: photo.takenAt,
        isFavorite,
      }),
  );
  if (!isNew) await gallery.setFavorite(assetId, isFavorite);
  await gallery.addToAlbum(album, assetId);
  if (previous?.isOurs && previous.assetId !== assetId) {
    await gallery.moveToTrash(previous.assetId);
  }
  records.recordPublication(photo.id, {
    assetId,
    contents,
    isFavorite,
    isOurs: isNew || previous?.assetId === assetId,
  });
}

function describe(edit: Edit): string {
  return JSON.stringify(isUntouched(edit) ? null : edit);
}
