import { type PointerEvent, useEffect, useRef, useState } from "react";
import type { EditRequest, PhotoEdit, PhotoView } from "../shared/api";
import {
  type Crop,
  type Edit,
  maxStraighten,
  straightenedScale,
  toneTables,
  untouched,
} from "../shared/edit";
import { originalUrl } from "./api";
import { cropBetween, moveCrop, type Point, shapes } from "./cropping";

interface EditorProps {
  photo: PhotoView;
  initial: PhotoEdit;
  onSave: (request: EditRequest) => void;
  onCancel: () => void;
}

type Slider = Exclude<keyof Edit, "crop">;

const sliders: { key: Slider; label: string; range: number; step: number }[] = [
  { key: "exposure", label: "Exposure", range: 1, step: 0.01 },
  { key: "highlights", label: "Highlights", range: 1, step: 0.01 },
  { key: "shadows", label: "Shadows", range: 1, step: 0.01 },
  { key: "warmth", label: "Warmth", range: 1, step: 0.01 },
  { key: "tint", label: "Tint", range: 1, step: 0.01 },
  { key: "straighten", label: "Straighten", range: maxStraighten, step: 0.1 },
];

interface Drag {
  start: Point;
  moving: Crop | null;
}

export function Editor({ photo, initial, onSave, onCancel }: EditorProps) {
  const [edit, setEdit] = useState<Edit>(initial.edit);
  const [shape, setShape] = useState<(typeof shapes)[number]>(shapes[0]);
  const [size, setSize] = useState({ width: 3, height: 2 });
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLButtonElement) return;
      if (event.key === "Enter") onSave({ source: "manual", edit });
      else if (event.key === "Escape") onCancel();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [edit, onSave, onCancel]);

  const tables = toneTables(edit, 64);
  const ratio = size.width / size.height;
  const zoom = 1 / straightenedScale(size.width, size.height, edit.straighten);

  const pointAt = (event: PointerEvent): Point => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    const within = (value: number) => Math.min(1, Math.max(0, value));
    return {
      x: within((event.clientX - box.left) / box.width),
      y: within((event.clientY - box.top) / box.height),
    };
  };

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = pointAt(event);
    const { crop } = edit;
    const isInside =
      crop !== null &&
      start.x > crop.x &&
      start.x < crop.x + crop.width &&
      start.y > crop.y &&
      start.y < crop.y + crop.height;
    drag.current = { start, moving: isInside ? crop : null };
  };

  const continueDrag = (event: PointerEvent) => {
    if (!drag.current) return;
    const { start, moving } = drag.current;
    const point = pointAt(event);
    const crop = moving
      ? moveCrop(moving, { x: point.x - start.x, y: point.y - start.y })
      : cropBetween(start, point, shape.ratio, ratio);
    if (crop) setEdit((current) => ({ ...current, crop }));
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
        </filter>
      </svg>

      <div className="stage">
        <div
          ref={frame}
          className="frame"
          style={{
            aspectRatio: String(ratio),
            width: `min(100cqw, ${ratio * 100}cqh)`,
          }}
          onPointerDown={startDrag}
          onPointerMove={continueDrag}
          onPointerUp={() => {
            drag.current = null;
          }}
        >
          <img
            src={originalUrl(photo)}
            alt={photo.name}
            draggable={false}
            onLoad={({ currentTarget }) =>
              setSize({
                width: currentTarget.naturalWidth,
                height: currentTarget.naturalHeight,
              })
            }
            style={{
              filter: "url(#tone)",
              transform: `rotate(${edit.straighten}deg) scale(${zoom})`,
            }}
          />
          {edit.crop && (
            <div
              className="crop"
              style={{
                left: `${edit.crop.x * 100}%`,
                top: `${edit.crop.y * 100}%`,
                width: `${edit.crop.width * 100}%`,
                height: `${edit.crop.height * 100}%`,
              }}
            />
          )}
        </div>
      </div>

      <aside>
        {sliders.map(({ key, label, range, step }) => (
          <label key={key}>
            <span>
              {label} <output>{edit[key]}</output>
            </span>
            <input
              type="range"
              min={-range}
              max={range}
              step={step}
              value={edit[key]}
              onChange={(event) =>
                setEdit({ ...edit, [key]: Number(event.target.value) })
              }
              onDoubleClick={() => setEdit({ ...edit, [key]: 0 })}
            />
          </label>
        ))}
        <p>Drag on the photo to crop.</p>
        <div className="buttons">
          {shapes.map((option) => (
            <button
              key={option.name}
              type="button"
              aria-pressed={option === shape}
              onClick={() => setShape(option)}
            >
              {option.name}
            </button>
          ))}
          <button
            type="button"
            disabled={edit.crop === null}
            onClick={() => setEdit({ ...edit, crop: null })}
          >
            No crop
          </button>
        </div>
        <div className="buttons">
          <button type="button" onClick={() => setEdit(untouched)}>
            Reset all
          </button>
          <button type="button" onClick={() => onSave({ source: "automatic" })}>
            Automatic
          </button>
        </div>
        <div className="buttons">
          <button type="button" onClick={onCancel}>
            Cancel (Esc)
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => onSave({ source: "manual", edit })}
          >
            Save (Enter)
          </button>
        </div>
      </aside>
    </div>
  );
}
