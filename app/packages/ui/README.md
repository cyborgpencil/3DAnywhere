# packages\ui

React shell and components for the inner-screen layout: top rail, left and right rails, popups, number pad, overlays, Outliner view. `src\shell` is the only place that reads window size and the fold position.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `shell\`, `rails\`, `popups\`, `numberpad\`, `overlays\`, `components\`.

_`src\shell\`, `src\rails\`, `src\popups\`, `src\numberpad\`, `src\overlays\`, and `src\components\` implement the Step 1 inner-screen thumb-rails sketch UI (`SketchScreen`, `TopRail`, `HintToastBar`, `ThumbRails`, `ToolPopup`, `ToolPill`, `SnapMenu`, `MoreMenu`, `ConfirmDialogs`, `NumberPad`, `SketchCanvas`, `CanvasOverlays`, `backController`, `layout`), alongside `AppShell`, `UpdatePrompt`, `RecoveryPrompt`, and `StorageFullBanner` stub. See `ARCHITECTURE.md` in the project / repo root._
