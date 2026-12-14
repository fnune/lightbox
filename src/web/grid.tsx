import {
  type CSSProperties,
  type MouseEvent,
  type Ref,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { PhotoView } from "../shared/api";
import { turnedSides } from "../shared/turning";
import { thumbnailUrl } from "./api";
import { ClippingOverlay } from "./clipping";
import type { GridSection, PickKind } from "./culling";
import { continuesOnNextRow, justify, type LayoutItem } from "./layout";
import { RatingIcon } from "./marks";
import { type Extend, extendOf } from "./selection";
import {
  editLabel,
  groupCaption,
  kindLabel,
  pickLabel,
  plural,
} from "./wording";

const spacing = { cellGap: 4, boxGap: 10, boxPadding: 6 };
const cellHeight = 133;
const gridPadding = 12;

export function aspectOf(photo: PhotoView, edited = true): number {
  const { measurement } = photo;
  const original = measurement ? measurement.width / measurement.height : 1.5;
  if (!edited) return original;
  const upright = turnedSides(photo.rotation) ? 1 / original : original;
  return upright * photo.cropRatio;
}

let lastScroll = 0;

function useWidth(): [
  Ref<HTMLDivElement>,
  number,
  { current: HTMLDivElement | null },
] {
  const [width, setWidth] = useState(0);
  const element = useRef<HTMLDivElement | null>(null);
  const measure = useCallback((target: HTMLDivElement | null) => {
    element.current = target;
    if (!target) return;
    const observer = new ResizeObserver(() =>
      setWidth(target.clientWidth - gridPadding * 2),
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return [measure, width, element];
}

export function Grid({
  sections,
  currentId,
  onOpen,
  onSelect,
  selectedIds = [],
  imageOf = thumbnailUrl,
  showsClipping = false,
  rowHeight,
}: {
  rowHeight: number;
  sections: GridSection[];
  showsClipping?: boolean;
  currentId: number | null;
  onOpen: (photo: PhotoView) => void;
  onSelect: (photo: PhotoView, extend: Extend) => void;
  selectedIds?: number[];
  imageOf?: (photo: PhotoView) => string;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  const [container, width, element] = useWidth();
  const isLaidOut = width > 0;
  useLayoutEffect(() => {
    if (!isLaidOut) return;
    if (element.current) element.current.scrollTop = lastScroll;
    showWithCaption(selected.current);
  }, [isLaidOut, element]);
  useEffect(() => {
    if (currentId !== null) showWithCaption(selected.current);
  }, [currentId]);

  const photos = new Map<number, PhotoView>();
  const groups = new Map<number, Extract<GridSection, { kind: "group" }>>();
  const items = sections.flatMap((section): LayoutItem[] => {
    if (section.kind === "photo") {
      photos.set(section.photo.id, section.photo);
      return [
        { id: section.photo.id, aspect: aspectOf(section.photo), group: null },
      ];
    }
    const key = section.members[0]?.id ?? 0;
    groups.set(key, section);
    return section.members.map((member) => {
      photos.set(member.id, member);
      return { id: member.id, aspect: aspectOf(member), group: key };
    });
  });
  const rows = width > 0 ? justify(items, width, rowHeight, spacing) : [];

  const shown = new Map<number | null, number>();

  return (
    <div
      ref={container}
      className="grid"
      onScroll={(event) => {
        lastScroll = event.currentTarget.scrollTop;
      }}
      style={
        {
          "--cell-gap": `${spacing.cellGap}px`,
          "--box-gap": `${spacing.boxGap}px`,
          "--box-padding": `${spacing.boxPadding}px`,
          "--grid-padding": `${gridPadding}px`,
        } as CSSProperties
      }
    >
      {rows.map((row, rowIndex) => {
        const hasGroup = row.segments.some(({ group }) => group !== null);
        return (
          <div key={row.segments[0]?.cells[0]?.id} className="grid-row">
            {row.segments.map((segment) => {
              const group =
                segment.group === null ? undefined : groups.get(segment.group);
              const caption = group
                ? groupCaption(group.size, group.pick)
                : null;
              const first = (shown.get(segment.group) ?? 0) + 1;
              shown.set(segment.group, first - 1 + segment.cells.length);
              return (
                <div
                  key={segment.cells[0]?.id}
                  className="group"
                  data-single={group ? undefined : ""}
                  data-pick={group?.pick?.kind}
                  data-continued={
                    group && !segment.startsGroup ? "" : undefined
                  }
                  data-continues={
                    segment === row.segments.at(-1) &&
                    continuesOnNextRow(rows, rowIndex)
                      ? ""
                      : undefined
                  }
                >
                  {hasGroup && (
                    <p
                      className="group-caption"
                      aria-hidden={caption === null || undefined}
                      title={
                        caption && group
                          ? `${caption}, ${plural(group.size, "frame")}`
                          : undefined
                      }
                    >
                      <span className="reason">{caption}</span>
                      {group && (
                        <span className="count">
                          {frameRange(first, segment.cells.length, group.size)}
                        </span>
                      )}
                    </p>
                  )}
                  <div className="group-cells">
                    {segment.cells.map(({ id, width: cellWidth }) => {
                      const photo = photos.get(id);
                      if (!photo) return null;
                      return (
                        <GridCell
                          key={id}
                          ref={id === currentId ? selected : undefined}
                          photo={photo}
                          imageUrl={imageOf(photo)}
                          showsClipping={showsClipping}
                          isCurrent={id === currentId}
                          pick={
                            group?.pick?.photo.id === id
                              ? group.pick.kind
                              : undefined
                          }
                          width={cellWidth}
                          height={row.height}
                          isSelected={selectedIds.includes(id)}
                          onClick={(event) => onSelect(photo, extendOf(event))}
                          onDoubleClick={() => onOpen(photo)}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function showWithCaption(cell: HTMLElement | null) {
  if (!cell) return;
  const focused = document.activeElement;
  if (focused !== cell && focused?.closest(".grid")) {
    cell.focus({ preventScroll: true });
  }
  const box = cell.closest<HTMLElement>(".group");
  const grid = cell.closest<HTMLElement>(".grid");
  const fits =
    box && grid && box.getBoundingClientRect().height < grid.clientHeight;
  (fits ? box : cell).scrollIntoView({ block: "nearest" });
}

export type Lines = ".grid" | ".candidates";

interface Cell {
  id: number;
  top: number;
  centre: number;
}

function cellsIn(lines: Lines): Cell[] {
  return [
    ...document.querySelectorAll<HTMLElement>(`${lines} [data-photo]`),
  ].map((cell) => {
    const rect = cell.getBoundingClientRect();
    return {
      id: Number(cell.dataset.photo),
      top: Math.round(rect.top),
      centre: rect.left + rect.width / 2,
    };
  });
}

function nearestInRow(cells: Cell[], top: number, from: Cell): number | null {
  const [nearest] = cells
    .filter((cell) => cell.top === top)
    .sort(
      (a, b) =>
        Math.abs(a.centre - from.centre) - Math.abs(b.centre - from.centre),
    );
  return nearest?.id ?? null;
}

function rowsOf(cells: Cell[]): number[] {
  return [...new Set(cells.map((cell) => cell.top))].sort((a, b) => a - b);
}

export function verticalNeighbour(
  lines: Lines,
  photoId: number,
  step: 1 | -1,
): number | null {
  const cells = cellsIn(lines);
  const here = cells.find((cell) => cell.id === photoId);
  if (!here) return null;
  const rows = rowsOf(cells);
  const row = rows[rows.indexOf(here.top) + step];
  return row === undefined ? null : nearestInRow(cells, row, here);
}

export function pageNeighbour(
  lines: Lines,
  photoId: number,
  step: 1 | -1,
): number | null {
  const cells = cellsIn(lines);
  const here = cells.find((cell) => cell.id === photoId);
  const box = document.querySelector(lines);
  if (!here || !box) return null;
  const reach = here.top + step * box.clientHeight;
  const rows = rowsOf(cells);
  const ahead =
    step === 1
      ? rows.filter((row) => row > here.top && row <= reach).at(-1)
      : rows.find((row) => row < here.top && row >= reach);
  const row = ahead ?? rows[rows.indexOf(here.top) + step];
  return row === undefined ? null : nearestInRow(cells, row, here);
}

export function rowEnd(
  lines: Lines,
  photoId: number,
  end: "start" | "end",
): number | null {
  const cells = cellsIn(lines);
  const here = cells.find((cell) => cell.id === photoId);
  if (!here) return null;
  const row = cells.filter((cell) => cell.top === here.top);
  return (end === "start" ? row[0] : row.at(-1))?.id ?? null;
}

export function frameRange(first: number, count: number, size: number): string {
  if (count === size) return plural(size, "frame");
  const last = first + count - 1;
  return first === last ? `${first} of ${size}` : `${first}–${last} of ${size}`;
}

export function GridCell({
  ref,
  photo,
  imageUrl,
  showsClipping = false,
  isCurrent,
  isSelected = false,
  pick,
  width,
  height,
  onClick,
  onDoubleClick,
}: {
  ref?: Ref<HTMLButtonElement>;
  photo: PhotoView;
  imageUrl: string;
  showsClipping?: boolean;
  isCurrent: boolean;
  isSelected?: boolean;
  pick?: PickKind;
  width?: number;
  height?: number;
  onClick?: (event: MouseEvent) => void;
  onDoubleClick?: () => void;
}) {
  const shownHeight = height ?? cellHeight;
  const shownWidth = width ?? Math.round(aspectOf(photo) * shownHeight);
  return (
    <button
      ref={ref}
      type="button"
      className="cell"
      aria-current={isCurrent || undefined}
      data-selected={isSelected ? "" : undefined}
      data-rating={photo.rating ?? "unrated"}
      data-photo={photo.id}
      style={{ width: shownWidth }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      <img
        src={imageUrl}
        alt={photo.name}
        loading="lazy"
        style={{ height: shownHeight }}
      />
      {showsClipping && (
        <ClippingOverlay url={imageUrl} style={{ height: shownHeight }} />
      )}
      <span className="name">
        <RatingIcon rating={photo.rating} />
        <span className="mono">{photo.name}</span>
        <span className="tags">
          {kindLabel(photo.kind) && (
            <span className="edit-tag">{kindLabel(photo.kind)}</span>
          )}
          {editLabel(photo.editSource) && (
            <span className="edit-tag">{editLabel(photo.editSource)}</span>
          )}
          {pick && <span className="pick-tag">{pickLabel(pick)}</span>}
        </span>
      </span>
    </button>
  );
}
