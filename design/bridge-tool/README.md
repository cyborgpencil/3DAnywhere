# design/bridge-tool

**Bridge tool v1** (7 desktop frames at `1280 × 720`, 1 inner-screen frame at `752 × 835` @ 3x). Design folder for Erik's Bridge tool change request (straight solid between two picked sketch points, parametric follow, `New body` or `Join both bodies`, `Flush` ends in v1).

Frames live in `design/bridge-tool/mockups/`; source `mockups/bridge_tool_v2.py` (reuses `design/sketch-part-batch2/mockups/spb2_kit.py` and `design/mockup-kit/desktop_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/bridge-tool/mockups/bridge_tool_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/bridge-tool/mockups/bridge-01-*.html design/bridge-tool/mockups/bridge-02-*.html design/bridge-tool/mockups/bridge-03-*.html design/bridge-tool/mockups/bridge-04-*.html design/bridge-tool/mockups/bridge-05-*.html design/bridge-tool/mockups/bridge-06-*.html design/bridge-tool/mockups/bridge-08-*.html
python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/bridge-tool/mockups/bridge-07-inner-touch.html
```

## Frames

| Frame                           | Shows                                                                                                                                                                                                                                              | Status                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `bridge-01-snap-nodes`          | Sketch mode placing two node points across two separate face sketches (`Sketch 2` on Body 1 face, `Sketch 3` on Body 2 face) using `face center`, `midpoint`, and `center` snap targets                                                            | built (frame check pending) |
| `bridge-02-pick-nodes`          | Part mode with `Bridge` active on the left rail (order 65 after `Boolean`), node 1 picked, node 2 hovered/picked, dashed connector + live `100.0 mm` length chip, hint `Bridge: pick node 2 of 2`                                                  | built                       |
| `bridge-03-preview-panel`       | Part mode `Bridge` panel (`Rectangle` / `Round` / `Sketch`, `Width` 10 mm, `Thickness` 6 mm, `Rotate` 0 deg, `Ends: Flush (v1 only)`, `Result: New body / Join both bodies` neither preselected, `OK` disabled until chosen) and dashed 3D preview | built                       |
| `bridge-04-result-new-and-join` | Applied `Bridge 1` solid body (`New body`) in viewport, Outliner, and Features, plus `Join both bodies` outcome inset merged into `Body 1`                                                                                                         | built (frame check pending) |
| `bridge-05-nodes-move-follow`   | `Body 2` moved via `Move` tool; `Sketch 3` moves with its host face and `Bridge 1` parametrically recomputes between node 1 and node 2's new position                                                                                              | built (frame check pending) |
| `bridge-06-profile-variants`    | Cross-section and side-view comparison of `Rectangle` (`10 × 6 mm`), `Round` (`8 mm` dia), and `Custom closed sketch` (centered, unscaled) with flush ends                                                                                         | built (frame check pending) |
| `bridge-07-inner-touch`         | Inner-screen (`752 × 835`) touch flow: compact Part rail with `Bridge`, larger touch snap target ring on node 2, and bottom-sheet `Bridge` panel                                                                                                   | built (frame check pending) |
| `bridge-08-node-lost-warning`   | Deleted/missing node point warning: `Features` row `Bridge 1` shows `!` warning, last good solid stays rendered, and Edit panel prompts to re-pick node                                                                                            | built (frame check pending) |
