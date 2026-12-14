# Lightbox

Lightbox is a Linux desktop app that culls camera photos. It imports a card, groups bursts and suggests the best frame of each, lets you rate with the keyboard, edits lightly, keeps a copy on a second disk and exports the picks. Only the optional hosted model needs a network.

![The grid: bursts in one box each, picks marked, rejects in grey](docs/screenshots/grid.jpg)

## Features

- **Import**: copies a card into a folder per day and checks each copy by SHA-256. It skips files already imported and never writes to the card.
- **Groups**: measures faces, sharpness, shake, noise and clipping, groups bursts and suggests a frame for each. See [measurements](docs/measurements.md).
- **Compare**: shows a group side by side, each frame with its largest face enlarged.
- **Edits**: gives every photo an automatic edit you can change, with crop, straightening and presets, on one photo or a selection. The imported files never change. Videos and RAW-only photos are rated and copied, not edited.
- **Copies**: mirrors the library to a second disk and exports the picks with their edits, at the sizes you choose.
- **Model**, optional: a local or hosted model chooses between frames that are hard to tell apart, and adjusts an edit when you ask it to in the editor.

![Compare: a burst side by side, the same detail enlarged in every frame](docs/screenshots/compare.jpg)

## Installation

Lightbox runs on Linux.

- AppImage: download `Lightbox-<version>-x86_64.AppImage` from the [releases](https://github.com/fnune/lightbox/releases), make it executable and run it. It needs FUSE 3 and unprivileged user namespaces, and draws without the GPU.
- Nix: the flake's default package, with `lightbox-desktop` as its entry point.

## Usage

Open Lightbox from the app menu or run `lightbox-desktop`. Its log is in `~/.local/state/lightbox/lightbox.log` and under Settings, Log.

## Keys

The defaults follow Lightroom. `?` lists every key and changes them.

- `P` pick, `5` great, `X` reject, `U` clear. The same key again clears the rating.
- `Shift` rates, then moves to the next photo. `Alt` rates the group's unrated frames against this one: `Alt+P` picks this frame and rejects the rest.
- `G` grid, `C` compare, `E` photo.
- Arrows or `H` `J` `K` `L` move, `0` and `$` go to the ends of the row, `g g` and `Shift+G` to the first and last photo, `Ctrl+D` and `Ctrl+U` a page.
- `F` filters by day, camera, lens, settings, faces, location, edit and type.
- `Space` adds the photo to the selection or takes it out, `Shift` with a move selects the run, and `Ctrl+Shift+D` brings back a cleared selection. `C` compares the selection.
- `D` edits the photo or the selection, and `Ctrl+Z` undoes.

![A photo with its caption, the filmstrip and the info panel](docs/screenshots/photo.jpg)

## Settings

The second disk, the exports and the model apply to every library, and each library has its own Make copies switch. The model's key is kept in the desktop keyring. See [settings](docs/settings.md).

## Development

`nix develop` provides the tools, and `pnpm install` the dependencies. `just desktop` runs the app, `just check` runs the linters and unit tests, `just e2e` the end-to-end tests, and `just screenshots` retakes the pictures above. [ENGINEERING.md](ENGINEERING.md) sets the conventions.

`just release-create <version>` tags a release, and CI on GitHub publishes the AppImage.

The photos in the screenshots, in `docs/screenshots/sources`, are by Fausto Núñez Alberro and CC0. Their bursts, dates, camera settings and some of their locations are made up by `scripts/screenshots.ts`.

## License

MIT or Apache-2.0, at your choice.
