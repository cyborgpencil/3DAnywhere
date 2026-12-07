# View cube

The v1 frames for this area were replaced on 2026-11-30 by the main UI v2 and sketch v2 frames (see `design\README.md`). This folder stays because the code feature folder `app\packages\features\view-cube\` mirrors its name.

Every v2 frame (`main-ui-inner-v2*.png`, `desk-01-sketch-main.png`, the sketch frames) draws the approved cube and fan from one shared block, `design\mockup-kit\view_cube_kit.py`, with the frame's own camera: FRONT, RIGHT and TOP in Part and 3D view, TOP only (Ortho lit) when the canvas looks at the XY sketch plane. The app cube is the `72 px`-edge cube (half-edge `36 px`, `13 px` bold labels) in a `128 px` SVG, as in the approved frame. Rules: `design\DESIGN.md` §§4, 8, 15.

Approved (2026-11-30): `mockups\view-cube-01-rotate-lock.png` (source `mockups\view_cube_v2.py`). Built (`Ortho | Persp`, `90° CCW`, `90° CW`, `Fit`, `Look at…` + `Looking at <target>` pill hint, camera-synced `128 px` SVG cube with `72 px` edge, per-tab face lock in `Ortho`, `iso-se` default 3D view showing `FRONT`/`RIGHT`/`TOP`, free orbit without drag view snap, Numpad standard-view shortcuts `Num 1/3/7` + `Ctrl+Num 1/3/7` + `Num 5`, and full-scene `Fit` framing visible solids + sketches in Ortho and Persp). Remaining guesses and open questions: `design\DESIGN.md` §15.
