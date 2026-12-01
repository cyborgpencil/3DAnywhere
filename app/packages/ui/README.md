# packages\ui

React shell and components for the main UI v2 layout (side rails only, no top bar; inner screen and desktop density via `--shell-scale`). `src\shell` is the only place that reads window size and the fold position.

- **Public entry:** `src\index.ts`.
- **Subfolders:** `shell\`, `rails\`, `popups\`, `numberpad\`, `overlays\`, `components\`, `outliner\`, `model\`, `files\`, `view-cube\`.

_Implements `AppShell`, `SketchScreen`, `StatusPill`, `LeftRail` (`Sketch`/`Part` toggle, tools, `Features`), `RightRail` (`Select`/`Node`/`Spline`/transforms, `Snap`/`Show`, `Undo`/`Redo`, `Settings`), `RailSliders` (`SIZE`/`STR`), `RailPullTabs`, `BottomTabs`, `FeaturesPanel` (`TimelineStrip` + `Outliner` entry), `OutlinerPanel`, `DialogControls`, `ToolPopup`, `ToolPill`, `ExtrudePanel`, `SnapMenu`, `ShowMenu`, `SettingsMenu`, `FilesMenu`, `CanvasContextMenu`, `ConfirmDialogs`, `NumberPad`, `SketchCanvas`, `CanvasOverlays`, `AxisTriad`, `ViewCubeCluster`, `ViewCubeFan`, `NewSketchPanel`, `DesktopTooltip`, `backController`, `layout`, `UpdatePrompt`, `RecoveryPrompt`, `StorageFullBanner`, and `AboutDialog`. See `ARCHITECTURE.md` in the project / repo root._
