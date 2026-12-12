# Prior art

How Lightbox compares with the software a photographer could combine on Linux instead. Researched on 2026-12-12 from project pages and release notes; "unverified" marks what those pages did not confirm. Update this file when Lightbox gains a feature or a project here changes.

## Criteria

- Runs on Linux. Proprietary is acceptable.
- AI is bring-your-own: my own API key, my own local model or my own endpoint. A vendor's cloud is out. Bundled local models are listed separately, since nothing leaves the laptop but the model is not mine to choose.
- Photos are irreplaceable: nothing writes to the card, copies are verified.

## Lightbox

| Stage      | Now                                                                                                                                                                                                                                                                      | Planned (`docs/mockup.md`)                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Import     | Every file on a mounted card, into day folders, each copy verified by SHA-256, safe to repeat                                                                                                                                                                            | Several libraries with presets                  |
| Copies     | Mirror to a second disk, rclone backup while running                                                                                                                                                                                                                     |                                                 |
| Sorting    | Pick, great, reject with Lightroom keys, JPEG and RAW of a shot rated together. Local measurements of sharpness (faces, focus point or frame), shake, noise and clipping. Bursts grouped, one photo suggested per group with its reason, compare view, accept with a key | Ask a model of my choice about close calls only |
| Editing    | Local automatic edit of the JPEG (exposure, highlights, shadows, warmth, tint), straighten, crop, compare with original                                                                                                                                                  |                                                 |
| AI         | Optional refinement of automatic edits by Claude, with my own key                                                                                                                                                                                                        |                                                 |
| Places     | From the photo's GPS                                                                                                                                                                                                                                                     |                                                 |
| Publishing | Renders kept photos to an Immich album, great ones as favourites, replaces on re-edit                                                                                                                                                                                    |                                                 |

Gaps against the criteria: the AI is bring-your-own-key but not bring-your-own-model, since provider, model and instructions are fixed in `src/server/data/claude.ts`. Closed eyes are not detected: YuNet's five landmarks cannot tell them. RAW files are developed with LibRaw on demand and never measured.

## Linux software by stage

### Import and copies

| App                                                         | Verified copy | Second destination          | Notes                                                                   |
| ----------------------------------------------------------- | ------------- | --------------------------- | ----------------------------------------------------------------------- |
| [Cullimingo](https://github.com/nielsfranke/Cullimingo)     | SHA-256       | Yes, read back and verified | Card auto-detect, rename templates. AGPL, v1.16 (Dec 2026), fast-moving |
| [Picturesque](https://denyszorinets.github.io/picturesque/) | Yes           | Unverified                  | Continuous import, safe delete only after a verified copy. GPL, v0.2    |
| [Rapid Photo Downloader](https://damonlynch.net/rapid/)     | Unverified    | Yes, several devices        | Rename templates. GPL, v0.9.37 (Feb 2026)                               |
| [RAWmakase](https://github.com/pch/rawmakase)               | Unverified    | Unverified                  | Date folders, duplicate skip. MIT, v0.12                                |
| [digiKam](https://www.digikam.org/about/features/)          | Unverified    | Unverified                  | Auto-rename, skips already downloaded                                   |

### Culling

| App                                                         | Similar frames                                   | Focus and exposure                                                | AI                                                                            | Bring your own AI                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [Selecta](https://github.com/LeoFrizzy28/selecta-photo)     | Near-duplicates, scenes with a recommended frame | Sharpness, motion blur, clipped highlights and shadows, all local | Ranks within a scene                                                          | Yes: Anthropic, OpenAI or Gemini key, or Ollama. Localhost web UI, MIT, v1.0 (Dec 2026), no card import |
| [Picturesque](https://denyszorinets.github.io/picturesque/) | Bursts as series, best frame picked              | Sharpness, exposure, noise, closed eyes                           | Local scoring, aesthetic score, optional critic                               | Partly: critic can use "an OpenAI-compatible server you host yourself"                                  |
| [OpenCull](https://github.com/NatePhotos/OpenCull)          | Burst ranking, MobileCLIP grouping               | Face sharpness, eyes shut, looking away                           | Bundled local models                                                          | No. GPL, v0.7                                                                                           |
| [LightPhotos](https://github.com/andrewyao/lightphotos)     | Unverified                                       | Quality scores, faces on macOS only                               | Headless cull                                                                 | Yes: local Ollama vision model, MCP server, own ComfyUI                                                 |
| [Cullimingo](https://github.com/nielsfranke/Cullimingo)     | Bursts, brackets, perceptual hash                | No                                                                | None by design                                                                | n/a                                                                                                     |
| [digiKam 9.2](https://www.digikam.org/news/)                | Unverified                                       | Aesthetic score sets a pick label                                 | Bundled local: aesthetics, tags, faces, natural-language search via llama.cpp | No                                                                                                      |

Selecta and Picturesque write XMP sidecars that darktable and digiKam read.

### Editing

| App                                                                                            | Automatic edit                                 | Fujifilm X-Trans | AI                                                                | Bring your own AI                                                                           |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [darktable 5.6](https://www.darktable.org/2026/06/darktable-5.6.0-released/)                   | Presets applied on import                      | Yes              | Local object masks (SAM2.1), raw denoise, upscale; optional build | Partly: extra ONNX models and a Lua `darktable.ai` API                                      |
| [RapidRAW](https://github.com/CyberTimon/RapidRAW)                                             | Auto adjust with strengths, per-camera presets | Yes              | Local masks, denoise, relight, inpainting; AI-free mode           | Yes: own ComfyUI server and workflows. Optional paid cloud. AGPL, v1.7                      |
| [RAWmakase](https://github.com/pch/rawmakase)                                                  | Auto tone, auto white balance, CLI `--auto`    | Unverified       | Local denoise and masks                                           | Partly: experimental AI retouch with own key, provider unverified. Reads Lightroom catalogs |
| [ART](https://artraweditor.github.io/AItools) with SMART                                       | Unverified                                     | Yes, denoise     | Local masks, healing, denoise via onnxruntime                     | Partly: any tool through user commands                                                      |
| [CalibRaw](https://github.com/Duecki1/CalibRaw)                                                | Unverified                                     | Yes              | Bundled local masks, removal, denoise                             | No                                                                                          |
| [DaVinci Resolve 21](https://www.provideocoalition.com/the-new-davinci-resolve-21-photo-page/) | Auto, unverified on the Photo page             | Unverified       | Magic Mask, Relight, Denoise                                      | No; OpenFX plugins only. Proprietary, discrete GPU and 32 GB RAM, NVIDIA or AMD drivers     |

### Publishing to Immich

- [digiKam 9.2](https://alternativeto.net/news/2026/11/digikam-9-2-brings-natural-language-search-immich-plugin-and-a-switch-from-mysql-to-mariadb/) has an Immich export plugin, reported as two-way.
- darktable has only unmerged Lua scripts around `immich-cli`; re-exporting duplicates the photo.
- Otherwise `immich-cli` by hand. Immich's own machine learning is local, with a choice of CLIP and face models and an optional remote host, but no culling or editing.

## Combinations that meet the criteria

| Combination                                                | Covers                                                                         | Misses against Lightbox                                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Cullimingo → Selecta → darktable → digiKam or `immich-cli` | Verified two-destination import, BYO-AI culling, full RAW editing              | Four apps, no automatic consistent edit across an album, no great-to-favourite, no re-publish on re-edit, no cloud backup |
| digiKam 9.2 (+ darktable for RAW)                          | Import, labels, aesthetic picks, GPX geotagging, Immich export, in one library | AI is bundled not BYO, import verification unverified, heavy                                                              |
| Picturesque → RapidRAW → `immich-cli`                      | Culling with sharpness and closed eyes, modern editor, own ComfyUI             | Second destination and backup, places, publishing                                                                         |
| Rapid Photo Downloader → RAWmakase → `immich-cli`          | Mature import with backups, auto tone, Lightroom-style library                 | AI is barely BYO, no AI culling                                                                                           |

Excluded for lacking Linux: Lightroom, Photo Mechanic, Aftershoot, Narrative Select, Excire Foto, FrameCull, and FilterPixel (also vendor-hosted AI). DaVinci Resolve runs on Linux but has no BYO AI.

## Where Lightbox stands alone

- One step from card to Immich, with verified copies, mirror and cloud backup running on their own.
- Three ratings that map onto Immich, and re-publishing that replaces the old version.
- An album-wide consistent edit, refined by a model I choose.

## Borrowed for culling

- Selecta: measure locally first (sharpness, motion blur, clipping, near-duplicates) and suggest a frame per group, so culling works offline. Left out: a model ranking every group; Lightbox asks a model only about close calls.
- Picturesque and OpenCull: sharpness on faces and a one-line reason for each suggestion. Left out: closed eyes, looking away and aesthetic scores, which need models larger than a 230 KB face detector.
- Cullimingo: grouping bursts by capture time and perceptual hash, and a compare view of the group. Left out: exposure brackets.
- Lightroom and Photo Mechanic: `C` for compare, `P` `X` `U` for ratings, the same keys working in compare. Left out: Lightroom's survey view and Photo Mechanic's colour classes.

## Ideas to borrow

- Selecta, LightPhotos, Picturesque: provider, model and endpoint as settings, with an OpenAI-compatible endpoint covering Ollama. Lightbox's `Retoucher` interface is the place for it.
- Immich: CLIP image embeddings for grouping, if bursts are missed by difference hashes.
- RapidRAW: an explicit AI-free mode, and automatic-edit strength levels.
- darktable and RapidRAW: Fujifilm RAF development beyond LibRaw's defaults.
