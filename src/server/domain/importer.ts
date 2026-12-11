import type { ImportProgress } from "../../shared/api.js";
import {
  type HashedFile,
  type ImportedFiles,
  importFolder,
  type PlannedFile,
  planImport,
  relativePath,
} from "./import-plan.js";

export interface FoundFile {
  path: string;
  size: number;
}

export type OnBytes = (bytes: number) => void;

export interface Files {
  list(directory: string): Promise<FoundFile[]>;
  hash(path: string, onBytes?: OnBytes): Promise<string>;
  copyVerified(
    source: string,
    target: string,
    sha256: string,
    onBytes?: OnBytes,
  ): Promise<void>;
}

export interface CaptureTimes {
  read(path: string): Promise<string | null>;
}

export interface ImportCatalog extends ImportedFiles {
  add(file: PlannedFile, takenAt: string | null): void;
}

export interface ImporterDependencies {
  files: Files;
  captureTimes: CaptureTimes;
  catalog: ImportCatalog;
  now: () => Date;
  libraryRoot: string;
}

export async function importCard(
  card: string,
  dependencies: ImporterDependencies,
  report: (progress: ImportProgress) => void,
): Promise<ImportProgress> {
  const { files, captureTimes, catalog, now, libraryRoot } = dependencies;
  let progress: ImportProgress = {
    card,
    phase: "checking",
    filesDone: 0,
    filesTotal: 0,
    bytesDone: 0,
    bytesTotal: 0,
    imported: 0,
    alreadyImported: 0,
    error: null,
  };
  const update = (change: Partial<ImportProgress>) => {
    progress = { ...progress, ...change };
    report(progress);
  };

  try {
    const found = await files.list(`${card}/DCIM`);
    update({ filesTotal: found.length, bytesTotal: totalSize(found) });
    const addBytes: OnBytes = (bytes) =>
      update({ bytesDone: progress.bytesDone + bytes });

    const hashed: HashedFile[] = [];
    for (const { path, size } of found) {
      const sha256 = await files.hash(path, addBytes);
      hashed.push({ source: path, size, sha256 });
      update({ filesDone: hashed.length });
    }

    const plan = planImport(hashed, importFolder(now()), catalog);
    update({
      phase: "copying",
      filesDone: 0,
      filesTotal: plan.files.length,
      bytesDone: 0,
      bytesTotal: totalSize(plan.files),
      alreadyImported: plan.alreadyImported.length,
    });

    for (const file of plan.files) {
      const target = `${libraryRoot}/${relativePath(file.location, file.extension)}`;
      await files.copyVerified(file.source, target, file.sha256, addBytes);
      catalog.add(file, await captureTimes.read(target));
      update({
        filesDone: progress.filesDone + 1,
        imported: progress.imported + 1,
      });
    }
    update({ phase: "done" });
  } catch (error) {
    update({
      phase: "failed",
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return progress;
}

function totalSize(files: { size: number }[]): number {
  return files.reduce((total, { size }) => total + size, 0);
}
