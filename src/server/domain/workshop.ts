import type { Card, ImportProgress, LibraryStatus } from "../../shared/api.js";
import { BackgroundTask, type Report } from "./background-task.js";
import {
  askAboutCloseCalls,
  type CloseCallDependencies,
  needsConfirmation,
} from "./close-calls.js";
import { type DetailsDependencies, readAllDetails } from "./details.js";
import {
  type ExporterDependencies,
  exportAll,
  exportOnce,
  type OneOffExport,
  photosIn,
  planExport,
} from "./exporter.js";
import { type ImporterDependencies, importCard } from "./importer.js";
import { type MeasuringDependencies, measureAll } from "./measuring.js";
import {
  type Backup,
  backupDestination,
  type CopyRecords,
  fillBackup,
  fillMirror,
  mirrorDestination,
} from "./mirror.js";
import { type RefinerDependencies, refine } from "./refiner.js";

export interface WorkshopDependencies extends ImporterDependencies {
  name: string;
  records: CopyRecords & { counts(): { files: number; inOnePlace: number } };
  findCards(): Promise<Card[]>;
  openFolder(path: string): void;
  mirrorRoot: string | null;
  isMirrorConnected(): Promise<boolean>;
  backup: Backup | null;
  exporter: ExporterDependencies;
  refiner: RefinerDependencies | null;
  measuring: Omit<MeasuringDependencies, "pause">;
  details: Omit<DetailsDependencies, "pause">;
  closeCalls: CloseCallDependencies | null;
}

const importCheckInterval = 1_000;

export class WorkshopStopped extends Error {}

export class Workshop {
  private importProgress: ImportProgress | null = null;
  private importing = false;
  private readonly mirrorTask = new BackgroundTask(() => this.mirror());
  private readonly backupTask = new BackgroundTask((report) =>
    this.backUp(report),
  );
  private readonly exportTask = new BackgroundTask((report) =>
    exportAll(this.dependencies.exporter, report),
  );
  private oneOff: OneOffExport | null = null;
  private readonly oneOffTask = new BackgroundTask(async (report) => {
    if (this.oneOff) {
      await exportOnce(this.oneOff, this.dependencies.exporter, report);
    }
  });
  private readonly refineTask = new BackgroundTask((report) =>
    this.refineKept(report),
  );
  private readonly detailsTask = new BackgroundTask((report) =>
    readAllDetails(
      { ...this.dependencies.details, pause: () => this.pause() },
      report,
    ),
  );
  private readonly measureTask = new BackgroundTask((report) =>
    measureAll(
      { ...this.dependencies.measuring, pause: () => this.pause() },
      report,
    ),
  );
  private readonly askTask = new BackgroundTask((report) => {
    const { closeCalls } = this.dependencies;
    return closeCalls
      ? askAboutCloseCalls(closeCalls, report)
      : Promise.resolve();
  });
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
    const { backup, refiner, closeCalls } = this.dependencies;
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
      mirrorWaiting:
        mirrorRoot === null
          ? 0
          : records.filesWithoutCopy(mirrorDestination).length,
      activeImport: this.importProgress,
      backup: backup && {
        ...this.backupTask.progress,
        waiting: records.filesWithoutCopy(backupDestination).length,
      },
      exporting:
        this.dependencies.exporter.targets.length === 0
          ? null
          : await this.exportStatus(),
      exportingOnce:
        this.oneOff === null
          ? null
          : { ...this.oneOffTask.progress, folder: this.oneOff.folder },
      measuring: {
        ...this.measureTask.progress,
        waiting: this.dependencies.measuring.records.unmeasured().length,
      },
      reading: {
        ...this.detailsTask.progress,
        waiting: this.dependencies.details.records.undetailed().length,
      },
      asking: closeCalls && {
        ...this.askTask.progress,
        waiting: closeCalls.waiting().length,
        model: closeCalls.judge.model,
        isLocal: closeCalls.judge.isLocal,
      },
      refining: refiner && {
        ...this.refineTask.progress,
        waiting: refiner.automaticallyEdited().length,
        model: refiner.modelName,
        isLocal: refiner.isLocal,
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
        this.exportTask,
        this.oneOffTask,
        this.refineTask,
        this.askTask,
      ].some((task) => task.progress.isRunning)
    );
  }

  private async exportStatus(): Promise<
    NonNullable<LibraryStatus["exporting"]>
  > {
    const { exporter } = this.dependencies;
    const plans = exporter.targets.map((target) => ({
      target,
      plan: planExport(target, exporter),
    }));
    return {
      ...this.exportTask.progress,
      ...photosIn(plans.map(({ plan }) => plan)),
      targets: await Promise.all(
        plans.map(async ({ target, plan }) => ({
          name: target.name,
          folder: target.folder,
          isConnected: await exporter.files.exists(target.root),
          writes: plan.writes.length,
          removals: plan.removals.length,
        })),
      ),
    };
  }

  startExporting(): boolean {
    if (this.dependencies.exporter.targets.length === 0) return false;
    void this.exportTask.start();
    return true;
  }

  startExportingOnce(
    request: Omit<OneOffExport, "photos"> & { photoIds: number[] },
  ): "started" | "busy" | "nothing to export" {
    if (this.oneOffTask.progress.isRunning) return "busy";
    const { photoIds, ...rest } = request;
    const photos = this.dependencies.exporter.records.exportableAmong(photoIds);
    if (photos.length === 0) return "nothing to export";
    this.oneOff = { ...rest, photos };
    void this.oneOffTask.start();
    return "started";
  }

  openOneOffExport(): boolean {
    if (this.oneOff === null) return false;
    this.dependencies.openFolder(this.oneOff.folder);
    return true;
  }

  openExport(name: string): boolean {
    const target = this.dependencies.exporter.targets.find(
      (each) => each.name === name,
    );
    if (!target) return false;
    this.dependencies.openFolder(target.folder);
    return true;
  }

  startAsking(confirmed: number | null): "started" | "confirm" | "no model" {
    const { closeCalls } = this.dependencies;
    if (closeCalls === null) return "no model";
    if (
      needsConfirmation(
        closeCalls.judge,
        confirmed,
        closeCalls.waiting().length,
      )
    ) {
      return "confirm";
    }
    void this.askTask.start();
    return "started";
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
    void this.detailsTask.start();
    void this.measureTask.start();
    void this.mirrorTask.start();
    void this.backupTask.start();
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

  private async refineKept(report: Report): Promise<void> {
    const { refiner } = this.dependencies;
    if (refiner !== null) await refine(refiner, report);
  }
}
