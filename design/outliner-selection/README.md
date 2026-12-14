# Outliner Selection & Double-Tap — Design

**Scope (resolved decisions):**
1. **Default Outliner selection (single tap and double tap):**
   - Selected visible objects render with a Blender-style **orange outline** (`#ff9f1c`) in the 3D scene while preserving natural shaded surface contrast.
   - Selecting a **group** (`Component`, `Folder`, `Assembly`, parametric group, or Boolean combo) selects **every object in the group** and outlines each one in the scene.
   - Selecting a **hidden object** (directly or inside a group) shows a **persistent orange ghost outline** (`#ff9f1c` dashed wireframe + faint silhouette) in the viewport **without unhiding** the object. The ghost outline has **no timer** and stays until the object is unhidden or something else is selected (or selection is cleared).
2. **Double-tap on an Outliner row** (object, multi-select, or group):
   - Performs the exact same selection (and preserves an active multi-select when double-tapping a member row), **AND** runs **Look at**:
     - Single selected object: aims the camera at that object's bounding-box center.
     - Multiple selected objects / group: aims the camera at the **average of the individual bounding-box centers**.

## Frames
All HTML sources live in [mockups/](mockups/) (`outliner-sel-01`..`04`). PNGs render git-ignored via `design/mockup-kit/` (`1280 × 720` desktop; `752 × 835 @ 3x` inner screen).

| Frame | Size | Status | Covers |
| --- | --- | --- | --- |
| `outliner-sel-01-orange-outline-desktop` | 1280 × 720 | Built | Group/object selection with orange `#ff9f1c` outline around every object in group |
| `outliner-sel-02-hidden-ghost-desktop` | 1280 × 720 | Built | Hidden object selected in Outliner with persistent `#ff9f1c` dashed ghost outline (eye stays off, no timer) |
| `outliner-sel-03-double-tap-lookat-desktop` | 1280 × 720 | Built | Double-tap on group/multi-select aiming Look at at the average of bounding-box centers |
| `outliner-sel-04-inner-screen` | 752 × 835 (`3x`) | Built | Inner screen (`x >= 384 px` crease-safe, `>= 44 px` touch targets) Outliner selection + ghost hidden + double-tap Look at |

## Open Questions
None — double-tap Look at, no-timer hidden ghost outline, orange outline, and group-selects-all are all resolved.
