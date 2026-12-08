# design/assembly

**Assembly container & components** (3 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/assembly/mockups/`; source `mockups/assembly_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/assembly/mockups/assembly_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/assembly/mockups/asm-0*.html
```

Assembly is an organizing container only (`Assembly › Component › Body / Sketch / Plane / Folder`), with no joints, mates, or relative component transforms until `design/motion/` is built (`AS1`–`AS4`). Rules and RESOLVED guesses (`AS1` to `AS4`): `design/DESIGN.md` §8 and §15.

## Frames

| Frame                       | Shows                                                                                                                                                                                                                                                                                                 | Status        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `asm-01-outliner-tree`      | Nested components in the Outliner (`Assembly 1 › Component 1 › Mount Plate`), drag-to-reparent handle moving `Sketch 2` across components, and the component row menu (`Activate`, `New component`, `Rename`, `Move to…`, `Duplicate`, `Delete`) with Assembly joints noted as disabled until Motion. | built (`C27`) |
| `asm-02-new-component-card` | `New component` card (`Name`, `Parent` selector, `Activate now: On \| Off`) opened from `Add component` or row menu, plus the disabled `Assembly` / `Joint` tooltip reason (`Assembly joints & mates: coming later with Motion`).                                                                     | built (`C27`) |
| `asm-03-active-component`   | Active component (`Mount Plate`, `activeComponentId`): `Active` badge on the Outliner row, status pill naming `Mount Plate`, and left `Features` panel scoped to `Mount Plate`'s own timeline (`Sketch 3`, `Extrude 2`).                                                                              | built (`C27`) |

## Resolved guesses (AS1 to AS4)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **AS1 (Organizing container & disabled reason):** Assembly is an organizing container only (`Assembly › Component › Body / Sketch / Plane / Folder`). No separate Assembly mode or joint/mate tool exists yet; any Assembly/Joint entry stays disabled with `"Assembly joints & mates: coming later with Motion"`.
- **AS2 (Nested components & reparenting):** Components can nest inside `Assembly 1` or another `Component`; dragging a body, sketch, or plane row by its `⋮⋮` handle (or choosing `Move to…`) reparents it in one undo step.
- **AS3 (`activeComponentId` scoping):** Switching the active component (`Activate` or dot toggle, persisted in `ProjectDocument.activeComponentId`) updates the status pill, shows an `Active` badge on the Outliner row, scopes `Features` to that component's timeline, and routes new sketches, planes, and features there.
- **AS4 (Open for Motion):** No joints, mates, or relative transforms are added here; the hierarchy remains open for `design/motion/`.
