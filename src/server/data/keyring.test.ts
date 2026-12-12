import { describe, expect, it } from "vitest";
import { attributesFor, secretValue } from "./keyring.js";

describe("attributesFor", () => {
  it("finds a key by profile and service, under the attribute keys were first stored with", () => {
    expect(attributesFor("Travel", "model")).toEqual([
      ["application", "lightbox"],
      ["preset", "Travel"],
      ["service", "model"],
    ]);
  });
});

describe("secretValue", () => {
  it("reads the key out of the keyring's answer", () => {
    const secret = [
      "/session",
      Buffer.alloc(0),
      Buffer.from("sk-test"),
      "text/plain",
    ];
    expect(secretValue([[["/item/1", secret]]])).toBe("sk-test");
    expect(secretValue([[]])).toBeNull();
  });
});
