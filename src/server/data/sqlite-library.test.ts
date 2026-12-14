import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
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

  it("lists how a crop changes a photo's shape, and none for the original", () => {
    expect(library.photos()[0]?.cropRatio).toBe(1);
    library.saveEdit(1, {
      source: "manual",
      edit: { ...manual, crop: { x: 0, y: 0, width: 0.5, height: 1 } },
    });
    expect(library.photos()[0]?.cropRatio).toBe(0.5);
    library.useOriginal(1);
    expect(library.photos()[0]?.cropRatio).toBe(1);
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

describe("SqliteLibrary opened on an older database", () => {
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
    expect(reopened.undetailed()).toEqual([]);
    reopened.close();
  });
});
