# Lightbox

Lightbox imports photos from a camera card, sorts them into picks, rejects and great ones, edits them lightly, backs them up and publishes the kept ones to Immich. It runs on your computer. Importing, sorting and editing work without a network connection.

## Usage

```sh
lightbox --open
```

This serves Lightbox at `http://localhost:4747` and reopens the last library. The first time, choose a folder for a library in the desktop's own folder dialog.

- `--open`: open the browser, also when Lightbox is already running.
- `--port <number>`: the port to listen on. Default: `4747`.

## Importing

A mounted card with a `DCIM` folder shows in Activity with its size, Open and Import, wherever it is mounted. Progress is counted in bytes, with the speed and the time left. Every file on the card is copied, videos included, into a folder named after the day of the import, such as `2027-01-03/DSCF0001.jpg`. Each copy is read back and compared with the card by SHA-256.

Files imported before are skipped, so a card can be imported again at any time, also after an interrupted import. Lightbox never changes or deletes anything on the card.

Only photos with a JPEG are shown. Videos and photos with only a RAW are copied and backed up, but not shown or published.

## Measurements

After an import, Lightbox measures every photo on this computer, one at a time, while nothing is being imported. It reads the JPEG at 1024 pixels on the long side and never the RAW. Libraries measured by an older version are measured again.

- Faces: found with [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet), a 230 KB model that ships with Lightbox and runs on this computer. Each face keeps its box, its five landmarks and its own sharpness. Lightbox does not say whether eyes are closed: five landmarks place the eyes but cannot tell open from closed.
- Sharpness: the variance of the Laplacian of the luminance on the largest face, else around the focus point when the camera records one (Fujifilm `FocusPixel`), else over the whole frame.
- Shake: how much stronger edges are across one direction than along it. Shake smears edges in one direction; missed focus softens them in all.
- Noise: estimated in the flattest half of the frame, so that a noisy frame does not pass for a sharp one.
- Clipping: the share of pixels with a channel at 250 or above, and of pixels with all channels at 5 or below.

Consecutive photos taken at most 3 seconds apart whose [difference hashes](https://www.hackerfactor.com/blog/index.php?/archives/529-Kind-of-Like-That.html) differ in at most 12 of 64 bits form a group: a burst, or a few tries at the same picture.

In each group Lightbox suggests one photo, scored against the others: detail beyond what noise explains, a penalty for shake, for clipping above 2% and for more noise than is usual in the group. The reason names what decided it, such as "Sharpest face of 4". This suggestion is the auto-pick. When the best two score within 0.1 of each other, the frames are hard to tell apart. A pick never rates a photo.

In the grid, a group sits in one box, inline with the photos taken on their own. Its pick comes first and the rest follow by score, and one line says why, such as "Auto-pick: sharpest face", "Hard to tell apart, auto-pick: sharpest" or "AI pick: eyes open". An icon before the name shows the rating: a green check for picked, a yellow star for great, and a grey cross with a dimmed photo for rejected. `/?showcase` shows every state with made-up photos.

With a model in the preset, Activity offers AI picks for the groups hard to tell apart, and only those. Each group sends one picture of its best four frames side by side and their measurements, and the model answers with a frame and a reason: the AI pick, which replaces the auto-pick. `S` then picks that frame. A hosted model asks first how many groups to send; a model on this computer does not. Everything else works without a model and offline.

## Keys

The defaults follow Lightroom. Change them in Keys, in the library menu.

| Key     | Action                            |
| ------- | --------------------------------- |
| `P`     | Pick                              |
| `5`     | Great                             |
| `X`     | Reject                            |
| `U`     | Clear the rating                  |
| `←` `→` | Previous and next photo           |
| `G`     | Grid                              |
| `E`     | Single photo                      |
| `C`     | Compare the group                 |
| `S`     | Pick the first frame of the group |
| `D`     | Edit                              |
| `\`     | Before and after                  |
| `O`     | Turn the edit off or on           |
| `R`     | JPEG or RAW                       |
| `J`     | Clipping, red and blue            |
| `I`     | Info                              |

Compare shows the current photo's group side by side, each frame with its largest face enlarged. There `←` `→` move within the group and the rating keys rate the selected frame.

A rating applies to the JPEG and RAW of a shot together, and no file is deleted because of it. The RAW is developed with LibRaw.

## Editing

Every photo gets an automatic edit of its JPEG: slight changes to exposure, highlights, shadows, warmth and tint. The editor changes those, straightens and crops. Edits are numbers in the library and never change the imported files.

With a model in the preset, a button sends a small version of each kept photo that still has its automatic edit to that model, which returns new numbers. A hosted model costs money per photo.

## Publishing

The publish button renders the photos rated yes or great at full size with their camera data and GPS, uploads them to the Immich album and marks the great ones as favorites. When Immich is out of reach, publishing continues once it is back, as long as Lightbox runs.

Changing the edit of a published photo makes it wait for publishing again. The new version replaces the old one, which goes to the Immich trash. A published photo that is later rated no stays in Immich.

## Settings

Settings are edited in the app and kept in two places:

- `~/.config/lightbox/settings.json`: the presets, the keys and the libraries Lightbox knows.
- `lightbox.json` in each library folder: its preset and its Immich album, so the folder carries them when it moves.

A preset holds what libraries share:

- Second disk: a folder on another disk. Each library is copied into its own folder inside it.
- Backup: an rclone remote, which also gets a folder per library, and an optional `--bwlimit` such as `1M`.
- Immich: the server and its API key. The key needs the permissions `asset.upload`, `asset.update`, `asset.delete`, `album.read`, `album.create` and `albumAsset.create`.
- Model: the model Lightbox may ask, used only when you start it.
  - Anthropic: a model such as `claude-haiku-5-5` and its API key. The API is billed apart from a Claude subscription.
  - OpenAI-compatible: the address of any server with a `/chat/completions` endpoint, such as `http://localhost:11434/v1` for Ollama, a vision model, and a key if the server needs one.

  A preset written with `"claude": { "keyCommand": [...] }` still works, as Anthropic with `claude-opus-5-5`.

A key typed into a preset goes to the desktop keyring (KWallet, GNOME Keyring or any other Secret Service), never into Lightbox's files. A preset can name a command that prints the key instead, such as `rbw get anthropic`, and then the command wins.

The album is named after the library unless the library names one.

## Library files

`.lightbox/` inside the library holds `library.sqlite`, with the ratings, edits and records of copies, and `previews/`, which can be deleted at any time. The database is not part of the mirror or the backup.

## Development

`nix develop` provides the tools, and `pnpm install` the dependencies. Run `pnpm dev:server` and `pnpm dev:web` side by side, and `just check` before committing.
