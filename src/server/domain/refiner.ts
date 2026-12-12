import type { Edit } from "../../shared/edit.js";
import type { Report } from "./background-task.js";

export interface RefinablePhoto {
  id: number;
  name: string;
}

export interface EditMessage {
  from: "person" | "model";
  text: string;
}

export interface EditReply {
  reply: string;
  edit: Edit;
}

export interface Retoucher {
  refine(photoId: number, current: Edit): Promise<Edit>;
  discuss(
    photoId: number,
    current: Edit,
    messages: EditMessage[],
  ): Promise<EditReply>;
}

export interface RefinerDependencies {
  modelName: string;
  isLocal: boolean;
  retoucher: Retoucher;
  automaticallyEdited(): RefinablePhoto[];
  editFor(photoId: number): Promise<Edit>;
  saveUnlessChanged(photoId: number, edit: Edit): void;
}

export async function refine(
  {
    retoucher,
    automaticallyEdited,
    editFor,
    saveUnlessChanged,
  }: RefinerDependencies,
  report: Report,
): Promise<void> {
  const photos = automaticallyEdited();
  for (const [index, photo] of photos.entries()) {
    report(index, photos.length);
    const current = await editFor(photo.id);
    saveUnlessChanged(photo.id, await retoucher.refine(photo.id, current));
  }
  report(photos.length, photos.length);
}
