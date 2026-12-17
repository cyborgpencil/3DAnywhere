# Sketch Anywhere (Phase A) Design

Phase A turns Sketch mode into a pure sketch toolset rather than a plane-locked container. Users can enter Sketch mode—or launch any sketch draw tool directly from Part mode—and immediately tap or click to start sketching on any surface under the pointer.

## Core Behaviour

1. **Auto-Plane First-Tap Resolution (`sketch-anywhere-01-auto-face-desktop.html`):**
   - Entering Sketch mode does not open a mandatory plane-picking dialog and does not lock to a hidden container.
   - Hovering with a drawing tool (`Node`, `Line`, `Rectangle`, `Circle`, `Arc`, `Polygon`, `Ellipse`, `Spline`) live-previews the candidate plane under the pointer (`#2ec4c6` translucent quad and LeftRail `Plane` tooltip/header).
   - The first `tap` / `dragStart` resolves the sketch plane in strict priority order and places the first point on the same gesture:
     1. **Face of ANY visible object** (built bodies across all components/parts, parametric bodies, imported STL/3MF meshes, Mesh-mode bodies): creates a linked `FacePlaneSource` sketch when tagged history resolves, or a `free` face-tangent plane `<bodyName> · face` when untagged/imported/curved.
     2. **Existing visible plane** (offset, angled, free, or camera plane whose Outliner eye is on).
     3. **Ground grid (`Z = 0`)**: `XY` (top) or `XY-` (bottom) facing the camera.
     4. **Camera-facing view plane**: centered at `camera.target` perpendicular to the view ray when pointing into open sky or near horizon.
   - Switching to Sketch mode or starting a tool does **not** force-snap the camera away from the user's 3D angle until they click `Look at plane` inside the LeftRail `Plane` flyout.
2. **Explicit Plane Picking & Changing (`sketch-anywhere-02-ground-and-view-desktop.html`):**
   - Users can open the LeftRail `Plane` button (`Auto`, `XY`, `XZ`, `YZ`, `Face`, `View`, `Plane`, `3D`) right under `New sketch` for `Auto (tap any face or plane)`, `Pick plane…` / `Change…`, quick `XY`/`XZ`/`YZ`, `3D Sketch`, and active `Look at plane` / `Finish`, or change planes via Outliner sketch row menu, canvas context menu, or Command Search (`NewSketchPanel` with `View plane (camera)` and single-step Undo).
3. **Keep All Existing Objects Visible in Sketch Mode:**
   - Entering Sketch mode never hides existing bodies, parts, other sketches, or planes. Non-active bodies render as dimmed pickable ghosts (`30%` opacity with edges), and non-active visible sketches render as dimmed 3D ghost linework.
4. **Sketch Anytime from Part Mode (`sketch-anywhere-03-part-sketch-anytime-desktop.html`):**
   - Part mode `LeftRail` includes a **`Sketch`** flyout (`Line`, `Rectangle`, `Circle`, `Arc`, `Node`, `Polygon`, `Ellipse`, `Spline`) and keyboard shortcuts (`L`, `R`, `C`, `A`, `N`, `S`) / Command Search launch sketching directly on the tapped surface without a setup step.
5. **Inner Screen (`sketch-anywhere-04-inner-screen.html`):**
   - Both floating viewport plane boxes are removed; the LeftRail `Plane` flyout docks strictly left of the `x = 376 px` fold crease (`max-width: 268 px`), and all buttons/quick-plane chips satisfy `>= 44 × 44 CSS px` touch targets.

## Frames (`mockups/`)

- `sketch-anywhere-01-auto-face-desktop.html` (`1280×720`, Built): Auto-plane hover/first-tap on a solid face with all bodies and other sketches visible.
- `sketch-anywhere-02-ground-and-view-desktop.html` (`1280×720`, Built): Ground / View-plane fallback with explicit `Change sketch plane` picker open.
- `sketch-anywhere-03-part-sketch-anytime-desktop.html` (`1280×720`, Built): Part mode `Sketch` flyout for 1-click Sketch anytime.
- `sketch-anywhere-04-inner-screen.html` (`752×835` at 3x, Built): Crease-safe inner-screen LeftRail `Plane` flyout and `Sketch` flyout (no floating viewport plane strips).

## Stated Design Guesses (`SA1`–`SA8`, RESOLVED 2026-12-13)

- **SA1 (No forced camera jump on auto-plane first tap):** Creating the sketch on first tap keeps the current 3D camera so the user draws smoothly in context without a jarring 200 ms camera snap; `Look at plane` remains one tap inside the LeftRail `Plane` flyout.
- **SA2 (Dimmed ghosting in Sketch mode):** Existing bodies render at `30%` opacity with crisp edges and stay fully BVH-pickable as plane targets; non-active visible sketches remain visible as ghost linework in both 3D and face-on 2D views.
- **SA3 (Cross-component linked faces):** `collectHistoryTaggedFaces` resolves the target feature's owning component across the whole document so faces on bodies in other components create parametrically linked `FacePlaneSource` planes.
- **SA4 (Un-tagged / imported / curved faces):** When a picked face has no history tag (imported STL/3MF, Mesh body, or non-planar surface), create a `source: { kind: 'free' }` plane tangent to the hit triangle oriented toward the camera (`<bodyName> · face`) so sketching works on every visible object.
- **SA5 (Re-targeting in 3D view between tools):** When already in Sketch 3D view (`viewMode === '3d-view'`) before the first point of a new draw tool is placed, tapping a different solid face or visible plane switches to a new sketch on that face/plane seamlessly; face-on 2D sketching (`viewMode === 'sketch'`) draws directly on the current plane.
- **SA6 (Part mode `S` key):** Pressing `S` in Part mode with a planar face selected creates a sketch on that face immediately; pressing `S` with no face selected starts Sketch Anywhere with `Spline` (`S`) active.
- **SA7 (Part rail entry):** Expose a `Sketch` flyout (`rail-part-sketch`) on the Part `LeftRail` alongside `More`, plus all draw shortcuts (`L`, `R`, `C`, `A`, `N`) and Command Search entries, keeping the existing Part feature order intact.
- **SA8 (Typed-only apply fallback):** If the user activates a draw tool and types dimensions then clicks `OK` without tapping the canvas, auto-create the sketch on `Ground (XY)` (or `XY-` if looking from below).
