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

export function actionFor(bindings: KeyBindings, key: string): Action | null {
  const pressed = normalize(key);
  return (
    actionNames.find(
      (action) => normalize(keyFor(bindings, action)) === pressed,
    ) ?? null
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

export function keyLabel(key: string): string {
  const names: Record<string, string> = {
    ArrowRight: "→",
    ArrowLeft: "←",
    ArrowUp: "↑",
    ArrowDown: "↓",
    " ": "Space",
  };
  return names[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

function normalize(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}
