import { describe, expect, it } from "vitest";
import type { PhotoLocation, PlannedFile } from "./import-plan.js";
import { type Files, type ImportCatalog, importCard } from "./importer.js";
import { type CopyRecords, fillMirror, type StoredFile } from "./mirror.js";

class FakeFiles implements Files {
  constructor(
    readonly contents: Map<string, string>,
    private readonly failOn: string | null = null,
  ) {}

  async list(directory: string) {
    return [...this.contents.keys()]
      .filter((path) => path.startsWith(`${directory}/`))
      .map((path) => ({ path, size: 1 }));
  }

  async hash(path: string, onBytes?: (bytes: number) => void) {
    onBytes?.(1);
    return this.contents.get(path) ?? "";
  }

  async copyVerified(
    source: string,
    target: string,
    sha256: string,
    onBytes?: (bytes: number) => void,
  ) {
    if (source === this.failOn) throw new Error("the card was removed");
    onBytes?.(1);
    this.contents.set(target, sha256);
  }
}

class FakeCatalog implements ImportCatalog {
  readonly files: PlannedFile[] = [];

  locate(sha256: string): PhotoLocation | null {
    return this.files.find((file) => file.sha256 === sha256)?.location ?? null;
  }

  isStemTaken({ folder, stem }: PhotoLocation) {
    return this.files.some(
      ({ location }) => location.folder === folder && location.stem === stem,
    );
  }

  add(file: PlannedFile) {
    this.files.push(file);
  }
}

function setup(failOn: string | null = null) {
  const files = new FakeFiles(
    new Map([
      ["/card/DCIM/100_FUJI/DSCF0001.JPG", "a"],
      ["/card/DCIM/100_FUJI/DSCF0002.JPG", "b"],
    ]),
    failOn,
  );
  const catalog = new FakeCatalog();
  return {
    files,
    catalog,
    dependencies: {
      files,
      catalog,
      captureTimes: { read: async () => null },
      now: () => new Date(2027, 0, 3),
      libraryRoot: "/library",
    },
  };
}

describe("importCard", () => {
  it("copies new files and records them", async () => {
    const { files, catalog, dependencies } = setup();
    const result = await importCard("/card", dependencies, () => {});
    expect(result).toMatchObject({ phase: "done", imported: 2, error: null });
    expect(files.contents.get("/library/2027-01-03/DSCF0001.jpg")).toBe("a");
    expect(catalog.files).toHaveLength(2);
  });

  it("counts progress in bytes, first reading the card, then copying", async () => {
    const { dependencies } = setup();
    const reports: [string, number, number][] = [];
    await importCard("/card", dependencies, (progress) =>
      reports.push([progress.phase, progress.bytesDone, progress.bytesTotal]),
    );
    expect(reports).toContainEqual(["checking", 2, 2]);
    expect(reports.at(-1)).toEqual(["done", 2, 2]);
  });

  it("picks up where an interrupted import stopped", async () => {
    const interrupted = setup("/card/DCIM/100_FUJI/DSCF0002.JPG");
    const failed = await importCard(
      "/card",
      interrupted.dependencies,
      () => {},
    );
    expect(failed).toMatchObject({
      phase: "failed",
      imported: 1,
      error: "the card was removed",
    });

    const resumed = await importCard(
      "/card",
      {
        ...interrupted.dependencies,
        files: new FakeFiles(interrupted.files.contents),
      },
      () => {},
    );
    expect(resumed).toMatchObject({
      phase: "done",
      imported: 1,
      alreadyImported: 1,
    });
  });
});

describe("fillMirror", () => {
  it("records a copy only after the file reached the second disk", async () => {
    const files = new FakeFiles(new Map(), "/library/day/b.jpg");
    const recorded: number[] = [];
    const pending: StoredFile[] = [
      { id: 1, relativePath: "day/a.jpg", sha256: "a" },
      { id: 2, relativePath: "day/b.jpg", sha256: "b" },
    ];
    const records: CopyRecords = {
      filesWithoutCopy: () => pending,
      recordCopy: (id) => recorded.push(id),
    };
    await expect(
      fillMirror("/library", "/ssd", files, records),
    ).rejects.toThrow("the card was removed");
    expect(recorded).toEqual([1]);
  });
});
