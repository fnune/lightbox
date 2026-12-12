# Lightbox

Lightbox imports photos from a camera card, groups the bursts, helps you pick the keepers with the keyboard, edits them lightly, copies them to a second disk and exports them to folders, ready for a synced folder, a photo server or the web. It runs on your computer, and everything but a hosted model works offline.

![The grid: bursts sit in one box with the auto-pick first](docs/screenshots/grid.jpg)

## Features

- Imports every file on a card into a folder per day, reads each copy back and compares it by SHA-256. A card can be imported again at any time; files already imported are skipped. Lightbox never writes to or deletes from the card.
- Measures faces, sharpness, shake, noise and clipping on this computer, groups bursts, and suggests the best frame of each group. See [measurements](docs/measurements.md).
- Compares a group side by side, each frame with its largest face enlarged.
- Gives every photo a light automatic edit that you can change, straighten and crop, one photo at a time or a selection at once, with presets. Edits never change the imported files. Videos and photos with only a RAW are shown, rated and copied, but not edited or exported.
- Copies the library to a second disk, and exports the picks with their edits to folders at the sizes you choose.
- Optionally asks a model, on this computer or hosted, to choose between frames that are hard to tell apart, and lets you talk an edit over with it in the editor: it moves the sliders, and nothing is kept until you save.

![Compare: the frames of a group side by side, faces enlarged](docs/screenshots/compare.jpg)

![Editing four selected photos at once, with presets](docs/screenshots/editing.jpg)

![Activity with two exports, Full and Web, and edited photos tagged in the grid](docs/screenshots/exports.jpg)

## Usage

```sh
lightbox --open
```

This serves Lightbox at `http://localhost:4747` and reopens the last library. The first time, choose a folder for a library.

- `--open`: open the browser, also when Lightbox is already running.
- `--port <number>`: the port to listen on. Default: `4747`.

## Keys

The defaults follow Lightroom, and `?` lists them all. Each modifier means one thing:

- A plain key acts on this photo: `P` pick, `5` mark great, `X` reject, `U` clear. Pressed again, it clears that rating.
- `Shift` does the same, then moves to the next photo.
- `Alt` acts on the group, measured against this frame, and only rates frames not yet rated: `Alt+P` picks this frame and rejects the rest.
- `G` grid, `E` single photo, `C` compare. Arrows or `H` `J` `K` `L` move, and `Ctrl+Z` undoes.
- `F` shows filters for the day, camera, lens, focal length, aperture, shutter, ISO, faces, location, edit and type. Values in one column add up, columns narrow each other.
- In the editor, `W` picks a spot that should be grey or white and sets warmth and tint to match. A crop shows a thirds grid and resizes by its edges and corners.
- Spots: `S` turns on one tool, and a switch decides what the next click places. This photo puts a spot in the photo's edit. This camera marks sensor dust, which sits in the same place in every photo from one camera body, told apart by its serial number or else its model, for the photos taken on the same day or the dates you choose. A rough circle a little larger than the dust is enough: Lightbox snaps it to the dust and fits its size. It then measures how much light the dust blocks across all those photos, for sharp and soft dust apart by aperture, and divides it out, so the detail under the dust stays. Until it has measured, the spot is cloned over. Solid circles are photo spots and dashed circles are sensor dust, and a click on either takes it away. Remove sensor dust from this photo turns the dust off for one photo. Previews and exports include it, and an export is written again when the dust changes. Marking dust is not part of Ctrl+Z.
- In the grid, `Ctrl`-click and `Shift`-click select photos and `Ctrl+A` selects all shown. Rating keys then rate the selection, and `D` edits it: the sliders you move change every selected photo, the rest stay each photo's own. `Ctrl+Shift+C` and `Ctrl+Shift+V` copy one photo's tone and paste it onto the selection, and `Ctrl+Shift+E` exports it once to a folder you choose.
- Rotating and flipping: `[` and `]` turn the photo a quarter left or right and `M` flips it, in the editor, the grid and the photo view, on the selection when there is one, each photo from its own turn. The crop turns with the photo, and Ctrl+Z undoes it outside the editor. Copying an edit leaves rotation and flip out.

Change them in Keys, in the library menu.

![A single photo with its histogram, settings and measurements](docs/screenshots/photo.jpg)

## Settings

Copies (a second disk and exports) and the model are set once for every library, and each library has a Make copies switch. The model key goes to the desktop keyring. See [settings](docs/settings.md).

## Development

`nix develop` provides the tools and `pnpm install` the dependencies. Run `pnpm dev:server` and `pnpm dev:web` side by side, and `just check` before committing. `just screenshots` takes the pictures above again.

The photos in the screenshots are CC0, from Wikimedia Commons, by Bonnie Moreland, DimiTalen, Altitonantis, Paul Gilmore, REASONS ART, Wilfredo Rodríguez and Barelyhere.
