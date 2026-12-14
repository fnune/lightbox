import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export type Secret = () => Promise<string>;

export function secretFrom([program, ...parameters]: [
  string,
  ...string[],
]): Secret {
  let known: string | null = null;
  return async () => {
    if (known !== null) return known;
    try {
      const { stdout } = await run(program, parameters);
      const value = stdout.trim();
      if (value === "") throw new Error("The command printed nothing.");
      known = value;
      return value;
    } catch (error) {
      throw new Error(
        `Could not get a key from ${program}. Check the command in the Model settings.`,
        { cause: error },
      );
    }
  };
}

export function storedSecret(
  read: () => Promise<string | null>,
  missing: string,
): Secret {
  return async () => {
    const value = await read();
    if (value === null) throw new Error(missing);
    return value;
  };
}
