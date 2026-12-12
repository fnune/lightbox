import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createInterface } from "node:readline";
import { test as base, expect } from "@playwright/test";

export interface Lightbox {
  address: string;
  model: string;
  workspace: string;
}

async function launch(server: ChildProcess): Promise<Lightbox> {
  const lines = createInterface({
    input: server.stdout as NodeJS.ReadableStream,
  });
  return new Promise((resolve, reject) => {
    server.once("exit", (code) =>
      reject(new Error(`The test server exited with ${code}`)),
    );
    lines.on("line", (line) => {
      if (line.startsWith("{")) resolve(JSON.parse(line));
    });
  });
}

async function measured(address: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const status = await (await fetch(`${address}/api/status`)).json();
        return status.measuring && !status.measuring.isRunning
          ? status.measuring.done
          : -1;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
}

export const test = base.extend<{ lightbox: Lightbox }>({
  lightbox: [
    async ({ page }, use) => {
      const server = spawn("node_modules/.bin/tsx", ["e2e/server.ts"], {
        stdio: ["ignore", "pipe", "inherit"],
      });
      try {
        const lightbox = await launch(server);
        await measured(lightbox.address);
        await page.goto(lightbox.address);
        await page.locator(".dock .facts").first().waitFor();
        await use(lightbox);
        await page.close();
        const exited = once(server, "exit");
        server.kill();
        await exited;
        await rm(lightbox.workspace, { recursive: true, force: true });
      } finally {
        server.kill();
      }
    },
    { auto: true },
  ],
});

export { expect };

export async function modelRequests(
  lightbox: Lightbox,
): Promise<{ authorization: string | null }[]> {
  return (await fetch(`${lightbox.model}/requests`)).json();
}
