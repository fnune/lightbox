import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  type CatalogPhoto,
  type PhotoEdit,
  type Rating,
  ratingSchema,
} from "../../shared/api.js";
import {
  type Edit,
  type EditSource,
  editSchema,
  editSourceSchema,
  untouched,
} from "../../shared/edit.js";
import {
  type Measurement,
  measurementSchema,
  measurementVersion,
} from "../../shared/measurements.js";
import type { ModelAnswer } from "../../shared/suggestions.js";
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
import type {
  Publication,
  PublicationRecords,
  PublishablePhoto,
} from "../domain/publisher.js";
import type { RefinablePhoto } from "../domain/refiner.js";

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
  CREATE TABLE IF NOT EXISTS publications (
    photo_id INTEGER PRIMARY KEY REFERENCES photos (id),
    asset_id TEXT NOT NULL,
    contents TEXT NOT NULL,
    is_favorite INTEGER NOT NULL,
    is_ours INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS model_answers (
    group_key TEXT PRIMARY KEY,
    photo_id INTEGER NOT NULL REFERENCES photos (id),
    reason TEXT NOT NULL,
    model TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS measurements (
    photo_id INTEGER PRIMARY KEY REFERENCES photos (id),
    version INTEGER NOT NULL,
    measurement TEXT NOT NULL
  ) STRICT;
`;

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

const locationRow = z.object({ folder: z.string(), stem: z.string() });
const idRow = z.object({ id: z.number() });
const pathRow = z.object({ path: z.string() });
const photoRow = z.object({
  id: z.number(),
  name: z.string(),
  folder: z.string(),
  takenAt: z.string().nullable(),
  rating: ratingSchema.nullable(),
  editSource: editSourceSchema,
  editVersion: z.number(),
  published: z.number().transform(Boolean),
  hasRaw: z.number().transform(Boolean),
});
const editRow = z.object({
  source: editSourceSchema,
  edit: z.string().nullable(),
});
const keptRow = z.object({
  id: z.number(),
  name: z.string(),
  jpegPath: z.string(),
  takenAt: z.string().nullable(),
  rating: ratingSchema,
  assetId: z.string().nullable(),
  contents: z.string().nullable(),
  publishedFavorite: z.number().nullable(),
  isOurs: z.number().nullable(),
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
  implements ImportCatalog, CopyRecords, PublicationRecords, MeasurementRecords
{
  private readonly database: DatabaseSync;

  constructor(path: string) {
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec("PRAGMA journal_mode = WAL");
    this.database.exec(schema);
    this.database.exec("PRAGMA user_version = 1");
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
                edit_source AS editSource, edit_version AS editVersion,
                photos.id IN (SELECT photo_id FROM publications) AS published,
                EXISTS (
                  SELECT 1 FROM files AS raw WHERE raw.photo_id = photos.id
                    AND raw.extension IN (${rawExtensions})
                ) AS hasRaw
         FROM photos JOIN files ON files.photo_id = photos.id
         WHERE extension = '.jpg' ORDER BY taken_at, folder, stem`,
      )
      .all()
      .map((row) => photoRow.parse(row));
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

  edit(photoId: number): { source: EditSource; edit: Edit | null } | null {
    const row = this.database
      .prepare("SELECT edit_source AS source, edit FROM photos WHERE id = ?")
      .get(photoId);
    if (!row) return null;
    const { source, edit } = editRow.parse(row);
    if (source === "original") return { source, edit: untouched };
    return {
      source,
      edit: edit === null ? null : editSchema.parse(JSON.parse(edit)),
    };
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

  saveAutomaticEdit(photoId: number, edit: Edit): void {
    this.database
      .prepare(
        "UPDATE photos SET edit = ? WHERE id = ? AND edit_source = 'automatic'",
      )
      .run(JSON.stringify(edit), photoId);
  }

  saveRefinedEdit(photoId: number, edit: Edit): void {
    this.database
      .prepare(
        `UPDATE photos SET edit_source = 'claude', edit = ?,
                           edit_version = edit_version + 1
         WHERE id = ? AND edit_source = 'automatic'`,
      )
      .run(JSON.stringify(edit), photoId);
  }

  automaticallyEdited(): RefinablePhoto[] {
    return this.database
      .prepare(
        `SELECT photos.id, stem AS name
         FROM photos JOIN files ON files.photo_id = photos.id
         WHERE extension = '.jpg' AND rating IN ('yes', 'great')
           AND edit_source = 'automatic' ORDER BY taken_at, photos.id`,
      )
      .all()
      .map((row) => refinableRow.parse(row));
  }

  keptPhotos(): PublishablePhoto[] {
    return this.database
      .prepare(
        `SELECT photos.id, stem AS name, relative_path AS jpegPath,
                taken_at AS takenAt, rating, asset_id AS assetId, contents,
                is_favorite AS publishedFavorite, is_ours AS isOurs
         FROM photos JOIN files ON files.photo_id = photos.id
         LEFT JOIN publications ON publications.photo_id = photos.id
         WHERE extension = '.jpg' AND rating IN ('yes', 'great')
         ORDER BY taken_at, photos.id`,
      )
      .all()
      .map((row) => {
        const {
          rating,
          assetId,
          contents,
          publishedFavorite,
          isOurs,
          ...photo
        } = keptRow.parse(row);
        return {
          ...photo,
          isFavorite: rating === "great",
          publication:
            assetId === null || contents === null
              ? null
              : {
                  assetId,
                  contents,
                  isFavorite: publishedFavorite === 1,
                  isOurs: isOurs === 1,
                },
        };
      });
  }

  recordPublication(photoId: number, publication: Publication): void {
    this.database
      .prepare(
        `INSERT OR REPLACE INTO publications
           (photo_id, asset_id, contents, is_favorite, is_ours)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        photoId,
        publication.assetId,
        publication.contents,
        Number(publication.isFavorite),
        Number(publication.isOurs),
      );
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
