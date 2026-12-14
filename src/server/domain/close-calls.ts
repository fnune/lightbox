import type { Measurement } from "../../shared/measurements.js";
import type { ModelAnswer } from "../../shared/suggestions.js";
import type { Report } from "./background-task.js";
import type { CloseCall } from "./groups.js";

export interface Judge {
  model: string;
  isLocal: boolean;
  choose(
    frames: { photoId: number; measurement: Measurement }[],
  ): Promise<{ frame: number; reason: string }>;
}

export interface CloseCallDependencies {
  judge: Judge;
  waiting(): CloseCall[];
  save(key: string, answer: ModelAnswer): void;
}

export function needsConfirmation(
  judge: Judge,
  confirmed: number | null,
  waiting: number,
): boolean {
  return !judge.isLocal && confirmed !== waiting;
}

export async function askAboutCloseCalls(
  { judge, waiting, save }: CloseCallDependencies,
  report: Report,
): Promise<void> {
  const groups = waiting();
  const failures: string[] = [];
  for (const [index, { key, members }] of groups.entries()) {
    report(index, groups.length);
    try {
      const { frame, reason } = await judge.choose(members);
      const chosen = members[frame - 1];
      if (!chosen) {
        throw new Error(
          `The model named frame ${frame}, but the group has ${members.length} frames.`,
        );
      }
      save(key, { photoId: chosen.photoId, reason, model: judge.model });
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  report(groups.length, groups.length);
  if (failures.length > 0) {
    throw new Error(
      `${judge.model} could not pick in ${failures.length} of ${groups.length} groups. ${failures[0]}`,
    );
  }
}
