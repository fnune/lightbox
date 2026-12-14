## [0.1.0] - 2026-12-14

The first release of Lightbox, a Linux desktop app for culling camera photos.

- Imports a memory card into a folder per day, checks each copy by SHA-256 and never writes to the card.
- Groups bursts and suggests the best frame of each, from faces, sharpness, shake, noise and clipping.
- Compare shows a group side by side, with the same face or detail enlarged in every frame.
- Rates from the keyboard, with Lightroom's keys and vim motions by default, and any key can be changed.
- Edits with crop, straightening, tone and presets, on one photo or a selection, without changing the imported files.
- Mirrors the library to a second disk, and exports the picks with their edits at the sizes you choose.
- Sets a location on photos that have none.
- Can ask a local or hosted model to choose between near-identical frames or to adjust an edit.
- Installs as an AppImage, or through Nix with a Home Manager module for the settings.
