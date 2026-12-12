import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { EditChanges } from "../shared/api.js";
import { type Edit, type Spot, untouched } from "../shared/edit.js";
import { isNoTurn, type Turn } from "../shared/turning.js";
import { findCards } from "./data/cards.js";
import { modelJudge } from "./data/close-call-judge.js";
import { EditedPreviews } from "./data/edited-previews.js";
import {
  exiftoolCaptureTimes,
  exiftoolDetails,
  exiftoolDetailsMany,
} from "./data/exiftool.js";
import type { FaceDetector } from "./data/face-detector.js";
import { folderExport } from "./data/folder-export.js";
import {
  orientationOf,
  orientedSizeOf,
  renderEdit,
  samplePixels,
  visibleDust,
} from "./data/images.js";
import { exists, localFiles } from "./data/local-files.js";
import { createMeasurer } from "./data/measurer.js";
import { modelRetoucher } from "./data/model-retoucher.js";
import { Previews } from "./data/previews.js";
import { SqliteLibrary } from "./data/sqlite-library.js";
import { visionModel } from "./data/vision-model.js";
import { Edits } from "./domain/edits.js";
import { closeCalls, withGroups } from "./domain/groups.js";
import { History } from "./domain/history.js";
import type { Session } from "./domain/libraries.js";
import { SensorDust } from "./domain/sensor-dust.js";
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
  storedSecret: () => Promise<string | null>,
): Promise<LibrarySession> {
  const stateDirectory = join(libraryRoot, ".lightbox");
  await mkdir(stateDirectory, { recursive: true });
  const { mirror: mirrorRoot } = settings;
  const library = new SqliteLibrary(join(stateDirectory, "library.sqlite"));
  const previews = new Previews(join(stateDirectory, "previews"));
  const editedPreviews = new EditedPreviews(
    join(stateDirectory, "edited"),
    (source, edit, longestSide, orientation) =>
      renderEdit(source, edit, 88, longestSide, orientation),
  );

  async function previewPath(photoId: number): Promise<string | null> {
    const path = library.jpegPath(photoId);
    return path === null
      ? null
      : previews.path(photoId, join(libraryRoot, path));
  }

  async function anyPreviewPath(photoId: number): Promise<string | null> {
    const jpeg = await previewPath(photoId);
    if (jpeg !== null) return jpeg;
    const raw = library.rawPath(photoId);
    if (raw !== null) return previews.rawPath(photoId, join(libraryRoot, raw));
    const video = library.videoPath(photoId);
    if (video !== null) {
      return previews.videoPath(photoId, join(libraryRoot, video));
    }
    return null;
  }

  async function requiredPreview(photoId: number): Promise<string> {
    const path = await previewPath(photoId);
    if (path === null) throw new Error(`Photo ${photoId} has no JPEG.`);
    return path;
  }

  const history = new History(library);
  const edits = new Edits(
    library,
    async (photoId) => samplePixels(await requiredPreview(photoId)),
    async (photoId) => {
      const path = library.jpegPath(photoId);
      if (path === null) throw new Error(`Photo ${photoId} has no JPEG.`);
      return orientedSizeOf(join(libraryRoot, path));
    },
  );

  async function editFor(photoId: number): Promise<Edit> {
    const current = await edits.current(photoId);
    if (current === null) throw new Error(`There is no photo ${photoId}`);
    return current.edit;
  }

  const dust = new SensorDust(library, async (photoId, spots) => {
    const path = library.jpegPath(photoId);
    return path === null ? [] : visibleDust(join(libraryRoot, path), spots);
  });

  async function editWithDust(photoId: number, edit: Edit): Promise<Edit> {
    const path = library.jpegPath(photoId);
    const candidates = dust.candidates(photoId);
    if (path === null || candidates.length === 0) return edit;
    const applied: Spot[] = await visibleDust(
      join(libraryRoot, path),
      candidates,
    );
    return { ...edit, spots: [...edit.spots, ...applied] };
  }

  const model = settings.provider
    ? visionModel(settings.provider, () => storedSecret())
    : null;
  const retoucher = model ? modelRetoucher(model, requiredPreview) : null;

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
    exporter: {
      targets: settings.exports,
      records: library,
      files: folderExport(libraryRoot),
      editFor,
      knownEdit: (photoId) => library.edit(photoId)?.edit ?? null,
      dustFor: (photoId) => dust.candidates(photoId),
    },
    details: {
      records: library,
      reader: {
        read: async (paths) => {
          const found = await exiftoolDetailsMany(
            paths.map((path) => join(libraryRoot, path)),
          );
          return new Map(
            paths.flatMap((path) => {
              const details = found.get(join(libraryRoot, path));
              return details ? [[path, details] as const] : [];
            }),
          );
        },
      },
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
    refiner:
      model && retoucher
        ? {
            modelName: model.name,
            isLocal: model.isLocal,
            retoucher,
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
      setLocations: async ({ photoIds, location }) => {
        await history.track(
          location === null ? "Remove location" : "Set location",
          photoIds,
          () => {
            for (const photoId of photoIds)
              library.setLocation(photoId, location);
          },
        );
      },
      edit: (photoId) => edits.current(photoId),
      automaticEdit: (photoId) => edits.automatic(photoId),
      discussEdit: async (photoId, { edit, messages }) => {
        if (retoucher === null) return "no model";
        if (library.jpegPath(photoId) === null) return "no photo";
        return retoucher.discuss(photoId, edit, messages);
      },
      changeEdit: (photoId, request) =>
        history.track("Edit", [photoId], () => edits.change(photoId, request)),
      changeEdits: async ({ photoIds, automatic, changes, turn }) => {
        const editable = photoIds.filter(
          (photoId) => library.jpegPath(photoId) !== null,
        );
        if (editable.length === 0) {
          throw new Error("Only photos with a JPEG can be edited.");
        }
        await history.track(
          editLabelOf(editable.length, changes, turn),
          editable,
          () => edits.changeMany(editable, { automatic, changes, turn }),
        );
      },
      undo: () => history.undo(),
      redo: () => history.redo(),
      originalPreviewPath: anyPreviewPath,
      originalOrientation: async (photoId) => {
        const original = library.jpegPath(photoId);
        if (original !== null)
          return orientationOf(join(libraryRoot, original));
        const path = await anyPreviewPath(photoId);
        if (path === null) return 1;
        return orientationOf(path);
      },
      dust: (photoId) => dust.view(photoId),
      markDust: async (photoId, request) => dust.mark(photoId, request),
      leaveDust: async (photoId, leaves) => dust.leave(photoId, leaves),
      dustCoverage: (photoId) => dust.coverage(photoId),
      videoPath: (photoId) => {
        const path = library.videoPath(photoId);
        return path === null ? null : join(libraryRoot, path);
      },
      rawPreviewPath: async (photoId) => {
        const path = library.rawPath(photoId);
        return path === null
          ? null
          : previews.rawPath(photoId, join(libraryRoot, path));
      },
      editedPreview: async (photoId, size) => {
        const jpeg = await previewPath(photoId);
        if (jpeg !== null) {
          const original = library.jpegPath(photoId);
          return editedPreviews.get(
            photoId,
            jpeg,
            await editWithDust(photoId, await editFor(photoId)),
            size,
            original === null
              ? 1
              : await orientationOf(join(libraryRoot, original)),
          );
        }
        const other = await anyPreviewPath(photoId);
        return other === null
          ? null
          : editedPreviews.get(photoId, other, untouched, size);
      },
      details: async (photoId) => {
        const path = library.jpegPath(photoId);
        return path === null ? null : exiftoolDetails(join(libraryRoot, path));
      },
      status: () => workshop.status(),
      startImport: (card) => workshop.startImport(card),
      openCard: (card) => workshop.openCard(card),
      startExporting: () => workshop.startExporting(),
      openExport: (name) => workshop.openExport(name),
      startExportingOnce: (request) => workshop.startExportingOnce(request),
      openOneOffExport: () => workshop.openOneOffExport(),
      startRefining: () => workshop.startRefining(),
      startAsking: (confirmed) => workshop.startAsking(confirmed),
    },
  };
}

function editLabelOf(
  count: number,
  changes: EditChanges,
  turn: Turn | undefined,
): string {
  const turns =
    turn !== undefined && !isNoTurn(turn) && Object.keys(changes).length === 0;
  const verb = !turns ? "Edit" : turn.quarters === 0 ? "Flip" : "Rotate";
  return count === 1 ? verb : `${verb} ${count} photos`;
}
