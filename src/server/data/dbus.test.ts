import { describe, expect, it } from "vitest";
import {
  decodeMessage,
  encodeMessage,
  Reader,
  splitSignature,
  variant,
  Writer,
} from "./dbus.js";
import { chosenFolder } from "./folder-picker.js";

describe("the D-Bus codec", () => {
  it("splits a signature into complete types", () => {
    expect(splitSignature("ssa{sv}(ua(yv))")).toEqual([
      "s",
      "s",
      "a{sv}",
      "(ua(yv))",
    ]);
  });

  it("reads back what it writes, with padding between types", () => {
    const writer = new Writer();
    const options = [
      ["handle_token", variant("s", "lightbox1")],
      ["directory", variant("b", true)],
      ["current_folder", variant("ay", Buffer.from("/home\0"))],
    ];
    writer.write("yssa{sv}", [7, "", "Choose", options]);
    const [byte, parent, title, read] = new Reader(writer.toBuffer()).read(
      "yssa{sv}",
    );
    expect([byte, parent, title]).toEqual([7, "", "Choose"]);
    expect(read).toEqual(options);
  });

  it("frames a whole message and finds where it ends", () => {
    const message = encodeMessage(
      4,
      9,
      [[1, variant("o", "/org/freedesktop/portal/desktop/request/1_2/t")]],
      "ua{sv}",
      [0, [["uris", variant("as", ["file:///home/fausto/Pictures"])]]],
    );
    const decoded = decodeMessage(Buffer.concat([message, Buffer.from([1])]));
    expect(decoded?.size).toBe(message.length);
    expect(decoded?.message.serial).toBe(9);
    expect(decoded?.message.body[0]).toBe(0);
    expect(decodeMessage(message.subarray(0, message.length - 1))).toBeNull();
  });
});

describe("chosenFolder", () => {
  it("decodes the folder the person chose", () => {
    const uris = variant("as", ["file:///home/fausto/My%20Pictures"]);
    expect(chosenFolder([0, [["uris", uris]]])).toBe(
      "/home/fausto/My Pictures",
    );
  });

  it("returns nothing when the dialog was cancelled", () => {
    expect(chosenFolder([1, []])).toBeNull();
  });
});
