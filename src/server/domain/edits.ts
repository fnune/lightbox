import type { EditChanges, EditRequest, PhotoEdit } from "../../shared/api.js";
import type { Edit, EditSource, Tone } from "../../shared/edit.js";
import { automaticEdit } from "./automatic-edit.js";

export interface EditRecords {
  edit(photoId: number): { source: EditSource; edit: Edit | null } | null;
  saveEdit(photoId: number, edit: PhotoEdit): void;
  useOriginal(photoId: number): void;
  restoreEdit(photoId: number): void;
  saveAutomaticEdit(photoId: number, edit: Edit): void;
}

function toneOf({ straighten: _, crop: __, ...tone }: Edit): Tone {
  return tone;
}

export class Edits {
  constructor(
    private readonly records: EditRecords,
    private readonly sample: (photoId: number) => Promise<Uint8Array>,
  ) {}

  async current(photoId: number): Promise<PhotoEdit | null> {
    const stored = this.records.edit(photoId);
    if (stored === null) return null;
    if (stored.edit !== null) return { ...stored, edit: stored.edit };
    const edit = automaticEdit(await this.sample(photoId));
    this.records.saveAutomaticEdit(photoId, edit);
    return { source: "automatic", edit };
  }

  async automatic(photoId: number): Promise<Edit | null> {
    if (this.records.edit(photoId) === null) return null;
    return automaticEdit(await this.sample(photoId));
  }

  async changeMany(
    photoIds: number[],
    { automatic, changes }: { automatic: boolean; changes: EditChanges },
  ): Promise<void> {
    const changed = Object.keys(changes).length > 0;
    for (const photoId of photoIds) {
      const stored = await this.current(photoId);
      if (stored === null) continue;
      const base = automatic
        ? {
            ...stored.edit,
            ...toneOf(automaticEdit(await this.sample(photoId))),
          }
        : stored.edit;
      this.records.saveEdit(photoId, {
        source: automatic && !changed ? "automatic" : "manual",
        edit: { ...base, ...changes },
      });
    }
  }

  async change(
    photoId: number,
    request: EditRequest,
  ): Promise<PhotoEdit | null> {
    if (this.records.edit(photoId) === null) return null;
    switch (request.source) {
      case "manual":
        this.records.saveEdit(photoId, request);
        break;
      case "automatic":
        this.records.saveEdit(photoId, {
          source: "automatic",
          edit: automaticEdit(await this.sample(photoId)),
        });
        break;
      case "original":
        this.records.useOriginal(photoId);
        break;
      case "restored":
        this.records.restoreEdit(photoId);
        break;
    }
    return this.current(photoId);
  }
}
