import { useEffect, useState } from "react";
import type {
  ImportProgress,
  LibraryStatus,
  TaskProgress,
} from "../shared/api";
import { addSample, estimate, type Sample } from "./progress";
import { duration, plural, size } from "./wording";

interface ActivityProps {
  status: LibraryStatus;
  onImport: (card: string) => void;
  onOpenCard: (card: string) => void;
  onPublish: () => void;
  onRefine: () => void;
  onAsk: () => void;
}

export function isImporting(status: LibraryStatus | null): boolean {
  const phase = status?.activeImport?.phase;
  return phase === "checking" || phase === "copying";
}

export function needsAttention(status: LibraryStatus | null): boolean {
  if (status === null) return false;
  return (
    isImporting(status) ||
    status.cards.length > 0 ||
    problems(status).length > 0
  );
}

export function Activity({
  status,
  onImport,
  onOpenCard,
  onPublish,
  onRefine,
  onAsk,
}: ActivityProps) {
  const { activeImport, asking, backup, publishing, refining } = status;
  const importing = isImporting(status);

  return (
    <aside className="activity" aria-label="Activity">
      {problems(status).map((problem) => (
        <p key={problem} role="alert">
          {problem}
        </p>
      ))}

      {status.cards.map((card) => (
        <section key={card.path}>
          <header>
            <h3>Card</h3>
            <span className="row">
              <button type="button" onClick={() => onOpenCard(card.path)}>
                Open
              </button>
              {!importing && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => onImport(card.path)}
                >
                  Import
                </button>
              )}
            </span>
          </header>
          <Meter
            done={card.usedBytes}
            total={card.totalBytes}
            label={`${size(card.usedBytes)} of ${size(card.totalBytes)}`}
          />
        </section>
      ))}

      {activeImport && <ImportSection progress={activeImport} />}

      <section>
        <header>
          <h3>This computer</h3>
        </header>
        <p>{describeSafety(status)}</p>
      </section>

      {status.mirror !== "not configured" && (
        <section>
          <header>
            <h3>Second disk</h3>
          </header>
          <p>
            {status.mirror === "connected"
              ? "Connected"
              : "Not connected. Copies wait for it"}
          </p>
        </section>
      )}

      {(status.measuring.isRunning || status.measuring.waiting > 0) && (
        <TaskSection
          title="Measuring"
          task={status.measuring}
          idle="Every photo is measured"
        />
      )}

      {asking &&
        (asking.isRunning || asking.waiting > 0 || asking.done > 0) && (
          <TaskSection
            title="AI picks"
            task={asking}
            unit="groups"
            idle="Every group hard to tell apart has an AI pick"
            waiting={`${plural(asking.waiting, "group")} hard to tell apart`}
            action={
              asking.waiting > 0 && !asking.isRunning ? (
                <button type="button" onClick={onAsk}>
                  Ask AI
                </button>
              ) : null
            }
          />
        )}

      {backup && (
        <TaskSection
          title="Backup"
          task={backup}
          idle="Every file is backed up"
        />
      )}

      {publishing && (
        <TaskSection
          title="Immich"
          detail={publishing.album}
          task={publishing}
          idle="Nothing waits"
          action={
            publishing.waiting > 0 && !publishing.isRunning ? (
              <button type="button" onClick={onPublish}>
                Publish {publishing.waiting}
              </button>
            ) : null
          }
        />
      )}

      {refining && (
        <TaskSection
          title="AI edits"
          task={refining}
          idle="Every kept photo has its own edit"
          action={
            refining.waiting > 0 && !refining.isRunning ? (
              <button type="button" onClick={onRefine}>
                Edit {refining.waiting}
              </button>
            ) : null
          }
        />
      )}
    </aside>
  );
}

function ImportSection({ progress }: { progress: ImportProgress }) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const { phase, bytesDone, bytesTotal } = progress;

  useEffect(() => {
    setSamples((current) =>
      addSample(current, { at: Date.now(), bytes: bytesDone }),
    );
  }, [bytesDone]);

  if (phase === "done") {
    return (
      <section>
        <header>
          <h3>Import</h3>
        </header>
        <p>
          {plural(progress.imported, "new file")}
          {progress.alreadyImported > 0 &&
            `, ${progress.alreadyImported} already here`}
        </p>
      </section>
    );
  }
  if (phase === "failed") {
    return (
      <section>
        <header>
          <h3>Import</h3>
        </header>
        <p role="alert">
          Stopped: {progress.error}. Import again to continue where it stopped
        </p>
      </section>
    );
  }

  const speed = estimate(samples, bytesTotal);
  return (
    <section>
      <header>
        <h3>{phase === "checking" ? "Reading the card" : "Copying"}</h3>
        <span>
          {progress.filesDone} / {progress.filesTotal}
        </span>
      </header>
      <Meter
        done={bytesDone}
        total={bytesTotal}
        label={`${size(bytesDone)} of ${size(bytesTotal)}`}
      />
      <p className="quiet">
        {speed
          ? `${size(speed.bytesPerSecond)}/s, ${duration(speed.secondsLeft)} left`
          : "Measuring speed"}
      </p>
    </section>
  );
}

function TaskSection({
  title,
  detail,
  task,
  unit,
  idle,
  waiting,
  action,
}: {
  title: string;
  detail?: string;
  task: TaskProgress & { waiting: number };
  unit?: string;
  idle: string;
  waiting?: string;
  action?: React.ReactNode;
}) {
  return (
    <section>
      <header>
        <h3>{title}</h3>
        {action}
      </header>
      {detail && (
        <p className="task-detail" title={detail}>
          {detail}
        </p>
      )}
      {task.isRunning && task.total > 0 ? (
        <Meter
          done={task.done}
          total={task.total}
          label={`${task.done} of ${task.total}${unit ? ` ${unit}` : ""}`}
        />
      ) : (
        <p>
          {task.waiting === 0 ? idle : (waiting ?? `${task.waiting} waiting`)}
        </p>
      )}
    </section>
  );
}

function Meter({
  done,
  total,
  label,
}: {
  done: number;
  total: number;
  label: string;
}) {
  return (
    <div className="meter">
      <progress value={done} max={total || 1} />
      <span>{label}</span>
    </div>
  );
}

function problems(status: LibraryStatus): string[] {
  return [
    status.mirrorProblem,
    status.backup?.problem,
    status.publishing?.problem,
    status.refining?.problem,
    status.asking?.problem,
  ].filter((problem): problem is string => typeof problem === "string");
}

function describeSafety(status: LibraryStatus): string {
  if (status.files === 0) return "No files yet";
  if (status.filesInOnePlace === 0) return "Every file is in two places";
  return `${plural(status.filesInOnePlace, "file")} only here. Keep the card`;
}
