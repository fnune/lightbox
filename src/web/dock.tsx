import { useEffect, useMemo, useRef, useState } from "react";
import type { PhotoDetails, PhotoView } from "../shared/api";
import { histogram } from "../shared/exposure";
import { fetchDetails } from "./api";
import { ratingLabel } from "./culling";
import { aperture, shutter } from "./wording";

const sampleSide = 640;

export function usePixels(url: string | null): ImageData | null {
  const [pixels, setPixels] = useState<ImageData | null>(null);
  useEffect(() => {
    setPixels(null);
    if (url === null) return;
    let isCurrent = true;
    const image = new Image();
    image.onload = () => {
      if (!isCurrent) return;
      const scale = Math.min(
        1,
        sampleSide / Math.max(image.width, image.height),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      setPixels(context.getImageData(0, 0, canvas.width, canvas.height));
    };
    image.src = url;
    return () => {
      isCurrent = false;
    };
  }, [url]);
  return pixels;
}

interface DockProps {
  photo: PhotoView;
  pixels: ImageData | null;
  showsRaw: boolean;
  showsClipping: boolean;
  onShowRaw: (showsRaw: boolean) => void;
  onShowClipping: (showsClipping: boolean) => void;
}

export function Dock({
  photo,
  pixels,
  showsRaw,
  showsClipping,
  onShowRaw,
  onShowClipping,
}: DockProps) {
  const [details, setDetails] = useState<PhotoDetails | null>(null);

  useEffect(() => {
    setDetails(null);
    let isCurrent = true;
    fetchDetails(photo.id)
      .then((next) => isCurrent && setDetails(next))
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [photo.id]);

  return (
    <aside className="dock" aria-label="Photo info">
      <HistogramChart pixels={pixels} />
      <fieldset className="segmented" aria-label="File shown">
        <button
          type="button"
          aria-pressed={!showsRaw}
          onClick={() => onShowRaw(false)}
        >
          JPEG
        </button>
        <button
          type="button"
          aria-pressed={showsRaw}
          disabled={!photo.hasRaw}
          onClick={() => onShowRaw(true)}
        >
          RAW
        </button>
      </fieldset>
      <button
        type="button"
        aria-pressed={showsClipping}
        onClick={() => onShowClipping(!showsClipping)}
      >
        Clipping
      </button>

      <dl className="facts">
        <dt>Name</dt>
        <dd>{photo.name}</dd>
        <dt>Taken</dt>
        <dd>{photo.takenAt ? formatTime(photo.takenAt) : "Unknown"}</dd>
        <dt>Rating</dt>
        <dd>{ratingLabel(photo.rating)}</dd>
        <dt>Edit</dt>
        <dd>{describeEdit(photo)}</dd>
        {details?.camera && (
          <>
            <dt>Camera</dt>
            <dd>{details.camera}</dd>
          </>
        )}
        {details?.lens && (
          <>
            <dt>Lens</dt>
            <dd>{details.lens}</dd>
          </>
        )}
      </dl>

      {details && <Exposure details={details} />}
      {details && <Location details={details} />}
    </aside>
  );
}

function Exposure({ details }: { details: PhotoDetails }) {
  const values = [
    details.aperture === null ? null : aperture(details.aperture),
    details.exposureTime === null ? null : shutter(details.exposureTime),
    details.iso === null ? null : `ISO ${details.iso}`,
    details.focalLength === null
      ? null
      : `${Math.round(details.focalLength)} mm`,
  ];
  if (values.every((value) => value === null)) return null;
  return (
    <ul className="exposure">
      {values.map((value, index) => (
        <li key={["aperture", "shutter", "iso", "focal"][index]}>
          {value ?? "–"}
        </li>
      ))}
    </ul>
  );
}

function Location({ details }: { details: PhotoDetails }) {
  const { latitude, longitude } = details;
  if (latitude === null || longitude === null) return null;
  const box = [
    longitude - 0.02,
    latitude - 0.01,
    longitude + 0.02,
    latitude + 0.01,
  ];
  return (
    <figure className="map">
      {navigator.onLine && (
        <iframe
          title="Map"
          loading="lazy"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${box.join(",")}&layer=mapnik&marker=${latitude},${longitude}`}
        />
      )}
      <figcaption>
        {latitude.toFixed(4)}, {longitude.toFixed(4)}
      </figcaption>
    </figure>
  );
}

function HistogramChart({ pixels }: { pixels: ImageData | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const counts = useMemo(
    () => (pixels ? histogram(pixels.data, 4) : null),
    [pixels],
  );

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context || !canvas.current) return;
    const { width, height } = canvas.current;
    context.clearRect(0, 0, width, height);
    if (!counts) return;
    const channels = [
      [counts.red, "rgb(230 80 80 / 60%)"],
      [counts.green, "rgb(80 200 110 / 60%)"],
      [counts.blue, "rgb(90 140 255 / 60%)"],
    ] as const;
    const peak = Math.max(
      ...channels.flatMap(([values]) => [...values.subarray(1, 255)]),
      1,
    );
    context.globalCompositeOperation = "lighter";
    for (const [values, colour] of channels) {
      context.fillStyle = colour;
      context.beginPath();
      context.moveTo(0, height);
      values.forEach((value, index) => {
        const x = (index / 255) * width;
        context.lineTo(x, height - Math.min(1, value / peak) * height);
      });
      context.lineTo(width, height);
      context.fill();
    }
    context.globalCompositeOperation = "source-over";
  }, [counts]);

  return (
    <figure className="histogram">
      <canvas ref={canvas} width={256} height={96} />
      {counts && (
        <figcaption>
          <span data-warn={counts.shadowsClipped > 0.005 || undefined}>
            {percent(counts.shadowsClipped)} black
          </span>
          <span data-warn={counts.highlightsClipped > 0.005 || undefined}>
            {percent(counts.highlightsClipped)} blown
          </span>
        </figcaption>
      )}
    </figure>
  );
}

function percent(share: number): string {
  if (share === 0) return "0%";
  if (share < 0.001) return "<0.1%";
  return `${(share * 100).toFixed(1)}%`;
}

function formatTime(takenAt: string): string {
  return new Date(takenAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function describeEdit(photo: PhotoView): string {
  const source = {
    automatic: "Automatic",
    manual: "Yours",
    claude: "Claude",
    original: "Off",
  }[photo.editSource];
  return photo.published ? `${source}, published` : source;
}
