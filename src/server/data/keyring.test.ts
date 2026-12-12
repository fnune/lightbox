import { describe, expect, it } from "vitest";
import { modelKeyAttributes, secretValue } from "./keyring.js";

describe("modelKeyAttributes", () => {
  it("finds the one model key, under the attribute keys it was first stored with", () => {
    expect(modelKeyAttributes).toEqual([
      ["application", "lightbox"],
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
