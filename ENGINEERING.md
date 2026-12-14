# Engineering principles

## Stack

- TypeScript on Node 26, the current LTS: the server and the browser share types, and `node:sqlite` needs no dependency. The window runs the server on the Node its package names in `LIGHTBOX_NODE`, never one from PATH, and not on the Node inside Electron, where sharp crashes.
- Hono for HTTP, React and Vite for the browser, sharp for images, the `exiftool` binary for metadata.
- pnpm, Biome, Vitest. Biome comes from nixpkgs, since the npm binary does not run on NixOS.
- A Linux desktop app: an Electron window around a server on `127.0.0.1`, shipped as a Nix package and as an AppImage built from it.
- Dependencies are updated by hand with `just update`.

## Photos are irreplaceable

- Nothing writes to or deletes from a camera card.
- A file is never overwritten. A copy is written under a temporary name, compared by SHA-256, then renamed.
- A copy is recorded only after it was verified, and the app calls files safe only from those records.
- Every step can be interrupted and repeated. Pending work is derived from what the database lacks, not kept in a queue.
- Importing, sorting and editing work offline. Nothing needs a network but a hosted model.

## Calm app

- A feature earns its place or it does not ship.
- Plain copy, ordinary words, predictable defaults.
- Failures say what happened and what to do next, and never blame the user.
- A message written as a sentence ends with a period. Labels, buttons, captions and headings do not.
- An icon goes only where it says what words cannot, or is a standard symbol such as a chevron or a check, never on every menu item or button ([Icons in menus everywhere](https://blog.jim-nielsen.com/2025/icons-in-menus/)).
- A rejected photo turns grey only beside others, never when it is shown alone, as Lightroom greys out rejects.
- Sorting moves whole groups and never splits one: a group sorts by the best rating or the first name among its frames, and ties keep the order taken. Each sort names its two directions in its own words, such as Oldest first or A to Z.
- Moving never clears a selection. Ratings, Compare and edits act on the selection only while the current photo is in it, and on the current photo alone otherwise.

## Keys

- Each modifier means one thing. A plain key acts on this photo, Shift then moves to the next photo, and Alt acts on the group and only touches frames not yet rated.
- A second press of a rating key clears that rating, and of a view key returns to the view before.
- The arrow keys and hjkl move as the photos lie on screen, so up and down do nothing in the photo view, which shows one photo and no rows.
- A key sequence such as `g g` works only in views where its first key does nothing alone, so a key never holds back its own action to see whether a second follows. Settings → Keys says where each sequence works.
- A button with a key shows it after its label with `<Shortcut action="…" />`, so a rebound key shows its new letter.
- A new action goes in `src/shared/keys.ts`, in the key bar mode it belongs to in `src/web/keybar.ts`, and in a topic of `src/web/key-topics.ts`, which the Keys settings list.

## Prior art

- Before designing a feature, a screen or a workflow, study how the best software for it does the job, commercial included: Lightroom Classic and Photo Mechanic for importing and culling, Lightroom and darktable for editing, Immich and Apple Photos for browsing.
- Name the one or two apps a design borrows from, and what it leaves out.
- Prefer what photographers already know (keys, terms, layouts, overlays such as red and blue clipping) and depart from it only for a stated reason.
- When memory is unsure or may be outdated, check current docs or screenshots, and say which.
- Borrow ideas and interaction patterns, never names, branding, art or copy.

## Testability through injection

- The file system, metadata, storage and time sit behind interfaces owned by the domain code that uses them.
- Decisions are pure functions of their inputs and are unit-tested.
- `src/server/main.ts` and `src/server/open-library.ts` are the only places that know the concrete implementations. Wire by hand.
- Tests use hand-written fakes, never mocking libraries.
- Unit tests cover the logic in `.ts` files, and `just check` fails when that coverage drops below the thresholds in `vitest.config.ts`. React components and the composition roots are covered by the end-to-end tests instead.

## Strict types and boundaries

- The compiler runs in strict mode with unchecked index access reported. Escape hatches are fixed, not papered over.
- Requests, settings, database rows and exiftool output are parsed with zod where they enter.
- Errors carry context: what was attempted, on what, and what failed. No silent catches.
- The server listens on `127.0.0.1` only, and refuses requests from other websites.

## Code comments

- Code is self-evident through naming and structure. A test named after the reason replaces a comment.
- A number gets a name, such as `const stopWait = 5 * second`, unless it names itself, as 0 and 1 do.

## Dependencies

- The platform and standard library first. Under 50 lines, write it.
- Every new dependency needs a reason in its commit message.

## Commits and writing

- Conventional Commits, imperative mood, subject under 72 characters, a body that explains why.
- No value-judgement words, no AI attribution.
- Sentence-case headings, no em-dashes, one line per paragraph in markdown.
