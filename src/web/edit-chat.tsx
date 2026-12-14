import { type FormEvent, useState } from "react";
import type { EditChat } from "../shared/api";
import type { Edit } from "../shared/edit";
import { discussEdit } from "./api";
import { modelName } from "./wording";

type Message = EditChat["messages"][number];

export interface ChatModel {
  model: string;
  isLocal: boolean;
}

export function EditChatPanel({
  photoId,
  edit,
  model,
  onEdit,
}: {
  photoId: number;
  edit: Edit;
  model: ChatModel;
  onEdit: (changes: Partial<Edit>) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [isWaiting, setIsWaiting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || isWaiting) return;
    const asked: Message[] = [...messages, { from: "person", text }];
    setMessages(asked);
    setDraft("");
    setProblem(null);
    setIsWaiting(true);
    try {
      const answer = await discussEdit(photoId, { edit, messages: asked });
      setMessages([...asked, { from: "model", text: answer.reply }]);
      onEdit(changedValues(edit, answer.edit));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setIsWaiting(false);
    }
  };

  return (
    <section className="editor-panel edit-chat">
      <h3>Ask {modelName(model.model)}</h3>
      {messages.length > 0 && (
        <ol className="chat" aria-live="polite">
          {messages.map((message, index) => (
            <li key={index} data-from={message.from}>
              {message.text}
            </li>
          ))}
          {isWaiting && <li data-from="model">Thinking…</li>}
        </ol>
      )}
      <form className="row" onSubmit={(event) => void send(event)}>
        <input
          type="text"
          aria-label="What to change"
          placeholder="Brighter, but keep the sunset warm"
          value={draft}
          disabled={isWaiting}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={isWaiting || draft.trim() === ""}>
          Send
        </button>
      </form>
      {problem && <p role="alert">{problem}</p>}
      <small>
        The model moves the sliders but nothing is saved yet. B shows the photo
        before, Enter keeps the edit and Esc drops it.
        {model.isLocal ? "" : " The provider bills each message."}
      </small>
    </section>
  );
}

export function changedValues(current: Edit, next: Edit): Partial<Edit> {
  const changes: Partial<Edit> = {};
  for (const key of Object.keys(next) as (keyof Edit)[]) {
    if (key !== "crop" && next[key] !== current[key]) {
      Object.assign(changes, { [key]: next[key] });
    }
  }
  return changes;
}
