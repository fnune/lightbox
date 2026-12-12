# Settings

Settings are edited in the app and kept in two places:

- `~/.config/lightbox/settings.json`: the profiles, the edit presets, the keys and the libraries Lightbox knows.
- `lightbox.json` in each library folder: its profile and its Immich album, so the folder carries them when it moves.

## Profiles

A profile holds what libraries share:

- Second disk: a folder on another disk. Each library is copied into its own folder inside it.
- Backup: an rclone remote, which also gets a folder per library, and an optional `--bwlimit` such as `1M`.
- Immich: the server and its API key. The key needs the permissions `asset.upload`, `asset.update`, `asset.delete`, `album.read`, `album.create` and `albumAsset.create`.
- Model: the model Lightbox may ask, used only when you start it.
  - Anthropic: a model such as `claude-haiku-5-5` and its API key. The API is billed apart from a Claude subscription.
  - OpenAI-compatible: the address of any server with a `/chat/completions` endpoint, such as `http://localhost:11434/v1` for Ollama, a vision model, and a key if the server needs one.

A key typed into a profile goes to the desktop keyring (KWallet, GNOME Keyring or any other Secret Service), never into Lightbox's files. A profile can name a command that prints the key instead, such as `rbw get anthropic`, and then the command wins.

The Immich album is named after the library unless the library names one.

## Presets

A preset is a named set of tone values: white balance, exposure, contrast, highlights, shadows and saturation. It holds only the values that were set when it was saved, never a crop or straightening. Applying one copies its values onto the photos being edited, so changing or deleting a preset later leaves those photos as they are. Presets are kept in `settings.json` and work in every library.

## Library files

`.lightbox/` inside the library holds `library.sqlite`, with the ratings, edits, undo history and records of copies, and `previews/` and `edited/`, which can be deleted at any time. The database is not part of the mirror or the backup.
