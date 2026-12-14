import { join } from "node:path";
import { z } from "zod";

const smallestWindow = { width: 480, height: 360 };
const mebibyte = 1024 * 1024;

export function stateFolder(
  env: Record<string, string | undefined>,
  home: string,
): string {
  return join(env.XDG_STATE_HOME || join(home, ".local", "state"), "lightbox");
}

const windowStateSchema = z.object({
  width: z.number().int().min(smallestWindow.width),
  height: z.number().int().min(smallestWindow.height),
  x: z.number().int().optional(),
  y: z.number().int().optional(),
  maximized: z.boolean(),
  showsMenuBar: z.boolean(),
  port: z.number().int().positive().optional(),
  page: z.string().startsWith("/").optional(),
});

export type WindowState = z.infer<typeof windowStateSchema>;

export const firstWindow: WindowState = {
  width: 1600,
  height: 1000,
  maximized: true,
  showsMenuBar: true,
};

export function windowStateOf(text: string | null): WindowState {
  if (text === null) return firstWindow;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return firstWindow;
  }
  return windowStateSchema.safeParse(json).data ?? firstWindow;
}

export const logLimit = mebibyte;

export function nodeOf(env: Record<string, string | undefined>): string {
  const node = env.LIGHTBOX_NODE;
  if (!node?.startsWith("/")) {
    throw new Error(
      "LIGHTBOX_NODE does not name the Node to run Lightbox with. Start it from its package, or with just desktop.",
    );
  }
  return node;
}

export function howItStopped(
  code: number | null,
  signal: NodeJS.Signals | null,
): string {
  return signal === null ? `with code ${code}` : `with ${signal}`;
}
