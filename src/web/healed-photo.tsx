import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import type { Spot } from "../shared/edit";
import { healDust, healSpots } from "../shared/healing";
import { pixelsOf } from "./sampling";

export function HealedPhoto({
  source,
  spots,
  dust,
  style,
}: {
  source: HTMLImageElement;
  spots: Spot[];
  dust: Spot[];
  style: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const base = useMemo(() => pixelsOf(source), [source]);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !base) return;
    const { width, height } = base;
    const data = new Uint8ClampedArray(base.data);
    const pixels = { data, width, height, channels: 4 } as const;
    healDust(pixels, dust);
    healSpots(pixels, spots);
    element.width = width;
    element.height = height;
    element
      .getContext("2d")
      ?.putImageData(new ImageData(data, width, height), 0, 0);
  }, [base, spots, dust]);

  return <canvas ref={canvas} className="healed" style={style} aria-hidden />;
}
