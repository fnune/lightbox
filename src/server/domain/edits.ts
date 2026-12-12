import type { EditChanges, EditRequest, PhotoEdit } from "../../shared/api.js";
import {
  type Edit,
  type EditSource,
  type Tone,
  toneSchema,
} from "../../shared/edit.js";
import {
  isNoTurn,
  noTurn,
  type Size,
  type Turn,
  turnedEdit,
} from "../../shared/turning.js";
import { automaticEdit } from "./automatic-edit.js";

export interface EditRecords {
  edit(photoId: number): { source: EditSource; edit: Edit } | null;
  saveEdit(photoId: number, edit: PhotoEdit): void;
  useOriginal(photoId: number): void;
  restoreEdit(photoId: number): void;
}

function toneOf(edit: Edit): Tone {
  return toneSchema.parse(edit);
}

export class Edits {
  constructor(
    private readonly records: EditRecords,
    private readonly sample: (photoId: number) => Promise<Uint8Array>,
    private readonly sizeOf: (photoId: number) => Promise<Size>,
  ) {}

  async current(photoId: number): Promise<PhotoEdit | null> {
    return this.records.edit(photoId);
  }

  async automatic(photoId: number): Promise<Edit | null> {
    if (this.records.edit(photoId) === null) return null;
    return automaticEdit(await this.sample(photoId));
  }

  private async turned(photoId: number, edit: Edit, turn: Turn): Promise<Edit> {
    if (isNoTurn(turn)) return edit;
    const size =
      edit.crop === null ? { width: 1, height: 1 } : await this.sizeOf(photoId);
    return turnedEdit(edit, turn, size);
  }

  async changeMany(
    photoIds: number[],
    {
      automatic,
      changes,
      turn = noTurn,
    }: { automatic: boolean; changes: EditChanges; turn?: Turn },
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
        edit: { ...(await this.turned(photoId, base, turn)), ...changes },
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
