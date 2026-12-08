# Direct sub-element editing (`design/direct-edit/`)

Desktop frames (`1280 × 720`, `mockups/direct_edit_v2.py`) for planned **node, edge, and face direct editing** (`AGENTS.md` §2 step 4): push/pull & move-face on parametric solids (`direct-edit-01-face-push-pull`) and direct editing on imported meshes with broken-reference recovery (`direct-edit-02-imported-mesh-edit`).

## Frames

| Frame | Shows | Status |
| --- | --- | --- |
| `direct-edit-01-face-push-pull` | Part mode `Push / Pull` slide-out card (`Mode: Push / Pull \| Move face`, `Faces: Top face`, `Distance: +8.00 mm`), orange normal arrow, live translucent turquoise preview, and `Push/Pull 1` row in Features. | built (`C32`) |
| `direct-edit-02-imported-mesh-edit` | Direct face editing on an imported STL/3MF body (`Imported bracket.stl`) plus broken-reference warning banner (`Original face missing · Re-pick face`) when an upstream edit invalidates a reference. | built (`C32`) |

## Guesses

- **DE1 (one tool with mode switch):** Push/Pull and Move face share one slide-out card (`Mode: Push / Pull | Move face`) per `AGENTS.md` §2 step 4.
- **DE2 (parametric vs imported mesh):** On parametric solids, `Push / Pull` records a `Push/Pull N` timeline row (storing feature+role references); on imported meshes (no timeline history), it commits one undoable direct mesh edit.
- **DE3 (broken references):** When an upstream feature removes or replaces a referenced face, the timeline row highlights orange and offers **Re-pick face** while keeping the last good solid.
