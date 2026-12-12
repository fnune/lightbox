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
  selectAll: { label: "Select every photo shown", keys: ["Mod+a"] },
  first: { label: "First photo", keys: ["Home"] },
  last: { label: "Last photo", keys: ["End"] },
  filterBar: { label: "Filters", keys: ["f", "\\"] },
  grid: { label: "Grid", keys: ["g"] },
  largerPhotos: { label: "Larger photos in the grid", keys: ["="] },
  smallerPhotos: { label: "Smaller photos in the grid", keys: ["-"] },
  loupe: { label: "Single photo", keys: ["e"] },
  compare: { label: "Compare the group", keys: ["c"] },
  edit: { label: "Edit", keys: ["d"] },
  copyEdit: { label: "Copy the edit", keys: ["Mod+Shift+c"] },
  exportOnce: { label: "Export to a folder", keys: ["Mod+Shift+e"] },
  pasteEdit: { label: "Paste the edit", keys: ["Mod+Shift+v"] },
  rotateLeft: { label: "Rotate left", keys: ["["] },
  rotateRight: { label: "Rotate right", keys: ["]"] },
  flip: { label: "Flip", keys: ["m"] },
  removeSpots: { label: "Remove spots", keys: ["s"] },
  beforeAfter: { label: "Before and after", keys: ["b"] },
  editOnOff: { label: "Turn the edit off or on", keys: ["o"] },
  raw: { label: "JPEG or RAW", keys: ["r"] },
  clipping: { label: "Clipping", keys: ["w"] },
  zoomHere: {
    label: "Zoom this photo where you point, while held",
    keys: ["z"],
  },
  zoomGroup: {
    label: "Zoom every frame where you point, while held",
    keys: ["Alt+z"],
  },
  zoomReset: { label: "Back to faces", keys: ["Shift+z"] },
  zoomFit: { label: "Fit the photo to the screen", keys: ["0"] },
  zoomActual: { label: "Show the photo at 100%", keys: ["1"] },
  play: { label: "Play or pause a video", keys: [" "] },
  deeper: { label: "Go deeper", keys: ["Enter"] },
  back: { label: "Go back", keys: ["Escape"] },
  info: { label: "Info", keys: ["i"] },
  help: { label: "All keys", keys: ["?"] },
  usePlace: { label: "Use the place shown", keys: ["Mod+Enter"] },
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

function find(bindings: KeyBindings, chord: string): Action | null {
  const pressed = normalize(chord);
  return (
    actionNames.find((action) =>
      keysFor(bindings, action).some((key) => normalize(key) === pressed),
    ) ?? null
  );
}

export function actionFor(bindings: KeyBindings, chord: string): Action | null {
  return (
    find(bindings, chord) ??
    (chord.includes("Shift+")
      ? find(bindings, chord.replace("Shift+", ""))
      : null)
  );
}

export function conflicts(bindings: KeyBindings): Action[][] {
  const byKey = new Map<string, Action[]>();
  for (const action of actionNames) {
    for (const key of keysFor(bindings, action)) {
      const chord = normalize(key);
      byKey.set(chord, [...(byKey.get(chord) ?? []), action]);
    }
  }
  return [...byKey.values()].filter((group) => group.length > 1);
}

const names: Record<string, string> = {
  ArrowRight: "→",
  ArrowLeft: "←",
  ArrowUp: "↑",
  ArrowDown: "↓",
  " ": "Space",
  Mod: "Ctrl",
};

export function keyLabel(chord: string): string {
  return parts(chord)
    .map(
      (part) => names[part] ?? (part.length === 1 ? part.toUpperCase() : part),
    )
    .join("+");
}

export function keysLabel(keys: string[]): string {
  return keys.map(keyLabel).join(" or ");
}
