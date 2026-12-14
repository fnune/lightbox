import { type Action, type KeyBindings, keysFor } from "../shared/keys";

export interface KeyRow {
  action: Action;
  andNext?: Action;
}

export interface KeyTopic {
  title: string;
  note?: string;
  andNextLabel?: string;
  rows: KeyRow[];
}

const one = (...actions: Action[]): KeyRow[] =>
  actions.map((action) => ({ action }));

export const keyTopics: KeyTopic[] = [
  {
    title: "Rating",
    note: "Pressed again, a rating key clears that rating.",
    andNextLabel: "Then next photo",
    rows: [
      { action: "pick", andNext: "pickNext" },
      { action: "great", andNext: "greatNext" },
      { action: "reject", andNext: "rejectNext" },
      { action: "clear", andNext: "clearNext" },
    ],
  },
  {
    title: "Group",
    note: "These act on the whole group and only rate frames that are not rated yet.",
    andNextLabel: "Then next group",
    rows: [
      { action: "pickOnly", andNext: "pickOnlyNext" },
      { action: "greatOnly", andNext: "greatOnlyNext" },
      { action: "rejectGroup", andNext: "rejectGroupNext" },
      { action: "clearGroup", andNext: "clearGroupNext" },
    ],
  },
  {
    title: "Moving",
    rows: one(
      "previous",
      "next",
      "up",
      "down",
      "previousGroup",
      "nextGroup",
      "first",
      "last",
    ),
  },
  {
    title: "Views",
    note: "Pressed again, a view key goes back to the previous view. Open goes from the grid to Compare when the photo is in a group, otherwise to the photo.",
    rows: one(
      "grid",
      "compare",
      "loupe",
      "deeper",
      "back",
      "info",
      "filterBar",
      "largerPhotos",
      "smallerPhotos",
      "help",
    ),
  },
  {
    title: "Looking",
    note: "Before is only a preview. Turning the edit off is saved and applies to exports.",
    rows: one(
      "beforeAfter",
      "raw",
      "clipping",
      "editOnOff",
      "zoomHere",
      "zoomGroup",
      "zoomReset",
      "zoomFit",
      "zoomActual",
      "play",
    ),
  },
  {
    title: "Editing",
    note: "In the editor, Enter saves and Escape cancels. Rotate and flip also work in the grid and photo view. Pasting an edit copies the tone only, not crop, straightening, rotation or flip.",
    rows: one(
      "edit",
      "rotateLeft",
      "rotateRight",
      "flip",
      "copyEdit",
      "pasteEdit",
      "exportOnce",
    ),
  },
  {
    title: "Selecting",
    note: "In the grid, Ctrl-click adds or removes a photo and Shift-click selects the run up to it. Rating keys and the editor then act on every selected photo.",
    rows: one("selectAll"),
  },
  {
    title: "Location",
    note: "In the Info panel, this applies the suggested place to photos without a location.",
    rows: one("usePlace"),
  },
  { title: "History", rows: one("undo", "redo") },
];

export function rebind(
  bindings: KeyBindings,
  action: Action,
  index: number,
  chord: string,
): KeyBindings {
  const keys = keysFor(bindings, action);
  const changed =
    index < keys.length
      ? keys.map((key, each) => (each === index ? chord : key))
      : [...keys, chord];
  return { ...bindings, [action]: changed };
}

export function unbind(
  bindings: KeyBindings,
  action: Action,
  index: number,
): KeyBindings {
  return {
    ...bindings,
    [action]: keysFor(bindings, action).filter((_, each) => each !== index),
  };
}

export function restore(bindings: KeyBindings, action: Action): KeyBindings {
  const { [action]: _, ...rest } = bindings;
  return rest;
}
