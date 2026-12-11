import type { Report } from "./background-task.js";
import type { Files } from "./importer.js";

export interface StoredFile {
  id: number;
  relativePath: string;
  sha256: string;
}

export interface CopyRecords {
  filesWithoutCopy(destination: string): StoredFile[];
  recordCopy(fileId: number, destination: string): void;
}

export interface Backup {
  copy(relativePaths: string[]): Promise<void>;
}

export const mirrorDestination = "mirror";
export const backupDestination = "backup";
const backupBatch = 10;

export async function fillMirror(
  libraryRoot: string,
  mirrorRoot: string,
  files: Files,
  records: CopyRecords,
): Promise<void> {
  for (const file of records.filesWithoutCopy(mirrorDestination)) {
    await files.copyVerified(
      `${libraryRoot}/${file.relativePath}`,
      `${mirrorRoot}/${file.relativePath}`,
      file.sha256,
    );
    records.recordCopy(file.id, mirrorDestination);
  }
}

export async function fillBackup(
  backup: Backup,
  records: CopyRecords,
  report: Report,
): Promise<void> {
  const waiting = records.filesWithoutCopy(backupDestination);
  report(0, waiting.length);
  for (let start = 0; start < waiting.length; start += backupBatch) {
    const batch = waiting.slice(start, start + backupBatch);
    await backup.copy(batch.map((file) => file.relativePath));
    for (const file of batch) records.recordCopy(file.id, backupDestination);
    report(start + batch.length, waiting.length);
  }
}
