import { describe, expect, it } from "vitest";
import type { Spot } from "../../shared/edit.js";
import {
  covers,
  type DustRecord,
  type DustRecords,
  DustRefused,
  type DustSubject,
  SensorDust,
} from "./sensor-dust.js";

const spot: Spot = { x: 0.3, y: 0.2, radius: 0.012 };
const other: Spot = { x: 0.7, y: 0.6, radius: 0.01 };

interface FakePhoto {
  camera: string | null;
  day: string | null;
  leaves: boolean;
}

class FakeRecords implements DustRecords {
  photos = new Map<number, FakePhoto>();
  records: DustRecord[] = [];
  touched: number[] = [];
  private next = 1;
  dustSubject(photoId: number): DustSubject | null {
    const photo = this.photos.get(photoId);
    return photo?.camera && photo.day
      ? { camera: photo.camera, day: photo.day }
      : null;
  }
  dustRecords(camera: string) {
    return this.records.filter((record) => record.camera === camera);
  }
  saveDust(record: Omit<DustRecord, "id"> & { id: number | null }) {
    if (record.id === null) {
      this.records.push({ ...record, id: this.next++ });
    } else {
      this.records = this.records.map((each) =>
        each.id === record.id ? { ...record, id: record.id as number } : each,
      );
    }
  }
  deleteDust(id: number) {
    this.records = this.records.filter((record) => record.id !== id);
  }
  jpegPhotosOf(camera: string, from: string, to: string) {
    return [...this.photos.entries()]
      .filter(
        ([, photo]) =>
          photo.camera === camera &&
          photo.day !== null &&
          covers({ from, to }, photo.day),
      )
      .map(([id]) => id);
  }
  leavesDust(photoId: number) {
    return this.photos.get(photoId)?.leaves ?? false;
  }
  setLeavesDust(photoId: number, leaves: boolean) {
    const photo = this.photos.get(photoId);
    if (photo) photo.leaves = leaves;
  }
  touchPhotos(photoIds: number[]) {
    this.touched.push(...photoIds);
  }
}

function setUp() {
  const records = new FakeRecords();
  const shown = new Set<number>();
  const asked: number[] = [];
  const dust = new SensorDust(records, async (photoId, spots) => {
    asked.push(photoId);
    return shown.has(photoId) ? spots : [];
  });
  const add = (id: number, camera: string | null, day: string | null) =>
    records.photos.set(id, { camera, day, leaves: false });
  add(1, "X-T5 #1", "2027-01-03");
  add(2, "X-T5 #1", "2027-01-03");
  add(3, "X-T5 #1", "2027-01-04");
  add(4, "X-T5 #2", "2027-01-03");
  add(5, null, "2027-01-03");
  return { records, dust, shown, asked };
}

const span = { from: "2027-01-03", to: "2027-01-03" };

describe("sensor dust", () => {
  it("applies to the photos of the same camera within the span", () => {
    const { dust } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    expect(dust.candidates(1)).toEqual([spot]);
    expect(dust.candidates(2)).toEqual([spot]);
    expect(dust.candidates(3)).toEqual([]);
    expect(dust.candidates(4)).toEqual([]);
    expect(dust.candidates(5)).toEqual([]);
  });

  it("applies to a wider span of days once it is widened", () => {
    const { dust } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    dust.mark(1, { spots: [spot], from: "2027-01-02", to: "2027-01-04" });
    expect(dust.candidates(3)).toEqual([spot]);
  });

  it("keeps one record per span when spots are added", () => {
    const { dust, records } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    dust.mark(2, { spots: [spot, other], ...span });
    expect(records.records).toHaveLength(1);
    expect(dust.candidates(1)).toEqual([spot, other]);
  });

  it("forgets the record when the last spot is taken away", () => {
    const { dust, records } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    dust.mark(1, { spots: [], ...span });
    expect(records.records).toEqual([]);
    expect(dust.candidates(2)).toEqual([]);
  });

  it("lets a photo leave its dust without changing the others", () => {
    const { dust } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    dust.leave(2, true);
    expect(dust.candidates(2)).toEqual([]);
    expect(dust.candidates(1)).toEqual([spot]);
    dust.leave(2, false);
    expect(dust.candidates(2)).toEqual([spot]);
  });

  it("touches every photo whose picture can change, before and after a new span", () => {
    const { dust, records } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    expect(records.touched.sort()).toEqual([1, 2]);
    records.touched = [];
    dust.mark(1, { spots: [spot], from: "2027-01-03", to: "2027-01-04" });
    expect(new Set(records.touched)).toEqual(new Set([1, 2, 3]));
    records.touched = [];
    dust.mark(1, { spots: [], from: "2027-01-03", to: "2027-01-04" });
    expect(new Set(records.touched)).toEqual(new Set([1, 2, 3]));
    records.touched = [];
    dust.leave(2, true);
    expect(records.touched).toEqual([2]);
  });

  it("refuses a photo without a camera or a capture day, and a span that leaves the photo out", () => {
    const { dust } = setUp();
    expect(() => dust.mark(5, { spots: [spot], ...span })).toThrow(DustRefused);
    expect(() =>
      dust.mark(1, { spots: [spot], from: "2027-01-04", to: "2027-01-05" }),
    ).toThrow(DustRefused);
  });

  it("describes the dust of a photo, with the spots that show in it", async () => {
    const { dust, shown } = setUp();
    expect(await dust.view(1)).toEqual({
      camera: "X-T5 #1",
      spots: [],
      applied: [],
      leaves: false,
      from: "2027-01-03",
      to: "2027-01-03",
      photos: 2,
    });
    dust.mark(1, { spots: [spot], ...span });
    shown.add(1);
    expect(await dust.view(1)).toMatchObject({
      spots: [spot],
      applied: [spot],
      photos: 2,
    });
    expect(await dust.view(2)).toMatchObject({ spots: [spot], applied: [] });
    expect(await dust.view(5)).toMatchObject({ camera: null, photos: 0 });
  });

  it("counts the photos where the dust is healed, and not those that leave it", async () => {
    const { dust, shown } = setUp();
    dust.mark(1, { spots: [spot], from: "2027-01-03", to: "2027-01-04" });
    shown.add(1);
    shown.add(3);
    expect(await dust.coverage(1)).toEqual({ photos: 3, healed: 2 });
    dust.leave(3, true);
    expect(await dust.coverage(1)).toEqual({ photos: 3, healed: 1 });
  });

  it("looks at each photo once for the same spots", async () => {
    const { dust, asked } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    await dust.coverage(1);
    await dust.coverage(1);
    expect(asked).toEqual([1, 2]);
    dust.mark(1, { spots: [spot, other], ...span });
    await dust.coverage(1);
    expect(asked).toEqual([1, 2, 1, 2]);
  });

  it("has no coverage for a photo without dust", async () => {
    const { dust } = setUp();
    expect(await dust.coverage(1)).toEqual({ photos: 0, healed: 0 });
  });
});
