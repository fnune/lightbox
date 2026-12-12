import { describe, expect, it } from "vitest";
import type { Files } from "./importer.js";
import {
  type Backup,
  backupDestination,
  type CopyRecords,
  fillBackup,
  fillMirror,
  mirrorDestination,
  type StoredFile,
} from "./mirror.js";

class FakeRecords implements CopyRecords {
  readonly copies: [number, string][] = [];
  constructor(private readonly files: StoredFile[]) {}
  filesWithoutCopy(destination: string) {
    return this.files.filter(
      ({ id }) =>
        !this.copies.some(([file, to]) => file === id && to === destination),
    );
  }
  recordCopy(fileId: number, destination: string) {
    this.copies.push([fileId, destination]);
  }
}

const stored = (id: number): StoredFile => ({
  id,
  relativePath: `2027-01-03/DSCF000${id}.jpg`,
  sha256: `sha-${id}`,
});

function copier(failing: string | null = null) {
  const copied: [string, string, string][] = [];
  const files: Files = {
    list: async () => [],
    hash: async () => "",
    copyVerified: async (source, target, sha256) => {
      if (source.endsWith(failing ?? "\0")) throw new Error("Disk full");
      copied.push([source, target, sha256]);
    },
  };
  return { files, copied };
}

describe("second disk", () => {
  it("copies every file with its checksum, into the same place on the disk", async () => {
    const records = new FakeRecords([stored(1), stored(2)]);
    const { files, copied } = copier();
    await fillMirror("/library", "/disk/library", files, records);
    expect(copied).toEqual([
      [
        "/library/2027-01-03/DSCF0001.jpg",
        "/disk/library/2027-01-03/DSCF0001.jpg",
        "sha-1",
      ],
      [
        "/library/2027-01-03/DSCF0002.jpg",
        "/disk/library/2027-01-03/DSCF0002.jpg",
        "sha-2",
      ],
    ]);
    expect(records.filesWithoutCopy(mirrorDestination)).toEqual([]);
  });

  it("counts a file as copied only once its copy was verified", async () => {
    const records = new FakeRecords([stored(1), stored(2)]);
    const { files } = copier("DSCF0002.jpg");
    await expect(
      fillMirror("/library", "/disk/library", files, records),
    ).rejects.toThrow("Disk full");
    expect(records.filesWithoutCopy(mirrorDestination)).toEqual([stored(2)]);
  });

  it("copies nothing again that is already there", async () => {
    const records = new FakeRecords([stored(1)]);
    const { files, copied } = copier();
    await fillMirror("/library", "/disk/library", files, records);
    await fillMirror("/library", "/disk/library", files, records);
    expect(copied).toHaveLength(1);
  });
});

describe("backup", () => {
  it("sends files in batches and counts each batch once rclone finished it", async () => {
    const records = new FakeRecords(
      Array.from({ length: 12 }, (_, index) => stored(index + 1)),
    );
    const batches: string[][] = [];
    const backup: Backup = {
      copy: async (paths) => {
        batches.push(paths);
      },
    };
    const reports: [number, number][] = [];
    await fillBackup(backup, records, (done, total) =>
      reports.push([done, total]),
    );
    expect(batches.map((batch) => batch.length)).toEqual([10, 2]);
    expect(records.filesWithoutCopy(backupDestination)).toEqual([]);
    expect(reports.at(-1)).toEqual([12, 12]);
  });

  it("leaves a failed batch to send again", async () => {
    const records = new FakeRecords(
      Array.from({ length: 12 }, (_, index) => stored(index + 1)),
    );
    let calls = 0;
    const backup: Backup = {
      copy: async () => {
        calls += 1;
        if (calls === 2) throw new Error("pCloud is unreachable");
      },
    };
    await expect(fillBackup(backup, records, () => {})).rejects.toThrow(
      "unreachable",
    );
    expect(records.filesWithoutCopy(backupDestination)).toHaveLength(2);
  });

  it("keeps the second disk and the backup apart", async () => {
    const records = new FakeRecords([stored(1)]);
    const { files } = copier();
    await fillMirror("/library", "/disk/library", files, records);
    expect(records.filesWithoutCopy(backupDestination)).toEqual([stored(1)]);
  });
});
