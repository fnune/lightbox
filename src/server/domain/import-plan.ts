import { parse } from "node:path";

export interface HashedFile {
  source: string;
  size: number;
  sha256: string;
}

export interface PhotoLocation {
  folder: string;
  stem: string;
}

export interface PlannedFile extends HashedFile {
  location: PhotoLocation;
  extension: string;
}

export interface ImportPlan {
  files: PlannedFile[];
  alreadyImported: HashedFile[];
}

export interface ImportedFiles {
  locate(sha256: string): PhotoLocation | null;
  isStemTaken(location: PhotoLocation): boolean;
}

export function planImport(
  files: HashedFile[],
  folder: string,
  imported: ImportedFiles,
): ImportPlan {
  const plan: ImportPlan = { files: [], alreadyImported: [] };
  const assigned = new Set<string>();
  const planned = new Set<string>();

  for (const shot of groupByShot(files)) {
    const known = shot.map((file) => imported.locate(file.sha256));
    const missing = shot.filter((file, index) => {
      if (known[index] === null && !planned.has(file.sha256)) return true;
      plan.alreadyImported.push(file);
      return false;
    });
    if (missing.length === 0) continue;

    const location =
      known.find((candidate) => candidate !== null) ??
      freeLocation(
        folder,
        parse(missing[0]?.source ?? "").name,
        (candidate) =>
          assigned.has(candidate.stem.toLowerCase()) ||
          imported.isStemTaken(candidate),
      );
    assigned.add(location.stem.toLowerCase());

    for (const file of missing) {
      planned.add(file.sha256);
      plan.files.push({
        ...file,
        location,
        extension: parse(file.source).ext.toLowerCase(),
      });
    }
  }
  return plan;
}

export function relativePath(
  location: PhotoLocation,
  extension: string,
): string {
  return `${location.folder}/${location.stem}${extension}`;
}

export function importFolder(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function groupByShot(files: HashedFile[]): HashedFile[][] {
  const shots = new Map<string, HashedFile[]>();
  for (const file of files) {
    const { dir, name } = parse(file.source);
    const key = `${dir}/${name}`.toLowerCase();
    const shot = shots.get(key);
    if (shot) shot.push(file);
    else shots.set(key, [file]);
  }
  return [...shots.values()];
}

function freeLocation(
  folder: string,
  stem: string,
  isTaken: (location: PhotoLocation) => boolean,
): PhotoLocation {
  let candidate = { folder, stem };
  for (let suffix = 2; isTaken(candidate); suffix += 1) {
    candidate = { folder, stem: `${stem}-${suffix}` };
  }
  return candidate;
}
