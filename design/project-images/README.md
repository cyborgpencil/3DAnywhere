# design/project-images

**Project images** (5 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/project-images/mockups/`; source `mockups/project_images_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/project-images/mockups/project_images_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/project-images/mockups/pi-0*.html
```

Reference images are project-level document nodes (`kind: 'image'`) stored in a built-in **Images** folder in the Outliner, placed on any base plane, offset plane or planar face, scaled by two picked points, and drawn underneath sketch geometry as visual tracing aids without exporting or participating in profiles or snapping. Rules and RESOLVED guesses (`PI1` to `PI8`): `design/DESIGN.md` §10 and §15.

## Frames

| Frame                      | Shows                                                                                                                                                                                                                                              | Status                        |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `pi-01-images-folder`      | Outliner (right slide-out) with the built-in `Images` folder (`+ Add image` on the folder row), two image rows with thumbnail, name, eye, lock and `…` menu (`Rename`, `Place…`, `Opacity`, `Scale…`, `Go to image`, `Remove`).                    | built (D3a + D3b, 2026-12-06) |
| `pi-02-place-image`        | Place card (panel v2 style): Image (file name and pixel size), `Place on` (`XY`, `XZ`, `YZ`, user planes, `Selected face`), `Offset`, `Opacity` slider (default 60%), `Lock after placing`; image drawn under the plane in 3D with a faint border. | built (D3b, 2026-12-06)       |
| `pi-03-scale-two-points`   | Scale by two points: two amber pick nodes on the image, typed distance field (`120.00 mm`), live scale readout (`1 px = 0.31 mm`), `✓ Apply scale` / `✗ Cancel`.                                                                                   | built (D3b, 2026-12-06)       |
| `pi-04-image-under-sketch` | Face-on 2D sketch with the image drawn under sketch lines at 50% opacity; locked image shown in the Outliner with an orange padlock and not pickable.                                                                                              | built (D3a, 2026-12-06)       |
| `pi-05-remove-and-limits`  | Remove confirm ("Removes the image and its placement. Undo brings it back until you close the project") and the import-rejected toast (too large, unsupported type, too many pixels / images).                                                     | built (D3a, 2026-12-06)       |
| `pi-06-inner-screen`       | Inner-screen (`752 × 835` at `3x`) crease-safe Place & Scale image card docked right of `x = 376` (`>= 44 px` touch targets; `missed_inner_v2.py`) with reference image and amber 2-pt span left of fold.                                          | approved, frame check pending |

## Planned build order

1. **D3a (model, storage, Outliner, remove) — built 2026-12-06:** `ImageNode` (`schemaVersion: 3` with 2-to-3 migration and golden), `images/<id>.<ext>` archive & OPFS attachments, `imageSafety` checks (magic-byte sniff, caps, EXIF/metadata strip), `imageDecode.worker.ts` (texture clamp 4,096 px), Outliner `Images` folder (`+ Add image`, thumbnail, eye, lock, `Rename`, `Remove` confirm + single-step Undo), missing-bytes `Image missing` handling, retained 3D / 2D image layers.
2. **D3b (place and scale) — built 2026-12-06:** Place card (live preview, Enter/OK applies in one undo step, Esc cancels), plane / planar face source (`Fixed placement` fallback when face is gone or non-planar), Opacity slider, two-point Scale tool, `Go to image` camera framing, and `image-place` / `image-scale` workspace persistence adapters.

## Resolved guesses (PI1 to PI8)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **PI1:** Images are document nodes (`kind: 'image'`) under a built-in `Images` folder in the Outliner, reusing eye, lock, rename, undo and selection machinery. Not tied to SVG tools, Trace or a single sketch.
- **PI2:** Bytes are stored unchanged in the `.3da` zip as `images/<id>.<ext>` (and OPFS attachments), PNG / JPEG / WebP only. SVG is rejected as an image (scripts; use `Import SVG…`). EXIF and other metadata blocks are stripped on import.
- **PI3:** Caps: 25 MiB per image, 50 megapixels decoded, 24 images per project; the `.3da` archive cap rises from 50 MiB to 150 MiB when it carries images.
- **PI4:** Place on any base plane, offset plane or planar face (a face source follows rebuilds; a vanished or non-planar face turns the chip amber `Fixed placement`). Default size = pixel size at 96 dpi until scaled; default opacity 60%.
- **PI5:** Entry points: drag and drop an image file onto the canvas, `Files › Open / Import…` (or `Import image…`), `+ Add image` on the `Images` folder row, and Command search (`Place image`). No rail button.
- **PI6:** Scale by two points: click two points on the image, type the real distance; one undo step; sets `mmPerPixel` for that image only.
- **PI7:** Images never export (SVG, STL, 3MF, STEP, G-code) and never take part in profiles or snapping; they can be picked for Scale / Remove only when unlocked.
- **PI8:** Opening a project whose image bytes are missing or undecodable keeps the node with an amber `Image missing` row; the model still opens.
