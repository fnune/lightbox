import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { SecretService } from "../shared/api.js";
import type { Edit } from "../shared/edit.js";
import { findCards } from "./data/cards.js";
import { modelJudge } from "./data/close-call-judge.js";
import { EditedPreviews } from "./data/edited-previews.js";
import { exiftoolCaptureTimes, exiftoolDetails } from "./data/exiftool.js";
import type { FaceDetector } from "./data/face-detector.js";
import { folderExport } from "./data/folder-export.js";
import { createRenderer, renderEdit, samplePixels } from "./data/images.js";
import { immichGallery } from "./data/immich.js";
import { exists, localFiles } from "./data/local-files.js";
import { createMeasurer } from "./data/measurer.js";
import { modelRetoucher } from "./data/model-retoucher.js";
import { Previews } from "./data/previews.js";
import { rcloneBackup } from "./data/rclone.js";
import { secretFrom, storedSecret as storedKey } from "./data/secret.js";
import { SqliteLibrary } from "./data/sqlite-library.js";
import { visionModel } from "./data/vision-model.js";
import { Edits } from "./domain/edits.js";
import { closeCalls, withGroups } from "./domain/groups.js";
import { History } from "./domain/history.js";
import type { Session } from "./domain/libraries.js";
import type { ResolvedSettings } from "./domain/settings.js";
import { Workshop } from "./domain/workshop.js";
import type { LibraryRoutes } from "./http/app.js";

const pendingWorkInterval = 30_000;

export interface LibrarySession extends Session {
  routes: LibraryRoutes;
}

export async function openLibrary(
  libraryRoot: string,
  settings: ResolvedSettings,
  openFolder: (path: string) => void,
  faceDetector: Promise<FaceDetector>,
  storedSecret: (service: SecretService) => Promise<string | null>,
): Promise<LibrarySession> {
  const stateDirectory = join(libraryRoot, ".lightbox");
  await mkdir(stateDirectory, { recursive: true });
  const { mirror: mirrorRoot } = settings;
  const library = new SqliteLibrary(join(stateDirectory, "library.sqlite"));
  const previews = new Previews(join(stateDirectory, "previews"));
  const editedPreviews = new EditedPreviews(
    join(stateDirectory, "edited"),
    (source, edit, longestSide) => renderEdit(source, edit, 88, longestSide),
  );

  async function previewPath(photoId: number): Promise<string | null> {
    const path = library.jpegPath(photoId);
    return path === null
      ? null
      : previews.path(photoId, join(libraryRoot, path));
  }

  async function requiredPreview(photoId: number): Promise<string> {
    const path = await previewPath(photoId);
    if (path === null) throw new Error(`Photo ${photoId} has no JPEG.`);
    return path;
  }

  const history = new History(library);
  const edits = new Edits(library, async (photoId) =>
    samplePixels(await requiredPreview(photoId)),
  );

  async function editFor(photoId: number): Promise<Edit> {
    const current = await edits.current(photoId);
    if (current === null) throw new Error(`There is no photo ${photoId}`);
    return current.edit;
  }

  const model = settings.provider
    ? visionModel(settings.provider, () => storedSecret("model"))
    : null;

  const workshop = new Workshop({
    name: settings.name,
    libraryRoot,
    mirrorRoot,
    files: localFiles,
    captureTimes: exiftoolCaptureTimes,
    catalog: library,
    records: library,
    now: () => new Date(),
    findCards,
    openFolder,
    isMirrorConnected: async () =>
      mirrorRoot !== null && (await exists(dirname(mirrorRoot))),
    backup: settings.backup
      ? rcloneBackup(
          libraryRoot,
          settings.backup.remote,
          settings.backup.bandwidth,
        )
      : null,
    publisher: settings.immich
      ? {
          records: library,
          gallery: immichGallery(
            settings.immich.url,
            settings.immich.keyCommand
              ? secretFrom(settings.immich.keyCommand)
              : storedKey(
                  () => storedSecret("immich"),
                  "The profile has no Immich key. Enter it in the profile",
                ),
          ),
          renderer: createRenderer(libraryRoot),
          editFor,
          knownEdit: (photoId) => library.edit(photoId)?.edit ?? null,
          album: settings.immich.album,
        }
      : null,
    exporter: {
      targets: settings.exports,
      records: library,
      files: folderExport(libraryRoot),
      editFor,
      knownEdit: (photoId) => library.edit(photoId)?.edit ?? null,
    },
    measuring: {
      records: library,
      measurer: createMeasurer(libraryRoot, faceDetector),
    },
    closeCalls: model
      ? {
          judge: modelJudge(model, libraryRoot, (photoId) =>
            library.jpegPath(photoId),
          ),
          waiting: () =>
            closeCalls(
              library.photos(),
              library.measurements(),
              library.modelAnswers(),
            ),
          save: (key, answer) => library.saveModelAnswer(key, answer),
        }
      : null,
    refiner: model
      ? {
          modelName: model.name,
          isLocal: model.isLocal,
          retoucher: modelRetoucher(model, requiredPreview),
          automaticallyEdited: () => library.automaticallyEdited(),
          editFor,
          saveUnlessChanged: (photoId, edit) =>
            void history.track("AI edit", [photoId], () =>
              library.saveRefinedEdit(photoId, edit),
            ),
        }
      : null,
  });

  workshop.continuePendingWork();
  const timer = setInterval(
    () => workshop.continuePendingWork(),
    pendingWorkInterval,
  );

  return {
    isBusy: () => workshop.isBusy(),
    stop: () => {
      clearInterval(timer);
      workshop.stop();
      library.close();
    },
    routes: {
      photos: () =>
        withGroups(
          library.photos(),
          library.measurements(),
          library.modelAnswers(),
        ),
      rate: (photoId, rating) =>
        history.track("Rating", [photoId], () => library.rate(photoId, rating)),
      rateMany: async ({ label, ratings }) => {
        await history.track(
          label,
          ratings.map(({ photoId }) => photoId),
          () => {
            for (const { photoId, rating } of ratings) {
              library.rate(photoId, rating);
            }
          },
        );
      },
      edit: (photoId) => edits.current(photoId),
      automaticEdit: (photoId) => edits.automatic(photoId),
      changeEdit: (photoId, request) =>
        history.track("Edit", [photoId], () => edits.change(photoId, request)),
      changeEdits: async ({ photoIds, automatic, changes }) => {
        await history.track(
          photoIds.length === 1 ? "Edit" : `Edit ${photoIds.length} photos`,
          photoIds,
          () => edits.changeMany(photoIds, { automatic, changes }),
        );
      },
      undo: () => history.undo(),
      redo: () => history.redo(),
      originalPreviewPath: previewPath,
      rawPreviewPath: async (photoId) => {
        const path = library.rawPath(photoId);
        return path === null
          ? null
          : previews.rawPath(photoId, join(libraryRoot, path));
      },
      editedPreview: async (photoId, size) => {
        const path = await previewPath(photoId);
        return path === null
          ? null
          : editedPreviews.get(photoId, path, await editFor(photoId), size);
      },
      details: async (photoId) => {
        const path = library.jpegPath(photoId);
        return path === null ? null : exiftoolDetails(join(libraryRoot, path));
      },
      status: () => workshop.status(),
      startImport: (card) => workshop.startImport(card),
      openCard: (card) => workshop.openCard(card),
      startPublishing: () => workshop.startPublishing(),
      startExporting: () => workshop.startExporting(),
      openExport: (name) => workshop.openExport(name),
      startRefining: () => workshop.startRefining(),
      startAsking: (confirmed) => workshop.startAsking(confirmed),
    },
  };
}
