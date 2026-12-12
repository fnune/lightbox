import { describe, expect, it } from "vitest";
import type { PhotoEdit } from "../../shared/api.js";
import { type Edit, type EditSource, untouched } from "../../shared/edit.js";
import { type EditRecords, Edits } from "./edits.js";

class FakeRecords implements EditRecords {
  stored = new Map<number, { source: EditSource; edit: Edit | null }>();
  sourceBeforeOriginal = new Map<number, EditSource>();
  saves = 0;

  edit(photoId: number) {
    const stored = this.stored.get(photoId);
    if (!stored) return null;
    if (stored.edit !== null)
      return { source: stored.source, edit: stored.edit };
    return {
      source: stored.source === "automatic" ? ("none" as const) : stored.source,
      edit: untouched,
    };
  }
  saveEdit(photoId: number, edit: PhotoEdit) {
    this.saves += 1;
    this.stored.set(photoId, edit);
  }
  useOriginal(photoId: number) {
    const stored = this.stored.get(photoId);
    if (!stored || stored.source === "original") return;
    this.sourceBeforeOriginal.set(photoId, stored.source);
    this.stored.set(photoId, { ...stored, source: "original" });
  }
  restoreEdit(photoId: number) {
    const stored = this.stored.get(photoId);
    if (stored?.source !== "original") return;
    this.stored.set(photoId, {
      ...stored,
      source: this.sourceBeforeOriginal.get(photoId) ?? "automatic",
    });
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
  records.stored.set(3, { source: "automatic", edit: null });
  return {
    records,
    edits: new Edits(
      records,
      async () => grey,
      async () => ({ width: 300, height: 200 }),
    ),
  };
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

  it("carries spots onto every photo it is pasted on", async () => {
    const { records, edits } = setUp();
    const spots = [{ x: 0.4, y: 0.1, radius: 0.01 }];
    await edits.changeMany([1, 2], { automatic: false, changes: { spots } });
    expect(records.edit(1)?.edit.spots).toEqual(spots);
    expect(records.edit(2)?.edit.spots).toEqual(spots);
    expect(records.edit(2)?.edit.warmth).toBe(-0.3);
  });

  it("keeps a photo's spots when the automatic tone is applied", async () => {
    const { records, edits } = setUp();
    const spots = [{ x: 0.4, y: 0.1, radius: 0.01 }];
    records.stored.set(1, {
      source: "manual",
      edit: { ...untouched, spots },
    });
    await edits.changeMany([1], { automatic: true, changes: {} });
    expect(records.edit(1)?.edit.spots).toEqual(spots);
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

describe("a photo nobody edited", () => {
  it("has no edit, and is never given one when read", async () => {
    const { records, edits } = setUp();
    expect(await edits.current(3)).toEqual({ source: "none", edit: untouched });
    expect(await edits.current(3)).toEqual({ source: "none", edit: untouched });
    expect(records.saves).toBe(0);
    expect(records.stored.get(3)?.edit).toBeNull();
  });

  it("gets the automatic edit saved when it is asked for", async () => {
    const { records, edits } = setUp();
    const changed = await edits.change(3, { source: "automatic" });
    expect(changed?.source).toBe("automatic");
    expect(records.stored.get(3)?.source).toBe("automatic");
    expect(records.stored.get(3)?.edit).not.toBeNull();
  });

  it("lands on no edit when Edit off is undone", async () => {
    const { edits } = setUp();
    expect((await edits.change(3, { source: "original" }))?.source).toBe(
      "original",
    );
    expect(await edits.change(3, { source: "restored" })).toEqual({
      source: "none",
      edit: untouched,
    });
  });
});

describe("turning many photos at once", () => {
  it("turns each photo a quarter from its own rotation", async () => {
    const { records, edits } = setUp();
    records.stored.set(2, {
      source: "manual",
      edit: { ...untouched, rotation: 180 },
    });
    await edits.changeMany([1, 2], {
      automatic: false,
      changes: {},
      turn: { quarters: 1, flip: false },
    });
    expect(records.edit(1)?.edit.rotation).toBe(90);
    expect(records.edit(2)?.edit.rotation).toBe(270);
    expect(records.edit(1)?.source).toBe("manual");
  });

  it("turns each photo's crop and keeps its tone", async () => {
    const { records, edits } = setUp();
    records.stored.set(1, {
      source: "manual",
      edit: {
        ...untouched,
        exposure: 0.5,
        crop: { x: 0, y: 0, width: 0.5, height: 1 },
      },
    });
    await edits.changeMany([1], {
      automatic: false,
      changes: {},
      turn: { quarters: 1, flip: false },
    });
    const edit = records.edit(1)?.edit;
    expect(edit?.exposure).toBe(0.5);
    expect(edit?.crop).toEqual({ x: 0, y: 0, width: 1, height: 0.5 });
  });

  it("turns a photo that has no edit yet", async () => {
    const { records, edits } = setUp();
    await edits.changeMany([3], {
      automatic: false,
      changes: {},
      turn: { quarters: 0, flip: true },
    });
    expect(records.edit(3)?.edit.flipped).toBe(true);
  });
});
