import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import {
  type DbusValue,
  type Message,
  SessionBus,
  signalMember,
  signalPath,
  type Variant,
  variant,
} from "./dbus.js";

const cancelled = 1;

export async function pickFolder(start: string | null): Promise<string | null> {
  const bus = await SessionBus.connect();
  try {
    const token = `lightbox${randomBytes(6).toString("hex")}`;
    const sender = bus.uniqueName.replace(/^:/, "").replaceAll(".", "_");
    const expected = `/org/freedesktop/portal/desktop/request/${sender}/${token}`;
    const responses: Message[] = [];
    let deliver: ((message: Message) => void) | null = null;
    bus.onSignal((message) => {
      if (signalMember(message) !== "Response") return;
      if (deliver) deliver(message);
      else responses.push(message);
    });
    await bus.call({
      destination: "org.freedesktop.DBus",
      path: "/org/freedesktop/DBus",
      interface: "org.freedesktop.DBus",
      member: "AddMatch",
      signature: "s",
      body: [
        "type='signal',interface='org.freedesktop.portal.Request',member='Response'",
      ],
    });
    const [handle] = await bus.call({
      destination: "org.freedesktop.portal.Desktop",
      path: "/org/freedesktop/portal/desktop",
      interface: "org.freedesktop.portal.FileChooser",
      member: "OpenFile",
      signature: "ssa{sv}",
      body: [
        "",
        "Choose a library folder",
        [
          ["handle_token", variant("s", token)],
          ["directory", variant("b", true)],
          ["modal", variant("b", true)],
          [
            "current_folder",
            variant("ay", Buffer.from(`${start ?? homedir()}\0`)),
          ],
        ],
      ],
    });
    const paths = new Set([expected, String(handle)]);
    const response = await new Promise<Message>((resolve) => {
      const early = responses.find((message) => paths.has(signalPath(message)));
      if (early) return resolve(early);
      deliver = (message) => {
        if (paths.has(signalPath(message))) resolve(message);
      };
    });
    return chosenFolder(response.body);
  } catch (error) {
    throw new Error("The folder dialog of the desktop failed.", {
      cause: error,
    });
  } finally {
    bus.close();
  }
}

export function chosenFolder(body: DbusValue[]): string | null {
  const [code, results] = body as [number, [string, Variant][]];
  if (code === cancelled) return null;
  if (code !== 0) throw new Error(`The desktop answered ${code}`);
  const uris = results.find(([key]) => key === "uris")?.[1].value;
  const first = Array.isArray(uris) ? uris[0] : undefined;
  return typeof first === "string"
    ? decodeURIComponent(new URL(first).pathname)
    : null;
}
