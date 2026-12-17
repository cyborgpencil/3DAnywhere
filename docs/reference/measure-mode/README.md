# Measure Mode (Camera Measuring Tools)

Status: **Phase 1, 2 & 3 built (`measureMode: true` by default, `?flag-measureMode=0` opt-out):** `packages/features/measure-mode/` (12 tools incl. area/box/arc/fillet/count/note, live DeviceOrientation tilt warning, parallax Z-offset, 9×6 checkerboard lens profile, PNG/CSV/JSON/SVG/DXF exports, `Send to Params`, `Send to Draw` 1:1 underlay, `Scan scale` 1:1 calibration, Schema 17 saved measurement sets, plus Phase 3 WebXR `immersive-ar` hit-test with photo fallback, `Auto rectangle` / `Auto contour`, `Multi-photo scale check`, `Floor reference height`, and Web Bluetooth laser meter) and `packages/features/photo-calibration/` (homography, calibration, `DICT_3DA_4X4` markers, detector worker, printable sheet, rectification, checkerboard + radial lens fitting, parallax scaling). Shortcut is `Alt+9` because `Alt+8` is Materials. Mirror of the Notion Reference topic; public-safe.

Filed 2026-12-16 MT. Research, master function list, CAD and 3D-scanning picks, and the phased build plan for a new **Measure Mode** in 3D Anywhere. Public-safe: no personal or local info.

Legend: **[V]** verified from a cited source, **[E]** engineering estimate (math or judgement, not measured), **[R]** recommendation.

Related topics: Shaper Trace (2D Photo Trace) reference (shares the same photo calibration core), Draw Mode, Scan Mode, Import 3D Formats.

## 1. Key takeaways

- **Two families of camera measuring exist.** (a) **Live AR measuring** (Apple Measure, AR Ruler, CamToPlan, Polycam, magicplan) uses the phone's motion tracking, and LiDAR on some iPhones and iPads, to measure in 3D space. (b) **Photo measuring** (ImageMeter, Photo Measures, ImageJ, Kinovea) puts a known reference in a photo and measures on the flat image. [V]
- **For CAD-grade numbers in a browser, photo measuring with a known reference wins.** AR measuring is quick but drifts by about 1 to 3 cm over room-size spans and needs native AR support; a calibrated photo of a flat part with a fiducial target can reach well under 1 mm on parts up to about A4 size. [E]
- **3D Anywhere's edge:** no other tool sends a measurement straight into a parametric CAD model. Measure Mode should send dimensions to **Params**, a 1:1 calibrated photo to **Draw**, and a true scale to a **Scan** mesh. [R]

**Jargon in plain words**

- **AR (augmented reality):** drawing virtual marks on top of the live camera view so they appear to stick to real surfaces.
- **LiDAR:** a tiny laser depth sensor on some iPhone Pro and iPad Pro models that measures distance directly.
- **ARCore / ARKit:** Google's and Apple's phone motion-tracking systems that let apps know where the phone is in space.
- **WebXR:** the browser standard that gives a web page AR features (Chrome on Android supports an immersive-ar session with hit-test).
- **Hit-test:** asking the AR system where a tap on the screen meets a real surface.
- **Fiducial marker (ArUco, AprilTag):** a printed black-and-white square pattern a computer can find instantly; its four corners give exact known points.
- **Homography / rectification:** the math that turns an angled photo of a flat surface into a straight-on, true-scale view, using four known points.
- **Lens distortion:** the bending of straight lines near photo edges by the camera lens; it can be measured once and removed.
- **Parallax:** the size error when the measured surface sits higher or lower than the reference plane, because closer things look bigger.
- **Loupe:** a magnified circle under the finger so you can place a point precisely on a touch screen.

## 2. Top paid and free camera measuring tools

| Tool                                                                                 | Platforms                           | Price model                                                                                                          | How it measures                                                                                                                    | Standout functions                                                                                                                                             | Export                                                     |
| ------------------------------------------------------------------------------------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **Apple Measure**                                                                    | iPhone, iPad                        | Free, built in [V]                                                                                                   | ARKit, plus LiDAR on Pro models [V]                                                                                                | Point-to-point, auto rectangle detect, Level, person height (LiDAR models), save capture to Photos [V]                                                         | Screenshot, copy value [V]                                 |
| **AR Ruler App (Grymala)**                                                           | Android, iOS                        | Free with ads, in-app purchases; some features in paid Core [V]                                                      | ARCore or ARKit, LiDAR version on iOS [V]                                                                                          | Tape length (mm to yards), camera-to-point distance, angle, area and perimeter, volume box, path length, height, room plan, on-screen ruler, photo measure [V] | Room plan PDF [V]                                          |
| **ImageMeter**                                                                       | Android, iOS, Windows, macOS, Linux | Free app with paid Pro and Business tiers; desktop 14-day trial then license [V]                                     | Photo plus reference scale or perspective reference; Bluetooth laser meters [V]                                                    | Lengths, area, angles, circles, rectangles, notes, counters, data tables, perspective references for 3D space [V]                                              | JPEG, PNG, PDF reports, ZIP, spreadsheet tables [V]        |
| **Photo Measures**                                                                   | iPhone, iPad                        | Paid, US App Store listing 6.99 USD [V]                                                                              | Manual dimensions drawn on a photo (no auto scale) [V]                                                                             | Arrows, text, measurements on photos, folders [V]                                                                                                              | JPEG, PDF [V]                                              |
| **CamToPlan**                                                                        | Android, iOS                        | Free with PRO upgrade (a user review mentions 19.99 USD) [V]                                                         | ARCore or ARKit AR tape                                                                                                            | Distances and surfaces horizontally and vertically, floor plan drawing, square up walls after measuring [V]                                                    | PNG, DXF [V]                                               |
| **Polycam**                                                                          | iOS, Android, web                   | Free tier; Pro 150 USD per year or 30 USD per month; Business 400 USD per year per user (pricing page, Dec 2026) [V] | Photogrammetry, LiDAR space capture, Gaussian splats [V]                                                                           | Object and room capture, Business adds advanced measure tools and point cloud export [V]                                                                       | 6 mesh export formats on Pro; point clouds on Business [V] |
| **magicplan**                                                                        | iOS, Android                        | Paid plans (see pricing page) [V]                                                                                    | AR, laser-assisted, LiDAR on iOS Pro devices [V]                                                                                   | Real-time floor plans, estimating, reports [V]                                                                                                                 | PDF reports [V]                                            |
| **Scaniverse (Niantic Spatial)**                                                     | iOS, Android, web                   | Free consumer app [E: check current listing]                                                                         | Phone camera and LiDAR 3D capture [V]                                                                                              | Splats and meshes [V]                                                                                                                                          | SPZ, PLY, GLB, USDZ [V]                                    |
| **Moasure**                                                                          | Device plus app                     | Paid hardware                                                                                                        | Motion sensing, not camera; no GPS or lasers [V]                                                                                   | Walk-the-shape area and length, georeferencing [V]                                                                                                             | CAD export [V]                                             |
| **Google Measure**                                                                   | Android                             | Discontinued in 2021 [V]                                                                                             | ARCore                                                                                                                             | Historic reference only [V]                                                                                                                                    | None                                                       |
| **ImageJ / Fiji**                                                                    | Windows, macOS, Linux               | Free, open source [V]                                                                                                | Photo plus Set Scale calibration [V]                                                                                               | Length, angle, area, perimeter, bounding rectangle, Feret, particle analysis, results table [V]                                                                | Tab-delimited measurements [V]                             |
| **Kinovea**                                                                          | Windows                             | Free, open source [V]                                                                                                | Photo or video with 2D or perspective grid calibration plus lens-distortion correction [V]                                         | Line, angle, goniometer, subpixel zoom, tracked points, custom tools [V]                                                                                       | Data export [V]                                            |
| **Browser web stack** (WebXR hit-test, OpenCV.js ArUco, AprilTag, DeviceOrientation) | Chrome desktop and Android          | Free, open                                                                                                           | WebXR immersive-ar with hit-test on ARCore phones; fiducial detection in JS or WASM; tilt from DeviceOrientation (needs HTTPS) [V] | Everything a web app needs to build calibrated photo measuring offline [E]                                                                                     | Whatever the app writes [E]                                |

Sources: Apple iPhone User Guide, Measure chapter; Google Play listings for AR Ruler App, ImageMeter, CamToPlan; [imagemeter.com](http://imagemeter.com) and [imagemeter.com/shop](http://imagemeter.com/shop); US App Store listing for Photo Measures; [poly.cam/pricing](http://poly.cam/pricing); [magicplan.app/pricing](http://magicplan.app/pricing); [scaniverse.com](http://scaniverse.com); [moasure.com](http://moasure.com); ImageJ Analyze menu docs; [kinovea.org/features](http://kinovea.org/features); MDN WebXR and deviceorientation docs; Google ARCore WebXR guide; OpenCV ArUco tutorial; AprilRobotics/apriltag on GitHub; caniuse WebXR. Prices change; re-check before quoting.

## 3. Master function list (everything worth taking)

### 3.1 Calibration and scale

1. **Two-point known length:** tap two ends of a known distance and type its length.
2. **Known-object presets:** credit card (85.60 x 53.98 mm, ISO/IEC 7810 ID-1), US quarter (24.26 mm), ruler, cutting mat grid, A4 or Letter sheet.
3. **Fiducial target, 4-corner rectification:** detect an ArUco or AprilTag sheet and use homography to flatten the photo to true scale.
4. **Printed calibration sheet generator:** the app makes a printable PDF or SVG target with a scale-check bar so printer scaling errors are caught.
5. **Caliper-verified custom bar:** enter the measured real size of your own printed bar or tiles.
6. **Lens distortion profile:** one-time checkerboard or ChArUco calibration per camera, saved on the device.
7. **Parallax / Z-offset compensation:** enter how far the measured face sits above the reference plane.
8. **WebXR hit-test scale (where the browser supports it):** live AR tap-to-measure on ARCore phones, with photo fallback.
9. **Scale confidence readout:** show estimated error in mm from target size, pixel density and fit residual.
10. **Multi-photo scale check:** measure the same feature in two photos and flag mismatch.

### 3.2 2D geometry measurements

11. Point-to-point distance with ΔX, ΔY.
12. Chained or cumulative polyline length.
13. Horizontal, vertical and aligned dimensions.
14. 3-point circle: diameter, radius and center.
15. Best-fit circle from many edge points.
16. Hole-to-hole center distance and bolt-circle diameter and pitch.
17. Angle by 3 points and angle between two lines.
18. Slope or tilt relative to horizontal or vertical.
19. Polygon area and perimeter.
20. Freehand or auto-contour area (edge snapping).
21. Bounding box length x width, plus rotated minimum box.
22. Arc length and arc radius.
23. Fillet or corner radius gauge (overlay radius circles to match).
24. Count tool (holes, fasteners).
25. Text notes, arrows and callouts.

### 3.3 Live camera and AR tools

26. Live camera with crosshair and loupe magnifier for touch accuracy.
27. Freeze frame and measure on the still at full resolution.
28. Live level, plumb and tilt indicator from DeviceOrientation; warn when the camera is not square to the part.
29. Live AR tap-to-measure (WebXR) with graceful fallback.
30. Auto rectangle detection (like Apple Measure).
31. Edge snapping to strong image edges.
32. Height from a known reference standing on the same floor.
33. Torch toggle and exposure lock for clean edges.
34. Bluetooth laser meter input (ImageMeter style; Web Bluetooth, desktop and Android Chrome) [later].

### 3.4 CAD and 3D-scanning bridge (3D Anywhere only)

35. **Send to Params:** one tap creates a named parameter such as bracket_width = 42.3 mm.
36. **Send to Draw:** calibrated, rectified photo placed as a 1:1 underlay on a Draw Mode artboard, with the measured lines as traceable geometry.
37. **Scan scale calibration:** pick two points on an imported scan mesh (STL, OBJ, PLY), enter the true distance measured in Measure Mode, and scale the mesh to exact 1:1 mm.
38. **Annotated snapshot export:** PNG with dimension callouts.
39. **Dimension table export:** CSV and JSON.
40. **Vector export:** SVG and DXF of measured lines and circles.
41. **Units and rounding:** mm, inch decimal, fractional inch; snap to 0.1 mm, 0.5 mm, 1/64 in, or the nearest standard drill or fastener size.
42. **Tolerance tag:** store a plus or minus value with each dimension.
43. **Measurement sets:** save measurements per photo in the project, offline.

## 4. Top picks for 3D scanning and CAD

| Pick                                          | Why it matters for CAD and scanning                                                                                                     |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Fiducial 4-corner rectification**           | Gives true-scale, straight-on geometry from an angled phone photo; works offline in a browser with no LiDAR. Biggest accuracy win. [R]  |
| **Loupe magnifier + edge snap**               | Touch accuracy on the Fold inner screen is the main error source after scale; a loupe and snap cut it to about 1 to 2 px. [E]           |
| **3-point circle and hole-to-hole**           | Most real parts are defined by holes and bolt patterns; these turn a photo into mounting dimensions. [R]                                |
| **Send to Params**                            | Turns a measurement into a live driving parameter in one tap; no other measuring app does this. [R]                                     |
| **Send to Draw (1:1 underlay)**               | Lets you trace a real part directly into a sketch at true scale, then extrude. Pairs with the Shaper Trace plan. [R]                    |
| **Scan scale calibration**                    | Photogrammetry scans (Polycam, Scaniverse and others) often come in at the wrong scale; one known measurement fixes the whole mesh. [R] |
| **Parallax / Z-offset**                       | Raised faces read too large without it; essential for accurate parts that are not paper-thin. [R]                                       |
| **Lens distortion profile**                   | Removes edge bending that adds error far from the photo center. [R]                                                                     |
| **Units, fractional inches, drill-size snap** | Matches how parts and hardware are actually bought. [R]                                                                                 |

**Left out on purpose:** native-only LiDAR features, room floor plans and cloud photogrammetry; they do not run offline in a browser on Android and add little to part-level CAD. WebXR live AR stays an optional extra with photo fallback. [R]

### 4.1 Accuracy guide [E]

- **Fiducial target, flat part, A4 area, phone at 30 to 40 cm:** about 0.2 to 0.5 mm.
- **Credit card reference, same plane:** about 0.5 to 1 mm.
- **Raised face without Z-offset:** error grows about 1% per 3 mm of height at 30 cm distance.
- **WebXR live AR:** about 1 to 3 cm over room spans; use for rough sizes only.

### 4.2 Optional 3D-printed helpers [R]

- **Fiducial corner tiles:** 4 small printed tiles with inset paper ArUco labels, sized to the part (shared with the Shaper Trace plan).
- **Scale bar:** a 150 mm printed bar with two fiducials; measure it once with calipers and store the true length.
- **Camera stand:** a simple printed phone stand that holds the camera square to the table at a fixed height.

## 5. How it fits the 3D Anywhere architecture

- **New mode:** add Measure to `MODE_REGISTRY` as a lazy-loaded mode with its own `ModeManifest` (shortcut `Alt+9`: `Alt+8` is already Materials; see Status), in a new feature folder such as `packages/features/measure-mode/`.
- **Flag:** gated behind the `measureMode` flag (`defaultEnabled: true` as of Phase 2, `?flag-measureMode=0` opt-out; 18-flag total cap, 6 default-ON cap).
- **Existing Measure tool stays:** the right-rail `Measure` (key M, sketch-plane distance) is unchanged; Measure Mode is for real-world photos and camera.
- **Shared photo calibration core:** put rectification, lens profile, fiducial detection and scale math in one reusable package (for example `packages/features/photo-calibration/`) so the Shaper Trace plan can reuse it later.
- **Fiducial detection:** run in a lazy worker; prefer a small MIT or BSD detector (for example js-aruco2 or an AprilTag WASM build) over full OpenCV.js to protect the bundle caps (initial-load JS at most 768,000 B gzipped, total precached JS at most 3,000,000 B gzipped). Homography by DLT in plain TypeScript.
- **Photos:** reuse the existing project image storage (ImageNode). Persisted measurement sets add a node kind, which raises `schemaVersion` by one with a migration and golden file.
- **Camera:** getUserMedia with a file-picker fallback; everything runs offline.
- **Bridges:** Send to Params uses the existing Params panel; Send to Draw places an image underlay on the active Draw artboard; Scan scale uses the existing Scan Mode ScanNode and the Scale command.

## 6. Flow

Camera or photo, then Calibrate and rectify (fiducial, known object or 2 points), then Measure with the loupe, then send to Params, Draw or Scan scale, or export PNG, CSV, SVG or DXF.

## 7. Phased build plan

**Phase 1: Measure Mode core** (new UI, black-and-white mockups first)

- Reference mirror to [design/measure-mode/README.md](../../../design/measure-mode/README.md).
- Measure Mode in the Mode switcher behind the measureMode flag.
- Camera capture and photo import, freeze frame.
- Calibration: two-point known length, known-object presets, printable fiducial sheet and 4-corner rectification, scale confidence readout.
- Loupe magnifier and edge snap.
- Measurements: point-to-point with ΔX and ΔY, polyline, 3-point circle, hole-to-hole and bolt circle, angle.
- mm, inch and fractional inch toggle with rounding snaps.

**Phase 2: CAD bridge and extra tools** (waits for every Phase 1 line)

- Polygon area and perimeter, bounding box, arc, fillet radius gauge, count tool, notes.
- Live level and tilt warning; parallax / Z-offset; lens distortion profile.
- Send to Params, Send to Draw 1:1 underlay, Scan scale calibration.
- Exports: annotated PNG, CSV and JSON table, SVG and DXF.
- Saved measurement sets in the project (Schema 17); `measureMode` flag is ON by default.

**Phase 3: Live AR extras (built)** (waits for every Phase 2 line)

- WebXR immersive-ar hit-test live measuring where supported, with photo fallback.
- Auto rectangle detection and auto-contour area.
- Multi-photo scale check; height from a known reference; Web Bluetooth laser meter input.

## 8. Open questions (stated guesses)

- **Shortcut:** guess Alt+8, **changed to `Alt+9`** because Materials already uses `Alt+8`.
- **Flag default:** guess OFF until Phase 2 is live, then ON.
- **Fiducial family:** guess ArUco 4x4 for the sheet (small, fast), shared with Shaper Trace.
