export interface View {
  scale: number;
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const fitted: View = { scale: 1, x: 0, y: 0 };

const maxActual = 4;

export function clampView(view: View, fit: Size, natural: Size): View {
  const largest = Math.max(1, (natural.width / fit.width) * maxActual);
  const scale = Math.min(Math.max(view.scale, 1), largest);
  const spareX = (fit.width * (scale - 1)) / 2;
  const spareY = (fit.height * (scale - 1)) / 2;
  return {
    scale,
    x: Math.min(Math.max(view.x, -spareX), spareX),
    y: Math.min(Math.max(view.y, -spareY), spareY),
  };
}

export function zoomAround(
  view: View,
  factor: number,
  point: { x: number; y: number },
  fit: Size,
  natural: Size,
): View {
  const next = clampView({ ...view, scale: view.scale * factor }, fit, natural);
  const ratio = next.scale / view.scale;
  return clampView(
    {
      scale: next.scale,
      x: point.x - (point.x - view.x) * ratio,
      y: point.y - (point.y - view.y) * ratio,
    },
    fit,
    natural,
  );
}

export function actualSize(fit: Size, natural: Size): View {
  return { scale: natural.width / fit.width, x: 0, y: 0 };
}

export function percentOf(view: View, fit: Size, natural: Size): number {
  return Math.round(((view.scale * fit.width) / natural.width) * 100);
}

export function visibleRegion(view: View, fit: Size) {
  const width = 1 / view.scale;
  const height = 1 / view.scale;
  return {
    left: 0.5 - width / 2 - view.x / (fit.width * view.scale),
    top: 0.5 - height / 2 - view.y / (fit.height * view.scale),
    width,
    height,
  };
}
