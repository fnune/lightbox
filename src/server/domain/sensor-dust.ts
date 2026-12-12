import type { DustCoverage, DustRequest, PhotoDust } from "../../shared/api.js";
import type { Spot } from "../../shared/edit.js";

export interface DustSubject {
  camera: string;
  day: string;
}

export interface DustRecord {
  id: number;
  camera: string;
  from: string;
  to: string;
  spots: Spot[];
}

export interface DustRecords {
  dustSubject(photoId: number): DustSubject | null;
  dustRecords(camera: string): DustRecord[];
  saveDust(record: Omit<DustRecord, "id"> & { id: number | null }): void;
  deleteDust(id: number): void;
  jpegPhotosOf(camera: string, from: string, to: string): number[];
  leavesDust(photoId: number): boolean;
  setLeavesDust(photoId: number, leaves: boolean): void;
  touchPhotos(photoIds: number[]): void;
}

export type VisibleDust = (photoId: number, spots: Spot[]) => Promise<Spot[]>;

export class DustRefused extends Error {}

export function covers(
  record: Pick<DustRecord, "from" | "to">,
  day: string,
): boolean {
  return record.from <= day && day <= record.to;
}

export class SensorDust {
  private readonly counted = new Map<string, number>();

  constructor(
    private readonly records: DustRecords,
    private readonly visible: VisibleDust,
  ) {}

  private covering(subject: DustSubject): DustRecord[] {
    return this.records
      .dustRecords(subject.camera)
      .filter((record) => covers(record, subject.day));
  }

  candidates(photoId: number): Spot[] {
    const subject = this.records.dustSubject(photoId);
    if (subject === null || this.records.leavesDust(photoId)) return [];
    return this.covering(subject).flatMap(({ spots }) => spots);
  }

  async view(photoId: number): Promise<PhotoDust> {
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
    const leaves = this.records.leavesDust(photoId);
    const from = record?.from ?? subject.day;
    const to = record?.to ?? subject.day;
    return {
      camera: subject.camera,
      spots: record?.spots ?? [],
      applied: await this.visible(photoId, this.candidates(photoId)),
      leaves,
      from,
      to,
      photos: this.records.jpegPhotosOf(subject.camera, from, to).length,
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
        ? this.records.jpegPhotosOf(subject.camera, record.from, record.to)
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
        spots,
      });
      for (const id of this.records.jpegPhotosOf(subject.camera, from, to)) {
        affected.add(id);
      }
    }
    this.records.touchPhotos([...affected]);
  }

  leave(photoId: number, leaves: boolean): void {
    this.records.setLeavesDust(photoId, leaves);
    this.records.touchPhotos([photoId]);
  }

  async coverage(photoId: number): Promise<DustCoverage> {
    const subject = this.records.dustSubject(photoId);
    const [record] = subject ? this.covering(subject) : [];
    if (!subject || !record) return { photos: 0, healed: 0 };
    const photoIds = this.records.jpegPhotosOf(
      subject.camera,
      record.from,
      record.to,
    );
    const key = JSON.stringify(record.spots);
    let healed = 0;
    for (const id of photoIds) {
      if (this.records.leavesDust(id)) continue;
      const cached = this.counted.get(`${id}:${key}`);
      const count = cached ?? (await this.visible(id, record.spots)).length;
      this.counted.set(`${id}:${key}`, count);
      if (count > 0) healed += 1;
    }
    return { photos: photoIds.length, healed };
  }
}
