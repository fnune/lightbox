import { describe, expect, it } from "vitest";
import {
  type HashedFile,
  type ImportedFiles,
  importFolder,
  type PhotoLocation,
  planImport,
  relativePath,
} from "./import-plan.js";

const folder = "2027-01-03";

function file(source: string, sha256: string): HashedFile {
  return { source, sha256, size: 1 };
}

function library(known: Record<string, PhotoLocation> = {}): ImportedFiles {
  return {
    locate: (sha256) => known[sha256] ?? null,
    isStemTaken: (location) =>
      Object.values(known).some(
        (taken) =>
          taken.folder === location.folder && taken.stem === location.stem,
      ),
  };
}

function targets(files: HashedFile[], imported = library()): string[] {
  return planImport(files, folder, imported).files.map((planned) =>
    relativePath(planned.location, planned.extension),
  );
}

describe("planImport", () => {
  it("keeps the RAW and JPEG of a shot under one name", () => {
    expect(
      targets([
        file("/card/DCIM/100_FUJI/DSCF0001.JPG", "a"),
        file("/card/DCIM/100_FUJI/DSCF0001.RAF", "b"),
      ]),
    ).toEqual(["2027-01-03/DSCF0001.jpg", "2027-01-03/DSCF0001.raf"]);
  });

  it("renames both files of a shot when the camera reuses a number", () => {
    const imported = library({ old: { folder, stem: "DSCF0001" } });
    expect(
      targets(
        [
          file("/card/DCIM/100_FUJI/DSCF0001.JPG", "a"),
          file("/card/DCIM/100_FUJI/DSCF0001.RAF", "b"),
        ],
        imported,
      ),
    ).toEqual(["2027-01-03/DSCF0001-2.jpg", "2027-01-03/DSCF0001-2.raf"]);
  });

  it("separates shots with the same number in different card folders", () => {
    expect(
      targets([
        file("/card/DCIM/100_FUJI/DSCF0001.JPG", "a"),
        file("/card/DCIM/101_FUJI/DSCF0001.JPG", "b"),
      ]),
    ).toEqual(["2027-01-03/DSCF0001.jpg", "2027-01-03/DSCF0001-2.jpg"]);
  });

  it("skips what an earlier import already copied from the same card", () => {
    const imported = library({
      a: { folder: "2027-01-01", stem: "DSCF0001" },
    });
    const plan = planImport(
      [
        file("/card/DCIM/100_FUJI/DSCF0001.JPG", "a"),
        file("/card/DCIM/100_FUJI/DSCF0002.JPG", "b"),
      ],
      folder,
      imported,
    );
    expect(plan.alreadyImported.map(({ sha256 }) => sha256)).toEqual(["a"]);
    expect(plan.files.map(({ sha256 }) => sha256)).toEqual(["b"]);
  });

  it("adds a RAW missed by an interrupted import next to its JPEG", () => {
    const imported = library({
      a: { folder: "2027-01-01", stem: "DSCF0001" },
    });
    expect(
      targets(
        [
          file("/card/DCIM/100_FUJI/DSCF0001.JPG", "a"),
          file("/card/DCIM/100_FUJI/DSCF0001.RAF", "b"),
        ],
        imported,
      ),
    ).toEqual(["2027-01-01/DSCF0001.raf"]);
  });

  it("copies identical files on one card once", () => {
    expect(
      targets([
        file("/card/DCIM/100_FUJI/DSCF0001.JPG", "a"),
        file("/card/DCIM/101_FUJI/DSCF0009.JPG", "a"),
      ]),
    ).toEqual(["2027-01-03/DSCF0001.jpg"]);
  });
});

describe("importFolder", () => {
  it("names the folder after the local day of the import", () => {
    expect(importFolder(new Date(2027, 0, 3, 0, 5))).toBe("2027-01-03");
  });
});
