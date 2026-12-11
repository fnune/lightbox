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
