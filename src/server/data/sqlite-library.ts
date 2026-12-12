import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  type CatalogPhoto,
  type PhotoEdit,
  type Rating,
  ratingSchema,
} from "../../shared/api.js";
import type { Coordinates } from "../../shared/coordinates.js";
import {
  type Edit,
  type EditSource,
  editSchema,
  editSourceSchema,
  rotationSchema,
  spotSchema,
  untouched,
} from "../../shared/edit.js";
import {
  type Measurement,
  measurementSchema,
  measurementVersion,
} from "../../shared/measurements.js";
import type { ModelAnswer } from "../../shared/suggestions.js";
import type { ReadDetails } from "../domain/details.js";
import type {
  ExportablePhoto,
  ExportRecord,
  ExportRecords,
} from "../domain/exporter.js";
import type {
  ChangeSet,
  HistoryRecords,
  PhotoChange,
  PhotoState,
} from "../domain/history.js";
import {
  type PhotoLocation,
  type PlannedFile,
  relativePath,
} from "../domain/import-plan.js";
import type { ImportCatalog } from "../domain/importer.js";
import type {
  MeasurementRecords,
  PhotoToMeasure,
} from "../domain/measuring.js";
import type { CopyRecords, StoredFile } from "../domain/mirror.js";
import type { RefinablePhoto } from "../domain/refiner.js";
import type {
  DustMeasurement,
  DustPhoto,
  DustRecord,
  DustRecords,
  DustSubject,
} from "../domain/sensor-dust.js";

const schema = `
  CREATE TABLE IF NOT EXISTS photos (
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
    set_latitude REAL,
    set_longitude REAL,
    UNIQUE (folder, stem)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY,
    photo_id INTEGER NOT NULL REFERENCES photos (id),
    relative_path TEXT NOT NULL UNIQUE,
    extension TEXT NOT NULL,
    sha256 TEXT NOT NULL UNIQUE,
    size INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS copies (
    file_id INTEGER NOT NULL REFERENCES files (id),
    destination TEXT NOT NULL,
    PRIMARY KEY (file_id, destination)
  ) STRICT;
  DROP TABLE IF EXISTS publications;
  CREATE TABLE IF NOT EXISTS details (
    photo_id INTEGER PRIMARY KEY REFERENCES photos (id),
    camera TEXT,
    lens TEXT,
    aperture REAL,
    exposure_time REAL,
    iso REAL,
    focal_length REAL,
    latitude REAL,
    longitude REAL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS exports (
    target TEXT NOT NULL,
    photo_id INTEGER NOT NULL REFERENCES photos (id),
    file_name TEXT NOT NULL,
    contents TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    PRIMARY KEY (target, photo_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS model_answers (
    group_key TEXT PRIMARY KEY,
    photo_id INTEGER NOT NULL REFERENCES photos (id),
    reason TEXT NOT NULL,
    model TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS change_sets (
    id INTEGER PRIMARY KEY,
    label TEXT NOT NULL,
    undone INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS photo_changes (
    set_id INTEGER NOT NULL REFERENCES change_sets (id) ON DELETE CASCADE,
    photo_id INTEGER NOT NULL REFERENCES photos (id),
    before TEXT NOT NULL,
    after TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS measurements (
    photo_id INTEGER PRIMARY KEY REFERENCES photos (id),
    version INTEGER NOT NULL,
    measurement TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sensor_dust (
    id INTEGER PRIMARY KEY,
    camera TEXT NOT NULL,
    first_day TEXT NOT NULL,
    last_day TEXT NOT NULL,
    spots TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS dust_measurements (
    dust_id INTEGER PRIMARY KEY REFERENCES sensor_dust (id) ON DELETE CASCADE,
    stamp TEXT NOT NULL,
    spots TEXT NOT NULL
  ) STRICT;
`;

const cameraBody = `CASE WHEN details.serial IS NOT NULL
  THEN details.camera || ' #' || details.serial ELSE details.camera END`;
const captureDay = "substr(photos.taken_at, 1, 10)";

const videoExtensions = [".mov", ".mp4", ".m4v", ".avi", ".mts"]
  .map((extension) => `'${extension}'`)
  .join(", ");

const rawExtensions = [
  ".raf",
  ".dng",
  ".nef",
  ".cr2",
  ".cr3",
  ".arw",
  ".orf",
  ".rw2",
  ".pef",
]
  .map((extension) => `'${extension}'`)
  .join(", ");

const primaryFile = `
  SELECT primary_file.id FROM files AS primary_file
  WHERE primary_file.photo_id = photos.id
    AND (primary_file.extension = '.jpg'
      OR primary_file.extension IN (${rawExtensions})
      OR primary_file.extension IN (${videoExtensions}))
  ORDER BY CASE
    WHEN primary_file.extension = '.jpg' THEN 0
    WHEN primary_file.extension IN (${rawExtensions}) THEN 1
    ELSE 2
  END
  LIMIT 1`;

const locationRow = z.object({ folder: z.string(), stem: z.string() });
const columnRow = z.object({ name: z.string() });
const idRow = z.object({ id: z.number() });
const subjectRow = z.object({
  camera: z.string(),
  day: z.string(),
  aperture: z.number().nullable(),
});
const dustPhotoRow = z.object({
  id: z.number(),
  aperture: z.number().nullable(),
});
const storedDustSpot = spotSchema.extend({
  snapped: z.boolean().default(false),
});
const dustGroup = z.object({
  photos: z.number(),
  transmission: z.array(z.array(z.number())),
});
const dustProfile = z.object({
  photos: z.number(),
  all: dustGroup.nullable(),
  groups: z.object({
    wide: dustGroup.optional(),
    middle: dustGroup.optional(),
    narrow: dustGroup.optional(),
  }),
});
const dustMeasurementRow = z.object({
  stamp: z.string(),
  spots: z.string(),
});
const measuredDustSpots = z.array(
  z.object({ spot: spotSchema, profile: dustProfile }),
);
const dustRow = z.object({
  id: z.number(),
  camera: z.string(),
  from: z.string(),
  to: z.string(),
  spots: z.string(),
});
const leavesRow = z.object({ leaves: z.number() });
const pathRow = z.object({ path: z.string() });
const photoRow = z.object({
  id: z.number(),
  name: z.string(),
  folder: z.string(),
  takenAt: z.string().nullable(),
  rating: ratingSchema.nullable(),
  editSource: editSourceSchema,
  editVersion: z.number(),
  rotation: rotationSchema,
  flipped: z.number().transform(Boolean),
  hasRaw: z.number().transform(Boolean),
  kind: z.enum(["jpeg", "raw", "video"]),
  hasDetails: z.number().transform(Boolean),
  camera: z.string().nullable(),
  lens: z.string().nullable(),
  aperture: z.number().nullable(),
  exposureTime: z.number().nullable(),
  iso: z.number().nullable(),
  focalLength: z.number().nullable(),
  latitude: z.number().nullable(),
  setLatitude: z.number().nullable(),
  setLongitude: z.number().nullable(),
  longitude: z.number().nullable(),
});
const undetailedRow = z.object({ id: z.number(), path: z.string() });
const photoStateSchema = z.object({
  rating: ratingSchema.nullable(),
  editSource: editSourceSchema,
  edit: z.string().nullable(),
  sourceBeforeOriginal: editSourceSchema.nullable(),
  setLatitude: z.number().nullable().default(null),
  setLongitude: z.number().nullable().default(null),
});
const changeSetRow = z.object({ id: z.number(), label: z.string() });
const photoChangeRow = z.object({
  photoId: z.number(),
  before: z.string(),
  after: z.string(),
});
const keptChangeSets = 500;

const editRow = z.object({
  source: editSourceSchema,
  edit: z.string().nullable(),
});
const exportableRow = z.object({
  id: z.number(),
  name: z.string(),
  jpegPath: z.string(),
  takenAt: z.string().nullable(),
  rating: ratingSchema.nullable(),
  setLatitude: z.number().nullable(),
  setLongitude: z.number().nullable(),
});
const exportRecordRow = z.object({
  photoId: z.number(),
  fileName: z.string(),
  contents: z.string(),
  sha256: z.string(),
});
const refinableRow = z.object({ id: z.number(), name: z.string() });
const storedFileRow = z.object({
  id: z.number(),
  relativePath: z.string(),
  sha256: z.string(),
});
const toMeasureRow = z.object({
  id: z.number(),
  name: z.string(),
  jpegPath: z.string(),
});
const measurementRow = z.object({
  photoId: z.number(),
  measurement: z.string(),
});
const answerRow = z.object({
  key: z.string(),
  photoId: z.number(),
  reason: z.string(),
  model: z.string(),
});
const countsRow = z.object({ files: z.number(), inOnePlace: z.number() });

export class SqliteLibrary
  implements
    ImportCatalog,
    CopyRecords,
    ExportRecords,
    MeasurementRecords,
    HistoryRecords,
    DustRecords
{
  private readonly database: DatabaseSync;

  constructor(path: string) {
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec("PRAGMA journal_mode = WAL");
    this.database.exec(schema);
    this.addColumns("photos", {
      set_latitude: "REAL",
      set_longitude: "REAL",
      leave_dust: "INTEGER NOT NULL DEFAULT 0",
    });
    this.addColumns("details", {
      serial: "TEXT",
      serial_read: "INTEGER NOT NULL DEFAULT 0",
    });
    this.database.exec("PRAGMA user_version = 1");
  }

  private addColumns(table: string, wanted: Record<string, string>): void {
    const columns = new Set(
      this.database
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map((row) => columnRow.parse(row).name),
    );
    for (const [column, definition] of Object.entries(wanted)) {
      if (!columns.has(column)) {
        this.database.exec(
          `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`,
        );
      }
    }
  }

  close(): void {
    this.database.close();
  }

  locate(sha256: string): PhotoLocation | null {
    const row = this.database
      .prepare(
        `SELECT folder, stem FROM photos
         JOIN files ON files.photo_id = photos.id WHERE sha256 = ?`,
      )
      .get(sha256);
    return row ? locationRow.parse(row) : null;
  }

  isStemTaken({ folder, stem }: PhotoLocation): boolean {
    return (
      this.database
        .prepare("SELECT id FROM photos WHERE folder = ? AND stem = ?")
        .get(folder, stem) !== undefined
    );
  }

  add(file: PlannedFile, takenAt: string | null): void {
    const { folder, stem } = file.location;
    this.database.exec("BEGIN");
    try {
      const { id } = idRow.parse(
        this.database
          .prepare(
            `INSERT INTO photos (folder, stem, taken_at) VALUES (?, ?, ?)
             ON CONFLICT (folder, stem)
             DO UPDATE SET taken_at = coalesce(taken_at, excluded.taken_at)
             RETURNING id`,
          )
          .get(folder, stem, takenAt),
      );
      this.database
        .prepare(
          `INSERT INTO files (photo_id, relative_path, extension, sha256, size)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          relativePath(file.location, file.extension),
          file.extension,
          file.sha256,
          file.size,
        );
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  photos(): CatalogPhoto[] {
    return this.database
      .prepare(
        `SELECT photos.id, stem AS name, folder, taken_at AS takenAt, rating,
                CASE WHEN edit_source = 'automatic' AND edit IS NULL
                     THEN 'none' ELSE edit_source END AS editSource,
                edit_version AS editVersion,
                CASE WHEN edit_source = 'original' THEN 0
                     ELSE coalesce(json_extract(edit, '$.rotation'), 0) END AS rotation,
                CASE WHEN edit_source = 'original' THEN 0
                     ELSE coalesce(json_extract(edit, '$.flipped'), 0) END AS flipped,
                EXISTS (
                  SELECT 1 FROM files AS raw WHERE raw.photo_id = photos.id
                    AND raw.extension IN (${rawExtensions})
                ) AS hasRaw,
                CASE
                  WHEN files.extension = '.jpg' THEN 'jpeg'
                  WHEN files.extension IN (${rawExtensions}) THEN 'raw'
                  ELSE 'video'
                END AS kind,
                details.photo_id IS NOT NULL AS hasDetails,
                camera, lens, aperture, exposure_time AS exposureTime, iso,
                focal_length AS focalLength, latitude, longitude,
                set_latitude AS setLatitude, set_longitude AS setLongitude
         FROM photos JOIN files ON files.id = (${primaryFile})
         LEFT JOIN details ON details.photo_id = photos.id
         ORDER BY taken_at, folder, stem`,
      )
      .all()
      .map((row) => {
        const {
          hasDetails,
          camera,
          lens,
          aperture,
          exposureTime,
          iso,
          focalLength,
          latitude,
          longitude,
          setLatitude,
          setLongitude,
          ...photo
        } = photoRow.parse(row);
        const place =
          setLatitude !== null && setLongitude !== null
            ? { latitude: setLatitude, longitude: setLongitude, isSet: true }
            : latitude !== null && longitude !== null
              ? { latitude, longitude, isSet: false }
              : null;
        return {
          ...photo,
          place,
          details: hasDetails
            ? {
                camera,
                lens,
                aperture,
                exposureTime,
                iso,
                focalLength,
                latitude: place?.latitude ?? null,
                longitude: place?.longitude ?? null,
              }
            : null,
        };
      });
  }

  undetailed(): { id: number; path: string }[] {
    return this.database
      .prepare(
        `SELECT photos.id, relative_path AS path
         FROM photos JOIN files ON files.id = (${primaryFile})
         LEFT JOIN details ON details.photo_id = photos.id
         WHERE details.photo_id IS NULL OR details.serial_read = 0
         ORDER BY taken_at, photos.id`,
      )
      .all()
      .map((row) => undetailedRow.parse(row));
  }

  saveDetails(photoId: number, details: ReadDetails): void {
    this.database
      .prepare(
        `INSERT OR REPLACE INTO details
           (photo_id, camera, lens, aperture, exposure_time, iso,
            focal_length, latitude, longitude, serial, serial_read)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        photoId,
        details.camera,
        details.lens,
        details.aperture,
        details.exposureTime,
        details.iso,
        details.focalLength,
        details.latitude,
        details.longitude,
        details.serial,
      );
  }

  dustSubject(photoId: number): DustSubject | null {
    const row = this.database
      .prepare(
        `SELECT ${cameraBody} AS camera, ${captureDay} AS day,
                details.aperture AS aperture
         FROM photos JOIN details ON details.photo_id = photos.id
         WHERE photos.id = ? AND details.camera IS NOT NULL
           AND photos.taken_at IS NOT NULL`,
      )
      .get(photoId);
    return row ? subjectRow.parse(row) : null;
  }

  dustRecords(camera: string): DustRecord[] {
    return this.database
      .prepare(
        `SELECT id, camera, first_day AS "from", last_day AS "to", spots
         FROM sensor_dust WHERE camera = ? ORDER BY id`,
      )
      .all(camera)
      .map((row) => this.dustRecordOf(row));
  }

  allDust(): DustRecord[] {
    return this.database
      .prepare(
        `SELECT id, camera, first_day AS "from", last_day AS "to", spots
         FROM sensor_dust ORDER BY id`,
      )
      .all()
      .map((row) => this.dustRecordOf(row));
  }

  private dustRecordOf(row: unknown): DustRecord {
    const { spots, ...record } = dustRow.parse(row);
    return {
      ...record,
      spots: z.array(storedDustSpot).parse(JSON.parse(spots)),
    };
  }

  dustMeasurement(recordId: number): DustMeasurement | null {
    const row = this.database
      .prepare("SELECT stamp, spots FROM dust_measurements WHERE dust_id = ?")
      .get(recordId);
    if (!row) return null;
    const { stamp, spots } = dustMeasurementRow.parse(row);
    return { stamp, spots: measuredDustSpots.parse(JSON.parse(spots)) };
  }

  saveDustMeasurement(recordId: number, measurement: DustMeasurement): void {
    this.database
      .prepare(
        `INSERT OR REPLACE INTO dust_measurements (dust_id, stamp, spots)
         VALUES (?, ?, ?)`,
      )
      .run(recordId, measurement.stamp, JSON.stringify(measurement.spots));
  }

  saveDust(record: Omit<DustRecord, "id"> & { id: number | null }): void {
    const spots = JSON.stringify(record.spots);
    if (record.id === null) {
      this.database
        .prepare(
          `INSERT INTO sensor_dust (camera, first_day, last_day, spots)
           VALUES (?, ?, ?, ?)`,
        )
        .run(record.camera, record.from, record.to, spots);
    } else {
      this.database
        .prepare(
          `UPDATE sensor_dust SET first_day = ?, last_day = ?, spots = ?
           WHERE id = ?`,
        )
        .run(record.from, record.to, spots, record.id);
    }
  }

  deleteDust(id: number): void {
    this.database.prepare("DELETE FROM sensor_dust WHERE id = ?").run(id);
  }

  dustPhotosOf(camera: string, from: string, to: string): DustPhoto[] {
    return this.database
      .prepare(
        `SELECT photos.id, details.aperture AS aperture FROM photos
         JOIN details ON details.photo_id = photos.id
         JOIN files ON files.photo_id = photos.id AND files.extension = '.jpg'
         WHERE ${cameraBody} = ? AND ${captureDay} BETWEEN ? AND ?
         ORDER BY photos.taken_at, photos.id`,
      )
      .all(camera, from, to)
      .map((row) => dustPhotoRow.parse(row));
  }

  leavesDust(photoId: number): boolean {
    const row = this.database
      .prepare("SELECT leave_dust AS leaves FROM photos WHERE id = ?")
      .get(photoId);
    return row ? leavesRow.parse(row).leaves === 1 : false;
  }

  setLeavesDust(photoId: number, leaves: boolean): void {
    this.database
      .prepare("UPDATE photos SET leave_dust = ? WHERE id = ?")
      .run(leaves ? 1 : 0, photoId);
  }

  touchPhotos(photoIds: number[]): void {
    const touch = this.database.prepare(
      "UPDATE photos SET edit_version = edit_version + 1 WHERE id = ?",
    );
    for (const photoId of photoIds) touch.run(photoId);
  }

  jpegPath(photoId: number): string | null {
    const row = this.database
      .prepare(
        `SELECT relative_path AS path FROM files
         WHERE photo_id = ? AND extension = '.jpg'`,
      )
      .get(photoId);
    return row ? pathRow.parse(row).path : null;
  }

  videoPath(photoId: number): string | null {
    const row = this.database
      .prepare(
        `SELECT relative_path AS path FROM files
         WHERE photo_id = ? AND extension IN (${videoExtensions})`,
      )
      .get(photoId);
    return row ? pathRow.parse(row).path : null;
  }

  rawPath(photoId: number): string | null {
    const row = this.database
      .prepare(
        `SELECT relative_path AS path FROM files
         WHERE photo_id = ? AND extension IN (${rawExtensions})`,
      )
      .get(photoId);
    return row ? pathRow.parse(row).path : null;
  }

  rate(photoId: number, rating: Rating | null): boolean {
    const { changes } = this.database
      .prepare("UPDATE photos SET rating = ? WHERE id = ?")
      .run(rating, photoId);
    return changes === 1;
  }

  setLocation(photoId: number, location: Coordinates | null): boolean {
    const { changes } = this.database
      .prepare(
        "UPDATE photos SET set_latitude = ?, set_longitude = ? WHERE id = ?",
      )
      .run(location?.latitude ?? null, location?.longitude ?? null, photoId);
    return changes === 1;
  }

  edit(photoId: number): { source: EditSource; edit: Edit } | null {
    const row = this.database
      .prepare("SELECT edit_source AS source, edit FROM photos WHERE id = ?")
      .get(photoId);
    if (!row) return null;
    const { source, edit } = editRow.parse(row);
    if (source === "original") return { source, edit: untouched };
    if (edit === null) {
      return {
        source: source === "automatic" ? "none" : source,
        edit: untouched,
      };
    }
    return { source, edit: editSchema.parse(JSON.parse(edit)) };
  }

  saveEdit(photoId: number, { source, edit }: PhotoEdit): void {
    this.database
      .prepare(
        `UPDATE photos SET edit_source = ?, edit = ?,
                           edit_version = edit_version + 1 WHERE id = ?`,
      )
      .run(source, JSON.stringify(edit), photoId);
  }

  useOriginal(photoId: number): void {
    this.database
      .prepare(
        `UPDATE photos SET source_before_original = edit_source,
                           edit_source = 'original',
                           edit_version = edit_version + 1
         WHERE id = ? AND edit_source <> 'original'`,
      )
      .run(photoId);
  }

  restoreEdit(photoId: number): void {
    this.database
      .prepare(
        `UPDATE photos SET edit_source = coalesce(source_before_original, 'automatic'),
                           edit_version = edit_version + 1
         WHERE id = ? AND edit_source = 'original'`,
      )
      .run(photoId);
  }

  photoState(photoId: number): PhotoState | null {
    const row = this.database
      .prepare(
        `SELECT rating, edit_source AS editSource, edit,
                source_before_original AS sourceBeforeOriginal,
                set_latitude AS setLatitude, set_longitude AS setLongitude
         FROM photos WHERE id = ?`,
      )
      .get(photoId);
    return row ? photoStateSchema.parse(row) : null;
  }

  restoreState(photoId: number, state: PhotoState): void {
    this.database
      .prepare(
        `UPDATE photos SET rating = ?, edit_source = ?, edit = ?,
                           source_before_original = ?,
                           set_latitude = ?, set_longitude = ?,
                           edit_version = edit_version + 1
         WHERE id = ?`,
      )
      .run(
        state.rating,
        state.editSource,
        state.edit,
        state.sourceBeforeOriginal,
        state.setLatitude,
        state.setLongitude,
        photoId,
      );
  }

  recordChangeSet(label: string, changes: PhotoChange[]): void {
    this.database.exec("BEGIN");
    try {
      this.database.prepare("DELETE FROM change_sets WHERE undone = 1").run();
      const { lastInsertRowid } = this.database
        .prepare("INSERT INTO change_sets (label) VALUES (?)")
        .run(label);
      const insert = this.database.prepare(
        "INSERT INTO photo_changes (set_id, photo_id, before, after) VALUES (?, ?, ?, ?)",
      );
      for (const { photoId, before, after } of changes) {
        insert.run(
          lastInsertRowid,
          photoId,
          JSON.stringify(before),
          JSON.stringify(after),
        );
      }
      this.database
        .prepare(
          `DELETE FROM change_sets WHERE id <= (
             SELECT id FROM change_sets ORDER BY id DESC LIMIT 1 OFFSET ?)`,
        )
        .run(keptChangeSets);
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  lastDone(): ChangeSet | null {
    return this.changeSet(
      "SELECT id, label FROM change_sets WHERE undone = 0 ORDER BY id DESC LIMIT 1",
    );
  }

  firstUndone(): ChangeSet | null {
    return this.changeSet(
      "SELECT id, label FROM change_sets WHERE undone = 1 ORDER BY id LIMIT 1",
    );
  }

  markUndone(id: number, undone: boolean): void {
    this.database
      .prepare("UPDATE change_sets SET undone = ? WHERE id = ?")
      .run(undone ? 1 : 0, id);
  }

  private changeSet(query: string): ChangeSet | null {
    const row = this.database.prepare(query).get();
    if (!row) return null;
    const { id, label } = changeSetRow.parse(row);
    const changes = this.database
      .prepare(
        `SELECT photo_id AS photoId, before, after FROM photo_changes
         WHERE set_id = ? ORDER BY rowid`,
      )
      .all(id)
      .map((change) => {
        const { photoId, before, after } = photoChangeRow.parse(change);
        return {
          photoId,
          before: photoStateSchema.parse(JSON.parse(before)),
          after: photoStateSchema.parse(JSON.parse(after)),
        };
      });
    return { id, label, changes };
  }

  saveRefinedEdit(photoId: number, edit: Edit): void {
    this.database
      .prepare(
        `UPDATE photos SET edit_source = 'claude', edit = ?,
                           edit_version = edit_version + 1
         WHERE id = ? AND edit_source = 'automatic' AND edit IS NOT NULL`,
      )
      .run(JSON.stringify(edit), photoId);
  }

  automaticallyEdited(): RefinablePhoto[] {
    return this.database
      .prepare(
        `SELECT photos.id, stem AS name
         FROM photos JOIN files ON files.photo_id = photos.id
         WHERE extension = '.jpg' AND rating IN ('yes', 'great')
           AND edit_source = 'automatic' AND edit IS NOT NULL
         ORDER BY taken_at, photos.id`,
      )
      .all()
      .map((row) => refinableRow.parse(row));
  }

  exportablePhotos(): ExportablePhoto[] {
    return this.database
      .prepare(
        `SELECT photos.id, stem AS name, relative_path AS jpegPath,
                taken_at AS takenAt, rating,
                set_latitude AS setLatitude, set_longitude AS setLongitude
         FROM photos JOIN files ON files.photo_id = photos.id
         WHERE extension = '.jpg' AND rating IN ('yes', 'great')
         ORDER BY taken_at, photos.id`,
      )
      .all()
      .map((row) => {
        const { rating, setLatitude, setLongitude, ...photo } =
          exportableRow.parse(row);
        return {
          ...photo,
          isGreat: rating === "great",
          location:
            setLatitude !== null && setLongitude !== null
              ? { latitude: setLatitude, longitude: setLongitude }
              : null,
        };
      });
  }

  exportableAmong(photoIds: number[]): ExportablePhoto[] {
    const chosen = new Set(photoIds);
    return this.database
      .prepare(
        `SELECT photos.id, stem AS name, relative_path AS jpegPath,
                taken_at AS takenAt, rating,
                set_latitude AS setLatitude, set_longitude AS setLongitude
         FROM photos JOIN files ON files.photo_id = photos.id
         WHERE extension = '.jpg'
         ORDER BY taken_at, photos.id`,
      )
      .all()
      .map((row) => {
        const { rating, setLatitude, setLongitude, ...photo } =
          exportableRow.parse(row);
        return {
          ...photo,
          isGreat: rating === "great",
          location:
            setLatitude !== null && setLongitude !== null
              ? { latitude: setLatitude, longitude: setLongitude }
              : null,
        };
      })
      .filter(({ id }) => chosen.has(id));
  }

  exportRecords(target: string): ExportRecord[] {
    return this.database
      .prepare(
        `SELECT photo_id AS photoId, file_name AS fileName, contents, sha256
         FROM exports WHERE target = ? ORDER BY photo_id`,
      )
      .all(target)
      .map((row) => exportRecordRow.parse(row));
  }

  recordExport(target: string, record: ExportRecord): void {
    this.database
      .prepare(
        `INSERT OR REPLACE INTO exports
           (target, photo_id, file_name, contents, sha256)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        target,
        record.photoId,
        record.fileName,
        record.contents,
        record.sha256,
      );
  }

  forgetExport(target: string, photoId: number): void {
    this.database
      .prepare("DELETE FROM exports WHERE target = ? AND photo_id = ?")
      .run(target, photoId);
  }

  filesWithoutCopy(destination: string): StoredFile[] {
    return this.database
      .prepare(
        `SELECT id, relative_path AS relativePath, sha256 FROM files
         WHERE id NOT IN (SELECT file_id FROM copies WHERE destination = ?)
         ORDER BY id`,
      )
      .all(destination)
      .map((row) => storedFileRow.parse(row));
  }

  recordCopy(fileId: number, destination: string): void {
    this.database
      .prepare("INSERT INTO copies (file_id, destination) VALUES (?, ?)")
      .run(fileId, destination);
  }

  unmeasured(): PhotoToMeasure[] {
    return this.database
      .prepare(
        `SELECT photos.id, stem AS name, relative_path AS jpegPath
         FROM photos JOIN files ON files.photo_id = photos.id
         LEFT JOIN measurements ON measurements.photo_id = photos.id
         WHERE extension = '.jpg'
           AND (measurements.version IS NULL OR measurements.version < ?)
         ORDER BY taken_at, photos.id`,
      )
      .all(measurementVersion)
      .map((row) => toMeasureRow.parse(row));
  }

  saveMeasurement(photoId: number, measurement: Measurement): void {
    this.database
      .prepare(
        `INSERT OR REPLACE INTO measurements (photo_id, version, measurement)
         VALUES (?, ?, ?)`,
      )
      .run(photoId, measurementVersion, JSON.stringify(measurement));
  }

  measurements(): Map<number, Measurement> {
    const rows = this.database
      .prepare(
        `SELECT photo_id AS photoId, measurement FROM measurements
         WHERE version = ?`,
      )
      .all(measurementVersion)
      .map((row) => measurementRow.parse(row));
    return new Map(
      rows.map(({ photoId, measurement }) => [
        photoId,
        measurementSchema.parse(JSON.parse(measurement)),
      ]),
    );
  }

  saveModelAnswer(key: string, answer: ModelAnswer): void {
    this.database
      .prepare(
        `INSERT OR REPLACE INTO model_answers (group_key, photo_id, reason, model)
         VALUES (?, ?, ?, ?)`,
      )
      .run(key, answer.photoId, answer.reason, answer.model);
  }

  modelAnswers(): Map<string, ModelAnswer> {
    const rows = this.database
      .prepare(
        `SELECT group_key AS key, photo_id AS photoId, reason, model
         FROM model_answers`,
      )
      .all()
      .map((row) => answerRow.parse(row));
    return new Map(rows.map(({ key, ...answer }) => [key, answer]));
  }

  counts(): { files: number; inOnePlace: number } {
    return countsRow.parse(
      this.database
        .prepare(
          `SELECT count(*) AS files,
                  count(*) FILTER (
                    WHERE id NOT IN (SELECT file_id FROM copies)
                  ) AS inOnePlace
           FROM files`,
        )
        .get(),
    );
  }
}
