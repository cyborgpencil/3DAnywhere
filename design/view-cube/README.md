# View cube

The v1 frames for this area were replaced on 2026-11-30 by the main UI v2 and sketch v2 frames (see `design\README.md`). This folder stays because the code feature folder `app\packages\features\view-cube\` mirrors its name.

Frames now: `main-ui-inner-v2.png` and `desk-01-sketch-main.png` (bottom-right view cube, just left of the right rail and above the bottom tabs) plus `view-cube-01-rotate-lock.png` (the `72 px`-edge cube in a `128 px` SVG, half-edge `36 px`, `13 px` bold labels, with its redesigned fan: `Ortho | Persp`, `90° CCW`, `90° CW`, `Fit`, `Look at…`). Rules: `design\DESIGN.md` §§4, 8, 15.

Approved (2026-11-30): `mockups\view-cube-01-rotate-lock.png` (source `mockups\view_cube_v2.py`). Built (`Ortho | Persp`, `90° CCW`, `90° CW`, `Fit`, `Look at…` + `Looking at <target>` pill hint, camera-synced `128 px` SVG cube with `72 px` edge, per-tab face lock in `Ortho`, `iso-se` default 3D view showing `FRONT`/`RIGHT`/`TOP`, and full-scene `Fit` framing visible solids + sketches in Ortho and Persp). Remaining guesses and open questions: `design\DESIGN.md` §15.
