# `sketch.ellipse`

Ellipse sketch tool supporting two placement workflows (`Center + axes` and `Corner box`), Construction toggle, typed Major/Minor full-diameter, Angle, and Center X/Y overrides, and session-level undo/redo prior to one-step commit into `@3da/core` as a `SketchEllipseEntity` + center `SketchPointEntity`.

- Manifest ID: `sketch.ellipse`
- Left-rail group: `left-lower` (Shapes flyout, order 52, no default single-key shortcut)
- Parameters: `major` (`Major (full)`), `minor` (`Minor (full)`), `angle` (`Angle`), `centerX` (`Center X`), `centerY` (`Center Y`), `mode` (`Center + axes` | `Corner box`), `kind` (`Sketch` | `Construction`)
