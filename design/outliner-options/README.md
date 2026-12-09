# design/outliner-options

**Outliner options, row menu, filters, collapse carets, reorder drag, and inner-screen touch support** (2 frames: desktop `1280 × 720` and inner screen `752 × 835`, drawn 2026-12-09). Frames live in `design/outliner-options/mockups/`; source `mockups/outliner_options_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `render_v2.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/outliner-options/mockups/outliner_options_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/outliner-options/mockups/outliner-01-desktop-options.html
python design/mockup-kit/render_v2.py --size 752x835 --scale 1 design/outliner-options/mockups/outliner-02-inner-screen-options.html
```

## Frames

| Frame | Shows | Status |
| --- | --- | --- |
| `outliner-01-desktop-options` | Desktop (`1280 × 720`): Outliner panel with search + `×` clear button, filter chips (`All`, `Bodies`, `Sketches`, `Construct`, `Hidden`), collapse carets (`▾` / `▸`) on components and folders, per-row `⋮⋮` handle + eye + lock + name + `...`, intra-parent drop line & folder reparenting, and a viewport-clamped row menu showing `Hide`, `Lock`, `Isolate`, `Show all`, `Move to…`, `Rename`, `Duplicate`, `Move up`, `Move down`, and red `Delete` without bottom clipping. | built (2026-12-09) |
| `outliner-02-inner-screen-options` | Inner screen (`752 × 835`, fold crease `x = 376`): Outliner panel anchored strictly in the right half (`x >= 384`), wrapping filter chips, 44 × 44 touch row buttons with visible `...` menu button (never clipped horizontally), 450 ms long-press ring opening the full row menu above the finger without keyboard shortcut hints. | built (2026-12-09) |

## Resolved behavior choices (2026-12-09)

- **OU1 (Delete syncs feature/solid state):** Deleting a `body` row from the Outliner also removes its generating feature (or updates Split `keep` when deleting one side of a two-body Split) in one undoable batch so the 3D solid does not stay orphaned in the scene.
- **OU2 (Folder reparenting & intra-parent reorder):** Leaves (`body`, `sketch`, `plane`, `axis`, `point`) can move or drag into any plain `folder` (excluding the read-only `Images` asset folder) as well as any `component`. Dragging over the upper/lower edge of a sibling inserts before/after in the same parent; dragging over the center of a container reparents into it.
- **OU3 (Viewport-clamped row menu + Rename Escape):** The row action menu uses fixed viewport coordinates anchored from the active row and flips upward when near the bottom edge so `Rename`, `Duplicate`, and `Delete` are never clipped by `.outliner-list` scroll bounds. Pressing `Escape` while renaming cancels only the inline rename without closing the Outliner panel.
