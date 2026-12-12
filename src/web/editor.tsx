import {
  type FormEvent,
  type PointerEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  EditChanges,
  PhotoDust,
  PhotoEdit,
  PhotoView,
  Preset,
} from "../shared/api";
import {
  type Crop,
  type Edit,
  maxExposure,
  maxStraighten,
  neutralBalance,
  type Spot,
  spotSize,
  straightenedScale,
  toneTables,
  untouched,
  whiteBalanceRange,
} from "../shared/edit";
import { actionFor, actions, chordOf } from "../shared/keys";
import { orientedSpots } from "../shared/orientation";
import {
  flipAcross,
  type Turn,
  turnedSize,
  turnLeft,
  turnRight,
  unturnedPoint,
} from "../shared/turning";
import {
  fetchAutomaticEdit,
  fetchDust,
  fetchOrientation,
  originalUrl,
  saveDust,
  saveLeavesDust,
} from "./api";
import {
  cropBetween,
  fitShape,
  type Handle,
  handles,
  moveCrop,
  type Point,
  resizeCrop,
  shapes,
} from "./cropping";
import { type ChatModel, EditChatPanel } from "./edit-chat";
import { record, redo, startHistory, undo } from "./edit-history";
import {
  automaticFrom,
  changed,
  changesOf,
  formatted,
  isDirty,
  type Pending,
  presetFieldsOf,
  presetValues,
  reset,
  type Slider,
  started,
  type ToneField,
  toneFields,
  turned,
} from "./editing";
import { HealedPhoto } from "./healed-photo";
import { TurnIcon } from "./marks";
import { averageAround, imagePointOf } from "./sampling";
import { KeysContext, Shortcut } from "./shortcut";
import { addedSpot, hitSpot, type SpotKind, spotAt } from "./spots";
import { turnedStyle } from "./turned-style";
import { dustLine, plural } from "./wording";
import { requestZoom, Zoomable } from "./zoomable";

export interface EditorSave {
  automatic: boolean;
  changes: EditChanges;
  turn: Turn;
}

interface EditorProps {
  photo: PhotoView;
  count: number;
  initial: PhotoEdit;
  presets: Preset[];
  onSave: (save: EditorSave) => void;
  onCancel: () => void;
  onSavePreset: (preset: Preset) => Promise<void>;
  onDeletePreset: (name: string) => Promise<void>;
  onDustChanged: () => void;
  model: ChatModel | null;
}

const panels: {
  title: string;
  sliders: { key: Slider; label: string; range: number; step: number }[];
}[] = [
  {
    title: "White balance",
    sliders: [
      {
        key: "warmth",
        label: "Warmth",
        range: whiteBalanceRange,
        step: 0.01,
      },
      { key: "tint", label: "Tint", range: whiteBalanceRange, step: 0.01 },
    ],
  },
  {
    title: "Tone",
    sliders: [
      { key: "exposure", label: "Exposure", range: maxExposure, step: 0.01 },
      { key: "contrast", label: "Contrast", range: 1, step: 0.01 },
      { key: "highlights", label: "Highlights", range: 1, step: 0.01 },
      { key: "shadows", label: "Shadows", range: 1, step: 0.01 },
    ],
  },
  {
    title: "Presence",
    sliders: [{ key: "saturation", label: "Saturation", range: 1, step: 0.01 }],
  },
  {
    title: "Geometry",
    sliders: [
      {
        key: "straighten",
        label: "Straighten",
        range: maxStraighten,
        step: 0.1,
      },
    ],
  },
];

const turnButtons = [
  { action: "rotateLeft", step: turnLeft },
  { action: "rotateRight", step: turnRight },
  { action: "flip", step: flipAcross },
] as const;

const labels = Object.fromEntries(
  panels.flatMap(({ sliders }) =>
    sliders.map(({ key, label }) => [key, label]),
  ),
) as Record<Slider, string>;

interface Naming {
  name: string;
  fields: ToneField[];
}

function focusOnce(input: HTMLInputElement | null) {
  if (input && document.activeElement !== input) input.focus();
}

interface Drag {
  start: Point;
  moving: Crop | null;
  resizing: { crop: Crop; handle: Handle } | null;
}

const dustPolling = 1500;
const maxDustPolls = 40;

export function Editor({
  photo,
  count,
  initial,
  presets,
  onSave,
  onCancel,
  onSavePreset,
  onDeletePreset,
  onDustChanged,
  model,
}: EditorProps) {
  const [history, setHistory] = useState(() =>
    startHistory<Pending>(started(initial.edit)),
  );
  const pending = history.present;
  const keys = useContext(KeysContext);
  const [shape, setShape] = useState<(typeof shapes)[number]>(shapes[0]);
  const [size, setSize] = useState({ width: 3, height: 2 });
  const [showsBefore, setShowsBefore] = useState(false);
  const [warnsDiscard, setWarnsDiscard] = useState(false);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picksNeutral, setPicksNeutral] = useState(false);
  const [healing, setHealing] = useState(false);
  const [placing, setPlacing] = useState<SpotKind>("photo");
  const [chosenSpan, setChosenSpan] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [dust, setDust] = useState<PhotoDust | null>(null);
  const dustLooks = useRef(0);
  const [spotRadius, setSpotRadius] = useState<number>(spotSize.initial);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [orientation, setOrientation] = useState(1);
  const [loaded, setLoaded] = useState<HTMLImageElement | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<Drag | null>(null);
  const { edit } = pending;
  const dirty = isDirty(pending);

  const change = (values: Partial<Edit>) => {
    setWarnsDiscard(false);
    const control =
      "spots" in values ? null : Object.keys(values).sort().join();
    setHistory((current) =>
      record(
        current,
        changed(current.present, values),
        control,
        performance.now(),
      ),
    );
  };

  const turn = (step: Turn) => {
    setWarnsDiscard(false);
    setHistory((current) =>
      record(
        current,
        turned(current.present, step, size),
        null,
        performance.now(),
      ),
    );
  };

  const resetAll = () => {
    setWarnsDiscard(false);
    setHistory((current) =>
      record(
        current,
        reset(current.present, untouched),
        null,
        performance.now(),
      ),
    );
  };

  const save = () => {
    if (!dirty) return onCancel();
    onSave({
      automatic: pending.automatic,
      changes: changesOf(pending),
      turn: pending.turn,
    });
  };

  const cancel = () => {
    if (dirty && !warnsDiscard) return setWarnsDiscard(true);
    onCancel();
  };

  const automatic = async () => {
    try {
      const values = await fetchAutomaticEdit(photo.id);
      setWarnsDiscard(false);
      setHistory((current) =>
        record(
          current,
          automaticFrom(current.present, values),
          null,
          performance.now(),
        ),
      );
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLTextAreaElement ||
        (event.target instanceof HTMLInputElement &&
          event.target.type === "text");
      const chord = chordOf(event);
      const action = chord === null ? null : actionFor(keys, chord);
      if (!typing && (action === "undo" || action === "redo")) {
        event.preventDefault();
        setWarnsDiscard(false);
        return setHistory(action === "undo" ? undo : redo);
      }
      if (!typing && (action === "zoomFit" || action === "zoomActual")) {
        event.preventDefault();
        return requestZoom(action === "zoomFit" ? "fit" : "actual");
      }
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey)
        return;
      if (typing) return;
      if (event.key === "Escape") cancel();
      else if (event.key === "Enter") save();
      else if (event.key === "b") setShowsBefore((shown) => !shown);
      else if (event.key === "w") toggleNeutral();
      else if (action === "removeSpots") toggleHealing();
      else if (action === "rotateLeft") turn(turnLeft);
      else if (action === "rotateRight") turn(turnRight);
      else if (action === "flip") turn(flipAcross);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    fetchOrientation(photo.id).then(setOrientation, () => setOrientation(1));
  }, [photo.id]);

  const refreshDust = useCallback(async () => {
    const look = dustLooks.current + 1;
    dustLooks.current = look;
    try {
      const next = await fetchDust(photo.id);
      if (look !== dustLooks.current) return;
      setDust(next);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, [photo.id]);

  useEffect(() => {
    void refreshDust();
  }, [refreshDust]);

  const measuring =
    dust !== null && dust.spots.length > 0 && dust.measured === null;
  const [polls, setPolls] = useState(0);
  useEffect(() => {
    if (!measuring || polls >= maxDustPolls) return;
    const timer = setTimeout(
      () => void refreshDust().then(() => setPolls(polls + 1)),
      dustPolling,
    );
    return () => clearTimeout(timer);
  }, [measuring, polls, refreshDust]);

  const shownSpots = orientedSpots(edit.spots, orientation, size);
  const dustSpots = dust?.spots;
  const appliedDust = dust?.applied;
  const healedSpots = useMemo(
    () => orientedSpots(edit.spots, orientation, size),
    [edit.spots, orientation, size],
  );
  const healedDust = useMemo(
    () => orientedSpots(appliedDust ?? [], orientation, size),
    [appliedDust, orientation, size],
  );
  const shownDust = dustSpots
    ? orientedSpots(dustSpots, orientation, size)
    : [];
  const markedSpots = [...shownSpots, ...shownDust];

  const radiusShown =
    orientedSpots([{ x: 0, y: 0, radius: spotRadius }], orientation, size)[0]
      ?.radius ?? spotRadius;

  const toggleNeutral = () => {
    setHealing(false);
    setPicksNeutral((picks) => !picks);
  };

  const toggleHealing = () => {
    setPicksNeutral(false);
    setHealing(!healing);
  };

  const changeDust = async (action: () => Promise<void>) => {
    try {
      await action();
      await refreshDust();
      onDustChanged();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  const day = photo.takenAt?.slice(0, 10) ?? "";
  const span =
    dust && dust.spots.length > 0
      ? { from: dust.from ?? day, to: dust.to ?? day }
      : (chosenSpan ?? { from: dust?.from ?? day, to: dust?.to ?? day });

  const saveCameraSpots = (spots: Spot[], next = span) => {
    if (!dust) return;
    setDust({ ...dust, spots, from: next.from, to: next.to });
    void changeDust(() => saveDust(photo.id, { spots, ...next }));
  };

  const changeSpan = (from: string, to: string) => {
    if (!from || !to) return;
    if (dust && dust.spots.length > 0)
      saveCameraSpots(dust.spots, { from, to });
    else setChosenSpan({ from, to });
  };

  const changeLeaves = (leaves: boolean) => {
    if (!dust) return;
    setDust({ ...dust, leaves, applied: leaves ? [] : dust.applied });
    void changeDust(() => saveLeavesDust(photo.id, leaves));
  };

  const tables = toneTables(edit, 64);
  const ratio = size.width / size.height;
  const rotation = showsBefore ? 0 : edit.rotation;
  const flipped = showsBefore ? false : edit.flipped;
  const shownSize = turnedSize(size, rotation);
  const shownRatio = shownSize.width / shownSize.height;
  const zoom =
    1 / straightenedScale(shownSize.width, shownSize.height, edit.straighten);
  const cursorScale = size.width / shownSize.width;

  const pointAt = (event: PointerEvent): Point => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    const within = (value: number) => Math.min(1, Math.max(0, value));
    return {
      x: within((event.clientX - box.left) / box.width),
      y: within((event.clientY - box.top) / box.height),
    };
  };

  const pickNeutral = (point: Point) => {
    setPicksNeutral(false);
    const shown = image.current;
    if (!shown) return;
    const at = photoPointAt(point);
    const sampled = averageAround(shown, {
      x: at.x * shown.naturalWidth,
      y: at.y * shown.naturalHeight,
    });
    if (sampled) change(neutralBalance(...sampled, edit.exposure));
  };

  const photoPointAt = (point: Point): Point => {
    const at = imagePointOf(point, shownSize, edit.straighten, zoom);
    const within = (value: number) => Math.min(1, Math.max(0, value));
    return unturnedPoint(
      { x: within(at.x / shownSize.width), y: within(at.y / shownSize.height) },
      rotation,
      flipped,
    );
  };

  const placeSpot = (point: Point) => {
    const at = photoPointAt(point);
    const shown = { ...size, orientation };
    const hit = hitSpot(edit.spots, dust?.spots ?? [], at, shown);
    if (hit?.kind === "photo") {
      return change({ spots: edit.spots.filter((_, i) => i !== hit.index) });
    }
    if (hit?.kind === "camera" && dust) {
      return saveCameraSpots(dust.spots.filter((_, i) => i !== hit.index));
    }
    if (placing === "camera" && dust?.camera) {
      return saveCameraSpots(addedSpot(dust.spots, at, spotRadius, shown));
    }
    const spots = addedSpot(edit.spots, at, spotRadius, shown);
    if (spots !== edit.spots) change({ spots });
  };

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = pointAt(event);
    if (picksNeutral) return pickNeutral(start);
    if (healing) return placeSpot(start);
    event.currentTarget.setPointerCapture(event.pointerId);
    const { crop } = edit;
    const handle = handles.find(
      (each) =>
        event.target instanceof HTMLElement &&
        event.target.dataset.handle === each,
    );
    if (crop && handle) {
      drag.current = { start, moving: null, resizing: { crop, handle } };
      return;
    }
    const isInside =
      crop !== null &&
      start.x > crop.x &&
      start.x < crop.x + crop.width &&
      start.y > crop.y &&
      start.y < crop.y + crop.height;
    drag.current = { start, moving: isInside ? crop : null, resizing: null };
  };

  const continueDrag = (event: PointerEvent) => {
    if (healing) return setPointer(pointAt(event));
    if (!drag.current) return;
    const { start, moving, resizing } = drag.current;
    const point = pointAt(event);
    const crop = resizing
      ? resizeCrop(
          resizing.crop,
          resizing.handle,
          point,
          shape.ratio,
          shownRatio,
        )
      : moving
        ? moveCrop(moving, { x: point.x - start.x, y: point.y - start.y })
        : cropBetween(start, point, shape.ratio, shownRatio);
    if (crop) change({ crop });
  };

  const submitPreset = async (event: FormEvent) => {
    event.preventDefault();
    if (!naming) return;
    const name = naming.name.trim();
    if (!name || naming.fields.length === 0) return;
    try {
      await onSavePreset({ name, values: presetValues(edit, naming.fields) });
      setNaming(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="editor">
      <svg width="0" height="0" aria-hidden="true">
        <filter id="tone" colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncR type="table" tableValues={tables.red.join(" ")} />
            <feFuncG type="table" tableValues={tables.green.join(" ")} />
            <feFuncB type="table" tableValues={tables.blue.join(" ")} />
          </feComponentTransfer>
          <feColorMatrix type="saturate" values={String(1 + edit.saturation)} />
        </filter>
      </svg>

      <div className="stage">
        <Zoomable
          aspect={shownRatio}
          natural={shownSize}
          preview={originalUrl(photo)}
          previewStyle={turnedStyle(rotation, flipped, shownRatio)}
          resetKey={photo.id}
          pans={false}
        >
          <div
            ref={frame}
            className="frame"
            data-picking={picksNeutral || undefined}
            data-healing={healing || undefined}
            style={{
              aspectRatio: String(shownRatio),
              width: `min(100cqw, ${shownRatio * 100}cqh)`,
            }}
            onPointerDown={startDrag}
            onPointerMove={continueDrag}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerLeave={() => setPointer(null)}
          >
            <div
              className="layer"
              style={{
                transform: showsBefore
                  ? undefined
                  : `rotate(${edit.straighten}deg) scale(${zoom})`,
              }}
            >
              <div style={turnedStyle(rotation, flipped, shownRatio)}>
                <img
                  ref={image}
                  src={originalUrl(photo)}
                  alt={photo.name}
                  draggable={false}
                  onLoad={({ currentTarget }) => {
                    setLoaded(currentTarget);
                    setSize({
                      width: currentTarget.naturalWidth,
                      height: currentTarget.naturalHeight,
                    });
                  }}
                  style={{ filter: showsBefore ? undefined : "url(#tone)" }}
                />
                {loaded &&
                  healedSpots.length + healedDust.length > 0 &&
                  !showsBefore && (
                    <HealedPhoto
                      source={loaded}
                      spots={healedSpots}
                      dust={healedDust}
                      style={{ filter: "url(#tone)" }}
                    />
                  )}
                {healing && (
                  <svg
                    className="spots"
                    viewBox={`0 0 1 ${1 / ratio}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {markedSpots.map((spot, index) => (
                      <circle
                        key={`${spot.x}-${spot.y}-${spot.radius}`}
                        data-camera={index >= shownSpots.length || undefined}
                        cx={spot.x}
                        cy={spot.y / ratio}
                        r={spot.radius}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </svg>
                )}
              </div>
            </div>
            {healing && pointer && (
              <div
                className="spot-cursor"
                data-over={
                  spotAt(markedSpots, photoPointAt(pointer), ratio) !== null ||
                  undefined
                }
                style={{
                  left: `${pointer.x * 100}%`,
                  top: `${pointer.y * 100}%`,
                  width: `${radiusShown * cursorScale * 2 * zoom * 100}%`,
                }}
              />
            )}
            {edit.crop && !showsBefore && (
              <div
                className="crop"
                style={{
                  left: `${edit.crop.x * 100}%`,
                  top: `${edit.crop.y * 100}%`,
                  width: `${edit.crop.width * 100}%`,
                  height: `${edit.crop.height * 100}%`,
                }}
              >
                {handles.map((handle) => (
                  <span
                    key={handle}
                    className="crop-handle"
                    data-handle={handle}
                  />
                ))}
              </div>
            )}
          </div>
        </Zoomable>
        {showsBefore && <p className="editor-state">Showing before</p>}
      </div>

      <aside>
        <header className="editor-heading">
          <h2>
            {count > 1 ? `Editing ${plural(count, "photo")}` : photo.name}
          </h2>
          {count > 1 && (
            <p>
              What you change applies to all of them. What you leave keeps each
              photo's own value. The sliders show {photo.name}.
            </p>
          )}
        </header>

        {model && count === 1 && (
          <EditChatPanel
            photoId={photo.id}
            edit={edit}
            model={model}
            onEdit={change}
          />
        )}

        {panels.map(({ title, sliders }) => (
          <section key={title} className="editor-panel">
            <h3>{title}</h3>
            {title === "Geometry" && (
              <div className="buttons">
                {turnButtons.map(({ action, step }) => (
                  <button
                    key={action}
                    type="button"
                    className="turn-button"
                    aria-label={actions[action].label}
                    title={actions[action].label}
                    onClick={() => turn(step)}
                  >
                    <TurnIcon action={action} />
                    <Shortcut action={action} />
                  </button>
                ))}
              </div>
            )}
            {title === "White balance" && (
              <button
                type="button"
                aria-pressed={picksNeutral}
                onClick={toggleNeutral}
              >
                {picksNeutral
                  ? "Click something grey or white"
                  : "Pick a neutral spot"}
                <kbd>W</kbd>
              </button>
            )}
            {sliders.map(({ key, label, range, step }) => (
              <label
                key={key}
                data-touched={pending.touched.includes(key) || undefined}
              >
                <span>
                  {label} <output>{formatted(key, edit[key])}</output>
                </span>
                <input
                  type="range"
                  min={-range}
                  max={range}
                  step={step}
                  value={edit[key]}
                  onChange={(event) =>
                    change({ [key]: Number(event.target.value) })
                  }
                  onDoubleClick={() => change({ [key]: 0 })}
                />
              </label>
            ))}
          </section>
        ))}

        <section className="editor-panel">
          <h3>Spots</h3>
          <p>
            Turn this on and click dust on the photo to remove it. Click a
            circle to take it away. Dashed circles are sensor dust, removed from
            every photo from this camera.
          </p>
          <div className="buttons">
            <button
              type="button"
              aria-pressed={healing}
              onClick={toggleHealing}
            >
              Remove spots
              <Shortcut action="removeSpots" />
            </button>
            <button
              type="button"
              disabled={edit.spots.length === 0}
              onClick={() => change({ spots: [] })}
            >
              No spots
            </button>
          </div>
          {dust?.camera && (
            <fieldset className="segmented" aria-label="Spots apply to">
              <button
                type="button"
                aria-pressed={placing === "photo"}
                onClick={() => setPlacing("photo")}
              >
                This photo
              </button>
              <button
                type="button"
                aria-pressed={placing === "camera"}
                onClick={() => setPlacing("camera")}
              >
                This camera
              </button>
            </fieldset>
          )}
          {dust?.camera && placing === "camera" && (
            <>
              <label>
                <span>From</span>
                <input
                  type="date"
                  value={span.from}
                  max={day}
                  onChange={(event) => changeSpan(event.target.value, span.to)}
                />
              </label>
              <label>
                <span>To</span>
                <input
                  type="date"
                  value={span.to}
                  min={day}
                  onChange={(event) =>
                    changeSpan(span.from, event.target.value)
                  }
                />
              </label>
            </>
          )}
          <label>
            <span>Spot size</span>
            <input
              type="range"
              min={spotSize.min}
              max={spotSize.max}
              step={0.001}
              value={spotRadius}
              onChange={(event) => setSpotRadius(Number(event.target.value))}
            />
          </label>
          {dust && dust.spots.length > 0 && (
            <>
              <p className="dust-line">
                {dustLine(dust.spots.length, dust.measured)}
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!dust.leaves}
                  onChange={(event) => changeLeaves(!event.target.checked)}
                />
                <span>Remove sensor dust from this photo</span>
              </label>
            </>
          )}
        </section>

        <section className="editor-panel">
          <h3>Crop</h3>
          <p>
            Drag on the photo to crop, inside the crop to move it, and its edges
            or corners to resize it.
          </p>
          <div className="buttons">
            {shapes.map((option) => (
              <button
                key={option.name}
                type="button"
                aria-pressed={option === shape}
                onClick={() => {
                  setShape(option);
                  if (edit.crop && option.ratio !== null) {
                    change({
                      crop: fitShape(edit.crop, option.ratio, shownRatio),
                    });
                  }
                }}
              >
                {option.name}
              </button>
            ))}
            <button
              type="button"
              disabled={edit.crop === null}
              onClick={() => change({ crop: null })}
            >
              No crop
            </button>
          </div>
        </section>

        <section className="editor-panel">
          <h3>Presets</h3>
          {presets.length === 0 && naming === null && (
            <p>Save these sliders as a preset to use them on other photos.</p>
          )}
          <ul className="presets">
            {presets.map((preset) => (
              <li key={preset.name}>
                <button type="button" onClick={() => change(preset.values)}>
                  {preset.name}
                </button>
                <button
                  type="button"
                  className="quiet"
                  aria-label={`Delete preset ${preset.name}`}
                  onClick={() =>
                    void onDeletePreset(preset.name).catch((error) =>
                      setProblem(
                        error instanceof Error ? error.message : String(error),
                      ),
                    )
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          {naming === null ? (
            <button
              type="button"
              onClick={() =>
                setNaming({ name: "", fields: presetFieldsOf(edit) })
              }
            >
              Save as preset…
            </button>
          ) : (
            <form
              className="preset-form"
              onSubmit={(event) => void submitPreset(event)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setNaming(null);
                }
              }}
            >
              <input
                aria-label="Preset name"
                placeholder="Name"
                value={naming.name}
                ref={focusOnce}
                onChange={(event) =>
                  setNaming({ ...naming, name: event.target.value })
                }
              />
              <fieldset>
                <legend>Settings it sets</legend>
                {toneFields.map((field) => (
                  <label key={field}>
                    <input
                      type="checkbox"
                      checked={naming.fields.includes(field)}
                      onChange={(event) =>
                        setNaming({
                          ...naming,
                          fields: event.target.checked
                            ? [...naming.fields, field]
                            : naming.fields.filter((each) => each !== field),
                        })
                      }
                    />
                    {labels[field]}{" "}
                    <span className="value">
                      {formatted(field, edit[field])}
                    </span>
                  </label>
                ))}
              </fieldset>
              <div className="buttons">
                <button
                  type="button"
                  onClick={() =>
                    setNaming({ ...naming, fields: [...toneFields] })
                  }
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setNaming({ ...naming, fields: [] })}
                >
                  None
                </button>
                <button
                  type="submit"
                  className="primary"
                  disabled={!naming.name.trim() || naming.fields.length === 0}
                >
                  Save preset
                </button>
              </div>
            </form>
          )}
        </section>

        <div className="buttons">
          <button type="button" onClick={resetAll}>
            Reset all
          </button>
          <button type="button" onClick={() => void automatic()}>
            Automatic
          </button>
        </div>
        {problem && <p role="alert">{problem}</p>}
        {warnsDiscard && (
          <p role="alert">Press Escape again to discard your changes.</p>
        )}
        <div className="buttons">
          <button type="button" onClick={cancel}>
            Cancel (Esc)
          </button>
          <button type="button" className="primary" onClick={save}>
            {count > 1 ? `Save ${count} (Enter)` : "Save (Enter)"}
          </button>
        </div>
      </aside>
    </div>
  );
}
