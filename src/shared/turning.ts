import { z } from "zod";
import {
  type Crop,
  type Edit,
  type Rotation,
  straightenedScale,
} from "./edit.js";

export const turnSchema = z.object({
  quarters: z.number().int().min(0).max(3),
  flip: z.boolean(),
});
export type Turn = z.infer<typeof turnSchema>;

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const noTurn: Turn = { quarters: 0, flip: false };
export const turnRight: Turn = { quarters: 1, flip: false };
export const turnLeft: Turn = { quarters: 3, flip: false };
export const flipAcross: Turn = { quarters: 0, flip: true };

export function isNoTurn({ quarters, flip }: Turn): boolean {
  return quarters === 0 && !flip;
}

export function rotationOf(quarters: number): Rotation {
  return ((((quarters % 4) + 4) % 4) * 90) as Rotation;
}

export function turnedSides(rotation: Rotation): boolean {
  return rotation === 90 || rotation === 270;
}

export function turnedSize(size: Size, rotation: Rotation): Size {
  return turnedSides(rotation)
    ? { width: size.height, height: size.width }
    : size;
}

export function turnOf({
  rotation,
  flipped,
}: {
  rotation: Rotation;
  flipped: boolean;
}): Turn {
  return { quarters: rotation / 90, flip: flipped };
}

export function afterTurn(
  turn: Turn,
  state: { rotation: Rotation; flipped: boolean },
): { rotation: Rotation; flipped: boolean } {
  const quarters = state.flipped ? -turn.quarters : turn.quarters;
  return {
    rotation: rotationOf(quarters + state.rotation / 90),
    flipped: turn.flip !== state.flipped,
  };
}

export function combinedTurn(second: Turn, first: Turn): Turn {
  return turnOf(
    afterTurn(second, {
      rotation: rotationOf(first.quarters),
      flipped: first.flip,
    }),
  );
}

export function turnedPoint(
  { x, y }: Point,
  rotation: Rotation,
  flipped: boolean,
): Point {
  let point = { x, y };
  for (let quarter = 0; quarter < rotation / 90; quarter += 1) {
    point = { x: 1 - point.y, y: point.x };
  }
  return flipped ? { x: 1 - point.x, y: point.y } : point;
}

export function unturnedPoint(
  { x, y }: Point,
  rotation: Rotation,
  flipped: boolean,
): Point {
  let point = flipped ? { x: 1 - x, y } : { x, y };
  for (let quarter = 0; quarter < rotation / 90; quarter += 1) {
    point = { x: point.y, y: 1 - point.x };
  }
  return point;
}

export function turnedBox(box: Box, rotation: Rotation, flipped: boolean): Box {
  const corner = turnedPoint({ x: box.left, y: box.top }, rotation, flipped);
  const opposite = turnedPoint(
    { x: box.left + box.width, y: box.top + box.height },
    rotation,
    flipped,
  );
  return {
    left: Math.min(corner.x, opposite.x),
    top: Math.min(corner.y, opposite.y),
    width: Math.abs(opposite.x - corner.x),
    height: Math.abs(opposite.y - corner.y),
  };
}

const smallestSide = 0.05;

function within(crop: Crop): Crop {
  const width = Math.min(1, Math.max(smallestSide, crop.width));
  const height = Math.min(1, Math.max(smallestSide, crop.height));
  return {
    x: Math.min(1 - width, Math.max(0, crop.x)),
    y: Math.min(1 - height, Math.max(0, crop.y)),
    width,
    height,
  };
}

function cropTurnedRight(crop: Crop, size: Size, straighten: number): Crop {
  const before = straightenedScale(size.width, size.height, straighten);
  const after = straightenedScale(size.height, size.width, straighten);
  const left = (crop.x - 0.5) * size.width * before;
  const right = (crop.x + crop.width - 0.5) * size.width * before;
  const top = (crop.y - 0.5) * size.height * before;
  const bottom = (crop.y + crop.height - 0.5) * size.height * before;
  const across = size.height * after;
  const down = size.width * after;
  return within({
    x: -bottom / across + 0.5,
    y: left / down + 0.5,
    width: (bottom - top) / across,
    height: (right - left) / down,
  });
}

export function turnedCrop(
  crop: Crop,
  turn: Turn,
  size: Size,
  straighten: number,
): Crop {
  let turned = crop;
  let shown = size;
  for (let quarter = 0; quarter < turn.quarters; quarter += 1) {
    turned = cropTurnedRight(turned, shown, straighten);
    shown = { width: shown.height, height: shown.width };
  }
  return turn.flip
    ? within({ ...turned, x: 1 - turned.x - turned.width })
    : turned;
}

export function turnedEdit(edit: Edit, turn: Turn, size: Size): Edit {
  const display = turnedSize(size, edit.rotation);
  return {
    ...edit,
    ...afterTurn(turn, edit),
    crop: edit.crop && turnedCrop(edit.crop, turn, display, edit.straighten),
  };
}
