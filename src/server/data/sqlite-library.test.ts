import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { noDetails } from "../domain/details.js";
import { SqliteLibrary } from "./sqlite-library.js";

let library: SqliteLibrary;

beforeEach(() => {
  library = new SqliteLibrary(":memory:");
  const location = { folder: "2027-01-03", stem: "DSCF0001" };
  for (const [extension, sha256] of [
    [".jpg", "a"],
    [".raf", "b"],
  ] as const) {
    library.add(
      { source: "", size: 1, location, extension, sha256 },
      "2027-01-03T10:00:00",
    );
  }
});

afterEach(() => library.close());

const manual = { ...untouched, exposure: 0.3 };

describe("SqliteLibrary", () => {
  it("shows a RAW and JPEG pair as one photo", () => {
    expect(library.photos()).toMatchObject([
      {
        id: 1,
        name: "DSCF0001",
        rating: null,
        hasRaw: true,
      },
    ]);
    expect(library.rawPath(1)).toBe("2027-01-03/DSCF0001.raf");
    expect(library.counts()).toEqual({ files: 2, inOnePlace: 2 });
  });

  it("shows photos with only a RAW and videos, but not sidecar files on their own", () => {
    const add = (stem: string, extension: string) =>
      library.add(
        {
          source: "",
          size: 1,
          location: { folder: "2027-01-03", stem },
          extension,
          sha256: stem + extension,
        },
        "2027-01-03T11:00:00",
      );
    add("DSCF0002", ".raf");
    add("DSCF0003", ".mov");
    add("DSCF0003", ".thm");
    add("DSCF0004", ".xmp");
    expect(
      library
        .photos()
        .map(({ name, kind, hasRaw }) => ({ name, kind, hasRaw })),
    ).toEqual([
      { name: "DSCF0001", kind: "jpeg", hasRaw: true },
      { name: "DSCF0002", kind: "raw", hasRaw: true },
      { name: "DSCF0003", kind: "video", hasRaw: false },
    ]);
    expect(library.videoPath(3)).toBe("2027-01-03/DSCF0003.mov");
    expect(library.jpegPath(2)).toBeNull();
    expect(library.undetailed().map(({ path }) => path)).toEqual([
      "2027-01-03/DSCF0001.jpg",
      "2027-01-03/DSCF0002.raf",
      "2027-01-03/DSCF0003.mov",
    ]);
  });

  it("exports a chosen photo once whatever its rating", () => {
    expect(library.exportableAmong([1, 99])).toMatchObject([
      { id: 1, jpegPath: "2027-01-03/DSCF0001.jpg", isGreat: false },
    ]);
  });

  it("counts a file as in one place until it has a copy anywhere", () => {
    expect(library.filesWithoutCopy("mirror")).toHaveLength(2);
    library.recordCopy(1, "mirror");
    expect(library.counts()).toEqual({ files: 2, inOnePlace: 1 });
    expect(library.filesWithoutCopy("mirror")).toHaveLength(1);
    library.recordCopy(2, "mirror");
    expect(library.counts()).toEqual({ files: 2, inOnePlace: 0 });
  });

  it("keeps a model's answer for the group it was asked about", () => {
    const answer = { photoId: 1, reason: "Eyes open", model: "qwen2.5vl:3b" };
    library.saveModelAnswer("1,2", answer);
    expect(library.modelAnswers().get("1,2")).toEqual(answer);
    expect(library.modelAnswers().get("1,2,3")).toBeUndefined();
  });

  it("measures again what an older version measured", () => {
    const measurement = {
      width: 6000,
      height: 4000,
      sharpness: 120,
      region: "frame" as const,
      anisotropy: 1.2,
      blurAngle: 0,
      noise: 2,
      noiseFloor: 0,
      highlights: 0.01,
      shadows: 0,
      faces: [],
      dhash: "0123456789abcdef",
    };
    expect(library.unmeasured()).toMatchObject([{ id: 1, name: "DSCF0001" }]);
    library.saveMeasurement(1, measurement);
    expect(library.unmeasured()).toEqual([]);
    expect(library.measurements().get(1)).toEqual(measurement);
  });

  it("brings a manual edit back after comparing with the original", () => {
    library.saveEdit(1, { source: "manual", edit: manual });
    library.useOriginal(1);
    expect(library.edit(1)).toEqual({ source: "original", edit: untouched });
    library.restoreEdit(1);
    expect(library.edit(1)).toEqual({ source: "manual", edit: manual });
  });

  it("reads an edit stored before rotation existed, and lists the turn of a photo", () => {
    const { rotation: _, flipped: __, ...before } = manual;
    library.saveEdit(1, {
      source: "manual",
      edit: before as unknown as typeof manual,
    });
    expect(library.edit(1)?.edit).toEqual({
      ...manual,
      rotation: 0,
      flipped: false,
    });
    expect(library.photos()[0]).toMatchObject({ rotation: 0, flipped: false });
    library.saveEdit(1, {
      source: "manual",
      edit: { ...manual, rotation: 270, flipped: true },
    });
    expect(library.photos()[0]).toMatchObject({ rotation: 270, flipped: true });
    library.useOriginal(1);
    expect(library.photos()[0]).toMatchObject({ rotation: 0, flipped: false });
  });

  it("does not let Claude replace an edit made by hand meanwhile", () => {
    library.saveEdit(1, { source: "manual", edit: manual });
    library.saveRefinedEdit(1, { ...untouched, exposure: -0.3 });
    expect(library.edit(1)).toEqual({ source: "manual", edit: manual });
  });

  it("exports only photos rated yes or great", () => {
    expect(library.exportablePhotos()).toEqual([]);
    library.rate(1, "no");
    expect(library.exportablePhotos()).toEqual([]);
    library.rate(1, "great");
    expect(library.exportablePhotos()).toMatchObject([
      { id: 1, isGreat: true, jpegPath: "2027-01-03/DSCF0001.jpg" },
    ]);
  });

  it("shows the location a person set over the camera's", () => {
    const camera = {
      camera: null,
      lens: null,
      aperture: null,
      exposureTime: null,
      iso: null,
      focalLength: null,
      latitude: 10,
      longitude: 20,
      serial: null,
    };
    library.saveDetails(1, camera);
    expect(library.photos()[0]?.place).toEqual({
      latitude: 10,
      longitude: 20,
      isSet: false,
    });
    library.setLocation(1, { latitude: 40.4168, longitude: -3.7038 });
    expect(library.photos()[0]).toMatchObject({
      place: { latitude: 40.4168, longitude: -3.7038, isSet: true },
      details: { latitude: 40.4168, longitude: -3.7038 },
    });
    library.setLocation(1, null);
    expect(library.photos()[0]?.place).toEqual({
      latitude: 10,
      longitude: 20,
      isSet: false,
    });
  });

  it("shows a location set before the camera details were read", () => {
    library.setLocation(1, { latitude: 1, longitude: 2 });
    expect(library.photos()[0]).toMatchObject({
      place: { latitude: 1, longitude: 2, isSet: true },
      details: null,
    });
  });

  it("has no location when the camera gave none and none was set", () => {
    expect(library.photos()[0]?.place).toBeNull();
    expect(library.setLocation(99, { latitude: 1, longitude: 2 })).toBe(false);
  });

  it("lists a set location with the photos to export", () => {
    library.rate(1, "yes");
    expect(library.exportablePhotos()[0]?.location).toBeNull();
    library.setLocation(1, { latitude: 1, longitude: 2 });
    expect(library.exportablePhotos()[0]?.location).toEqual({
      latitude: 1,
      longitude: 2,
    });
    expect(library.exportableAmong([1])[0]?.location).toEqual({
      latitude: 1,
      longitude: 2,
    });
  });
});

describe("SqliteLibrary on a database from before locations were set", () => {
  it("adds the columns, keeps the photos and sets a location", async () => {
    const folder = await mkdtemp(join(tmpdir(), "lightbox-old-"));
    const path = join(folder, "library.db");
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE photos (
        id INTEGER PRIMARY KEY,
        folder TEXT NOT NULL,
        stem TEXT NOT NULL COLLATE NOCASE,
        taken_at TEXT,
        rating TEXT CHECK (rating IN ('yes', 'no', 'great')),
        edit_source TEXT NOT NULL DEFAULT 'automatic'
          CHECK (edit_source IN ('automatic', 'manual', 'claude', 'original')),
        edit TEXT,
        source_before_original TEXT,
        edit_version INTEGER NOT NULL DEFAULT 0,
        UNIQUE (folder, stem)
      ) STRICT;
      CREATE TABLE files (
        id INTEGER PRIMARY KEY,
        photo_id INTEGER NOT NULL REFERENCES photos (id),
        relative_path TEXT NOT NULL UNIQUE,
        extension TEXT NOT NULL,
        sha256 TEXT NOT NULL UNIQUE,
        size INTEGER NOT NULL
      ) STRICT;
      INSERT INTO photos (folder, stem, taken_at, rating)
        VALUES ('2027-01-03', 'DSCF0001', '2027-01-03T10:00:00', 'yes');
      INSERT INTO files (photo_id, relative_path, extension, sha256, size)
        VALUES (1, '2027-01-03/DSCF0001.jpg', '.jpg', 'a', 1);
    `);
    old.close();

    const reopened = new SqliteLibrary(path);
    expect(reopened.photos()).toMatchObject([
      { name: "DSCF0001", rating: "yes", place: null },
    ]);
    reopened.setLocation(1, { latitude: 5, longitude: 6 });
    reopened.close();

    const again = new SqliteLibrary(path);
    expect(again.photos()[0]?.place).toEqual({
      latitude: 5,
      longitude: 6,
      isSet: true,
    });
    again.close();
    await rm(folder, { recursive: true });
  });
});

describe("SqliteLibrary sensor dust", () => {
  const spot = { x: 0.3, y: 0.2, radius: 0.012, snapped: false };

  function addPhoto(stem: string, takenAt: string, serial: string | null) {
    library.add(
      {
        source: "",
        size: 1,
        location: { folder: takenAt.slice(0, 10), stem },
        extension: ".jpg",
        sha256: stem,
      },
      takenAt,
    );
    const id = library.photos().find(({ name }) => name === stem)?.id ?? 0;
    library.saveDetails(id, { ...noDetails, camera: "FUJIFILM X-T5", serial });
    return id;
  }

  it("tells camera bodies apart by serial number", () => {
    const first = addPhoto("A1", "2027-01-04T09:00:00", "111");
    const second = addPhoto("A2", "2027-01-04T10:00:00", "222");
    expect(library.dustSubject(first)).toEqual({
      camera: "FUJIFILM X-T5 #111",
      day: "2027-01-04",
      aperture: null,
    });
    expect(library.dustSubject(second)?.camera).toBe("FUJIFILM X-T5 #222");
  });

  it("falls back to the camera model without a serial number", () => {
    const id = addPhoto("B1", "2027-01-04T09:00:00", null);
    expect(library.dustSubject(id)?.camera).toBe("FUJIFILM X-T5");
  });

  it("has no subject for a photo without details or a capture time", () => {
    expect(library.dustSubject(1)).toBeNull();
    const id = addPhoto("C1", "2027-01-04T09:00:00", null);
    library.saveDetails(id, noDetails);
    expect(library.dustSubject(id)).toBeNull();
  });

  it("lists the photos of a camera within a span of days", () => {
    const early = addPhoto("D1", "2027-01-04T09:00:00", "111");
    const late = addPhoto("D2", "2027-01-06T23:59:00", "111");
    addPhoto("D3", "2027-01-05T10:00:00", "222");
    addPhoto("D4", "2027-01-07T10:00:00", "111");
    expect(
      library.dustPhotosOf("FUJIFILM X-T5 #111", "2027-01-04", "2027-01-06"),
    ).toEqual([
      { id: early, aperture: null },
      { id: late, aperture: null },
    ]);
  });

  it("keeps dust spots with their span, changes them and deletes them", () => {
    library.saveDust({
      id: null,
      camera: "X",
      from: "2027-01-04",
      to: "2027-01-04",
      spots: [spot],
    });
    const [saved] = library.dustRecords("X");
    expect(saved).toEqual({
      id: 1,
      camera: "X",
      from: "2027-01-04",
      to: "2027-01-04",
      spots: [spot],
    });
    library.saveDust({
      ...(saved as NonNullable<typeof saved>),
      to: "2027-01-09",
    });
    expect(library.dustRecords("X")[0]?.to).toBe("2027-01-09");
    expect(library.dustRecords("Y")).toEqual([]);
    library.deleteDust(1);
    expect(library.dustRecords("X")).toEqual([]);
  });

  it("keeps the snapped spot with its measured profile, and forgets both with the record", () => {
    library.saveDust({
      id: null,
      camera: "X",
      from: "2027-01-04",
      to: "2027-01-04",
      spots: [{ x: 0.31, y: 0.21, radius: 0.01, snapped: true }],
    });
    const [saved] = library.dustRecords("X");
    expect(saved?.spots).toEqual([
      { x: 0.31, y: 0.21, radius: 0.01, snapped: true },
    ]);
    const group = { photos: 3, transmission: [[0.5], [0.6], [0.7]] };
    const measurement = {
      stamp: "a",
      spots: [
        {
          spot: { x: 0.31, y: 0.21, radius: 0.01 },
          profile: { photos: 3, all: group, groups: { wide: group } },
        },
      ],
    };
    library.saveDustMeasurement(1, measurement);
    expect(library.dustMeasurement(1)).toEqual(measurement);
    expect(library.allDust()).toHaveLength(1);
    library.deleteDust(1);
    expect(library.dustMeasurement(1)).toBeNull();
  });

  it("remembers a photo that leaves its dust, and bumps the edit version of photos touched", () => {
    const id = addPhoto("E1", "2027-01-04T09:00:00", null);
    expect(library.leavesDust(id)).toBe(false);
    library.setLeavesDust(id, true);
    expect(library.leavesDust(id)).toBe(true);
    const before = library.photos().find((photo) => photo.id === id);
    library.touchPhotos([id]);
    const after = library.photos().find((photo) => photo.id === id);
    expect(after?.editVersion).toBe((before?.editVersion ?? 0) + 1);
  });

  it("does not read details again once they were saved with their serial number", () => {
    const id = addPhoto("F1", "2027-01-04T09:00:00", null);
    expect(library.undetailed().map((photo) => photo.id)).not.toContain(id);
  });
});

describe("SqliteLibrary opened on a database made before sensor dust", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "lightbox-old-"));
  });

  afterEach(() => rm(folder, { recursive: true }));

  it("adds the new tables and columns and keeps what was there", () => {
    const path = join(folder, "library.sqlite");
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE photos (
        id INTEGER PRIMARY KEY,
        folder TEXT NOT NULL,
        stem TEXT NOT NULL COLLATE NOCASE,
        taken_at TEXT,
        rating TEXT,
        edit_source TEXT NOT NULL DEFAULT 'automatic',
        edit TEXT,
        source_before_original TEXT,
        edit_version INTEGER NOT NULL DEFAULT 0,
        UNIQUE (folder, stem)
      ) STRICT;
      CREATE TABLE files (
        id INTEGER PRIMARY KEY,
        photo_id INTEGER NOT NULL REFERENCES photos (id),
        relative_path TEXT NOT NULL UNIQUE,
        extension TEXT NOT NULL,
        sha256 TEXT NOT NULL UNIQUE,
        size INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE details (
        photo_id INTEGER PRIMARY KEY REFERENCES photos (id),
        camera TEXT, lens TEXT, aperture REAL, exposure_time REAL, iso REAL,
        focal_length REAL, latitude REAL, longitude REAL
      ) STRICT;
      INSERT INTO photos (folder, stem, taken_at, rating)
        VALUES ('2027-01-03', 'OLD1', '2027-01-03T10:00:00', 'yes');
      INSERT INTO files (photo_id, relative_path, extension, sha256, size)
        VALUES (1, '2027-01-03/OLD1.jpg', '.jpg', 'old', 1);
      INSERT INTO details (photo_id, camera) VALUES (1, 'FUJIFILM X-T5');
    `);
    old.close();

    const reopened = new SqliteLibrary(path);
    expect(reopened.photos()).toMatchObject([{ name: "OLD1", rating: "yes" }]);
    expect(reopened.undetailed()).toEqual([
      { id: 1, path: "2027-01-03/OLD1.jpg" },
    ]);
    expect(reopened.dustSubject(1)).toEqual({
      camera: "FUJIFILM X-T5",
      day: "2027-01-03",
      aperture: null,
    });
    reopened.saveDust({
      id: null,
      camera: "FUJIFILM X-T5",
      from: "2027-01-03",
      to: "2027-01-03",
      spots: [{ x: 0.5, y: 0.5, radius: 0.01, snapped: false }],
    });
    reopened.setLeavesDust(1, true);
    reopened.saveDetails(1, {
      ...noDetails,
      camera: "FUJIFILM X-T5",
      serial: "9",
    });
    expect(reopened.undetailed()).toEqual([]);
    expect(reopened.dustSubject(1)?.camera).toBe("FUJIFILM X-T5 #9");
    reopened.close();

    const again = new SqliteLibrary(path);
    expect(again.dustRecords("FUJIFILM X-T5")).toHaveLength(1);
    expect(again.leavesDust(1)).toBe(true);
    again.close();
  });
});
