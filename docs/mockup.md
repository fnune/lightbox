# Lightbox mockup

## Workflow

1. Run `lightbox` with no arguments. It opens the last library, or the library list when there is none.
2. Insert a card. Activity opens with the card's size, Open and Import.
3. Import copies into the current library's folder on the laptop. The card is only read.
4. Sort with y, n, g; check exposure and camera data in the dock; edit; publish. The mirror and the backup run on their own.
5. Switch or create libraries from the library menu in the header.

## Concepts

- Library: a name, a folder and a preset. The list lives in `~/.local/share/lightbox/`, not on the command line.
- Preset: reusable settings shared by libraries: the mirror disk, the backup remote, the Immich server and Claude. Paths are roots: the library's name is appended, so the Travel preset with library Japan mirrors to `T7/Photos/Japan`.

## Layout

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Japan ▾   unrated 12  all 40  yes 20  great 3  no 5             Activity ●   │
├─────────────────────────────────────────────────────────┬────────────────────┤
│                                                         │ DSCF8148           │
│                                                         │ 12 Dec, 14:02      │
│                                                         │                    │
│                     current photo                       │ X-T5 · XF 23mm     │
│                                                         │ f/2.8 · 1/250 s    │
│                                                         │ ISO 400 · 23 mm    │
│                                                         │                    │
│                                                         │ ┌────────────────┐ │
│                                                         │ │      map       │ │
│                                                         │ └────────────────┘ │
│                                                         │ Kochi              │
│                                                         │                    │
│                                                         │ ▁▂▄▆█▆▄▂▁▁▂▅█     │
│                                                         │ [JPEG] [RAF]       │
│                                                         │ [Clipping]         │
├─────────────────────────────────────────────────────────┴────────────────────┤
│ y yes · n no · g great · e edit · r raw · c clipping                          │
└──────────────────────────────────────────────────────────────────────────────┘
```

- The `·` separators are mockup shorthand. The real UI separates with layout instead: label and value pairs in a grid in the dock, spacing and groups in the header and footer, and keys drawn as key caps.
- Header: where you are and what you are looking at. The dot on Activity means something is running or needs you.
- Dock: about the current photo only. Hidden with `i`.
- Footer: keys.

## Photo dock

- Camera data: body, lens, aperture, shutter, ISO, focal length, time.
- Place: a map with the photo's pin, from its GPS. Without a network, only the coordinates.
- Histogram of the shown version.
- `[JPEG] [RAF]`: which file of the shot is shown. RAF is greyed out when the shot has none. `r` swaps.
- `[Clipping]`: paints blown highlights red and crushed shadows blue, on the RAF when shown, since the RAF keeps more. `c` toggles.

## Library menu

```
┌ Libraries ─────────────────────────────────────────┐
│ ● Japan      ~/Pictures/Japan       Travel          │
│   India      ~/Pictures/India       Travel          │
│   Test       /tmp/lightbox-test     No preset       │
│ ───────────────────────────────────────────────────│
│ + New library                                       │
└────────────────────────────────────────────────────┘
```

## New library

```
┌ New library ───────────────────────────────────────┐
│ Name     [Japan                    ]                │
│ Folder   [~/Pictures/Japan         ]                │
│ Preset   [Travel                 ▾]  Edit           │
│ Album    [Japan                    ]                │
│                                [Cancel]  [Create]   │
└────────────────────────────────────────────────────┘
```

Edit opens the preset beside the form. The preset menu ends with "New preset".

## Preset

```
┌ Preset: Travel ────────────────────────────────────┐
│ Mirror   [/run/media/fausto/T7/Photos ]  connected  │
│ Backup   [pcloud:Pictures             ]  1 MB/s     │
│ Immich   [https://photos.example.com  ]  key: rbw   │
│ Claude   [on]                            key: rbw   │
│                                [Delete]   [Save]    │
└────────────────────────────────────────────────────┘
```

## Activity

```
Card inserted:
┌ Activity ─────────────────────────────────┐
│ Card X-T5 · 11 GB        [Open] [Import]  │
│ Mirror T7                 ✓               │
│ Backup pCloud             ✓               │
│ Immich                    12  [Publish]   │
└───────────────────────────────────────────┘

Importing:
┌ Activity ─────────────────────────────────┐
│ Importing into Japan                       │
│ ████████████░░░░░░░░░░  4.2 / 11 GB        │
│ 85 MB/s · 1 min 20 s                       │
│ Mirror T7                 waiting          │
│ Backup pCloud             waiting          │
│ Immich                    12  [Publish]   │
└───────────────────────────────────────────┘

Done:
┌ Activity ─────────────────────────────────┐
│ Card X-T5 · 340 new       [Open] [Eject]  │
│ Mirror T7                 ██████░░  60%    │
│ Backup pCloud             ██░░░░░░  20%    │
│ Immich                    12  [Publish]   │
└───────────────────────────────────────────┘
```

- Progress counts bytes, not files: a RAW and a video differ by a factor of 100.
- The unrated count in the header grows while the import runs.
- Eject appears once every file of the card is in two places.

## Prior art

Borrowed from Lightroom Classic (culling, info panel) and Photo Mechanic (copy first, then cull; auto-advance). Checked against Adobe's and Camera Bits' current shortcut pages and darktable's 5.8 manual.

| Today                | Proposed                    | Borrowed from                                   |
| -------------------- | --------------------------- | ----------------------------------------------- |
| `y` yes              | `P` pick                    | Lightroom pick flag                             |
| `n` no               | `X` reject                  | Lightroom reject flag                           |
| `g` great            | `5` great: a five-star pick | Lightroom stars, 1 to 5                         |
| `u` clear            | `U` clear                   | Lightroom unflag                                |
| `o` original         | `\` before and after        | Lightroom                                       |
| `c` clipping         | `J` clipping, red and blue  | Lightroom, darktable colours                    |
| `i` dock             | `I` info                    | Lightroom info overlay, Photo Mechanic metadata |
| none                 | `G` grid, `E` single photo  | Lightroom Library views                         |
| advance after rating | unchanged                   | Photo Mechanic auto-advance                     |

- Words: pick and reject instead of yes and no, in filters too.
- Dock order as in Lightroom's right panel: histogram on top, camera data under it.
- Clipping on a RAF should come from raw values, as darktable's raw overexposed warning does, since the developed image clips sooner than the sensor. Later.
- Left out: Lightroom's colour labels and Photo Mechanic's eight colour classes: three states cover a trip.

## Open questions

- Folder field: free text, or a folder browser served by Lightbox?
- Keep `lightbox.json` inside the library folder too, so a library moved to another laptop keeps its settings?
- RAF view: the JPEG preview embedded in the RAF needs nothing new; real RAW rendering needs LibRaw. Is the embedded preview enough to judge?
