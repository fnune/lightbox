import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { Copies, LibrarySummary } from "../shared/api";
import { pickFolder } from "./api";
import { Check } from "./icons";
import { copiesSummary, exportSizes, homePath, plural } from "./wording";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ title, onClose, children }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="modal"
      aria-labelledby={heading}
    >
      <h2 id={heading}>{title}</h2>
      {children}
    </dialog>
  );
}

export interface LibraryForm {
  folder: string;
  makesCopies: boolean;
}

interface LibraryDialogProps {
  initial: LibraryForm;
  copies: Copies;
  home: string;
  onSave: (form: LibraryForm) => Promise<void>;
  onClose: () => void;
}

export function LibraryDialog({
  initial,
  copies,
  home,
  onSave,
  onClose,
}: LibraryDialogProps) {
  const [form, setForm] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const name = form.folder.split("/").filter(Boolean).at(-1) ?? "";

  const choose = async () => {
    try {
      const folder = await pickFolder(form.folder || null);
      if (folder) setForm({ ...form, folder });
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  return (
    <Modal title="Open a library" onClose={onClose}>
      <form
        className="fields library-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(form).catch((error) => setProblem(messageOf(error)));
        }}
      >
        <div className="folder-card">
          <span className="library-text">
            <strong className="library-name">
              {name || "No folder chosen"}
            </strong>
            {form.folder && (
              <small className="mono">{homePath(form.folder, home)}</small>
            )}
          </span>
          <button type="button" onClick={() => void choose()}>
            {form.folder ? "Change…" : "Choose…"}
          </button>
        </div>
        <label className="option-card">
          <input
            type="checkbox"
            checked={form.makesCopies}
            onChange={(event) =>
              setForm({ ...form, makesCopies: event.target.checked })
            }
          />
          <span className="option-text">
            <strong>Make copies</strong>
            <small>{copiesSummary(copies, home)}</small>
          </span>
        </label>
        {problem && <p role="alert">{problem}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!form.folder}>
            Open library
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function LibraryList({
  libraries,
  current,
  home,
  onOpen,
}: {
  libraries: LibrarySummary[];
  current: string | null;
  home: string;
  onOpen: (folder: string) => void;
}) {
  return (
    <ul className="library-list">
      {libraries.map((library) => (
        <li key={library.folder}>
          <button
            type="button"
            className="library-row"
            aria-current={library.folder === current || undefined}
            title={library.folder}
            onClick={() => onOpen(library.folder)}
          >
            <span className="library-text">
              <strong className="library-name">{library.name}</strong>
              <small className="mono">{homePath(library.folder, home)}</small>
            </span>
            {!library.makesCopies && <small>No copies</small>}
            {library.folder === current && <Check />}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function AskDialog({
  model,
  groups,
  onAsk,
  onClose,
}: {
  model: string;
  groups: number;
  onAsk: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Ask AI to pick in ${plural(groups, "group")}`}
      onClose={onClose}
    >
      <p>
        {groups === 1
          ? "One group hard to tell apart goes"
          : `${groups} groups hard to tell apart go`}{" "}
        to {model}, one picture of its frames and their measurements per group.
        For each it names the frame to put first and why. That is the AI pick:
        it never rates a photo. The provider bills each request.
      </p>
      <div className="actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={onAsk}>
          Ask
        </button>
      </div>
    </Modal>
  );
}

export interface OneOffChoice {
  folder: string;
  longestSide: number | null;
  quality: number;
}

export function ExportOnceDialog({
  photos,
  initial,
  onExport,
  onClose,
  onProblem,
}: {
  photos: number;
  initial: OneOffChoice;
  onExport: (choice: OneOffChoice) => void;
  onClose: () => void;
  onProblem: (problem: string) => void;
}) {
  const [choice, setChoice] = useState(initial);
  const choose = async () => {
    try {
      const folder = await pickFolder(choice.folder || null);
      if (folder) setChoice((current) => ({ ...current, folder }));
    } catch (error) {
      onProblem(messageOf(error));
    }
  };
  return (
    <Modal
      title={`Export ${plural(photos, "photo")} to a folder`}
      onClose={onClose}
    >
      <form
        className="fields"
        onSubmit={(event) => {
          event.preventDefault();
          if (choice.folder) onExport(choice);
        }}
      >
        <span className="row">
          <output className={choice.folder ? "mono" : undefined}>
            {choice.folder || "No folder"}
          </output>
          <button type="button" onClick={() => void choose()}>
            Choose…
          </button>
        </span>
        <span className="row">
          <select
            aria-label="Size"
            value={choice.longestSide ?? ""}
            onChange={(event) =>
              setChoice({
                ...choice,
                longestSide:
                  event.target.value === "" ? null : Number(event.target.value),
              })
            }
          >
            {exportSizes.map((size) => (
              <option key={size.label} value={size.value ?? ""}>
                {size.label}
              </option>
            ))}
          </select>
          <label className="row">
            <span>Quality</span>
            <input
              type="number"
              min={50}
              max={100}
              value={choice.quality}
              onChange={(event) =>
                setChoice({ ...choice, quality: Number(event.target.value) })
              }
            />
          </label>
        </span>
        <small>
          Each photo is rendered with its edit and named by capture time. Files
          already in the folder are left as they are, and Lightbox keeps no
          track of what it wrote here.
        </small>
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!choice.folder}>
            Export
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RefineDialog({
  model,
  photos,
  onRefine,
  onClose,
}: {
  model: string;
  photos: number;
  onRefine: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Ask AI to edit ${plural(photos, "photo")}`}
      onClose={onClose}
    >
      <p>
        {photos === 1 ? "One kept photo" : `${photos} kept photos`} still on the
        automatic edit go to {model}, one smaller copy each. For each it
        suggests new values, which become the photo's edit and can be undone.
        The provider bills each request.
      </p>
      <div className="actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={onRefine}>
          Ask
        </button>
      </div>
    </Modal>
  );
}

export function RemoveExportsDialog({
  removals,
  onExport,
  onClose,
}: {
  removals: number;
  onExport: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Remove ${plural(removals, "exported photo")}`}
      onClose={onClose}
    >
      <p>
        These photos are no longer picked, so their exported files go. Folders
        that sync, such as Syncthing or an rclone remote, then remove them
        everywhere. Files changed outside Lightbox stay.
      </p>
      <div className="actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={onExport}>
          Export and remove
        </button>
      </div>
    </Modal>
  );
}
