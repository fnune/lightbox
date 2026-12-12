import { describe, expect, it } from "vitest";
import type { DustCorrection } from "../../shared/dust.js";
import { type Edit, untouched } from "../../shared/edit.js";
import {
  type ExportablePhoto,
  type ExportFiles,
  type ExportRecord,
  type ExportRecords,
  type ExportTarget,
  type ExportWrite,
  exportAll,
  exportOnce,
  fileNameOf,
  photosIn,
  planExport,
} from "./exporter.js";

const target: ExportTarget = {
  name: "Full",
  root: "/exports",
  folder: "/exports/holiday",
  longestSide: null,
  quality: 95,
};

class FakeRecords implements ExportRecords {
  readonly records = new Map<string, ExportRecord>();
  constructor(public photos: ExportablePhoto[]) {}
  exportablePhotos() {
    return this.photos;
  }
  exportableAmong(photoIds: number[]) {
    return this.photos.filter(({ id }) => photoIds.includes(id));
  }
  exportRecords(name: string) {
    return [...this.records.entries()]
      .filter(([key]) => key.startsWith(`${name}/`))
      .map(([, record]) => record);
  }
  recordExport(name: string, record: ExportRecord) {
    this.records.set(`${name}/${record.photoId}`, record);
  }
  forgetExport(name: string, photoId: number) {
    this.records.delete(`${name}/${photoId}`);
  }
}

class FakeFiles implements ExportFiles {
  readonly contents = new Map<string, string>();
  readonly writes: ExportWrite[] = [];
  roots = new Set(["/exports"]);
  async exists(path: string) {
    return this.roots.has(path);
  }
  async sha256(path: string) {
    return this.contents.get(path) ?? null;
  }
  async write(request: ExportWrite) {
    const current = this.contents.get(request.path) ?? null;
    const sha256 = JSON.stringify([request.edit.exposure, request.isGreat]);
    if (current !== null && current !== request.expected && current !== sha256)
      return { conflict: true as const };
    this.writes.push(request);
    this.contents.set(request.path, sha256);
    return { sha256 };
  }
  async remove(path: string) {
    this.contents.delete(path);
  }
}

function photo(id: number, isGreat = false): ExportablePhoto {
  return {
    id,
    name: `DSCF000${id}`,
    jpegPath: `2026-12-12/DSCF000${id}.JPG`,
    takenAt: `2026-12-12T14:03:0${id}`,
    isGreat,
    location: null,
  };
}

function setUp(photos: ExportablePhoto[]) {
  const edits = new Map<number, Edit>(photos.map(({ id }) => [id, untouched]));
  const dust = new Map<number, DustCorrection[]>();
  const records = new FakeRecords(photos);
  const files = new FakeFiles();
  const dependencies = {
    targets: [target],
    records,
    files,
    editFor: async (id: number) => edits.get(id) ?? untouched,
    knownEdit: (id: number) => edits.get(id) ?? null,
    dustFor: (id: number) => dust.get(id) ?? [],
  };
  return { edits, dust, records, files, dependencies };
}

const report = () => {};

describe("exporting", () => {
  it("names files by capture time, so they sort and never collide across cameras", () => {
    expect(fileNameOf(photo(1))).toBe("2026-12-12_14-03-01_DSCF0001.jpg");
    expect(fileNameOf({ name: "IMG_1", takenAt: null })).toBe("IMG_1.jpg");
  });

  it("writes each kept photo once, and nothing when nothing changed", async () => {
    const { files, dependencies } = setUp([photo(1), photo(2)]);
    await exportAll(dependencies, report);
    expect([...files.contents.keys()]).toEqual([
      "/exports/holiday/2026-12-12_14-03-01_DSCF0001.jpg",
      "/exports/holiday/2026-12-12_14-03-02_DSCF0002.jpg",
    ]);
    await exportAll(dependencies, report);
    expect(files.writes).toHaveLength(2);
  });

  it("copies a photo nobody edited as it is, and does not plan it again on the next pass", async () => {
    const { files, dependencies } = setUp([photo(1)]);
    await exportAll(dependencies, report);
    expect(files.writes.map((write) => write.edit)).toEqual([untouched]);
    expect(planExport(target, dependencies).writes).toEqual([]);
  });

  it("writes again, with the new place, when the location a person set changes", async () => {
    const { records, files, dependencies } = setUp([photo(1)]);
    await exportAll(dependencies, report);
    expect(planExport(target, dependencies).writes).toEqual([]);
    const place = { latitude: 40.4168, longitude: -3.7038 };
    records.photos = [{ ...photo(1), location: place }];
    expect(planExport(target, dependencies).writes).toHaveLength(1);
    await exportAll(dependencies, report);
    expect(files.writes.map((write) => write.location)).toEqual([null, place]);
    expect(planExport(target, dependencies).writes).toEqual([]);
    records.photos = [photo(1)];
    expect(planExport(target, dependencies).writes).toHaveLength(1);
  });

  it("leaves exports made before locations were set as they are", async () => {
    const { records, dependencies } = setUp([photo(1)]);
    records.recordExport(target.name, {
      photoId: 1,
      fileName: fileNameOf(photo(1)),
      contents: JSON.stringify({
        edit: null,
        longestSide: null,
        quality: 95,
        isGreat: false,
      }),
      sha256: "x",
    });
    expect(planExport(target, dependencies).writes).toEqual([]);
  });

  it("writes again, with the dust, when sensor dust is marked or changed", async () => {
    const { dust, files, dependencies } = setUp([photo(1), photo(2)]);
    await exportAll(dependencies, report);
    expect(planExport(target, dependencies).writes).toEqual([]);
    const spot = { x: 0.3, y: 0.2, radius: 0.012, transmission: null };
    dust.set(1, [spot]);
    expect(planExport(target, dependencies).writes.map(({ id }) => id)).toEqual(
      [1],
    );
    await exportAll(dependencies, report);
    expect(files.writes.at(-1)?.dust).toEqual([spot]);
    expect(planExport(target, dependencies).writes).toEqual([]);
    dust.set(1, [spot, { x: 0.6, y: 0.5, radius: 0.01, transmission: null }]);
    expect(planExport(target, dependencies).writes).toHaveLength(1);
    await exportAll(dependencies, report);
    const measured = [0, 1, 2].map(() => [0.6, 0.7, 0.8]);
    dust.set(1, [{ ...spot, transmission: measured }]);
    expect(planExport(target, dependencies).writes.map(({ id }) => id)).toEqual(
      [1],
    );
    dust.delete(1);
    expect(planExport(target, dependencies).writes).toHaveLength(1);
  });

  it("leaves exports made without dust as they are", async () => {
    const { records, dependencies } = setUp([photo(1)]);
    records.recordExport(target.name, {
      photoId: 1,
      fileName: fileNameOf(photo(1)),
      contents: JSON.stringify({
        edit: null,
        longestSide: null,
        quality: 95,
        isGreat: false,
      }),
      sha256: "x",
    });
    expect(planExport(target, dependencies).writes).toEqual([]);
  });

  it("writes again when the edit or the rating changes", async () => {
    const { edits, records, files, dependencies } = setUp([photo(1)]);
    await exportAll(dependencies, report);
    edits.set(1, { ...untouched, exposure: 0.5 });
    expect(planExport(target, dependencies).writes).toHaveLength(1);
    await exportAll(dependencies, report);
    records.photos = [photo(1, true)];
    await exportAll(dependencies, report);
    expect(files.writes.map((write) => write.isGreat)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("counts photos once however many exports they go to", async () => {
    const { records, dependencies } = setUp([photo(1), photo(2)]);
    await exportAll(dependencies, report);
    records.photos = [photo(1), photo(3)];
    const web = { ...target, name: "Web", folder: "/exports/web" };
    expect(
      photosIn([
        planExport(target, dependencies),
        planExport(web, dependencies),
      ]),
    ).toEqual({ writes: 2, removals: 1 });
  });

  it("removes the files of photos no longer kept", async () => {
    const { records, files, dependencies } = setUp([photo(1), photo(2)]);
    await exportAll(dependencies, report);
    records.photos = [photo(1)];
    expect(planExport(target, dependencies).removals).toHaveLength(1);
    await exportAll(dependencies, report);
    expect(files.contents.size).toBe(1);
  });

  it("leaves files changed outside Lightbox, and says so", async () => {
    const { edits, records, files, dependencies } = setUp([photo(1), photo(2)]);
    await exportAll(dependencies, report);
    files.contents.set(
      "/exports/holiday/2026-12-12_14-03-01_DSCF0001.jpg",
      "mine",
    );
    files.contents.set(
      "/exports/holiday/2026-12-12_14-03-02_DSCF0002.jpg",
      "mine",
    );
    edits.set(1, { ...untouched, exposure: 0.5 });
    records.photos = [photo(1)];
    await expect(exportAll(dependencies, report)).rejects.toThrow(
      "changed outside Lightbox",
    );
    expect(
      files.contents.get("/exports/holiday/2026-12-12_14-03-01_DSCF0001.jpg"),
    ).toBe("mine");
    expect(
      files.contents.get("/exports/holiday/2026-12-12_14-03-02_DSCF0002.jpg"),
    ).toBe("mine");
  });

  it("never writes into a target that is not there, such as an unmounted drive", async () => {
    const { files, dependencies } = setUp([photo(1)]);
    files.roots.clear();
    await expect(exportAll(dependencies, report)).rejects.toThrow(
      "/exports is not there",
    );
    expect(files.writes).toHaveLength(0);
  });
});

describe("exporting a selection once", () => {
  const once = (photos: ExportablePhoto[]) => ({
    photos,
    folder: "/exports",
    longestSide: 2048,
    quality: 85,
  });

  it("writes each photo at the size asked for, and keeps no record", async () => {
    const { records, files, dependencies } = setUp([]);
    await exportOnce(once([photo(1), photo(2)]), dependencies, report);
    expect(
      files.writes.map(({ path, longestSide }) => [path, longestSide]),
    ).toEqual([
      ["/exports/2026-12-12_14-03-01_DSCF0001.jpg", 2048],
      ["/exports/2026-12-12_14-03-02_DSCF0002.jpg", 2048],
    ]);
    expect(records.records.size).toBe(0);
  });

  it("leaves a file already in the folder, writes the rest, and says so", async () => {
    const { files, dependencies } = setUp([]);
    files.contents.set("/exports/2026-12-12_14-03-01_DSCF0001.jpg", "mine");
    await expect(
      exportOnce(once([photo(1), photo(2)]), dependencies, report),
    ).rejects.toThrow(
      "2026-12-12_14-03-01_DSCF0001.jpg was already in the folder, so it was left as it is.",
    );
    expect(
      files.contents.get("/exports/2026-12-12_14-03-01_DSCF0001.jpg"),
    ).toBe("mine");
    expect(files.writes).toHaveLength(1);
  });

  it("writes nothing when the folder is gone", async () => {
    const { files, dependencies } = setUp([]);
    files.roots.clear();
    await expect(
      exportOnce(once([photo(1)]), dependencies, report),
    ).rejects.toThrow("/exports is not there.");
    expect(files.writes).toHaveLength(0);
  });
});
