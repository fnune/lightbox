import { describe, expect, it } from "vitest";
import type { PhotoEdit } from "../../shared/api.js";
import { type Edit, type EditSource, untouched } from "../../shared/edit.js";
import { type EditRecords, Edits } from "./edits.js";

class FakeRecords implements EditRecords {
  stored = new Map<number, { source: EditSource; edit: Edit | null }>();

  edit(photoId: number) {
    return this.stored.get(photoId) ?? null;
  }
  saveEdit(photoId: number, edit: PhotoEdit) {
    this.stored.set(photoId, edit);
  }
  useOriginal(photoId: number) {
    const stored = this.stored.get(photoId);
    if (stored) this.stored.set(photoId, { ...stored, source: "original" });
  }
  restoreEdit() {}
  saveAutomaticEdit(photoId: number, edit: Edit) {
    this.stored.set(photoId, { source: "automatic", edit });
  }
}

const grey = new Uint8Array(300 * 200 * 3).fill(128);

function setUp() {
  const records = new FakeRecords();
  records.stored.set(1, {
    source: "manual",
    edit: { ...untouched, exposure: 0.5, crop: null },
  });
  records.stored.set(2, {
    source: "claude",
    edit: { ...untouched, warmth: -0.3, straighten: 2 },
  });
  return { records, edits: new Edits(records, async () => grey) };
}

describe("editing many photos at once", () => {
  it("sets only the values that changed, and keeps each photo's others", async () => {
    const { records, edits } = setUp();
    await edits.changeMany([1, 2], {
      automatic: false,
      changes: { contrast: 0.2 },
    });
    expect(records.edit(1)).toEqual({
      source: "manual",
      edit: { ...untouched, exposure: 0.5, contrast: 0.2 },
    });
    expect(records.edit(2)).toEqual({
      source: "manual",
      edit: { ...untouched, warmth: -0.3, straighten: 2, contrast: 0.2 },
    });
  });

  it("gives each photo its own automatic tone, and keeps its straightening and crop", async () => {
    const { records, edits } = setUp();
    await edits.changeMany([1, 2], { automatic: true, changes: {} });
    expect(records.edit(1)?.source).toBe("automatic");
    expect(records.edit(2)?.source).toBe("automatic");
    expect(records.edit(2)?.edit?.warmth).not.toBe(-0.3);
    expect(records.edit(2)?.edit?.straighten).toBe(2);
  });

  it("keeps changes made on top of the automatic edit as the user's own", async () => {
    const { records, edits } = setUp();
    await edits.changeMany([1], { automatic: true, changes: { warmth: 0.4 } });
    expect(records.edit(1)?.source).toBe("manual");
    expect(records.edit(1)?.edit?.warmth).toBe(0.4);
  });

  it("skips photos it does not know", async () => {
    const { records, edits } = setUp();
    await edits.changeMany([1, 99], {
      automatic: false,
      changes: { tint: 0.1 },
    });
    expect(records.edit(99)).toBeNull();
  });
});
