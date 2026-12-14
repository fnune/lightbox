import { z } from "zod";

export const actions = {
  pick: { label: "Pick", keys: ["p"] },
  pickNext: { label: "Pick, then next photo", keys: ["Shift+p"] },
  great: { label: "Mark great", keys: ["5"] },
  greatNext: { label: "Mark great, then next photo", keys: ["Shift+5"] },
  reject: { label: "Reject", keys: ["x"] },
  rejectNext: { label: "Reject, then next photo", keys: ["Shift+x"] },
  clear: { label: "Clear rating", keys: ["u"] },
  clearNext: { label: "Clear rating, then next photo", keys: ["Shift+u"] },
  pickOnly: { label: "Pick this, reject the unrated rest", keys: ["Alt+p"] },
  pickOnlyNext: {
    label: "Pick this, reject the unrated rest, then next group",
    keys: ["Alt+Shift+p"],
  },
  greatOnly: {
    label: "Mark this great, reject the unrated rest",
    keys: ["Alt+5"],
  },
  greatOnlyNext: {
    label: "Mark this great, reject the unrated rest, then next group",
    keys: ["Alt+Shift+5"],
  },
  rejectGroup: { label: "Reject the group's unrated frames", keys: ["Alt+x"] },
  rejectGroupNext: {
    label: "Reject the group's unrated frames, then next group",
    keys: ["Alt+Shift+x"],
  },
  clearGroup: { label: "Clear the group's ratings", keys: ["Alt+u"] },
  clearGroupNext: {
    label: "Clear the group's ratings, then next group",
    keys: ["Alt+Shift+u"],
  },
  next: { label: "Next photo", keys: ["ArrowRight", "l"] },
  previous: { label: "Previous photo", keys: ["ArrowLeft", "h"] },
  down: { label: "Photo below", keys: ["ArrowDown", "j"] },
  up: { label: "Photo above", keys: ["ArrowUp", "k"] },
  nextGroup: { label: "Next group", keys: ["Alt+ArrowRight", "Alt+l"] },
  previousGroup: {
    label: "Previous group",
    keys: ["Alt+ArrowLeft", "Alt+h"],
  },
  selectAll: { label: "Select all", keys: ["Mod+a"] },
  lineStart: { label: "Start of the row", keys: ["0", "Home"] },
  lineEnd: { label: "End of the row", keys: ["$", "End"] },
  pageUp: { label: "Page up", keys: ["Mod+u", "PageUp"] },
  pageDown: { label: "Page down", keys: ["Mod+d", "PageDown"] },
  first: { label: "First photo", keys: ["g g", "Mod+Home"] },
  last: { label: "Last photo", keys: ["Shift+g", "Mod+End"] },
  filterBar: { label: "Filters", keys: ["f", "\\"] },
  sortMenu: { label: "Sort", keys: ["s"] },
  showAll: { label: "Show all photos", keys: ["Mod+1"] },
  showUnrated: { label: "Show the unrated", keys: ["Mod+2"] },
  showPicks: { label: "Show the picks", keys: ["Mod+3"] },
  showGreat: { label: "Show the great", keys: ["Mod+4"] },
  showRejects: { label: "Show the rejects", keys: ["Mod+5"] },
  grid: { label: "Grid", keys: ["g"] },
  largerPhotos: { label: "Larger photos in the grid", keys: ["="] },
  smallerPhotos: { label: "Smaller photos in the grid", keys: ["-"] },
  loupe: { label: "Photo", keys: ["e"] },
  compare: { label: "Compare the group", keys: ["c"] },
  edit: { label: "Edit", keys: ["d"] },
  copyEdit: { label: "Copy the edit", keys: ["Mod+Shift+c"] },
  exportOnce: { label: "Export to a folder", keys: ["Mod+Shift+e"] },
  pasteEdit: { label: "Paste the edit", keys: ["Mod+Shift+v"] },
  rotateLeft: { label: "Rotate left", keys: ["["] },
  rotateRight: { label: "Rotate right", keys: ["]"] },
  flip: { label: "Flip", keys: ["m"] },
  beforeAfter: { label: "Before and after", keys: ["b"] },
  editOnOff: { label: "Edit on or off", keys: ["o"] },
  raw: { label: "Show JPEG or RAW", keys: ["r"] },
  clipping: { label: "Clipping", keys: ["w"] },
  zoomHere: {
    label: "Zoom in while held",
    keys: ["z"],
  },
  zoomGroup: {
    label: "Zoom every frame while held",
    keys: ["Alt+z"],
  },
  zoomReset: { label: "Zoom to faces", keys: ["Shift+z"] },
  zoomFit: { label: "Fit to screen", keys: ["Mod+0"] },
  zoomActual: { label: "Zoom to 100%", keys: ["1"] },
  play: { label: "Play or pause", keys: [" "] },
  toggleSelected: { label: "Select or unselect", keys: [" "] },
  reselect: { label: "Reselect", keys: ["Mod+Shift+d"] },
  deeper: { label: "Open", keys: ["Enter"] },
  back: { label: "Back", keys: ["Escape"] },
  info: { label: "Info", keys: ["i"] },
  help: { label: "All keys", keys: ["?"] },
  usePlace: { label: "Use this place", keys: ["Mod+Enter"] },
  undo: { label: "Undo", keys: ["Mod+z"] },
  redo: { label: "Redo", keys: ["Mod+Shift+z"] },
} as const satisfies Record<string, { label: string; keys: readonly string[] }>;

export type Action = keyof typeof actions;

export const actionNames = Object.keys(actions) as Action[];

function isAction(name: string): name is Action {
  return name in actions;
}

export const keyBindingsSchema = z
  .record(z.string(), z.union([z.string().min(1), z.array(z.string().min(1))]))
  .default({})
  .transform((stored) => {
    const bindings: KeyBindings = {};
    for (const [name, keys] of Object.entries(stored)) {
      if (isAction(name)) bindings[name] = Array.isArray(keys) ? keys : [keys];
    }
    return bindings;
  });
export type KeyBindings = Partial<Record<Action, string[]>>;

export function keysFor(bindings: KeyBindings, action: Action): string[] {
  return bindings[action] ?? [...actions[action].keys];
}

export interface Pressed {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

const modifierKeys = new Set(["Control", "Meta", "Alt", "Shift", "CapsLock"]);
const modifierOrder = ["Mod", "Alt", "Shift"];

function physical({ key, code, altKey, shiftKey }: Pressed): string {
  const digit = code?.match(/^(?:Digit|Numpad)(\d)$/);
  if (digit?.[1] && (shiftKey || altKey)) return digit[1];
  const letter = code?.match(/^Key([A-Z])$/);
  if (letter?.[1] && altKey) return letter[1].toLowerCase();
  return key;
}

export function chordOf(event: Pressed): string | null {
  if (modifierKeys.has(event.key)) return null;
  const key = physical(event);
  const shiftMatters = /^[a-z0-9]$/i.test(key) || key.length > 1;
  return [
    event.ctrlKey || event.metaKey ? "Mod" : null,
    event.altKey ? "Alt" : null,
    event.shiftKey && shiftMatters ? "Shift" : null,
    key,
  ]
    .filter((part) => part !== null)
    .join("+");
}

function parts(chord: string): string[] {
  if (chord === "+" || chord.endsWith("++")) {
    return [...chord.slice(0, -1).split("+").filter(Boolean), "+"];
  }
  return chord.split("+");
}

function normalize(chord: string): string {
  const all = parts(chord);
  const key = all.at(-1) ?? "";
  const modifiers = all
    .slice(0, -1)
    .sort((a, b) => modifierOrder.indexOf(a) - modifierOrder.indexOf(b));
  return [...modifiers, key.length === 1 ? key.toLowerCase() : key].join("+");
}

export function chordsIn(key: string): string[] {
  return key === " " ? [key] : key.split(" ");
}

function normalizeKey(key: string): string {
  return chordsIn(key).map(normalize).join(" ");
}

export function typedOf(event: Pressed): string | null {
  const typed =
    event.key.length === 1 &&
    !/^[a-z0-9 ]$/i.test(event.key) &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey;
  return typed ? event.key : null;
}

function findAll(bindings: KeyBindings, chord: string): Action[] {
  const pressed = normalizeKey(chord);
  return actionNames.filter((action) =>
    keysFor(bindings, action).some((key) => normalizeKey(key) === pressed),
  );
}

export function sequencesFrom(bindings: KeyBindings, chord: string): Action[] {
  const pressed = normalize(chord);
  return actionNames.filter((action) =>
    keysFor(bindings, action).some((key) => {
      const [first, ...rest] = chordsIn(key);
      return (
        rest.length > 0 && first !== undefined && normalize(first) === pressed
      );
    }),
  );
}

export interface Found {
  action: Action;
  withoutShift: boolean;
}

export function actionsFor(bindings: KeyBindings, chord: string): Found[] {
  const exact = findAll(bindings, chord);
  if (exact.length > 0 || !chord.includes("Shift+")) {
    return exact.map((action) => ({ action, withoutShift: false }));
  }
  return findAll(bindings, chord.replace("Shift+", "")).map((action) => ({
    action,
    withoutShift: true,
  }));
}

export function actionFor(bindings: KeyBindings, chord: string): Action | null {
  return actionsFor(bindings, chord)[0]?.action ?? null;
}

export function conflicts(
  bindings: KeyBindings,
  meet: (a: Action, b: Action) => boolean = () => true,
): Action[][] {
  const byKey = new Map<string, Action[]>();
  for (const action of actionNames) {
    for (const key of keysFor(bindings, action)) {
      const chord = normalizeKey(key);
      byKey.set(chord, [...(byKey.get(chord) ?? []), action]);
    }
  }
  return [...byKey.values()].filter((group) =>
    group.some((a, index) => group.slice(index + 1).some((b) => meet(a, b))),
  );
}

const names: Record<string, string> = {
  ArrowRight: "→",
  ArrowLeft: "←",
  ArrowUp: "↑",
  ArrowDown: "↓",
  " ": "Space",
  Mod: "Ctrl",
};

function chordLabel(chord: string): string {
  return parts(chord)
    .map(
      (part) => names[part] ?? (part.length === 1 ? part.toUpperCase() : part),
    )
    .join("+");
}

export function keyLabel(key: string): string {
  return chordsIn(key).map(chordLabel).join(" ");
}

export function keysLabel(keys: string[]): string {
  return keys.map(keyLabel).join(" or ");
}
