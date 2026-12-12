import type { DustRequest, PhotoDust } from "../../shared/api.js";
import {
  type DustCorrection,
  type DustProfile,
  showsDust,
  transmissionFor,
} from "../../shared/dust.js";
import type { Spot } from "../../shared/edit.js";

export interface DustSubject {
  camera: string;
  day: string;
  aperture: number | null;
}

export interface DustSpot extends Spot {
  snapped: boolean;
}

export interface DustRecord {
  id: number;
  camera: string;
  from: string;
  to: string;
  spots: DustSpot[];
}

export interface DustPhoto {
  id: number;
  aperture: number | null;
}

export interface MeasuredSpot {
  spot: Spot;
  profile: DustProfile;
}

export interface DustMeasurement {
  stamp: string;
  spots: MeasuredSpot[];
}

export interface DustRecords {
  dustSubject(photoId: number): DustSubject | null;
  dustRecords(camera: string): DustRecord[];
  allDust(): DustRecord[];
  saveDust(record: Omit<DustRecord, "id"> & { id: number | null }): void;
  deleteDust(id: number): void;
  dustPhotosOf(camera: string, from: string, to: string): DustPhoto[];
  dustMeasurement(recordId: number): DustMeasurement | null;
  saveDustMeasurement(recordId: number, measurement: DustMeasurement): void;
  leavesDust(photoId: number): boolean;
  setLeavesDust(photoId: number, leaves: boolean): void;
  touchPhotos(photoIds: number[]): void;
}

export interface DustMeasurer {
  measure(
    spot: Spot,
    photos: DustPhoto[],
    snaps: boolean,
  ): Promise<MeasuredSpot>;
}

export class DustRefused extends Error {}

export function covers(
  record: Pick<DustRecord, "from" | "to">,
  day: string,
): boolean {
  return record.from <= day && day <= record.to;
}

function sameSpot(a: Spot, b: Spot): boolean {
  return a.x === b.x && a.y === b.y && a.radius === b.radius;
}

export const dustMethod = 2;

function isStale(measurement: DustMeasurement | null): boolean {
  if (measurement === null) return false;
  try {
    return JSON.parse(measurement.stamp)[0] !== dustMethod;
  } catch {
    return true;
  }
}

export function stampOf(
  record: Pick<DustRecord, "from" | "to" | "spots">,
  photos: DustPhoto[],
): string {
  const ids = photos.reduce((sum, { id }) => sum + id, 0);
  return JSON.stringify([
    dustMethod,
    record.from,
    record.to,
    record.spots.map(({ x, y, radius }) => [x, y, radius]),
    photos.length,
    ids,
  ]);
}

export class SensorDust {
  private active: Promise<void> | null = null;
  private again = false;
  private readonly failed = new Map<number, string>();

  constructor(
    private readonly records: DustRecords,
    private readonly measurer: DustMeasurer,
  ) {}

  private covering(subject: DustSubject): DustRecord[] {
    return this.records
      .dustRecords(subject.camera)
      .filter((record) => covers(record, subject.day));
  }

  private correctionsOf(
    record: DustRecord,
    aperture: number | null,
  ): DustCorrection[] {
    const measurement = this.records.dustMeasurement(record.id);
    return record.spots.flatMap((spot) => {
      const found = measurement?.spots.find((each) =>
        sameSpot(each.spot, spot),
      );
      const transmission = found
        ? transmissionFor(found.profile, aperture)
        : null;
      if (found && !showsDust(transmission)) return [];
      return [
        {
          x: spot.x,
          y: spot.y,
          radius: spot.radius,
          transmission: found ? transmission : null,
        },
      ];
    });
  }

  candidates(photoId: number): DustCorrection[] {
    const subject = this.records.dustSubject(photoId);
    if (subject === null || this.records.leavesDust(photoId)) return [];
    return this.covering(subject).flatMap((record) =>
      this.correctionsOf(record, subject.aperture),
    );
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
        measured: null,
      };
    }
    const [record] = this.covering(subject);
    const from = record?.from ?? subject.day;
    const to = record?.to ?? subject.day;
    return {
      camera: subject.camera,
      spots: (record?.spots ?? []).map(({ x, y, radius }) => ({
        x,
        y,
        radius,
      })),
      applied: this.candidates(photoId),
      leaves: this.records.leavesDust(photoId),
      from,
      to,
      photos: this.records.dustPhotosOf(subject.camera, from, to).length,
      measured: record ? this.measuredAcross(record) : null,
    };
  }

  private measuredAcross(record: DustRecord): number | null {
    if (record.spots.length === 0) return null;
    const measurement = this.records.dustMeasurement(record.id);
    if (measurement === null) return null;
    const counts: number[] = [];
    for (const spot of record.spots) {
      const found = measurement.spots.find((each) => sameSpot(each.spot, spot));
      if (!found) return null;
      counts.push(found.profile.photos);
    }
    return Math.min(...counts);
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
        spots: spots.map((spot) => ({
          ...spot,
          snapped:
            record?.spots.some(
              (each) => each.snapped && sameSpot(each, spot),
            ) ?? false,
        })),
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
    void this.refresh();
  }

  leave(photoId: number, leaves: boolean): void {
    this.records.setLeavesDust(photoId, leaves);
    this.records.touchPhotos([photoId]);
  }

  refresh(): Promise<void> {
    if (this.active) {
      this.again = true;
      return this.active;
    }
    const started = this.measureAll().finally(() => {
      this.active = null;
    });
    this.active = started;
    return started;
  }

  private async measureAll(): Promise<void> {
    do {
      this.again = false;
      for (const record of this.records.allDust()) {
        const photos = this.records.dustPhotosOf(
          record.camera,
          record.from,
          record.to,
        );
        const stamp = stampOf(record, photos);
        const current = this.records.dustMeasurement(record.id);
        const unsnapped =
          isStale(current) || record.spots.some(({ snapped }) => !snapped);
        if (!unsnapped && current?.stamp === stamp) continue;
        if (this.failed.get(record.id) === stamp) continue;
        try {
          await this.measure(record, photos, current);
          this.failed.delete(record.id);
        } catch (error) {
          this.failed.set(record.id, stamp);
          console.error(
            `Measuring sensor dust for ${record.camera} from ${record.from} to ${record.to} failed.`,
            error,
          );
        }
      }
    } while (this.again);
  }

  private async measure(
    record: DustRecord,
    photos: DustPhoto[],
    previous: DustMeasurement | null,
  ): Promise<void> {
    const stale = isStale(previous);
    const measured: MeasuredSpot[] = [];
    for (const spot of record.spots) {
      const { x, y, radius } = spot;
      measured.push(
        await this.measurer.measure(
          { x, y, radius },
          photos,
          stale || !spot.snapped,
        ),
      );
    }
    const latest = this.records
      .dustRecords(record.camera)
      .find(({ id }) => id === record.id);
    if (!latest || stampOf(latest, photos) !== stampOf(record, photos)) return;
    const spots = measured.map(({ spot }) => ({ ...spot, snapped: true }));
    const next = { ...record, spots };
    this.records.saveDust(next);
    const measurement = { stamp: stampOf(next, photos), spots: measured };
    this.records.saveDustMeasurement(record.id, measurement);
    const changed =
      JSON.stringify(previous?.spots) !== JSON.stringify(measurement.spots);
    if (changed) this.records.touchPhotos(photos.map(({ id }) => id));
  }
}
