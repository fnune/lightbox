import type { TaskProgress } from "../../shared/api.js";

export type Report = (done: number, total: number) => void;

export class BackgroundTask {
  private current: Promise<void> | null = null;
  private state: TaskProgress = {
    isRunning: false,
    done: 0,
    total: 0,
    problem: null,
  };

  constructor(private readonly work: (report: Report) => Promise<void>) {}

  get progress(): TaskProgress {
    return this.state;
  }

  start(): Promise<void> {
    this.current ??= this.run().finally(() => {
      this.current = null;
    });
    return this.current;
  }

  private async run(): Promise<void> {
    const { problem: previous } = this.state;
    this.state = { isRunning: true, done: 0, total: 0, problem: previous };
    let problem: string | null = null;
    try {
      await this.work((done, total) => {
        this.state = { ...this.state, done, total };
      });
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    this.state = { ...this.state, isRunning: false, problem };
  }
}
