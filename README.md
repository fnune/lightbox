# <img src="src/web/public/lightbox.svg" alt="" width="36" height="36" align="absmiddle"> Lightbox

Lightbox is a Linux desktop app for culling camera photos. It imports a memory card, groups bursts and suggests the best frame of each, and lets you rate photos from the keyboard. It also makes light edits, keeps a copy of the library on a second disk and exports the photos you pick. Your photos stay on your computer: only the map tiles and the optional hosted model use the network.

![The grid: bursts in one box each, picks marked, rejects in grey](docs/screenshots/grid.jpg)

## Features

- **Import**: copies a card into a folder per day and checks each copy by SHA-256. It skips files already imported and never writes to the card.
- **Groups**: measures faces, sharpness, shake, noise and clipping, groups bursts and suggests the best frame of each. See [measurements](docs/measurements.md).
- **Compare**: shows a group side by side, with the same face or detail enlarged in every frame.
- **Edits**: crop, straightening, tone and presets, on one photo or a selection, and an automatic edit when you ask for one. The imported files never change. Videos and RAW-only photos can be rated and copied, but not edited.
- **Copies**: mirrors the library to a second disk, and exports the photos you pick with their edits, at the sizes you choose.
- **Keys**: Lightroom's rating keys and vim motions by default, and any key can be changed. See [keys](#keys).
- **Model**, optional: a local or hosted model chooses between frames that are hard to tell apart, and adjusts an edit when you ask it to.

![Compare: a burst side by side, the same detail enlarged in every frame](docs/screenshots/compare.jpg)

## Installation

- AppImage: download `Lightbox-<version>-x86_64.AppImage` from the [releases](https://github.com/fnune/lightbox/releases), make it executable and run it. It needs FUSE 3, which distributions ship as `fuse3`.
- Nix: `nix run github:fnune/lightbox`, or install the flake's default package.

## Usage

Open Lightbox from the app menu or run `lightbox-desktop`. It writes a log to `~/.local/state/lightbox/lightbox.log`, which Settings also shows under Log.

## Keys

The default keys follow Lightroom. Press `?` to see every key: you can change any of them from that list.

- `P` picks, `5` marks as great, `X` rejects and `U` clears. Pressing the same key again clears the rating.
- With `Shift`, a rating key also moves to the next photo. With `Alt`, it rates the whole group: `Alt+P` picks this frame and rejects the rest.
- `G`, `C` and `E` switch between the grid, Compare and the photo view.
- The arrow keys or `H` `J` `K` `L` move between photos. `0` and `$` go to the start and end of the row, `g g` and `Shift+G` to the first and last photo, and `Ctrl+D` and `Ctrl+U` move a page down or up.
- `F` opens the filters: day, camera, lens, settings, faces, location, edit and file type.
- `Space` adds the photo to the selection or removes it, and `Shift` with a move extends the selection. `Ctrl+Shift+D` brings back a cleared selection, and `C` compares the selected photos.
- `D` opens the editor for the photo or the selection. `Ctrl+Z` undoes ratings and edits.

![A photo with its caption, the filmstrip and the info panel](docs/screenshots/photo.jpg)

## Settings

The second disk, the exports and the model are shared by every library, and each library can turn copies off. API keys are kept in the desktop keyring. See [settings](docs/settings.md).

## Development

`nix develop` provides the tools and `pnpm install` the dependencies. `just desktop` runs the app, `just check` runs the linters and unit tests, `just e2e` runs the end-to-end tests and `just screenshots` retakes the screenshots in this file. [ENGINEERING.md](ENGINEERING.md) sets the conventions.

`just release-create <version>` tags a release, and CI on GitHub then publishes its AppImage.

The photos in the screenshots are by Fausto Núñez Alberro and released under CC0. They are in `docs/screenshots/sources`, and `scripts/screenshots.ts` makes up their bursts and camera data.

## License

MIT or Apache-2.0, at your option.
