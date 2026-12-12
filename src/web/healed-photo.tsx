import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import type { Spot } from "../shared/edit";
import { healSpots } from "../shared/healing";
import { pixelsOf } from "./sampling";

export function HealedPhoto({
  source,
  spots,
  style,
}: {
  source: HTMLImageElement;
  spots: Spot[];
  style: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const base = useMemo(() => pixelsOf(source), [source]);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !base) return;
    const { width, height } = base;
    const data = new Uint8ClampedArray(base.data);
    healSpots({ data, width, height, channels: 4 }, spots);
    element.width = width;
    element.height = height;
    element
      .getContext("2d")
      ?.putImageData(new ImageData(data, width, height), 0, 0);
  }, [base, spots]);

  return <canvas ref={canvas} className="healed" style={style} aria-hidden />;
}
