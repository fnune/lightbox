import { describe, expect, it } from "vitest";
import { addressIn, isOwnPage } from "./server-address.js";

describe("the server address", () => {
  it("is read from the line the server prints once it listens", () => {
    expect(addressIn("Lightbox is open at http://localhost:41234")).toBe(
      "http://localhost:41234",
    );
    expect(addressIn("Could not reopen the last library")).toBeNull();
  });

  it("keeps the window on its own pages and sends other links out", () => {
    const address = "http://localhost:41234";
    expect(isOwnPage("http://localhost:41234/?view=grid", address)).toBe(true);
    expect(isOwnPage("http://localhost:4747/", address)).toBe(false);
    expect(isOwnPage("https://www.openstreetmap.org/", address)).toBe(false);
    expect(isOwnPage("not a url", address)).toBe(false);
  });
});
