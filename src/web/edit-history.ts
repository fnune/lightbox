export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  mergeKey: string | null;
  changedAt: number;
}

export const mergeWindow = 700;

export function startHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], mergeKey: null, changedAt: 0 };
}

export function record<T>(
  history: History<T>,
  next: T,
  mergeKey: string | null,
  now: number,
): History<T> {
  const merges =
    mergeKey !== null &&
    mergeKey === history.mergeKey &&
    now - history.changedAt < mergeWindow;
  return {
    past: merges ? history.past : [...history.past, history.present],
    present: next,
    future: [],
    mergeKey,
    changedAt: now,
  };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    mergeKey: null,
    changedAt: 0,
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: rest,
    mergeKey: null,
    changedAt: 0,
  };
}
