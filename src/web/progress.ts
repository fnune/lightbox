export interface Sample {
  at: number;
  bytes: number;
}

const window = 10_000;

export function addSample(samples: Sample[], sample: Sample): Sample[] {
  const last = samples.at(-1);
  if (last && sample.bytes < last.bytes) return [sample];
  return [...samples.filter(({ at }) => sample.at - at <= window), sample];
}

export function estimate(
  samples: Sample[],
  bytesTotal: number,
): { bytesPerSecond: number; secondsLeft: number } | null {
  const first = samples[0];
  const last = samples.at(-1);
  if (!first || !last || last.at - first.at < 1_000) return null;
  const bytesPerSecond =
    ((last.bytes - first.bytes) * 1000) / (last.at - first.at);
  if (bytesPerSecond <= 0) return null;
  return {
    bytesPerSecond,
    secondsLeft: Math.max(0, bytesTotal - last.bytes) / bytesPerSecond,
  };
}

export interface Work {
  label: string;
  done: number;
  total: number;
}

interface Running {
  isRunning: boolean;
  done: number;
  total: number;
}

interface WorkStatus {
  activeImport: {
    phase: string;
    filesDone: number;
    filesTotal: number;
  } | null;
  reading: Running;
  measuring: Running;
  exporting: Running | null;
  exportingOnce: Running | null;
}

export function currentWork(status: WorkStatus | null): Work | null {
  if (status === null) return null;
  const { activeImport } = status;
  if (activeImport?.phase === "checking") {
    return { label: "Reading the card", done: 0, total: 0 };
  }
  if (activeImport?.phase === "copying") {
    return {
      label: "Importing",
      done: activeImport.filesDone,
      total: activeImport.filesTotal,
    };
  }
  const tasks: [string, Running | null][] = [
    ["Reading camera details", status.reading],
    ["Measuring", status.measuring],
    ["Exporting", status.exporting],
    ["Exporting to a folder", status.exportingOnce],
  ];
  for (const [label, task] of tasks) {
    if (task?.isRunning) return { label, done: task.done, total: task.total };
  }
  return null;
}

export function workCaption(work: Work): string {
  return work.total > 0
    ? `${work.label} ${work.done} of ${work.total}`
    : work.label;
}
