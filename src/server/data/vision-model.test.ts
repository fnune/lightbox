import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { isLocalUrl, parseAnswer } from "./vision-model.js";

describe("isLocalUrl", () => {
  it("treats a model on this laptop as free to ask", () => {
    expect(isLocalUrl("http://localhost:11434/v1")).toBe(true);
    expect(isLocalUrl("http://127.0.0.1:8080/v1")).toBe(true);
    expect(isLocalUrl("http://[::1]:8080/v1")).toBe(true);
    expect(isLocalUrl("https://api.example.com/v1")).toBe(false);
  });
});

describe("parseAnswer", () => {
  const answer = z.object({ photo: z.number() });

  it("reads JSON even when a model wraps it in a code fence", () => {
    expect(parseAnswer('```json\n{"photo": 2}\n```', answer)).toEqual({
      photo: 2,
    });
  });

  it("refuses an answer that does not match", () => {
    expect(() => parseAnswer('{"photo": "second"}', answer)).toThrow();
  });
});
