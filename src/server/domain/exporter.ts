import { join } from "node:path";
import type { Coordinates } from "../../shared/coordinates.js";
import type { DustCorrection } from "../../shared/dust.js";
import { type Edit, isUntouched } from "../../shared/edit.js";
import { timedName } from "../../shared/photo-name.js";
import type { Report } from "./background-task.js";

export interface ExportTarget {
  name: string;
  root: string;
  folder: string;
  longestSide: number | null;
  quality: number;
}

export interface ExportablePhoto {
  id: number;
  name: string;
  jpegPath: string;
  takenAt: string | null;
  isGreat: boolean;
  location: Coordinates | null;
}

export interface ExportRecord {
  photoId: number;
  fileName: string;
  contents: string;
  sha256: string;
}

export interface ExportRecords {
  exportablePhotos(): ExportablePhoto[];
  exportableAmong(photoIds: number[]): ExportablePhoto[];
  exportRecords(target: string): ExportRecord[];
  recordExport(target: string, record: ExportRecord): void;
  forgetExport(target: string, photoId: number): void;
}

export interface ExportWrite {
  jpegPath: string;
  edit: Edit;
  dust: DustCorrection[];
  longestSide: number | null;
  quality: number;
  isGreat: boolean;
  location: Coordinates | null;
  path: string;
  expected: string | null;
}

export type Written = { sha256: string } | { conflict: true };

export interface ExportFiles {
  exists(path: string): Promise<boolean>;
  sha256(path: string): Promise<string | null>;
  write(request: ExportWrite): Promise<Written>;
  remove(path: string): Promise<void>;
}

export interface ExporterDependencies {
  targets: ExportTarget[];
  records: ExportRecords;
  files: ExportFiles;
  editFor(photoId: number): Promise<Edit>;
  knownEdit(photoId: number): Edit | null;
  dustFor(photoId: number): DustCorrection[];
}

export interface ExportPlan {
  writes: ExportablePhoto[];
  removals: ExportRecord[];
}

export function fileNameOf(photo: Pick<ExportablePhoto, "name" | "takenAt">) {
  return `${timedName(photo)}.jpg`;
}

export function contentsOf(
  edit: Edit,
  target: ExportTarget,
  isGreat: boolean,
  location: Coordinates | null,
  dust: DustCorrection[],
): string {
  return JSON.stringify({
    edit: isUntouched(edit) ? null : edit,
    longestSide: target.longestSide,
    quality: target.quality,
    isGreat,
    location: location ?? undefined,
    dust: dust.length === 0 ? undefined : dust,
  });
}

export function planExport(
  target: ExportTarget,
  dependencies: Pick<ExporterDependencies, "records" | "knownEdit" | "dustFor">,
): ExportPlan {
  const { records, knownEdit, dustFor } = dependencies;
  const photos = records.exportablePhotos();
  const previous = new Map(
    records
      .exportRecords(target.name)
      .map((record) => [record.photoId, record]),
  );
  const kept = new Set(photos.map(({ id }) => id));
  return {
    writes: photos.filter((photo) => {
      const record = previous.get(photo.id);
      const edit = knownEdit(photo.id);
      return (
        record === undefined ||
        edit === null ||
        record.fileName !== fileNameOf(photo) ||
        record.contents !==
          contentsOf(
            edit,
            target,
            photo.isGreat,
            photo.location,
            dustFor(photo.id),
          )
      );
    }),
    removals: [...previous.values()].filter(
      ({ photoId }) => !kept.has(photoId),
    ),
  };
}

export function photosIn(plans: ExportPlan[]): {
  writes: number;
  removals: number;
} {
  const writes = new Set(
    plans.flatMap((plan) => plan.writes.map(({ id }) => id)),
  );
  const removals = new Set(
    plans.flatMap((plan) => plan.removals.map(({ photoId }) => photoId)),
  );
  return { writes: writes.size, removals: removals.size };
}

export async function exportAll(
  dependencies: ExporterDependencies,
  report: Report,
): Promise<void> {
  const plans = dependencies.targets.map((target) => ({
    target,
    plan: planExport(target, dependencies),
  }));
  const total = plans.reduce(
    (sum, { plan }) => sum + plan.writes.length + plan.removals.length,
    0,
  );
  const problems: string[] = [];
  let done = 0;
  for (const { target, plan } of plans) {
    if (!(await dependencies.files.exists(target.root))) {
      problems.push(
        `${target.name}: ${target.root} is not there. Connect it and export again.`,
      );
      done += plan.writes.length + plan.removals.length;
      continue;
    }
    for (const photo of plan.writes) {
      report(done, total);
      done += 1;
      const problem = await exportPhoto(target, photo, dependencies).catch(
        (error) => (error instanceof Error ? error.message : String(error)),
      );
      if (problem) problems.push(`${target.name}: ${problem}`);
    }
    for (const record of plan.removals) {
      report(done, total);
      done += 1;
      const problem = await removeExport(target, record, dependencies);
      if (problem) problems.push(`${target.name}: ${problem}`);
    }
  }
  report(total, total);
  if (problems.length > 0) {
    throw new Error(
      problems.length === 1
        ? problems[0]
        : `${problems.length} problems. ${problems[0]}`,
    );
  }
}

async function exportPhoto(
  target: ExportTarget,
  photo: ExportablePhoto,
  { records, files, editFor, dustFor }: ExporterDependencies,
): Promise<string | null> {
  const edit = await editFor(photo.id);
  const dust = dustFor(photo.id);
  const fileName = fileNameOf(photo);
  const previous =
    records
      .exportRecords(target.name)
      .find((record) => record.photoId === photo.id) ?? null;
  const written = await files.write({
    jpegPath: photo.jpegPath,
    edit,
    dust,
    longestSide: target.longestSide,
    quality: target.quality,
    isGreat: photo.isGreat,
    location: photo.location,
    path: join(target.folder, fileName),
    expected: previous?.fileName === fileName ? previous.sha256 : null,
  });
  if ("conflict" in written) {
    return `${fileName} was changed outside Lightbox, so it was left as it is. Move it away to export it again.`;
  }
  if (previous !== null && previous.fileName !== fileName) {
    await removeExport(target, previous, { records, files });
  }
  records.recordExport(target.name, {
    photoId: photo.id,
    fileName,
    contents: contentsOf(edit, target, photo.isGreat, photo.location, dust),
    sha256: written.sha256,
  });
  return null;
}

async function removeExport(
  target: ExportTarget,
  record: ExportRecord,
  { records, files }: Pick<ExporterDependencies, "records" | "files">,
): Promise<string | null> {
  const path = join(target.folder, record.fileName);
  const current = await files.sha256(path);
  records.forgetExport(target.name, record.photoId);
  if (current === null) return null;
  if (current !== record.sha256) {
    return `${record.fileName} was changed outside Lightbox, so it was kept.`;
  }
  await files.remove(path);
  return null;
}

export interface OneOffExport {
  photos: ExportablePhoto[];
  folder: string;
  longestSide: number | null;
  quality: number;
}

export async function exportOnce(
  request: OneOffExport,
  {
    files,
    editFor,
    dustFor,
  }: Pick<ExporterDependencies, "files" | "editFor" | "dustFor">,
  report: Report,
): Promise<void> {
  if (!(await files.exists(request.folder))) {
    throw new Error(`${request.folder} is not there.`);
  }
  const total = request.photos.length;
  const kept: string[] = [];
  const failed: string[] = [];
  for (const [done, photo] of request.photos.entries()) {
    report(done, total);
    const fileName = fileNameOf(photo);
    try {
      const written = await files.write({
        jpegPath: photo.jpegPath,
        edit: await editFor(photo.id),
        dust: dustFor(photo.id),
        longestSide: request.longestSide,
        quality: request.quality,
        isGreat: photo.isGreat,
        location: photo.location,
        path: join(request.folder, fileName),
        expected: null,
      });
      if ("conflict" in written) kept.push(fileName);
    } catch (error) {
      failed.push(
        `${fileName}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  report(total, total);
  const problems = [
    ...failed,
    ...(kept.length === 0
      ? []
      : [
          kept.length === 1
            ? `${kept[0]} was already in the folder, so it was left as it is.`
            : `${kept.length} files were already in the folder, so they were left as they are.`,
        ]),
  ];
  if (problems.length > 0) throw new Error(problems.join(" "));
}
