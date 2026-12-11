import { spawn } from "node:child_process";
import type { Backup } from "../domain/mirror.js";

export function rcloneBackup(
  libraryRoot: string,
  remote: string,
  bandwidth: string | undefined,
): Backup {
  return {
    copy: (relativePaths) =>
      new Promise((resolve, reject) => {
        const child = spawn(
          "rclone",
          [
            "copy",
            libraryRoot,
            remote,
            "--files-from-raw=-",
            "--immutable",
            "--transfers=2",
            "--retries=1",
            "--contimeout=20s",
            "--stats=0",
            ...(bandwidth === undefined ? [] : [`--bwlimit=${bandwidth}`]),
          ],
          { stdio: ["pipe", "ignore", "pipe"] },
        );
        let output = "";
        child.stderr.on("data", (chunk) => {
          output = `${output}${chunk}`.slice(-2000);
        });
        child.stdin.on("error", () => {});
        child.on("error", (error) =>
          reject(new Error(`Could not run rclone: ${error.message}`)),
        );
        child.on("close", (code) => {
          if (code === 0) resolve();
          else
            reject(
              new Error(
                `The backup to ${remote} stopped: ${output.trim().split("\n").at(-1) ?? ""}`,
              ),
            );
        });
        child.stdin.end(`${relativePaths.join("\n")}\n`);
      }),
  };
}
