import type { SecretStore } from "../domain/libraries.js";
import {
  type DbusValue,
  type Message,
  SessionBus,
  signalMember,
  signalPath,
  variant,
} from "./dbus.js";

const secrets = "org.freedesktop.secrets";
const servicePath = "/org/freedesktop/secrets";
const defaultCollection = "/org/freedesktop/secrets/aliases/default";
const noPrompt = "/";

export const modelKeyAttributes: [string, string][] = [
  ["application", "lightbox"],
  ["service", "model"],
];

export function secretValue(body: DbusValue[]): string | null {
  const [found] = body as [[string, [string, Buffer, Buffer, string]][]];
  const value = found[0]?.[1][2];
  return value ? value.toString("utf8") : null;
}

async function withKeyring<T>(
  use: (bus: SessionBus, session: string) => Promise<T>,
): Promise<T> {
  const bus = await SessionBus.connect().catch((error: unknown) => {
    throw new Error("Could not reach the desktop keyring.", { cause: error });
  });
  try {
    const [, session] = await bus.call({
      destination: secrets,
      path: servicePath,
      interface: "org.freedesktop.Secret.Service",
      member: "OpenSession",
      signature: "sv",
      body: ["plain", variant("s", "")],
    });
    return await use(bus, String(session));
  } catch (error) {
    throw new Error(
      "The desktop keyring did not answer. Unlock it and try again.",
      { cause: error },
    );
  } finally {
    bus.close();
  }
}

async function confirmPrompt(bus: SessionBus, prompt: string): Promise<void> {
  if (prompt === noPrompt) return;
  const completed = new Promise<Message>((resolve) => {
    bus.onSignal((message) => {
      if (
        signalMember(message) === "Completed" &&
        signalPath(message) === prompt
      ) {
        resolve(message);
      }
    });
  });
  await bus.call({
    destination: "org.freedesktop.DBus",
    path: "/org/freedesktop/DBus",
    interface: "org.freedesktop.DBus",
    member: "AddMatch",
    signature: "s",
    body: [
      `type='signal',interface='org.freedesktop.Secret.Prompt',member='Completed',path='${prompt}'`,
    ],
  });
  await bus.call({
    destination: secrets,
    path: prompt,
    interface: "org.freedesktop.Secret.Prompt",
    member: "Prompt",
    signature: "s",
    body: [""],
  });
  const [dismissed] = (await completed).body;
  if (dismissed === true)
    throw new Error("The keyring is locked. Unlock it and try again.");
}

async function unlock(bus: SessionBus, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const [, prompt] = await bus.call({
    destination: secrets,
    path: servicePath,
    interface: "org.freedesktop.Secret.Service",
    member: "Unlock",
    signature: "ao",
    body: [paths],
  });
  await confirmPrompt(bus, String(prompt));
}

async function search(
  bus: SessionBus,
  attributes: [string, string][],
): Promise<string[]> {
  const [unlocked, locked] = (await bus.call({
    destination: secrets,
    path: servicePath,
    interface: "org.freedesktop.Secret.Service",
    member: "SearchItems",
    signature: "a{ss}",
    body: [attributes],
  })) as [string[], string[]];
  await unlock(bus, locked);
  return [...unlocked, ...locked];
}

export const desktopKeyring: SecretStore = {
  async read() {
    return withKeyring(async (bus, session) => {
      const [item] = await search(bus, modelKeyAttributes);
      if (item === undefined) return null;
      return secretValue(
        await bus.call({
          destination: secrets,
          path: servicePath,
          interface: "org.freedesktop.Secret.Service",
          member: "GetSecrets",
          signature: "aoo",
          body: [[item], session],
        }),
      );
    });
  },

  async has() {
    return withKeyring(
      async (bus) => (await search(bus, modelKeyAttributes)).length > 0,
    );
  },

  async save(secret) {
    await withKeyring(async (bus, session) => {
      await unlock(bus, [defaultCollection]);
      const [, prompt] = await bus.call({
        destination: secrets,
        path: defaultCollection,
        interface: "org.freedesktop.Secret.Collection",
        member: "CreateItem",
        signature: "a{sv}(oayays)b",
        body: [
          [
            [
              "org.freedesktop.Secret.Item.Label",
              variant("s", "Lightbox model key"),
            ],
            [
              "org.freedesktop.Secret.Item.Attributes",
              variant("a{ss}", modelKeyAttributes),
            ],
          ],
          [session, Buffer.alloc(0), Buffer.from(secret, "utf8"), "text/plain"],
          true,
        ],
      });
      await confirmPrompt(bus, String(prompt));
    });
  },

  async remove() {
    await withKeyring(async (bus) => {
      for (const item of await search(bus, modelKeyAttributes)) {
        const [prompt] = await bus.call({
          destination: secrets,
          path: item,
          interface: "org.freedesktop.Secret.Item",
          member: "Delete",
        });
        await confirmPrompt(bus, String(prompt));
      }
    });
  },
};
