# Working on Lightbox

Lightbox is a Linux desktop app that imports, culls, edits and backs up camera photos: an Electron window around a local server. Read [ENGINEERING.md](ENGINEERING.md) first: it sets the stack, the principles and the conventions this repository follows.

## Map

- `src/shared`: the types of the HTTP API and the maths of an edit, so that the editor shows what the server renders.
- `src/server/domain`: importing, copies, automatic edits, libraries and their settings, and exporting, with the interfaces they need.
- `src/server/data`: the file system, SQLite, exiftool, sharp, LibRaw, Claude, the settings files and the desktop portal over D-Bus.
- `src/server/http`: the routes.
- `src/desktop`: the Electron window, which runs the server as a child process and asks before quitting while a library is busy.
- `src/server/main.ts`: the composition root, where the real implementations are wired. `src/server/open-library.ts` wires one library.
- `src/web`: the React app. `culling.ts`, `exposure.ts` and `progress.ts` hold its decisions as pure functions.
- `src/web/showcase.tsx`: every state of the culling components with made-up photos, at `/?showcase`, for feedback on one piece at a time.
- `src/shared/keys.ts`: the actions, their default keys and how a key press maps to one.
- `nix/package.nix` and `flake.nix`: the Nix package, the AppImage and the development shell.
- `.github/workflows`: CI on the GitHub mirror, and releases from `v*` tags.

## Before calling work done

- `just check`
- `just e2e` when the change touches what the browser shows or how keys act.
- `just run --open` with `XDG_CONFIG_HOME` set to a scratch folder, and a test library opened from it, when the change touches importing or the browser. Never test on real photos.
- `just screenshots` when the change alters what the README screenshots show.
- `scripts/update-nix-hash` after a change to dependencies.
