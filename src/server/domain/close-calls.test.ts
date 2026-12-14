import { describe, expect, it } from "vitest";
import type { Measurement } from "../../shared/measurements.js";
import type { ModelAnswer } from "../../shared/suggestions.js";
import {
  askAboutCloseCalls,
  type Judge,
  needsConfirmation,
} from "./close-calls.js";

const measurement = {} as Measurement;

function judge(
  answers: { frame: number; reason: string }[],
  isLocal = false,
): Judge {
  return {
    model: "claude-haiku-5-5",
    isLocal,
    choose: async () => {
      const answer = answers.shift();
      if (!answer) throw new Error("no answer left");
      return answer;
    },
  };
}

describe("needsConfirmation", () => {
  it("asks before paying, for exactly the groups shown", () => {
    expect(needsConfirmation(judge([]), null, 3)).toBe(true);
    expect(needsConfirmation(judge([]), 2, 3)).toBe(true);
    expect(needsConfirmation(judge([]), 3, 3)).toBe(false);
  });

  it("does not ask for a model on this laptop", () => {
    expect(needsConfirmation(judge([], true), null, 3)).toBe(false);
  });
});

describe("askAboutCloseCalls", () => {
  it("saves the frame chosen and refuses one that is not in the group", async () => {
    const saved: [string, ModelAnswer][] = [];
    await expect(
      askAboutCloseCalls(
        {
          judge: judge([
            { frame: 2, reason: "Eyes open" },
            { frame: 5, reason: "Best smile" },
          ]),
          waiting: () => [
            {
              key: "1,2",
              members: [
                { photoId: 1, measurement },
                { photoId: 2, measurement },
              ],
            },
            {
              key: "7,8",
              members: [
                { photoId: 7, measurement },
                { photoId: 8, measurement },
              ],
            },
          ],
          save: (key, answer) => saved.push([key, answer]),
        },
        () => {},
      ),
    ).rejects.toThrow(
      "could not pick in 1 of 2 groups. The model named frame 5, but the group has 2 frames.",
    );
    expect(saved).toEqual([
      ["1,2", { photoId: 2, reason: "Eyes open", model: "claude-haiku-5-5" }],
    ]);
  });
});
