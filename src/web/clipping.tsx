import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import { clippingMask } from "../shared/exposure";
import { usePixels } from "./dock";

export function ClippingMask({
  pixels,
  style,
}: {
  pixels: ImageData;
  style?: CSSProperties;
}) {
  const overlay = useRef<HTMLCanvasElement>(null);
  const mask = useMemo(
    () => new ImageData(clippingMask(pixels.data), pixels.width, pixels.height),
    [pixels],
  );
  useEffect(() => {
    const canvas = overlay.current;
    if (!canvas) return;
    canvas.width = mask.width;
    canvas.height = mask.height;
    canvas.getContext("2d")?.putImageData(mask, 0, 0);
  }, [mask]);
  return (
    <canvas ref={overlay} className="clipping" style={style} aria-hidden />
  );
}

export function ClippingOverlay({
  url,
  style,
}: {
  url: string;
  style?: CSSProperties;
}) {
  const pixels = usePixels(url);
  return pixels && <ClippingMask pixels={pixels} style={style} />;
}
