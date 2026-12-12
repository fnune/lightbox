import { describe, expect, it } from "vitest";
import { BackgroundTask } from "./background-task.js";

describe("background task", () => {
  it("runs once when started twice", async () => {
    let runs = 0;
    let finish = () => {};
    const task = new BackgroundTask(async () => {
      runs += 1;
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    const first = task.start();
    const second = task.start();
    expect(task.progress.isRunning).toBe(true);
    finish();
    await Promise.all([first, second]);
    expect(runs).toBe(1);
    expect(task.progress.isRunning).toBe(false);
  });

  it("reports progress, keeps a problem, and clears it after a run that works", async () => {
    let fails = true;
    const task = new BackgroundTask(async (report) => {
      report(1, 3);
      if (fails) throw new Error("The disk is not mounted");
    });
    await task.start();
    expect(task.progress).toMatchObject({
      done: 1,
      total: 3,
      problem: "The disk is not mounted",
    });
    fails = false;
    await task.start();
    expect(task.progress.problem).toBeNull();
  });
});
