# design\timeline

Phase 1 full timeline (rollback, reorder, edit, suppress). Frames: `timeline\mockups\` (approved). Hosted inside the v2 **Features** left slide-out panel (`FeaturesPanel`, opened by `Features` at the foot of the left rail or the left pull tab).

- Lists the active component's features in order (with an **Outliner** entry button above the list). Suppressed features are greyed. Features after the rollback marker are dimmed and not applied.
- Tap a feature to select it; a second control reopens its parameters (Edit). ✓ OK rebuilds.
- Suppress skips the feature on rebuild. Reorder uses move up/down or drag. Rollback keeps later features in the list but not in the solid.
- **Feature action popup & deletion:** press-and-hold (~450 ms touch/pen), right-click, subtle row/pill `⋯` button, or `Delete`/`Backspace`/`F2` opens a floating action popup (`FeatureActionPopup`) on both `Features` rows and bottom timeline pills (plus parametric group pills). Offers `Edit`, inline `Rename` (syncing matching `BodyNode` name in one undo step), `Suppress`/`Unsuppress`, `Hide body`/`Show body`, `Roll back to here`, and `Delete`. Leaf features delete atomically (removing owned bodies and adjusting rollback) with an Undo toast; upstream features with downstream dependents open a confirmation dialog listing affected features (`Delete` / `Cancel`).
- The Outliner remains the tree of assemblies, components, bodies, and sketches. See `design\DESIGN.md` §§4, 11, 15.

Desktop and inner-screen frames: `timeline\mockups\` (`timeline-01-rollback-suppress-menu`, `timeline-02-feature-popup-desktop`, `timeline-03-bottom-timeline-popup-desktop`, `timeline-04-after-delete-undo-desktop`, `timeline-05-feature-popup-inner`); sources in `timeline_v2.py` and `feature_popup_delete_v2.py`. Guesses are listed in `design\DESIGN.md` §15.
