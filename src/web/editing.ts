import type { EditChanges, Preset } from "../shared/api";
import type { Edit, Tone } from "../shared/edit";
import {
  combinedTurn,
  isNoTurn,
  noTurn,
  type Size,
  type Turn,
  turnedEdit,
} from "../shared/turning";

export type Field = keyof Edit;
export type Slider = Exclude<Field, "crop" | "spots" | "rotation" | "flipped">;

export const toneFields = [
  "exposure",
  "contrast",
  "highlights",
  "shadows",
  "warmth",
  "tint",
  "saturation",
] as const satisfies readonly (keyof Tone)[];

export interface Pending {
  edit: Edit;
  touched: Field[];
  automatic: boolean;
  turn: Turn;
}

export function started(edit: Edit): Pending {
  return { edit, touched: [], automatic: false, turn: noTurn };
}

export function changed(pending: Pending, values: Partial<Edit>): Pending {
  const fields = Object.keys(values) as Field[];
  return {
    ...pending,
    edit: { ...pending.edit, ...values },
    touched: [...new Set([...pending.touched, ...fields])],
  };
}

export function automaticFrom(pending: Pending, automatic: Edit): Pending {
  const tone = Object.fromEntries(
    toneFields.map((field) => [field, automatic[field]]),
  );
  return {
    ...pending,
    edit: { ...pending.edit, ...tone },
    touched: pending.touched.filter(
      (field) => !(toneFields as readonly Field[]).includes(field),
    ),
    automatic: true,
  };
}

export function isDirty(pending: Pending): boolean {
  return (
    pending.automatic || pending.touched.length > 0 || !isNoTurn(pending.turn)
  );
}

export function changesOf(pending: Pending): EditChanges {
  return Object.fromEntries(
    pending.touched.map((field) => [field, pending.edit[field]]),
  );
}

export type ToneField = (typeof toneFields)[number];

export function presetFieldsOf(edit: Edit): ToneField[] {
  return toneFields.filter((field) => edit[field] !== 0);
}

export function presetValues(
  edit: Edit,
  fields: readonly ToneField[],
): Preset["values"] {
  return Object.fromEntries(
    toneFields
      .filter((field) => fields.includes(field))
      .map((field) => [field, edit[field]]),
  );
}

export function copiedEdit(edit: Edit): EditChanges {
  return {
    ...Object.fromEntries(toneFields.map((field) => [field, edit[field]])),
    spots: edit.spots,
  };
}

export function formatted(field: Slider, value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  if (field === "straighten") return `${sign}${Math.abs(value).toFixed(1)}°`;
  const shown = Math.abs(value).toFixed(2);
  return field === "exposure" ? `${sign}${shown} EV` : `${sign}${shown}`;
}

export function turned(pending: Pending, turn: Turn, size: Size): Pending {
  return {
    ...pending,
    edit: turnedEdit(pending.edit, turn, size),
    turn: combinedTurn(turn, pending.turn),
  };
}

export function reset(pending: Pending, to: Edit): Pending {
  return { ...changed(pending, to), turn: noTurn };
}
