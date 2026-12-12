import type { Card, ImportProgress, LibraryStatus } from "../../shared/api.js";
import { BackgroundTask, type Report } from "./background-task.js";
import { type ImporterDependencies, importCard } from "./importer.js";
import { type MeasuringDependencies, measureAll } from "./measuring.js";
import {
  type Backup,
  backupDestination,
  type CopyRecords,
  fillBackup,
  fillMirror,
} from "./mirror.js";
import {
  GalleryUnreachable,
  type PublisherDependencies,
  publish,
  waitingPhotos,
} from "./publisher.js";
import { type RefinerDependencies, refine } from "./refiner.js";

export interface WorkshopDependencies extends ImporterDependencies {
  name: string;
  records: CopyRecords & { counts(): { files: number; inOnePlace: number } };
  findCards(): Promise<Card[]>;
  openFolder(path: string): void;
  mirrorRoot: string | null;
  isMirrorConnected(): Promise<boolean>;
  backup: Backup | null;
  publisher: PublisherDependencies | null;
  refiner: RefinerDependencies | null;
  measuring: Omit<MeasuringDependencies, "pause">;
}

const importCheckInterval = 1_000;

export class WorkshopStopped extends Error {}

export class Workshop {
  private importProgress: ImportProgress | null = null;
  private importing = false;
  private publishRequested = false;
  private readonly mirrorTask = new BackgroundTask(() => this.mirror());
  private readonly backupTask = new BackgroundTask((report) =>
    this.backUp(report),
  );
  private readonly publishTask = new BackgroundTask((report) =>
    this.publishKept(report),
  );
  private readonly refineTask = new BackgroundTask((report) =>
    this.refineKept(report),
  );
  private readonly measureTask = new BackgroundTask((report) =>
    measureAll(
      { ...this.dependencies.measuring, pause: () => this.pause() },
      report,
    ),
  );
  private stopped = false;

  constructor(private readonly dependencies: WorkshopDependencies) {}

  async status(): Promise<LibraryStatus> {
    const {
      name,
      libraryRoot,
      records,
      findCards,
      mirrorRoot,
      isMirrorConnected,
    } = this.dependencies;
    const { backup, publisher, refiner } = this.dependencies;
    const { files, inOnePlace } = records.counts();
    const mirrorState =
      mirrorRoot === null
        ? "not configured"
        : (await isMirrorConnected())
          ? "connected"
          : "disconnected";
    return {
      name,
      folder: libraryRoot,
      cards: await findCards(),
      files,
      filesInOnePlace: inOnePlace,
      mirror: mirrorState,
      mirrorProblem: this.mirrorTask.progress.problem,
      activeImport: this.importProgress,
      backup: backup && {
        ...this.backupTask.progress,
        waiting: records.filesWithoutCopy(backupDestination).length,
      },
      publishing: publisher && {
        ...this.publishTask.progress,
        waiting: waitingPhotos(publisher).length,
        album: publisher.album,
      },
      measuring: {
        ...this.measureTask.progress,
        waiting: this.dependencies.measuring.records.unmeasured().length,
      },
      refining: refiner && {
        ...this.refineTask.progress,
        waiting: refiner.automaticallyEdited().length,
        model: refiner.modelName,
      },
    };
  }

  async startImport(
    card: string,
  ): Promise<"started" | "busy" | "unknown card"> {
    if (!(await this.isConnected(card))) return "unknown card";
    if (this.importing) return "busy";
    this.importing = true;
    void importCard(card, this.dependencies, (progress) => {
      this.importProgress = progress;
    }).finally(() => {
      this.importing = false;
      this.continuePendingWork();
    });
    return "started";
  }

  async openCard(card: string): Promise<boolean> {
    if (!(await this.isConnected(card))) return false;
    this.dependencies.openFolder(card);
    return true;
  }

  private async isConnected(card: string): Promise<boolean> {
    const cards = await this.dependencies.findCards();
    return cards.some((connected) => connected.path === card);
  }

  isBusy(): boolean {
    return (
      this.importing ||
      [
        this.mirrorTask,
        this.backupTask,
        this.publishTask,
        this.refineTask,
      ].some((task) => task.progress.isRunning)
    );
  }

  startPublishing(): boolean {
    if (this.dependencies.publisher === null) return false;
    this.publishRequested = true;
    void this.publishTask.start();
    return true;
  }

  startRefining(): boolean {
    if (this.dependencies.refiner === null) return false;
    void this.refineTask.start();
    return true;
  }

  stop(): void {
    this.stopped = true;
  }

  private async pause(): Promise<void> {
    do {
      if (this.stopped) throw new WorkshopStopped("The library was closed");
      await new Promise((resolve) =>
        this.importing
          ? setTimeout(resolve, importCheckInterval)
          : setImmediate(resolve),
      );
    } while (this.importing);
  }

  continuePendingWork(): void {
    if (this.importing || this.stopped) return;
    void this.measureTask.start();
    void this.mirrorTask.start();
    void this.backupTask.start();
    if (this.publishRequested) void this.publishTask.start();
  }

  private async mirror(): Promise<void> {
    const { mirrorRoot, isMirrorConnected, libraryRoot, files, records } =
      this.dependencies;
    if (mirrorRoot === null || !(await isMirrorConnected())) return;
    await fillMirror(libraryRoot, mirrorRoot, files, records);
  }

  private async backUp(report: Report): Promise<void> {
    const { backup, records } = this.dependencies;
    if (backup !== null) await fillBackup(backup, records, report);
  }

  private async publishKept(report: Report): Promise<void> {
    const { publisher } = this.dependencies;
    if (publisher === null) return;
    try {
      await publish(publisher, report);
      this.publishRequested = false;
    } catch (error) {
      if (!(error instanceof GalleryUnreachable)) {
        this.publishRequested = false;
        throw error;
      }
      throw new Error(`${error.message}. Publishing continues when it is back`);
    }
  }

  private async refineKept(report: Report): Promise<void> {
    const { refiner } = this.dependencies;
    if (refiner !== null) await refine(refiner, report);
  }
}
