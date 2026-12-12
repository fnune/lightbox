import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type {
  LibrarySummary,
  Profile,
  Provider,
  SecretService,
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
import { plural } from "./wording";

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
  profile: string | null;
  album: string | null;
}

interface LibraryDialogProps {
  initial: LibraryForm;
  isNew: boolean;
  profiles: Profile[];
  onSave: (form: LibraryForm) => Promise<void>;
  onEditProfile: (profile: Profile | null) => void;
  onClose: () => void;
}

export function LibraryDialog({
  initial,
  isNew,
  profiles,
  onSave,
  onEditProfile,
  onClose,
}: LibraryDialogProps) {
  const [form, setForm] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const name = form.folder.split("/").filter(Boolean).at(-1) ?? "";
  const profile = profiles.find(({ name }) => name === form.profile) ?? null;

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
        className="fields"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(form).catch((error) => setProblem(messageOf(error)));
        }}
      >
        <label>
          <span>Folder</span>
          <span className="row">
            <output className={form.folder ? "mono" : undefined}>
              {form.folder || "None chosen"}
            </output>
            {isNew && (
              <button type="button" onClick={() => void choose()}>
                Choose…
              </button>
            )}
          </span>
        </label>
        <label>
          <span>Profile</span>
          <span className="row">
            <select
              value={form.profile ?? ""}
              onChange={(event) =>
                setForm({ ...form, profile: event.target.value || null })
              }
            >
              <option value="">No profile: nothing leaves this computer</option>
              {profiles.map((option) => (
                <option key={option.name} value={option.name}>
                  {option.name}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => onEditProfile(profile)}>
              {profile ? "Edit" : "New"}
            </button>
          </span>
        </label>
        <label>
          <span>Immich album</span>
          <input
            value={form.album ?? ""}
            placeholder={name}
            onChange={(event) =>
              setForm({ ...form, album: event.target.value.trim() || null })
            }
          />
        </label>
        {problem && <p role="alert">{problem}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!form.folder}>
            {isNew ? "Open" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export type SecretChanges = Partial<Record<SecretService, string | null>>;

interface ProfileDialogProps {
  initial: Profile | null;
  storedSecrets: SecretService[];
  onSave: (profile: Profile, secrets: SecretChanges) => Promise<void>;
  onDelete: (name: string) => Promise<void>;
  onClose: () => void;
}

export function ProfileDialog({
  initial,
  storedSecrets,
  onSave,
  onDelete,
  onClose,
}: ProfileDialogProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [mirror, setMirror] = useState(initial?.mirror ?? "");
  const [remote, setRemote] = useState(initial?.backup?.remote ?? "");
  const [bandwidth, setBandwidth] = useState(initial?.backup?.bandwidth ?? "");
  const [immichUrl, setImmichUrl] = useState(initial?.immich?.url ?? "");
  const [immichKey, setImmichKey] = useState(
    initial?.immich?.keyCommand?.join(" ") ?? "",
  );
  const initialProvider = providerOf(initial);
  const [providerType, setProviderType] = useState<ProviderType>(
    initialProvider?.type ?? "none",
  );
  const [model, setModel] = useState(initialProvider?.model ?? "");
  const [baseUrl, setBaseUrl] = useState(
    initialProvider?.type === "openai-compatible"
      ? initialProvider.baseUrl
      : "",
  );
  const [modelKey, setModelKey] = useState(
    initialProvider?.keyCommand?.join(" ") ?? "",
  );
  const [secrets, setSecrets] = useState<SecretChanges>({});
  const [problem, setProblem] = useState<string | null>(null);
  const secretField = (service: SecretService) => ({
    stored: storedSecrets.includes(service),
    value: secrets[service],
    onChange: (value: string | null | undefined) =>
      setSecrets((changes) => ({ ...changes, [service]: value })),
  });

  const chooseMirror = async () => {
    try {
      const folder = await pickFolder(mirror || null);
      if (folder) setMirror(folder);
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  const save = () => {
    const immichCommand = words(immichKey);
    const modelCommand = words(modelKey);
    const provider: Provider | null =
      providerType === "anthropic"
        ? {
            type: "anthropic",
            model: model.trim(),
            ...(modelCommand ? { keyCommand: modelCommand } : {}),
          }
        : providerType === "openai-compatible"
          ? {
              type: "openai-compatible",
              baseUrl: baseUrl.trim(),
              model: model.trim(),
              ...(modelCommand ? { keyCommand: modelCommand } : {}),
            }
          : null;
    const profile: Profile = {
      name: name.trim(),
      ...(mirror ? { mirror } : {}),
      ...(remote
        ? { backup: { remote, ...(bandwidth ? { bandwidth } : {}) } }
        : {}),
      ...(immichUrl
        ? {
            immich: {
              url: immichUrl,
              ...(immichCommand ? { keyCommand: immichCommand } : {}),
            },
          }
        : {}),
      ...(provider ? { provider } : {}),
    };
    onSave(profile, secrets).catch((error) => setProblem(messageOf(error)));
  };

  return (
    <Modal
      title={initial ? `Profile ${initial.name}` : "New profile"}
      onClose={onClose}
    >
      <form
        className="fields"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label>
          <span>Name</span>
          <input
            value={name}
            disabled={initial !== null}
            onChange={(event) => setName(event.target.value)}
            placeholder="Travel"
          />
        </label>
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
        <fieldset>
          <legend>Backup</legend>
          <label>
            <span>rclone remote</span>
            <input
              value={remote}
              onChange={(event) => setRemote(event.target.value)}
              placeholder="pcloud:Pictures"
            />
          </label>
          <label>
            <span>Bandwidth</span>
            <input
              value={bandwidth}
              onChange={(event) => setBandwidth(event.target.value)}
              placeholder="1M"
            />
          </label>
        </fieldset>
        <fieldset>
          <legend>Immich</legend>
          <label>
            <span>Server</span>
            <input
              value={immichUrl}
              onChange={(event) => setImmichUrl(event.target.value)}
              placeholder="https://photos.example.com"
            />
          </label>
          <SecretField {...secretField("immich")} />
          <label>
            <span>Or a command that prints the key</span>
            <input
              value={immichKey}
              onChange={(event) => setImmichKey(event.target.value)}
              placeholder="rbw get immich"
            />
          </label>
        </fieldset>
        <fieldset>
          <legend>Model</legend>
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
              <SecretField {...secretField("model")} />
              <label>
                <span>
                  Or a command that prints the key
                  {providerType === "openai-compatible" && ", if it needs one"}
                </span>
                <input
                  value={modelKey}
                  onChange={(event) => setModelKey(event.target.value)}
                  placeholder="rbw get anthropic"
                />
              </label>
            </>
          )}
        </fieldset>
        {problem && <p role="alert">{problem}</p>}
        <div className="actions">
          {initial && (
            <button
              type="button"
              className="danger"
              onClick={() =>
                onDelete(initial.name).catch((error) =>
                  setProblem(messageOf(error)),
                )
              }
            >
              Delete
            </button>
          )}
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!name.trim()}>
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
  onOpen,
}: {
  libraries: LibrarySummary[];
  current: string | null;
  onOpen: (folder: string) => void;
}) {
  return (
    <ul className="library-list">
      {libraries.map((library) => (
        <li key={library.folder}>
          <button
            type="button"
            aria-current={library.folder === current || undefined}
            onClick={() => onOpen(library.folder)}
          >
            <strong>{library.name}</strong>
            <small className="mono">{library.folder}</small>
            <small>{library.profile ?? "No profile"}</small>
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

function providerOf(profile: Profile | null): Provider | null {
  if (profile?.provider) return profile.provider;
  if (profile?.claude) {
    return {
      type: "anthropic",
      model: "claude-opus-5-5",
      keyCommand: profile.claude.keyCommand,
    };
  }
  return null;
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
