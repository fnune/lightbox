# Settings

Settings are edited in the app and kept in two places:

- `~/.config/lightbox/settings.json`: the copies, the model, the edit presets and the keys.
- `lightbox.json` in each library folder: whether it makes copies, so the folder carries it when it moves.

The libraries Lightbox knows, and the window's size, are kept in `~/.local/state/lightbox`.

## Nix

The flake's Home Manager module installs Lightbox and can write `settings.json`:

```nix
{
  imports = [ lightbox.homeManagerModules.default ];

  programs.lightbox = {
    enable = true;
    settings = {
      copies = {
        mirror = "/run/media/me/T7/Photos";
        exports = [ { name = "Web"; folder = "/home/me/Sync/Photos"; longestSide = 2048; quality = 90; } ];
      };
      model = {
        type = "anthropic";
        model = "claude-haiku-5-5";
        keyCommand = [ "rbw" "get" "anthropic" ];
      };
    };
  };
}
```

With `settings` set, Copies, Model and Keys are read-only in the app, and presets cannot be saved or deleted. The API key can still go in the desktop keyring.

## Copies

Copies are set once, in Copies in the library menu, and shared by every library that makes copies:

- Second disk: a folder on another disk. Each library is copied into its own folder inside it.
- Exports: folders that get the picked photos with their edits. See [exports](#exports).

Each library has a Make copies switch, on by default, in its settings and when it is opened for the first time. A library with it off is copied and exported nowhere.

## Model

The model is set once, in Model in the library menu, and every library uses it. Lightbox asks it only when you start it.

- Anthropic: a model such as `claude-haiku-5-5` and its API key. The API is billed apart from a Claude subscription.
- OpenAI-compatible: the address of any server with a `/chat/completions` endpoint, such as `http://localhost:11434/v1` for Ollama, a vision model, and a key if the server needs one.

A key typed into Model goes to the desktop keyring (KWallet, GNOME Keyring or any other Secret Service), never into Lightbox's files. Model can name a command that prints the key instead, such as `pass show anthropic`, and then the command wins.

## Locations

When a camera loses its phone link, its photos have no location. In the Info panel of a photo or a selection without one, Lightbox suggests the place of the nearest photo taken within two hours, or reads a place from a pasted Google Maps or OpenStreetMap link or from coordinates such as `40.4168, -3.7038`. Short links such as `maps.app.goo.gl` cannot be read without a network request: open one and copy the address from the browser. A set location lives in the library database, never in the original files, shows everywhere instead of the camera's, can be removed from the Info panel, and can be undone with `Ctrl+Z`. Exports write it into their copies, and changing it makes the next export rewrite those copies. Lightbox never looks up a place name.

## Exports

An export has a name, a folder, a size and a JPEG quality, such as Full at full size and 95, and Web at 2048 px and 85. In `settings.json`, an export without `longestSide` is full size, and one without `quality` gets 95 at full size and 85 otherwise. Export in Activity renders every picked and great photo with its edit into a folder named after the library inside each export's folder:

- Files are named by capture time and the original name, such as `2026-12-12_14-03-22_DSCF0001.jpg`, so they sort by time and two cameras never clash.
- Capture time, camera and location come from the original, unless you set a location in Lightbox: then that one is written into each copy, including a full-size copy without edits. Great photos get a 5-star rating.
- Exporting again writes only photos whose edit, rating or export settings changed, and removes the photos no longer picked. Before removing ten or more it asks.
- Lightbox only overwrites or removes files it wrote and that nobody changed since. Other files in the folder, and files changed outside Lightbox, stay, and Activity says which.
- If an export's folder is missing, for example an unmounted drive, nothing is written to it.
- Copies smaller than the photo are cropped first, then scaled so the longest side is the size asked for, and lightly sharpened for screens. Every rendered copy is sRGB. A full-size photo without edits is copied as it is.

To send a few photos somewhere once, select them in the grid and press `Ctrl+Shift+E`: choose a folder, a size and a quality. Photos are named the same way, files already in the folder are left as they are, and Lightbox keeps no track of the copies, so later edits do not reach them.

An export can sit in a folder that Syncthing or rclone keeps in step. Each file is written into `.lightbox-partial/` next to it and then moved into place, so a half-written photo never syncs. To keep the partial files out of sync too, add `.lightbox-partial` to `.stignore`, or pass `--exclude ".lightbox-partial/**"` to rclone. Exporting to a local folder and letting rclone copy it is sturdier than writing to an `rclone mount`, which needs `--vfs-cache-mode writes`. Removing a photo from an export removes it from every place the folder syncs to.

To get exports into [Immich](https://immich.app), add the export's folder to Immich as an [external library](https://immich.app/docs/features/libraries); it picks up new and changed photos when it scans.

## Presets

A preset is a named set of tone values: white balance, exposure, contrast, highlights, shadows and saturation. It holds only the values that were set when it was saved, never a crop or straightening. Applying one copies its values onto the photos being edited, so changing or deleting a preset later leaves those photos as they are. Presets are kept in `settings.json` and work in every library.

## Library files

`.lightbox/` inside the library holds `library.sqlite`, with the ratings, edits, undo history and records of copies, and `previews/` and `edited/`, which can be deleted at any time. The database is not copied to the second disk.
