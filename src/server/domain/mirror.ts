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

export const mirrorDestination = "mirror";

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
