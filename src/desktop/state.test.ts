import { describe, expect, it } from "vitest";
import {
  firstWindow,
  howItStopped,
  nodeOf,
  stateFolder,
  windowStateOf,
} from "./state.js";

describe("the state folder", () => {
  it("follows XDG_STATE_HOME, and falls back to ~/.local/state", () => {
    expect(stateFolder({ XDG_STATE_HOME: "/s" }, "/home/a")).toBe(
      "/s/lightbox",
    );
    expect(stateFolder({ XDG_STATE_HOME: "" }, "/home/a")).toBe(
      "/home/a/.local/state/lightbox",
    );
  });
});

describe("the window's last size", () => {
  it("is restored as it was saved", () => {
    const saved = {
      width: 1200,
      height: 800,
      x: 10,
      y: 20,
      maximized: false,
      showsMenuBar: false,
      port: 38739,
      page: "/?view=grid&filter=all",
    };
    expect(windowStateOf(JSON.stringify(saved))).toEqual(saved);
  });

  it("opens maximised with the menu bar the first time, or when the file is damaged", () => {
    expect(windowStateOf(null)).toEqual(firstWindow);
    expect(windowStateOf("{")).toEqual(firstWindow);
    expect(windowStateOf('{"width":10,"height":10}')).toEqual(firstWindow);
  });
});

describe("the Node the server runs on", () => {
  it("is the one the package names, never one from PATH", () => {
    expect(nodeOf({ LIGHTBOX_NODE: "/nix/store/a-nodejs/bin/node" })).toBe(
      "/nix/store/a-nodejs/bin/node",
    );
    expect(() => nodeOf({ PATH: "/usr/bin" })).toThrow("LIGHTBOX_NODE");
    expect(() => nodeOf({ LIGHTBOX_NODE: "node" })).toThrow("LIGHTBOX_NODE");
  });
});

describe("how the server stopped", () => {
  it("names the signal that killed it, or its exit code", () => {
    expect(howItStopped(null, "SIGSEGV")).toBe("with SIGSEGV");
    expect(howItStopped(1, null)).toBe("with code 1");
  });
});
