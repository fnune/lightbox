import type { DustRequest, PhotoDust } from "../../shared/api.js";
import type { Spot } from "../../shared/edit.js";

export interface DustSubject {
  camera: string;
  day: string;
  aperture: number | null;
}

export interface DustRecord {
  id: number;
  camera: string;
  from: string;
  to: string;
  spots: Spot[];
}

export interface DustPhoto {
  id: number;
  aperture: number | null;
}

export interface DustRecords {
  dustSubject(photoId: number): DustSubject | null;
  dustRecords(camera: string): DustRecord[];
  allDust(): DustRecord[];
  saveDust(record: Omit<DustRecord, "id"> & { id: number | null }): void;
  deleteDust(id: number): void;
  dustPhotosOf(camera: string, from: string, to: string): DustPhoto[];
  leavesDust(photoId: number): boolean;
  setLeavesDust(photoId: number, leaves: boolean): void;
  touchPhotos(photoIds: number[]): void;
}

export class DustRefused extends Error {}

export function covers(
  record: Pick<DustRecord, "from" | "to">,
  day: string,
): boolean {
  return record.from <= day && day <= record.to;
}

export class SensorDust {
  constructor(private readonly records: DustRecords) {}

  private covering(subject: DustSubject): DustRecord[] {
    return this.records
      .dustRecords(subject.camera)
      .filter((record) => covers(record, subject.day));
  }

  candidates(photoId: number): Spot[] {
    const subject = this.records.dustSubject(photoId);
    if (subject === null || this.records.leavesDust(photoId)) return [];
    return this.covering(subject).flatMap((record) => record.spots);
  }

  view(photoId: number): PhotoDust {
    const subject = this.records.dustSubject(photoId);
    if (subject === null) {
      return {
        camera: null,
        spots: [],
        applied: [],
        leaves: false,
        from: null,
        to: null,
        photos: 0,
      };
    }
    const [record] = this.covering(subject);
    const from = record?.from ?? subject.day;
    const to = record?.to ?? subject.day;
    return {
      camera: subject.camera,
      spots: record?.spots ?? [],
      applied: this.candidates(photoId),
      leaves: this.records.leavesDust(photoId),
      from,
      to,
      photos: this.records.dustPhotosOf(subject.camera, from, to).length,
    };
  }

  mark(photoId: number, { spots, from, to }: DustRequest): void {
    const subject = this.records.dustSubject(photoId);
    if (subject === null) {
      throw new DustRefused(
        "This photo has no camera or capture date, so its dust cannot be told from another camera's.",
      );
    }
    if (!covers({ from, to }, subject.day)) {
      throw new DustRefused("The dates must include this photo.");
    }
    const [record] = this.covering(subject);
    const affected = new Set(
      record
        ? this.records
            .dustPhotosOf(subject.camera, record.from, record.to)
            .map(({ id }) => id)
        : [],
    );
    if (spots.length === 0) {
      if (record) this.records.deleteDust(record.id);
    } else {
      this.records.saveDust({
        id: record?.id ?? null,
        camera: subject.camera,
        from,
        to,
        spots: spots.map(({ x, y, radius }) => ({ x, y, radius })),
      });
      for (const { id } of this.records.dustPhotosOf(
        subject.camera,
        from,
        to,
      )) {
        affected.add(id);
      }
    }
    this.records.touchPhotos([...affected]);
  }

  leave(photoId: number, leaves: boolean): void {
    this.records.setLeavesDust(photoId, leaves);
    this.records.touchPhotos([photoId]);
  }
}
