import { createContext, useContext } from "react";
import {
  type Action,
  type KeyBindings,
  keyLabel,
  keysFor,
} from "../shared/keys";

export const KeysContext = createContext<KeyBindings>({});

export function Shortcut({ action }: { action: Action }) {
  const [key] = keysFor(useContext(KeysContext), action);
  return key ? <kbd className="shortcut">{keyLabel(key)}</kbd> : null;
}
