import {
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { Shortcut } from "./shortcut";
import {
  actualSize,
  fitted,
  percentOf,
  type Size,
  type View,
  visibleRegion,
  zoomAround,
} from "./zoom";

export type ZoomRequest = "fit" | "actual";

const zoomEvent = "lightbox:zoom";

export function requestZoom(request: ZoomRequest) {
  window.dispatchEvent(new CustomEvent(zoomEvent, { detail: request }));
}

function fitOf(container: Size, aspect: number): Size {
  const width = Math.min(container.width, container.height * aspect);
  return { width, height: width / aspect };
}

export function Zoomable({
  aspect,
  natural,
  preview,
  previewStyle,
  resetKey,
  pans = true,
  children,
}: {
  aspect: number;
  natural: Size | null;
  preview: string;
  previewStyle?: CSSProperties;
  resetKey: unknown;
  pans?: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<Size>({ width: 0, height: 0 });
  const [view, setView] = useState<View>(fitted);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const fit = fitOf(container, aspect);
  const pixels = natural ?? fit;
  const isReady = fit.width > 0;

  const [shownFor, setShownFor] = useState(resetKey);
  if (shownFor !== resetKey) {
    setShownFor(resetKey);
    setView(fitted);
  }

  useEffect(() => {
    const target = box.current;
    if (!target) return;
    const observer = new ResizeObserver(() =>
      setContainer({ width: target.clientWidth, height: target.clientHeight }),
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const latest = useRef({ fit, pixels, view });
  latest.current = { fit, pixels, view };

  useEffect(() => {
    const target = box.current;
    if (!target) return;
    const onWheel = (event: WheelEvent) => {
      const { fit, pixels } = latest.current;
      if (fit.width === 0) return;
      const frame = target.getBoundingClientRect();
      const point = {
        x: event.clientX - frame.left - frame.width / 2,
        y: event.clientY - frame.top - frame.height / 2,
      };
      if (event.ctrlKey) {
        event.preventDefault();
        const factor = Math.exp(-event.deltaY * 0.01);
        setView((current) => zoomAround(current, factor, point, fit, pixels));
        return;
      }
      if (latest.current.view.scale === 1) return;
      event.preventDefault();
      setView((current) =>
        zoomAround(
          {
            ...current,
            x: current.x - event.deltaX,
            y: current.y - event.deltaY,
          },
          1,
          point,
          fit,
          pixels,
        ),
      );
    };
    target.addEventListener("wheel", onWheel, { passive: false });
    return () => target.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const onRequest = (event: Event) => {
      const { fit, pixels } = latest.current;
      const request = (event as CustomEvent<ZoomRequest>).detail;
      setView(request === "fit" ? fitted : actualSize(fit, pixels));
    };
    window.addEventListener(zoomEvent, onRequest);
    return () => window.removeEventListener(zoomEvent, onRequest);
  }, []);

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (!pans || view.scale === 1 || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY };
  };
  const continuePan = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from) return;
    if ((event.buttons & 1) === 0) {
      drag.current = null;
      return;
    }
    drag.current = { x: event.clientX, y: event.clientY };
    setView((current) =>
      zoomAround(
        {
          ...current,
          x: current.x + event.clientX - from.x,
          y: current.y + event.clientY - from.y,
        },
        1,
        { x: 0, y: 0 },
        fit,
        pixels,
      ),
    );
  };

  const endPan = () => {
    drag.current = null;
  };

  const isZoomed = view.scale > 1;
  const region = visibleRegion(view, fit);
  return (
    <div
      ref={box}
      className="zoomable"
      data-zoomed={isZoomed || undefined}
      data-pans={(pans && isZoomed) || undefined}
      onPointerDown={startPan}
      onPointerMove={continuePan}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onLostPointerCapture={endPan}
    >
      <div
        className="zoom-content"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
        }}
      >
        {children}
      </div>
      {isReady && isZoomed && (
        <div className="zoom-indicator" aria-live="polite">
          <span className="zoom-map" style={{ aspectRatio: String(aspect) }}>
            <img src={preview} alt="" style={previewStyle} />
            <span
              className="zoom-region"
              style={{
                left: `${region.left * 100}%`,
                top: `${region.top * 100}%`,
                width: `${region.width * 100}%`,
                height: `${region.height * 100}%`,
              }}
            />
          </span>
          <span className="zoom-percent">{percentOf(view, fit, pixels)}%</span>
          <span className="zoom-keys">
            Fit <Shortcut action="zoomFit" />
          </span>
        </div>
      )}
    </div>
  );
}
