import { describe, expect, it } from "vitest";
import { secretFrom, storedSecret } from "./secret.js";

describe("secretFrom", () => {
  it("runs the command once and keeps what it printed, trimmed", async () => {
    const secret = secretFrom(["sh", "-c", "echo ' key-1 '; date +%N"]);
    const first = await secret();
    expect(first.startsWith("key-1")).toBe(true);
    expect(await secret()).toBe(first);
  });

  it("refuses a command that prints nothing or fails, naming the program", async () => {
    await expect(secretFrom(["true"])()).rejects.toThrow(
      "Could not get a key from true",
    );
    await expect(secretFrom(["false"])()).rejects.toThrow(
      "Could not get a key from false",
    );
  });
});

describe("storedSecret", () => {
  it("says what is missing when nothing is stored", async () => {
    await expect(
      storedSecret(async () => null, "Enter the key in Model settings")(),
    ).rejects.toThrow("Enter the key in Model settings");
    expect(await storedSecret(async () => "key", "missing")()).toBe("key");
  });
});
