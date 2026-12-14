import {
  type Action,
  actionFor,
  actionNames,
  actions,
  chordsIn,
  type KeyBindings,
  keyLabel,
  keysFor,
} from "../shared/keys";
import { type View, viewNames, views, worksIn } from "./views";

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
    note: "Up and down move between rows, so they do nothing in the photo view. There the filmstrip is the row: its start and end are the first and last photo, and a page moves a few photos.",
    rows: one(
      "previous",
      "next",
      "up",
      "down",
      "lineStart",
      "lineEnd",
      "pageUp",
      "pageDown",
      "previousGroup",
      "nextGroup",
      "first",
      "last",
    ),
  },
  {
    title: "Views",
    note: "Pressed again, a view key goes back to the previous view, except Grid. Open goes from the grid to Compare when the photo is in a group, otherwise to the photo.",
    rows: one(
      "grid",
      "compare",
      "loupe",
      "deeper",
      "back",
      "info",
      "filterBar",
      "sortMenu",
      "showAll",
      "showUnrated",
      "showPicks",
      "showGreat",
      "showRejects",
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
    note: "Ctrl-click adds or removes a photo, and Shift-click or Shift with a move selects the run. Rating keys, Compare and the editor act on every selected photo while the current one is among them.",
    rows: one("toggleSelected", "selectAll", "reselect"),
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

const listed = (shown: View[]) =>
  shown.map((view) => viewNames[view]).join(" and ");

export function sequenceNotes(bindings: KeyBindings): Map<Action, string[]> {
  const notes = new Map<Action, string[]>();
  const note = (action: Action, text: string) =>
    notes.set(action, [...(notes.get(action) ?? []), text]);
  for (const action of actionNames) {
    for (const key of keysFor(bindings, action)) {
      const [first, ...rest] = chordsIn(key);
      if (first === undefined || rest.length === 0) continue;
      const taken = actionFor(bindings, first);
      if (taken === null) continue;
      const usable = views.filter((view) => worksIn(action, view));
      const free = usable.filter((view) => !worksIn(taken, view));
      const sequence = keyLabel(key);
      const start = keyLabel(first);
      if (free.length === 0) {
        note(
          action,
          `${sequence} never works: ${start} is always ${actions[taken].label}.`,
        );
        continue;
      }
      if (free.length < usable.length) {
        note(
          action,
          `${sequence} works only in ${listed(free)}: elsewhere ${start} is ${actions[taken].label}.`,
        );
      }
      note(
        taken,
        `In ${listed(free)}, ${start} does nothing alone: it starts ${sequence}, ${actions[action].label}.`,
      );
    }
  }
  return notes;
}
