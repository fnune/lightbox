import type { PhotoView } from "../shared/api";
import { type Filter, groupNeighbour, neighbour } from "./culling";
import type { Held } from "./keybar";

export type StripMove = "next" | "previousGroup" | "nextGroup";

export function stripTargets(
  photos: PhotoView[],
  currentId: number | null,
  filter: Filter,
  held: Held,
): Map<number, StripMove> {
  const photo = (step: 1 | -1) => neighbour(photos, currentId, step, filter);
  const group = (step: 1 | -1) =>
    groupNeighbour(photos, currentId, step, filter);
  const moves: [StripMove, number | null][] = held.alt
    ? [
        ["previousGroup", held.shift ? null : group(-1)],
        ["nextGroup", group(1)],
      ]
    : [["next", held.shift ? photo(1) : null]];
  return new Map(
    moves.flatMap(([move, id]) => (id === null ? [] : [[id, move] as const])),
  );
}
