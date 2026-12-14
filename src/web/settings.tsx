import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  Copies,
  ExportTarget,
  LibrariesView,
  LibrarySummary,
  LogView,
  Provider,
} from "../shared/api";
import {
  type Action,
  actions,
  chordOf,
  conflicts,
  type KeyBindings,
  keysFor,
  keysLabel,
} from "../shared/keys";
import {
  deleteModel,
  fetchLog,
  openLog,
  pickFolder,
  saveCopies,
  saveKeys,
  saveLibrarySettings,
  saveModel,
  saveModelKey,
} from "./api";
import { messageOf } from "./dialogs";
import {
  keyTopics,
  rebind,
  restore,
  sequenceNotes,
  unbind,
} from "./key-topics";
import { shareAView } from "./views";
import { copiesSummary, exportSizes, homePath } from "./wording";

export type SettingsSection = "library" | "copies" | "model" | "keys" | "log";

interface SettingsProps {
  section: SettingsSection;
  onSection: (section: SettingsSection) => void;
  onClose: () => void;
  libraries: LibrariesView;
  current: LibrarySummary;
  reload: () => Promise<void>;
}

interface Draft<T> {
  value: T;
  set: (value: T) => void;
  isChanged: boolean;
  discard: () => void;
}

function useDraft<T>(saved: T): Draft<T> {
  const [value, set] = useState(saved);
  useEffect(() => set(saved), [saved]);
  return {
    value,
    set,
    isChanged: JSON.stringify(value) !== JSON.stringify(saved),
    discard: () => set(saved),
  };
}

export function Settings({
  section,
  onSection,
  onClose,
  libraries,
  current,
  reload,
}: SettingsProps) {
  const isChanged = useRef(false);
  const [warning, setWarning] = useState(false);

  const leave = (then: () => void) => {
    if (isChanged.current) setWarning(true);
    else then();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      leave(onClose);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const sections: { id: SettingsSection; label: string; hint: string }[] = [
    { id: "library", label: current.name, hint: "This library" },
    { id: "copies", label: "Copies", hint: "Second disk and exports" },
    { id: "model", label: "Model", hint: "AI picks and edits" },
    { id: "keys", label: "Keys", hint: "Every shortcut" },
    { id: "log", label: "Log", hint: "What happened, for a bug report" },
  ];

  const onChanged = useCallback((changed: boolean) => {
    isChanged.current = changed;
    if (!changed) setWarning(false);
  }, []);
  const shared = { onChanged, warning, reload };

  return (
    <section className="settings-page" aria-label="Settings">
      <header className="settings-header">
        <h1>Settings</h1>
        <button
          type="button"
          className="settings-done"
          onClick={() => leave(onClose)}
        >
          Done <kbd>Esc</kbd>
        </button>
      </header>
      <nav className="settings-nav" aria-label="Sections">
        {sections.map(({ id, label, hint }) => (
          <button
            key={id}
            type="button"
            aria-current={id === section ? "page" : undefined}
            onClick={() => leave(() => onSection(id))}
          >
            <span>{label}</span>
            <small>{hint}</small>
          </button>
        ))}
      </nav>
      <main className="settings-body">
        {section === "library" && (
          <LibrarySection
            key={current.folder}
            library={current}
            libraries={libraries}
            {...shared}
          />
        )}
        {section === "copies" && (
          <CopiesSection libraries={libraries} {...shared} />
        )}
        {section === "model" && (
          <ModelSection libraries={libraries} {...shared} />
        )}
        {section === "keys" && (
          <KeysSection libraries={libraries} {...shared} />
        )}
        {section === "log" && <LogSection />}
      </main>
    </section>
  );
}

interface SectionProps {
  libraries: LibrariesView;
  onChanged: (changed: boolean) => void;
  warning: boolean;
  reload: () => Promise<void>;
}

function Section({
  title,
  lede,
  managed = null,
  locked = false,
  changed,
  warning,
  onDiscard,
  onSave,
  children,
}: {
  title: string;
  lede: string;
  managed?: string | null;
  locked?: boolean;
  changed: boolean;
  warning: boolean;
  onDiscard: () => void;
  onSave: () => Promise<void>;
  children: ReactNode;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await onSave();
      setProblem(null);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="settings-section">
      <header>
        <h2>{title}</h2>
        <p className="lede">{lede}</p>
        {managed !== null && (
          <p className="managed-note">
            These settings come from <code>{managed}</code>, which Lightbox
            cannot change. Change them where that file is made, such as your Nix
            configuration.
          </p>
        )}
      </header>
      <fieldset className="section-fields" disabled={locked}>
        {children}
      </fieldset>
      {(changed || problem) && (
        <div className="save-bar" data-warning={warning || undefined}>
          <span role={problem ? "alert" : "status"}>
            {problem ??
              (warning
                ? "Save or discard your changes first."
                : "Unsaved changes")}
          </span>
          <button type="button" onClick={onDiscard}>
            Discard
          </button>
          <button
            type="button"
            className="primary"
            disabled={saving || !changed}
            onClick={() => void save()}
          >
            Save
          </button>
        </div>
      )}
    </section>
  );
}

function useReportChanges(changed: boolean, onChanged: (c: boolean) => void) {
  useEffect(() => {
    onChanged(changed);
    return () => onChanged(false);
  }, [changed, onChanged]);
}

function FolderRow({
  folder,
  home,
  empty,
  onChoose,
  onRemove,
}: {
  folder: string;
  home: string;
  empty: string;
  onChoose: () => void;
  onRemove?: () => void;
}) {
  const name = folder.split("/").filter(Boolean).at(-1);
  return (
    <div className="folder-row">
      <span className="library-text">
        <strong className="library-name">{folder ? name : empty}</strong>
        {folder && <small className="mono">{homePath(folder, home)}</small>}
      </span>
      <button type="button" onClick={onChoose}>
        {folder ? "Change…" : "Choose…"}
      </button>
      {folder && onRemove && (
        <button type="button" onClick={onRemove}>
          Remove
        </button>
      )}
    </div>
  );
}

function LibrarySection({
  library,
  libraries,
  onChanged,
  warning,
  reload,
}: SectionProps & { library: LibrarySummary }) {
  const draft = useDraft(library.makesCopies);
  useReportChanges(draft.isChanged, onChanged);
  return (
    <Section
      title={library.name}
      lede="The folder for this library's photos, and whether to copy them."
      changed={draft.isChanged}
      warning={warning}
      onDiscard={draft.discard}
      onSave={async () => {
        await saveLibrarySettings({
          folder: library.folder,
          makesCopies: draft.value,
        });
        await reload();
      }}
    >
      <div className="card">
        <span className="library-text">
          <small>Folder</small>
          <span className="mono">
            {homePath(library.folder, libraries.home)}
          </span>
        </span>
      </div>
      <label className="card option-card">
        <input
          type="checkbox"
          checked={draft.value}
          onChange={(event) => draft.set(event.target.checked)}
        />
        <span className="option-text">
          <strong>Make copies</strong>
          <small>{copiesSummary(libraries.copies, libraries.home)}</small>
        </span>
      </label>
    </Section>
  );
}

function CopiesSection({
  libraries,
  onChanged,
  warning,
  reload,
}: SectionProps) {
  const draft = useDraft<Copies>(libraries.copies);
  const [problem, setProblem] = useState<string | null>(null);
  useReportChanges(draft.isChanged, onChanged);
  const copies = draft.value;
  const { home } = libraries;

  const choose = async (
    start: string | undefined,
    use: (folder: string) => void,
  ) => {
    try {
      const folder = await pickFolder(start || null);
      if (folder) use(folder);
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  const setExports = (exports: ExportTarget[]) =>
    draft.set({ ...copies, exports });
  const update = (index: number, changes: Partial<ExportTarget>) =>
    setExports(
      copies.exports.map((target, each) =>
        each === index ? { ...target, ...changes } : target,
      ),
    );
  const add = () => {
    const first = copies.exports.length === 0;
    setExports([
      ...copies.exports,
      {
        name: first ? "Full" : "Web",
        folder: "",
        longestSide: first ? null : 2048,
        quality: first ? 95 : 85,
      },
    ]);
  };

  return (
    <Section
      title="Copies"
      managed={libraries.managedSettings}
      locked={libraries.managedSettings !== null}
      lede="These apply to every library that makes copies. Turn copies off for one library in its settings."
      changed={draft.isChanged}
      warning={warning}
      onDiscard={draft.discard}
      onSave={async () => {
        if (copies.exports.some((target) => target.folder === "")) {
          throw new Error("Choose a folder for each export.");
        }
        await saveCopies({
          ...copies,
          exports: copies.exports.map((target) => ({
            ...target,
            name: target.name.trim(),
          })),
        });
        await reload();
      }}
    >
      <div className="settings-group">
        <h3>Second disk</h3>
        <p className="quiet">
          Imported files are also copied here, in one folder per library.
        </p>
        <div className="card">
          <FolderRow
            folder={copies.mirror ?? ""}
            home={home}
            empty="No second disk"
            onChoose={() =>
              void choose(copies.mirror, (mirror) =>
                draft.set({ ...copies, mirror }),
              )
            }
            onRemove={() => {
              const { mirror: _, ...rest } = copies;
              draft.set(rest);
            }}
          />
        </div>
      </div>

      <div className="settings-group">
        <h3>Exports</h3>
        <p className="quiet">
          Each export gets your picks with their edits, named by capture time,
          in one folder per library. Press Export in Files to update them. To
          send them elsewhere, choose a folder that Syncthing or rclone syncs.
        </p>
        <div className="export-cards">
          {copies.exports.map((target, index) => (
            <div key={index} className="card export-card">
              <input
                className="export-title"
                aria-label="Export name"
                value={target.name}
                onChange={(event) =>
                  update(index, { name: event.target.value })
                }
              />
              <FolderRow
                folder={target.folder}
                home={home}
                empty="No folder chosen"
                onChoose={() =>
                  void choose(target.folder, (folder) =>
                    update(index, { folder }),
                  )
                }
              />
              <div className="export-settings">
                <label>
                  <span>Size</span>
                  <select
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
                    {exportSizes.map((size) => (
                      <option key={size.label} value={size.value ?? ""}>
                        {size.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>JPEG quality</span>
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
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() =>
                    setExports(
                      copies.exports.filter((_, each) => each !== index),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          <button type="button" className="card add-card" onClick={add}>
            Add an export
          </button>
        </div>
      </div>
      {problem && <p role="alert">{problem}</p>}
    </Section>
  );
}

type ProviderType = Provider["type"] | "none";

const providers: { type: ProviderType; name: string; about: string }[] = [
  {
    type: "none",
    name: "None",
    about: "Automatic picks and edits only.",
  },
  {
    type: "anthropic",
    name: "Anthropic",
    about: "Claude, using your API key.",
  },
  {
    type: "openai-compatible",
    name: "OpenAI-compatible",
    about: "A local model such as Ollama, or a hosted one.",
  },
];

interface ModelForm {
  type: ProviderType;
  model: string;
  baseUrl: string;
  keyCommand: string;
  key: string | null | undefined;
}

function formOf(provider: Provider | null): ModelForm {
  return {
    type: provider?.type ?? "none",
    model: provider?.model ?? "",
    baseUrl: provider?.type === "openai-compatible" ? provider.baseUrl : "",
    keyCommand: provider?.keyCommand?.join(" ") ?? "",
    key: undefined,
  };
}

function words(text: string): [string, ...string[]] | null {
  const [first, ...rest] = text.trim().split(/\s+/).filter(Boolean);
  return first === undefined ? null : [first, ...rest];
}

function providerOf(form: ModelForm): Provider | null {
  const command = words(form.keyCommand);
  const keyCommand = command ? { keyCommand: command } : {};
  if (form.type === "anthropic") {
    return { type: "anthropic", model: form.model.trim(), ...keyCommand };
  }
  if (form.type === "openai-compatible") {
    return {
      type: "openai-compatible",
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
      ...keyCommand,
    };
  }
  return null;
}

function ModelSection({ libraries, onChanged, warning, reload }: SectionProps) {
  const saved = useMemo(() => formOf(libraries.model), [libraries.model]);
  const draft = useDraft(saved);
  useReportChanges(draft.isChanged, onChanged);
  const form = draft.value;
  const set = (changes: Partial<ModelForm>) =>
    draft.set({ ...form, ...changes });
  const forgotten = form.key === null;
  const managed = libraries.managedSettings !== null;

  return (
    <Section
      title="Model"
      managed={libraries.managedSettings}
      lede="A model can choose between near-identical frames and suggest edits in a chat. Every library uses it, and only when you ask."
      changed={draft.isChanged}
      warning={warning}
      onDiscard={draft.discard}
      onSave={async () => {
        const provider = providerOf(form);
        if (managed) {
          if (form.key !== undefined) await saveModelKey(form.key);
        } else if (provider === null) await deleteModel();
        else {
          await saveModel(provider);
          if (form.key !== undefined) await saveModelKey(form.key);
        }
        await reload();
      }}
    >
      <div className="choice-cards" role="radiogroup" aria-label="Provider">
        {providers.map((provider) => (
          <label key={provider.type} className="card choice-card">
            <input
              type="radio"
              name="provider"
              checked={form.type === provider.type}
              disabled={managed}
              onChange={() => set({ type: provider.type })}
            />
            <strong>{provider.name}</strong>
            <small>{provider.about}</small>
          </label>
        ))}
      </div>
      {form.type !== "none" && (
        <div className="card fields">
          {form.type === "openai-compatible" && (
            <label>
              <span>Address</span>
              <input
                value={form.baseUrl}
                disabled={managed}
                onChange={(event) => set({ baseUrl: event.target.value })}
                placeholder="http://localhost:11434/v1"
              />
            </label>
          )}
          <label>
            <span>Model</span>
            <input
              value={form.model}
              disabled={managed}
              onChange={(event) => set({ model: event.target.value })}
              placeholder={
                form.type === "anthropic" ? "claude-haiku-5-5" : "qwen2.5vl:3b"
              }
            />
          </label>
          <label>
            <span>API key, stored in the desktop keyring</span>
            <span className="row">
              <input
                type="password"
                autoComplete="off"
                value={form.key ?? ""}
                disabled={forgotten}
                onChange={(event) =>
                  set({ key: event.target.value || undefined })
                }
                placeholder={
                  forgotten
                    ? "Will be removed on save"
                    : libraries.modelKeyStored
                      ? "Stored"
                      : "Paste the key"
                }
              />
              {libraries.modelKeyStored && (
                <button
                  type="button"
                  aria-pressed={forgotten}
                  onClick={() => set({ key: forgotten ? undefined : null })}
                >
                  Remove
                </button>
              )}
            </span>
          </label>
          <label>
            <span>
              Or a command that prints the key
              {form.type === "openai-compatible" &&
                " (optional for local models)"}
            </span>
            <input
              className="mono"
              value={form.keyCommand}
              disabled={managed}
              onChange={(event) => set({ keyCommand: event.target.value })}
              placeholder="rbw get anthropic"
            />
          </label>
        </div>
      )}
    </Section>
  );
}

interface Listening {
  action: Action;
  index: number;
}

function KeyCell({
  action,
  bindings,
  listening,
  onListen,
  onRemove,
  clashing,
}: {
  action: Action;
  bindings: KeyBindings;
  listening: Listening | null;
  onListen: (listening: Listening) => void;
  onRemove: (index: number) => void;
  clashing: Set<Action>;
}) {
  const keys = keysFor(bindings, action);
  const isListening = (index: number) =>
    listening?.action === action && listening.index === index;
  return (
    <span className="key-cell" data-clash={clashing.has(action) || undefined}>
      {keys.map((key, index) => (
        <span key={`${key}-${index}`} className="key-chip">
          <button
            type="button"
            aria-label={`Change ${keysLabel([key])}`}
            onClick={() => onListen({ action, index })}
          >
            {isListening(index) ? "Press a key" : <kbd>{keysLabel([key])}</kbd>}
          </button>
          {keys.length > 1 && !isListening(index) && (
            <button
              type="button"
              className="key-remove"
              aria-label={`Remove ${keysLabel([key])}`}
              onClick={() => onRemove(index)}
            >
              ×
            </button>
          )}
        </span>
      ))}
      <button
        type="button"
        className="key-add"
        onClick={() => onListen({ action, index: keys.length })}
      >
        {isListening(keys.length) ? "Press a key" : "Add"}
      </button>
    </span>
  );
}

function KeysSection({ libraries, onChanged, warning, reload }: SectionProps) {
  const draft = useDraft<KeyBindings>(libraries.keys);
  const [listening, setListening] = useState<Listening | null>(null);
  useReportChanges(draft.isChanged, onChanged);
  const bindings = draft.value;
  const clashing = new Set(conflicts(bindings, shareAView).flat());
  const notes = sequenceNotes(bindings);

  useEffect(() => {
    if (listening === null) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const chord = chordOf(event);
      if (chord === null) return;
      if (chord !== "Escape") {
        draft.set(rebind(bindings, listening.action, listening.index, chord));
      }
      setListening(null);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKey, { capture: true });
  }, [listening, bindings, draft]);

  const cell = (action: Action) => (
    <KeyCell
      action={action}
      bindings={bindings}
      listening={listening}
      onListen={setListening}
      onRemove={(index) => draft.set(unbind(bindings, action, index))}
      clashing={clashing}
    />
  );

  return (
    <Section
      title="Keys"
      managed={libraries.managedSettings}
      locked={libraries.managedSettings !== null}
      lede="Click a key, then press the new one. Escape keeps the old key. Press ? anywhere to open this page."
      changed={draft.isChanged}
      warning={warning}
      onDiscard={draft.discard}
      onSave={async () => {
        if (clashing.size > 0) {
          throw new Error("Two actions share a key. Change one of them.");
        }
        await saveKeys(bindings);
        await reload();
      }}
    >
      <div className="keys-toolbar">
        {clashing.size > 0 && (
          <p role="alert">Two actions share a key. Change one of them.</p>
        )}
        <button
          type="button"
          className="quiet-button"
          disabled={Object.keys(bindings).length === 0}
          onClick={() => draft.set({})}
        >
          Restore all defaults
        </button>
      </div>
      <div className="key-topics">
        {keyTopics.map((topic) => (
          <section key={topic.title} className="card key-topic">
            <h3>{topic.title}</h3>
            {topic.note && <p className="quiet">{topic.note}</p>}
            <table className="keys-table">
              {topic.andNextLabel && (
                <thead>
                  <tr>
                    <th />
                    <th>This photo</th>
                    <th>{topic.andNextLabel}</th>
                  </tr>
                </thead>
              )}
              <tbody>
                {topic.rows.map((row) => (
                  <tr key={row.action}>
                    <td>
                      <ActionName
                        action={row.action}
                        changed={
                          bindings[row.action] !== undefined ||
                          (row.andNext !== undefined &&
                            bindings[row.andNext] !== undefined)
                        }
                        onRestore={() =>
                          draft.set(
                            row.andNext
                              ? restore(
                                  restore(bindings, row.action),
                                  row.andNext,
                                )
                              : restore(bindings, row.action),
                          )
                        }
                      />
                      {[row.action, row.andNext]
                        .flatMap((action) =>
                          action === undefined ? [] : (notes.get(action) ?? []),
                        )
                        .map((text) => (
                          <p key={text} className="key-note">
                            {text}
                          </p>
                        ))}
                    </td>
                    <td>{cell(row.action)}</td>
                    {row.andNext && <td>{cell(row.andNext)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </Section>
  );
}

function ActionName({
  action,
  changed,
  onRestore,
}: {
  action: Action;
  changed: boolean;
  onRestore: () => void;
}) {
  return (
    <span className="action-name">
      {actions[action].label}
      {changed && (
        <button type="button" className="quiet-button" onClick={onRestore}>
          Restore
        </button>
      )}
    </span>
  );
}

function LogSection() {
  const [log, setLog] = useState<LogView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const end = useRef<HTMLPreElement>(null);

  const load = useCallback(() => {
    fetchLog()
      .then((view) => {
        setLog(view);
        setProblem(null);
      })
      .catch((error: unknown) => setProblem(messageOf(error)));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (log) end.current?.scrollTo({ top: end.current.scrollHeight });
  }, [log]);

  return (
    <section className="settings-section">
      <header>
        <h2>Log</h2>
        <p className="lede">
          What Lightbox did and what went wrong, newest last. Attach it to a bug
          report.
        </p>
      </header>
      {problem && <p role="alert">{problem}</p>}
      {log?.path === null && (
        <p className="quiet">
          Lightbox was started from a terminal, which shows its log.
        </p>
      )}
      {log?.path && (
        <>
          <div className="card folder-row">
            <span className="library-text">
              <small>Kept at</small>
              <span className="mono">{log.path}</span>
            </span>
            <button type="button" onClick={load}>
              Refresh
            </button>
            <button
              type="button"
              onClick={() =>
                void openLog().catch((error: unknown) =>
                  setProblem(messageOf(error)),
                )
              }
            >
              Open
            </button>
          </div>
          <pre ref={end} className="card log-text">
            {log.text || "Nothing yet."}
          </pre>
        </>
      )}
    </section>
  );
}
