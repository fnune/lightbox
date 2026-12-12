import type { Rating } from "../../shared/api.js";
import type { EditSource } from "../../shared/edit.js";

export interface PhotoState {
  rating: Rating | null;
  editSource: EditSource;
  edit: string | null;
  sourceBeforeOriginal: EditSource | null;
  setLatitude: number | null;
  setLongitude: number | null;
}

export interface PhotoChange {
  photoId: number;
  before: PhotoState;
  after: PhotoState;
}

export interface ChangeSet {
  id: number;
  label: string;
  changes: PhotoChange[];
}

export interface HistoryRecords {
  photoState(photoId: number): PhotoState | null;
  restoreState(photoId: number, state: PhotoState): void;
  recordChangeSet(label: string, changes: PhotoChange[]): void;
  lastDone(): ChangeSet | null;
  firstUndone(): ChangeSet | null;
  markUndone(id: number, undone: boolean): void;
}

export interface Reverted {
  label: string;
  photoIds: number[];
}

function same(a: PhotoState, b: PhotoState): boolean {
  return (
    a.rating === b.rating &&
    a.editSource === b.editSource &&
    a.edit === b.edit &&
    a.sourceBeforeOriginal === b.sourceBeforeOriginal &&
    a.setLatitude === b.setLatitude &&
    a.setLongitude === b.setLongitude
  );
}

export class History {
  constructor(private readonly records: HistoryRecords) {}

  async track<T>(
    label: string,
    photoIds: number[],
    change: () => T | Promise<T>,
  ): Promise<T> {
    const before = photoIds.flatMap((photoId) => {
      const state = this.records.photoState(photoId);
      return state ? [{ photoId, state }] : [];
    });
    const result = await change();
    const changes = before.flatMap(({ photoId, state }) => {
      const after = this.records.photoState(photoId);
      return after && !same(state, after)
        ? [{ photoId, before: state, after }]
        : [];
    });
    if (changes.length > 0) this.records.recordChangeSet(label, changes);
    return result;
  }

  undo(): Reverted | null {
    const set = this.records.lastDone();
    if (set === null) return null;
    for (const { photoId, before } of set.changes) {
      this.records.restoreState(photoId, before);
    }
    this.records.markUndone(set.id, true);
    return { label: set.label, photoIds: set.changes.map((c) => c.photoId) };
  }

  redo(): Reverted | null {
    const set = this.records.firstUndone();
    if (set === null) return null;
    for (const { photoId, after } of set.changes) {
      this.records.restoreState(photoId, after);
    }
    this.records.markUndone(set.id, false);
    return { label: set.label, photoIds: set.changes.map((c) => c.photoId) };
  }
}
