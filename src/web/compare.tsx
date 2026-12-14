import {
  type CSSProperties,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { PhotoView } from "../shared/api";
import { sameFaceAcross } from "../shared/same-face";
import { turnedBox } from "../shared/turning";
import { editedUrl } from "./api";
import { ClippingOverlay } from "./clipping";
import {
  arrange,
  type CompareLayout,
  compareLayouts,
  type Space,
} from "./compare-layout";
import { compareInGroup, pickOf } from "./culling";
import { aspectOf } from "./grid";
import { Issue, RatingIcon } from "./marks";
import { Shortcut } from "./shortcut";
import { groupCaption, percent, pickLabel, plural } from "./wording";

export function Compare({
  members,
  selected = false,
  currentId,
  onSelect,
  imageOf = editedUrl,
  isShown = () => true,
  showsClipping = false,
  zooming = null,
  zoomResets = 0,
}: {
  showsClipping?: boolean;
  zooming?: Zooming;
  zoomResets?: number;
  members: PhotoView[];
  selected?: boolean;
  currentId: number;
  onSelect: (photo: PhotoView) => void;
  imageOf?: (photo: PhotoView) => string;
  isShown?: (photo: PhotoView) => boolean;
}) {
  const pick = pickOf(members);
  const shown = members.filter(isShown);
  const hidden = members.length - shown.length;
  const [layout, setLayout] = useStoredLayout();
  const [measure, space] = useSpace();
  const group = members[0]?.group ?? null;
  const [spots, pointAt, backToFaces] = useSpots(
    zooming,
    members.map(({ id }) => id),
    group,
    zoomResets,
  );
  const [showsCloseUps, setShowsCloseUps] = useStoredSwitch(closeUpsKey);
  const faces = sameFaceAcross(
    members.map((photo) => photo.measurement?.faces ?? []),
  );
  const faceOf = (photo: PhotoView) => {
    const face = faces[members.indexOf(photo)];
    return face && turnedBox(face, photo.rotation, photo.flipped);
  };
  const hasSpots = Object.keys(spots).length > 0;
  const arrangement = arrange(shown, aspectOf, space, layout);
  const alone = shown.length === 1;
  return (
    <div className="compare">
      <header className="compare-header">
        <p className="compare-caption">
          {selected ? "Selection" : groupCaption(members.length, pick)}
          <span className="quiet">
            , {plural(members.length, selected ? "photo" : "frame")}
            {hidden > 0 && `, ${hidden} hidden by the filter`}
          </span>
        </p>
        <button
          type="button"
          className="compare-option"
          hidden={!(showsCloseUps && hasSpots)}
          onClick={backToFaces}
        >
          Zoom to faces <Shortcut action="zoomReset" />
        </button>
        <button
          type="button"
          className="compare-option"
          aria-pressed={showsCloseUps}
          onClick={() => setShowsCloseUps(!showsCloseUps)}
        >
          Close-ups
        </button>
        <fieldset className="segmented compare-layouts" aria-label="Layout">
          {compareLayouts.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === layout}
              onClick={() => setLayout(option)}
            >
              {layoutLabels[option]}
            </button>
          ))}
        </fieldset>
      </header>
      <div className="candidates" ref={measure}>
        {space.width > 0 &&
          arrangement.rows.map((row) => (
            <div
              className="candidate-row"
              key={row.map((photo) => photo.id).join()}
            >
              {row.map((photo) => {
                const comparison = compareInGroup(photo, members);
                const face = faceOf(photo);
                const aspect = aspectOf(photo);
                const spot = spots[photo.id];
                return (
                  <button
                    key={photo.id}
                    type="button"
                    className="candidate"
                    aria-current={photo.id === currentId || undefined}
                    ref={photo.id === currentId ? showCurrent : undefined}
                    data-photo={photo.id}
                    data-rating={photo.rating ?? "unrated"}
                    style={
                      {
                        "--aspect": aspect,
                        ...(alone && { "--set-aside": "none" }),
                        width: `${aspect * arrangement.height}px`,
                      } as CSSProperties
                    }
                    onClick={() => onSelect(photo)}
                  >
                    <span
                      className="candidate-photo"
                      onPointerMove={(event) => pointAt(event, photo.id)}
                      onPointerLeave={(event) => pointAt(event, photo.id)}
                    >
                      <img src={imageOf(photo)} alt={photo.name} />
                      {showsClipping && (
                        <ClippingOverlay url={imageOf(photo)} />
                      )}
                      {showsCloseUps &&
                        (spot ? (
                          <FaceCrop
                            url={imageOf(photo)}
                            face={boxAround(spot, aspect, face)}
                          />
                        ) : (
                          face && <FaceCrop url={imageOf(photo)} face={face} />
                        ))}
                    </span>
                    <span className="measures candidate-measures">
                      <span className="candidate-name">
                        <RatingIcon rating={photo.rating} />
                        <span className="mono">{photo.name}</span>
                        {pick?.photo.id === photo.id && (
                          <span className="tags">
                            <span className="pick-tag">
                              {pickLabel(pick.kind)}
                            </span>
                          </span>
                        )}
                      </span>
                      {comparison?.softFace && !comparison.shaken && (
                        <Issue kind="soft" title="Soft face">
                          Soft face
                        </Issue>
                      )}
                      {comparison?.shaken && (
                        <Issue kind="shake" title="Camera shake">
                          Camera shake
                        </Issue>
                      )}
                      {comparison && comparison.blown > 0.02 && (
                        <Issue
                          kind="blown"
                          title={`${percent(comparison.blown)} blown`}
                        >
                          {percent(comparison.blown)} blown
                        </Issue>
                      )}
                      {comparison && comparison.black > 0.02 && (
                        <Issue
                          kind="black"
                          title={`${percent(comparison.black)} black`}
                        >
                          {percent(comparison.black)} black
                        </Issue>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
      </div>
    </div>
  );
}

const layoutLabels: Record<CompareLayout, string> = {
  auto: "Fit",
  row: "Row",
  column: "Column",
};

const layoutKey = "lightbox.compareLayout";
const closeUpsKey = "lightbox.closeUps";

function useStoredSwitch(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem(key) !== "off");
  const choose = (next: boolean) => {
    localStorage.setItem(key, next ? "on" : "off");
    setOn(next);
  };
  return [on, choose];
}

function useStoredLayout(): [CompareLayout, (layout: CompareLayout) => void] {
  const [layout, setLayout] = useState<CompareLayout>(() => {
    const stored = localStorage.getItem(layoutKey);
    return compareLayouts.find((option) => option === stored) ?? "auto";
  });
  const choose = (next: CompareLayout) => {
    localStorage.setItem(layoutKey, next);
    setLayout(next);
  };
  return [layout, choose];
}

const candidateGap = 8;
const candidateStrip = 33;
const candidatesPadding = 2;

function useSpace(): [(target: HTMLDivElement | null) => void, Space] {
  const [space, setSpace] = useState<Space>({
    width: 0,
    height: 0,
    gap: candidateGap,
    strip: candidateStrip,
  });
  const measure = useCallback((target: HTMLDivElement | null) => {
    if (!target) return;
    const observer = new ResizeObserver(() =>
      setSpace({
        width: target.clientWidth - candidatesPadding * 2,
        height: target.clientHeight - candidatesPadding * 2,
        gap: candidateGap,
        strip: candidateStrip,
      }),
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return [measure, space];
}

function showCurrent(candidate: HTMLButtonElement | null) {
  candidate?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

interface Spot {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Zooming = "photo" | "group" | null;

const spotSide = 0.08;

export function boxAround(spot: Spot, aspect: number, face?: Box): Box {
  const side = face ? Math.max(face.width, face.height / aspect) : spotSide;
  const height = side * aspect;
  return {
    left: spot.x - side / 2,
    top: spot.y - height / 2,
    width: side,
    height,
  };
}

function useSpots(
  zooming: Zooming,
  photoIds: number[],
  group: number | null,
  resets: number,
): [
  Record<number, Spot>,
  (event: PointerEvent<HTMLElement>, photoId: number) => void,
  () => void,
] {
  const [spots, setSpots] = useState<Record<number, Spot>>({});
  const pointer = useRef<{ photoId: number; spot: Spot } | null>(null);
  const place = (at: { photoId: number; spot: Spot }) =>
    setSpots((current) =>
      zooming === "group"
        ? Object.fromEntries(photoIds.map((id) => [id, at.spot]))
        : { ...current, [at.photoId]: at.spot },
    );
  const latestPlace = useRef(place);
  latestPlace.current = place;
  useEffect(() => {
    if (zooming && pointer.current) latestPlace.current(pointer.current);
  }, [zooming]);
  const clearedFor = `${group}:${resets}`;
  const [cleared, setCleared] = useState(clearedFor);
  if (cleared !== clearedFor) {
    setCleared(clearedFor);
    setSpots({});
  }
  const pointAt = (event: PointerEvent<HTMLElement>, photoId: number) => {
    if (event.type === "pointerleave") {
      pointer.current = null;
      return;
    }
    const frame = event.currentTarget.getBoundingClientRect();
    pointer.current = {
      photoId,
      spot: {
        x: (event.clientX - frame.left) / frame.width,
        y: (event.clientY - frame.top) / frame.height,
      },
    };
    if (zooming) place(pointer.current);
  };
  return [spots, pointAt, () => setSpots({})];
}

export function faceCropStyle(
  face: Box,
  aspect: number,
): { width: string; left: string; top: string } {
  const margin = 1.6;
  const side = Math.max(face.width, face.height / aspect) * margin;
  const within = (centre: number, extent: number) =>
    Math.min(Math.max(centre, side / 2), Math.max(side / 2, extent - side / 2));
  const centreX = within(face.left + face.width / 2, 1);
  const centreY = within((face.top + face.height / 2) / aspect, 1 / aspect);
  return {
    width: `${100 / side}%`,
    left: `${(-(centreX - side / 2) / side) * 100}%`,
    top: `${(-(centreY - side / 2) / side) * 100}%`,
  };
}

function FaceCrop({ url, face }: { url: string; face: Box }) {
  const [aspect, setAspect] = useState<number | null>(null);
  const measure = (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) {
      setAspect(image.naturalWidth / image.naturalHeight);
    }
  };
  return (
    <span className="face" aria-hidden="true">
      <img
        ref={measure}
        src={url}
        alt=""
        hidden={aspect === null}
        style={aspect === null ? undefined : faceCropStyle(face, aspect)}
        onLoad={(event) => measure(event.currentTarget)}
      />
    </span>
  );
}
