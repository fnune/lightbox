import { describe, expect, it } from "vitest";
import { minimumGroup, profileBins } from "../../shared/dust.js";
import type { Spot } from "../../shared/edit.js";
import {
  covers,
  type DustMeasurement,
  type DustMeasurer,
  type DustPhoto,
  type DustRecord,
  type DustRecords,
  DustRefused,
  type DustSubject,
  type MeasuredSpot,
  SensorDust,
} from "./sensor-dust.js";

const spot: Spot = { x: 0.3, y: 0.2, radius: 0.012 };
const other: Spot = { x: 0.7, y: 0.6, radius: 0.01 };

interface FakePhoto {
  camera: string | null;
  day: string | null;
  aperture: number | null;
  leaves: boolean;
}

class FakeRecords implements DustRecords {
  photos = new Map<number, FakePhoto>();
  records: DustRecord[] = [];
  measurements = new Map<number, DustMeasurement>();
  touched: number[] = [];
  private next = 1;
  dustSubject(photoId: number): DustSubject | null {
    const photo = this.photos.get(photoId);
    return photo?.camera && photo.day
      ? { camera: photo.camera, day: photo.day, aperture: photo.aperture }
      : null;
  }
  dustRecords(camera: string) {
    return this.records.filter((record) => record.camera === camera);
  }
  allDust() {
    return this.records;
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
    this.measurements.delete(id);
  }
  dustPhotosOf(camera: string, from: string, to: string): DustPhoto[] {
    return [...this.photos.entries()]
      .filter(
        ([, photo]) =>
          photo.camera === camera &&
          photo.day !== null &&
          covers({ from, to }, photo.day),
      )
      .map(([id, photo]) => ({ id, aperture: photo.aperture }));
  }
  dustMeasurement(recordId: number) {
    return this.measurements.get(recordId) ?? null;
  }
  saveDustMeasurement(recordId: number, measurement: DustMeasurement) {
    this.measurements.set(recordId, measurement);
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

const level = 0.6;

class FakeMeasurer implements DustMeasurer {
  calls: { spot: Spot; photos: number[]; snaps: boolean }[] = [];
  gate: Promise<void> | null = null;
  async measure(
    spot: Spot,
    photos: DustPhoto[],
    snaps: boolean,
  ): Promise<MeasuredSpot> {
    this.calls.push({ spot, photos: photos.map(({ id }) => id), snaps });
    if (this.gate) await this.gate;
    const group = {
      photos: photos.length,
      transmission: [0, 1, 2].map(() => Array(profileBins).fill(level)),
    };
    return {
      spot: snaps ? { ...spot, x: spot.x + 0.001 } : spot,
      profile: { photos: photos.length, all: group, groups: {} },
    };
  }
}

function setUp() {
  const records = new FakeRecords();
  const measurer = new FakeMeasurer();
  const dust = new SensorDust(records, measurer);
  const add = (
    id: number,
    camera: string | null,
    day: string | null,
    aperture: number | null = 2.8,
  ) => records.photos.set(id, { camera, day, aperture, leaves: false });
  add(1, "X-T5 #1", "2027-01-03");
  add(2, "X-T5 #1", "2027-01-03");
  add(3, "X-T5 #1", "2027-01-04");
  add(4, "X-T5 #2", "2027-01-03");
  add(5, null, "2027-01-03");
  return { records, measurer, dust };
}

const span = { from: "2027-01-03", to: "2027-01-03" };
const snapped = { ...spot, x: spot.x + 0.001 };
const flat = Array.from({ length: 3 }, () => Array(profileBins).fill(level));

describe("sensor dust", () => {
  it("applies to the photos of the same camera within the span, healed by cloning until measured", () => {
    const { dust } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    const cloned = { ...spot, transmission: null };
    expect(dust.candidates(1)).toEqual([cloned]);
    expect(dust.candidates(2)).toEqual([cloned]);
    expect(dust.candidates(3)).toEqual([]);
    expect(dust.candidates(4)).toEqual([]);
    expect(dust.candidates(5)).toEqual([]);
  });

  it("measures the dust in the background, snaps the spot and applies the measured transmission", async () => {
    const { dust, records, measurer } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    await dust.refresh();
    expect(measurer.calls).toEqual([{ spot, photos: [1, 2], snaps: true }]);
    expect(records.records[0]?.spots).toEqual([{ ...snapped, snapped: true }]);
    expect(dust.candidates(2)).toEqual([{ ...snapped, transmission: flat }]);
    expect(dust.view(1)).toMatchObject({ spots: [snapped], measured: 2 });
    expect(records.touched.filter((id) => id === 2)).toHaveLength(2);
  });

  it("measures nothing again until the spots, the span or the photos change", async () => {
    const { dust, records, measurer } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    await dust.refresh();
    await dust.refresh();
    expect(measurer.calls).toHaveLength(1);
    records.photos.set(6, {
      camera: "X-T5 #1",
      day: "2027-01-03",
      aperture: 8,
      leaves: false,
    });
    await dust.refresh();
    expect(measurer.calls).toHaveLength(2);
    expect(measurer.calls[1]).toEqual({
      spot: snapped,
      photos: [1, 2, 6],
      snaps: false,
    });
    dust.mark(1, { spots: [snapped], from: "2027-01-02", to: "2027-01-03" });
    await dust.refresh();
    expect(measurer.calls[2]?.snaps).toBe(false);
    dust.mark(1, { spots: [snapped, other], ...span });
    await dust.refresh();
    expect(measurer.calls.slice(3).map(({ snaps }) => snaps)).toEqual([
      false,
      true,
    ]);
  });

  it("measures and snaps again a spot measured by an earlier method", async () => {
    const { dust, records, measurer } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    await dust.refresh();
    const [id, measurement] = [...records.measurements][0] ?? [];
    if (id === undefined || !measurement) throw new Error("Not measured.");
    const earlier = JSON.parse(measurement.stamp).slice(1);
    records.measurements.set(id, {
      ...measurement,
      stamp: JSON.stringify(earlier),
    });
    await dust.refresh();
    expect(measurer.calls).toHaveLength(2);
    expect(measurer.calls[1]).toMatchObject({ spot: snapped, snaps: true });
  });

  it("drops a measurement made for spots that changed meanwhile", async () => {
    const { dust, records, measurer } = setUp();
    let release = () => {};
    measurer.gate = new Promise((resolve) => {
      release = resolve;
    });
    dust.mark(1, { spots: [spot], ...span });
    const first = dust.refresh();
    dust.mark(1, { spots: [spot, other], ...span });
    release();
    await first;
    expect(records.records[0]?.spots.map(({ x, y }) => ({ x, y }))).toEqual([
      { x: snapped.x, y: snapped.y },
      { x: other.x + 0.001, y: other.y },
    ]);
  });

  it("does not apply dust that does not show at the aperture of the photo", async () => {
    const { dust, records, measurer } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    await dust.refresh();
    const measurement = records.measurements.get(1) as DustMeasurement;
    records.measurements.set(1, {
      ...measurement,
      spots: measurement.spots.map(({ spot: each, profile }) => ({
        spot: each,
        profile: {
          ...profile,
          all: profile.all && {
            ...profile.all,
            photos: minimumGroup,
            transmission: flat.map((row) => row.map(() => 1)),
          },
        },
      })),
    });
    expect(dust.candidates(2)).toEqual([]);
    expect(measurer.calls).toHaveLength(1);
  });

  it("applies to a wider span of days once it is widened", () => {
    const { dust } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    dust.mark(1, { spots: [spot], from: "2027-01-02", to: "2027-01-04" });
    expect(dust.candidates(3)).toEqual([{ ...spot, transmission: null }]);
  });

  it("keeps one record per span when spots are added", () => {
    const { dust, records } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    dust.mark(2, { spots: [spot, other], ...span });
    expect(records.records).toHaveLength(1);
    expect(dust.candidates(1).map(({ x }) => x)).toEqual([spot.x, other.x]);
  });

  it("forgets the record and its measurement when the last spot is taken away", async () => {
    const { dust, records } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    await dust.refresh();
    dust.mark(1, { spots: [], ...span });
    expect(records.records).toEqual([]);
    expect(records.measurements.size).toBe(0);
    expect(dust.candidates(2)).toEqual([]);
  });

  it("lets a photo leave its dust without changing the others", () => {
    const { dust } = setUp();
    dust.mark(1, { spots: [spot], ...span });
    dust.leave(2, true);
    expect(dust.candidates(2)).toEqual([]);
    expect(dust.candidates(1)).toHaveLength(1);
    dust.leave(2, false);
    expect(dust.candidates(2)).toHaveLength(1);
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

  it("describes the dust of a photo and how many photos it was measured across", async () => {
    const { dust } = setUp();
    expect(dust.view(1)).toEqual({
      camera: "X-T5 #1",
      spots: [],
      applied: [],
      leaves: false,
      from: "2027-01-03",
      to: "2027-01-03",
      photos: 2,
      measured: null,
    });
    dust.mark(1, { spots: [spot], ...span });
    expect(dust.view(1)).toMatchObject({
      spots: [spot],
      applied: [{ ...spot, transmission: null }],
      photos: 2,
      measured: null,
    });
    await dust.refresh();
    expect(dust.view(2)).toMatchObject({
      spots: [snapped],
      applied: [{ ...snapped, transmission: flat }],
      measured: 2,
    });
    expect(dust.view(5)).toMatchObject({ camera: null, photos: 0 });
  });
});
