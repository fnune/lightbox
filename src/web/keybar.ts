import {
  type Action,
  type KeyBindings,
  keyLabel,
  keysFor,
} from "../shared/keys";
import type { View } from "./views";

export interface Held {
  alt: boolean;
  shift: boolean;
  control: boolean;
}

export interface Mode {
  name: string | null;
  note: string | null;
  entries: { action: Action; label: string }[];
}

const rating: Mode["entries"] = [
  { action: "pick", label: "Pick" },
  { action: "great", label: "Mark great" },
  { action: "reject", label: "Reject" },
  { action: "clear", label: "Clear" },
];

const allKeys = { action: "help", label: "All keys" } as const;

const plainEntries: Record<View, Mode["entries"]> = {
  grid: [...rating, { action: "compare", label: "Compare" }, allKeys],
  compare: [...rating, { action: "loupe", label: "Photo" }, allKeys],
  loupe: [
    ...rating,
    { action: "beforeAfter", label: "Before" },
    { action: "clipping", label: "Clipping" },
    { action: "edit", label: "Edit" },
    allKeys,
  ],
};

const modes: Record<"shift" | "alt" | "altShift", Mode> = {
  shift: {
    name: "Shift",
    note: "then next photo",
    entries: [
      { action: "pickNext", label: "Pick" },
      { action: "greatNext", label: "Mark great" },
      { action: "rejectNext", label: "Reject" },
      { action: "clearNext", label: "Clear" },
    ],
  },
  alt: {
    name: "Alt",
    note: null,
    entries: [
      { action: "pickOnly", label: "Pick this, reject the rest" },
      { action: "greatOnly", label: "Mark this great, reject the rest" },
      { action: "rejectGroup", label: "Reject the unrated" },
      { action: "clearGroup", label: "Clear all" },
      { action: "previousGroup", label: "Previous group" },
      { action: "nextGroup", label: "Next group" },
    ],
  },
  altShift: {
    name: "Alt+Shift",
    note: "then next group",
    entries: [
      { action: "pickOnlyNext", label: "Pick this, reject the rest" },
      { action: "greatOnlyNext", label: "Mark this great, reject the rest" },
      { action: "rejectGroupNext", label: "Reject the unrated" },
      { action: "clearGroupNext", label: "Clear all" },
    ],
  },
};

export const nothingHeld: Held = { alt: false, shift: false, control: false };

export function modeFor(held: Held, view: View): Mode {
  if (held.alt && held.shift) return modes.altShift;
  if (held.alt) return modes.alt;
  if (held.shift) return modes.shift;
  return { name: null, note: null, entries: plainEntries[view] };
}

export function keyInMode(
  bindings: KeyBindings,
  action: Action,
  held: Held,
): string {
  const prefix = [
    held.control ? "Mod+" : "",
    held.alt ? "Alt+" : "",
    held.shift ? "Shift+" : "",
  ].join("");
  const [key = ""] = keysFor(bindings, action);
  return keyLabel(
    prefix && key.startsWith(prefix) ? key.slice(prefix.length) : key,
  );
}
