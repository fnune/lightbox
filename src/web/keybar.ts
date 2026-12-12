import {
  type Action,
  type KeyBindings,
  keyLabel,
  keysFor,
} from "../shared/keys";

export interface Held {
  alt: boolean;
  shift: boolean;
}

export interface Mode {
  name: string | null;
  note: string | null;
  entries: { action: Action; label: string }[];
}

const modes: Record<"plain" | "shift" | "alt" | "altShift", Mode> = {
  plain: {
    name: null,
    note: null,
    entries: [
      { action: "pick", label: "Pick" },
      { action: "great", label: "Mark great" },
      { action: "reject", label: "Reject" },
      { action: "clear", label: "Clear" },
      { action: "compare", label: "Compare" },
      { action: "beforeAfter", label: "Before" },
      { action: "raw", label: "RAW" },
      { action: "clipping", label: "Clipping" },
      { action: "edit", label: "Edit" },
      { action: "rotateLeft", label: "Rotate left" },
      { action: "rotateRight", label: "Rotate right" },
      { action: "help", label: "All keys" },
    ],
  },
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

export function modeFor(held: Held): Mode {
  if (held.alt && held.shift) return modes.altShift;
  if (held.alt) return modes.alt;
  if (held.shift) return modes.shift;
  return modes.plain;
}

export function keyInMode(
  bindings: KeyBindings,
  action: Action,
  held: Held,
): string {
  const prefix = [held.alt ? "Alt+" : "", held.shift ? "Shift+" : ""].join("");
  const [key = ""] = keysFor(bindings, action);
  return keyLabel(
    prefix && key.startsWith(prefix) ? key.slice(prefix.length) : key,
  );
}
