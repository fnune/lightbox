import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type {
  Copies,
  ExportTarget,
  LibrarySummary,
  Provider,
} from "../shared/api";
import {
  type Action,
  actionNames,
  actions,
  chordOf,
  conflicts,
  type KeyBindings,
  keysFor,
  keysLabel,
} from "../shared/keys";
import { pickFolder } from "./api";
import { Check, Folder } from "./icons";
import { copiesSummary, homePath, plural } from "./wording";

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
  isNew: boolean;
  copies: Copies;
  home: string;
  onSave: (form: LibraryForm) => Promise<void>;
  onClose: () => void;
}

export function LibraryDialog({
  initial,
  isNew,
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
    <Modal
      title={isNew ? "Open a library" : `${name} settings`}
      onClose={onClose}
    >
      <form
        className="fields library-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(form).catch((error) => setProblem(messageOf(error)));
        }}
      >
        <div className="folder-card">
          <span className="library-tile">
            <Folder />
          </span>
          <span className="library-text">
            <strong className="library-name">
              {name || "No folder chosen"}
            </strong>
            {form.folder && (
              <small className="mono">{homePath(form.folder, home)}</small>
            )}
          </span>
          {isNew && (
            <button type="button" onClick={() => void choose()}>
              {form.folder ? "Change…" : "Choose…"}
            </button>
          )}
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
            {isNew ? "Open library" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface CopiesDialogProps {
  initial: Copies;
  onSave: (copies: Copies) => Promise<void>;
  onClose: () => void;
}

interface ModelDialogProps {
  initial: Provider | null;
  keyStored: boolean;
  onSave: (
    model: Provider | null,
    key: string | null | undefined,
  ) => Promise<void>;
  onClose: () => void;
}

const sizes = [
  { label: "Full size", value: null },
  { label: "3840 px", value: 3840 },
  { label: "2560 px", value: 2560 },
  { label: "2048 px", value: 2048 },
  { label: "1600 px", value: 1600 },
];

function ExportTargetsField({
  targets,
  onChange,
  onProblem,
}: {
  targets: ExportTarget[];
  onChange: (targets: ExportTarget[]) => void;
  onProblem: (problem: string) => void;
}) {
  const update = (index: number, changes: Partial<ExportTarget>) =>
    onChange(
      targets.map((target, each) =>
        each === index ? { ...target, ...changes } : target,
      ),
    );

  const choose = async (index: number) => {
    try {
      const folder = await pickFolder(targets[index]?.folder || null);
      if (folder) update(index, { folder });
    } catch (error) {
      onProblem(messageOf(error));
    }
  };

  const add = () => {
    const first = targets.length === 0;
    onChange([
      ...targets,
      {
        name: first ? "Full" : "Web",
        folder: "",
        longestSide: first ? null : 2048,
        quality: first ? 95 : 85,
      },
    ]);
  };

  return (
    <fieldset className="export-targets">
      <legend>Exports</legend>
      {targets.map((target, index) => (
        <div key={index} className="export-target">
          <span className="row">
            <input
              aria-label="Export name"
              value={target.name}
              onChange={(event) => update(index, { name: event.target.value })}
            />
            <button
              type="button"
              onClick={() =>
                onChange(targets.filter((_, each) => each !== index))
              }
            >
              Remove
            </button>
          </span>
          <span className="row">
            <output className={target.folder ? "mono" : undefined}>
              {target.folder || "No folder"}
            </output>
            <button type="button" onClick={() => void choose(index)}>
              Choose…
            </button>
          </span>
          <span className="row">
            <select
              aria-label="Size"
              value={target.longestSide ?? ""}
              onChange={(event) =>
                update(index, {
                  longestSide:
                    event.target.value === ""
                      ? null
                      : Number(event.target.value),
                })
              }
            >
              {sizes.map((size) => (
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
                value={target.quality}
                onChange={(event) =>
                  update(index, { quality: Number(event.target.value) })
                }
              />
            </label>
          </span>
        </div>
      ))}
      <button type="button" onClick={add}>
        Add export
      </button>
      <small>
        Picked photos are rendered with their edits into a folder per library
        inside each export's folder, named by capture time. Export in Files
        keeps them up to date. Point an export at a folder that Syncthing or
        rclone keeps in step to send it on.
      </small>
    </fieldset>
  );
}

export function CopiesDialog({ initial, onSave, onClose }: CopiesDialogProps) {
  const [mirror, setMirror] = useState(initial.mirror ?? "");
  const [exports, setExports] = useState<ExportTarget[]>(initial.exports);
  const [problem, setProblem] = useState<string | null>(null);

  const chooseMirror = async () => {
    try {
      const folder = await pickFolder(mirror || null);
      if (folder) setMirror(folder);
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  const save = () => {
    if (exports.some((target) => target.folder === "")) {
      setProblem("Choose a folder for each export.");
      return;
    }
    onSave({
      ...(mirror ? { mirror } : {}),
      exports: exports.map((target) => ({
        ...target,
        name: target.name.trim(),
      })),
    }).catch((error) => setProblem(messageOf(error)));
  };

  return (
    <Modal title="Copies" onClose={onClose}>
      <form
        className="fields"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <fieldset>
          <legend>Second disk</legend>
          <span className="row">
            <output className={mirror ? "mono" : undefined}>
              {mirror || "None"}
            </output>
            <button type="button" onClick={() => void chooseMirror()}>
              Choose…
            </button>
            {mirror && (
              <button type="button" onClick={() => setMirror("")}>
                Remove
              </button>
            )}
          </span>
          <small>Each library gets its own folder inside this one.</small>
        </fieldset>
        <ExportTargetsField
          targets={exports}
          onChange={setExports}
          onProblem={setProblem}
        />
        <small>
          Libraries that make copies use these. Turn that off for a library in
          its settings.
        </small>
        {problem && <p role="alert">{problem}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ModelDialog({
  initial,
  keyStored,
  onSave,
  onClose,
}: ModelDialogProps) {
  const [providerType, setProviderType] = useState<ProviderType>(
    initial?.type ?? "none",
  );
  const [model, setModel] = useState(initial?.model ?? "");
  const [baseUrl, setBaseUrl] = useState(
    initial?.type === "openai-compatible" ? initial.baseUrl : "",
  );
  const [keyCommand, setKeyCommand] = useState(
    initial?.keyCommand?.join(" ") ?? "",
  );
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);

  const save = () => {
    const command = words(keyCommand);
    const provider: Provider | null =
      providerType === "anthropic"
        ? {
            type: "anthropic",
            model: model.trim(),
            ...(command ? { keyCommand: command } : {}),
          }
        : providerType === "openai-compatible"
          ? {
              type: "openai-compatible",
              baseUrl: baseUrl.trim(),
              model: model.trim(),
              ...(command ? { keyCommand: command } : {}),
            }
          : null;
    onSave(provider, key).catch((error) => setProblem(messageOf(error)));
  };

  return (
    <Modal title="Model" onClose={onClose}>
      <form
        className="fields"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label>
          <span>Provider</span>
          <select
            value={providerType}
            onChange={(event) =>
              setProviderType(event.target.value as ProviderType)
            }
          >
            <option value="none">None</option>
            <option value="anthropic">Anthropic</option>
            <option value="openai-compatible">OpenAI-compatible</option>
          </select>
        </label>
        {providerType === "openai-compatible" && (
          <label>
            <span>Address</span>
            <input
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="http://localhost:11434/v1"
            />
          </label>
        )}
        {providerType !== "none" && (
          <>
            <label>
              <span>Model</span>
              <input
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder={
                  providerType === "anthropic"
                    ? "claude-haiku-5-5"
                    : "qwen2.5vl:3b"
                }
              />
            </label>
            <SecretField stored={keyStored} value={key} onChange={setKey} />
            <label>
              <span>
                Or a command that prints the key
                {providerType === "openai-compatible" && ", if it needs one"}
              </span>
              <input
                value={keyCommand}
                onChange={(event) => setKeyCommand(event.target.value)}
                placeholder="rbw get anthropic"
              />
            </label>
          </>
        )}
        <small>
          Every library uses this model. It is asked only when you start it.
        </small>
        {problem && <p role="alert">{problem}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface KeysDialogProps {
  initial: KeyBindings;
  onSave: (keys: KeyBindings) => Promise<void>;
  onClose: () => void;
}

export function KeysDialog({ initial, onSave, onClose }: KeysDialogProps) {
  const [bindings, setBindings] = useState(initial);
  const [listening, setListening] = useState<Action | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const clashing = new Set(conflicts(bindings).flat());

  useEffect(() => {
    if (listening === null) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const chord = chordOf(event);
      if (chord === null) return;
      if (chord !== "Escape") {
        setBindings((current) => ({ ...current, [listening]: [chord] }));
      }
      setListening(null);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKey, { capture: true });
  }, [listening]);

  return (
    <Modal title="Keys" onClose={onClose}>
      <table className="keys-table">
        <tbody>
          {actionNames.map((action) => (
            <tr key={action} data-clash={clashing.has(action) || undefined}>
              <td>{actions[action].label}</td>
              <td>
                <button type="button" onClick={() => setListening(action)}>
                  {listening === action ? (
                    "Press a key"
                  ) : (
                    <kbd>{keysLabel(keysFor(bindings, action))}</kbd>
                  )}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {clashing.size > 0 && (
        <p role="alert">Two actions share a key. Give one of them another.</p>
      )}
      {problem && <p role="alert">{problem}</p>}
      <div className="actions">
        <button type="button" onClick={() => setBindings({})}>
          Defaults
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={clashing.size > 0}
          onClick={() =>
            onSave(bindings).catch((error) => setProblem(messageOf(error)))
          }
        >
          Save
        </button>
      </div>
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
            <span className="library-tile">
              <Folder />
            </span>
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

function words(text: string): [string, ...string[]] | null {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  const [first, ...rest] = parts;
  return first === undefined ? null : [first, ...rest];
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type ProviderType = Provider["type"] | "none";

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
            {sizes.map((size) => (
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

function SecretField({
  stored,
  value,
  onChange,
}: {
  stored: boolean;
  value: string | null | undefined;
  onChange: (value: string | null | undefined) => void;
}) {
  const forgotten = value === null;
  return (
    <label>
      <span>Key, kept in the desktop keyring</span>
      <span className="row">
        <input
          type="password"
          autoComplete="off"
          value={value ?? ""}
          disabled={forgotten}
          onChange={(event) => onChange(event.target.value || undefined)}
          placeholder={
            forgotten
              ? "Forgotten on save"
              : stored
                ? "Stored"
                : "Paste the key"
          }
        />
        {stored && (
          <button
            type="button"
            aria-pressed={forgotten}
            onClick={() => onChange(forgotten ? undefined : null)}
          >
            Forget
          </button>
        )}
      </span>
    </label>
  );
}
