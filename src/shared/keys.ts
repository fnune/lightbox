import { z } from "zod";

export const actions = {
  pick: { label: "Pick", key: "p" },
  great: { label: "Great", key: "5" },
  reject: { label: "Reject", key: "x" },
  clear: { label: "Clear rating", key: "u" },
  next: { label: "Next photo", key: "ArrowRight" },
  previous: { label: "Previous photo", key: "ArrowLeft" },
  grid: { label: "Grid", key: "g" },
  loupe: { label: "Single photo", key: "e" },
  compare: { label: "Compare the group", key: "c" },
  acceptSuggestion: { label: "Pick the first frame of the group", key: "s" },
  edit: { label: "Edit", key: "d" },
  beforeAfter: { label: "Before and after", key: "\\" },
  editOnOff: { label: "Turn the edit off or on", key: "o" },
  raw: { label: "JPEG or RAW", key: "r" },
  clipping: { label: "Clipping", key: "j" },
  info: { label: "Info", key: "i" },
  undo: { label: "Undo", key: "Mod+z" },
  redo: { label: "Redo", key: "Mod+Shift+z" },
} as const;

export type Action = keyof typeof actions;

export const actionNames = Object.keys(actions) as Action[];

export const keyBindingsSchema = z
  .record(z.enum(actionNames as [Action, ...Action[]]), z.string().min(1))
  .default({});
export type KeyBindings = Partial<Record<Action, string>>;

export function keyFor(bindings: KeyBindings, action: Action): string {
  return bindings[action] ?? actions[action].key;
}

export interface Pressed {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

const modifierKeys = new Set(["Control", "Meta", "Alt", "Shift", "CapsLock"]);

export function chordOf(event: Pressed): string | null {
  if (modifierKeys.has(event.key)) return null;
  const letter = /^[a-z]$/i.test(event.key);
  const named = event.key.length > 1;
  return [
    event.ctrlKey || event.metaKey ? "Mod" : null,
    event.altKey ? "Alt" : null,
    event.shiftKey && (letter || named) ? "Shift" : null,
    event.key,
  ]
    .filter((part) => part !== null)
    .join("+");
}

function find(bindings: KeyBindings, chord: string): Action | null {
  const pressed = normalize(chord);
  return (
    actionNames.find(
      (action) => normalize(keyFor(bindings, action)) === pressed,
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
    const key = normalize(keyFor(bindings, action));
    byKey.set(key, [...(byKey.get(key) ?? []), action]);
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

function parts(chord: string): string[] {
  if (chord === "+" || chord.endsWith("++")) {
    return [...chord.slice(0, -1).split("+").filter(Boolean), "+"];
  }
  return chord.split("+");
}

export function keyLabel(chord: string): string {
  return parts(chord)
    .map(
      (part) => names[part] ?? (part.length === 1 ? part.toUpperCase() : part),
    )
    .join("+");
}

function normalize(chord: string): string {
  return parts(chord)
    .map((part) => (part.length === 1 ? part.toLowerCase() : part))
    .join("+");
}
