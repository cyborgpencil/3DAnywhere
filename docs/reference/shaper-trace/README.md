# Shaper Trace (2D Photo Trace)

Research and phased plan for calibrated 2D photo tracing inside Draw Mode.

Legend: **[V]** verified from a cited source, **[E]** engineering estimate (math or judgement, not measured), **[R]** recommendation.

## 1. Key takeaway

- **Yes, the big frame can be shrunk.** A physical trace frame works because a rigid object of known size sits in every photo. Any _known-size_ target in the photo can do that job, and the smaller and more portable it is, the fewer limits you have. [E]
- **AI alone cannot give real-world scale.** AI is strong at _finding the object's outline_ (segmentation) and weak at _absolute size_ from a single photo. Keep one small physical reference and use AI for segmentation. [E]
- **Best fit for 3D Anywhere:** 4 small 3D-printed corner tiles (or one caliper-verified scale bar) + in-browser CV for rectification + optional AI outlining. It works offline, has no fixed frame size limit, and costs a few grams of PLA. [R]

## 2. What Shaper Trace is (verified facts)

- **Maker and ownership:** Shaper Tools (Origin handheld CNC router). TTS Tooltechnic Systems acquired Shaper in January 2019 ([Woodworker's Journal](https://www.woodworkersjournal.com/shaper-tools-acquired-by-tts/)); in 2026 TTS announced Shaper's product lineup moves into the Festool portfolio beginning in 2027 ([Festool press release](https://www.festool.com/press/company-news/2026-shaper)). [V]
- **What it is:** a plastic Trace Frame plus a browser web app. Place the frame over a sketch or flat object, photograph it with a phone, and export an SVG ([Shaper Trace page](https://www.shapertools.com/en-us/trace-for-crafts)). [V]
- **Frame size:** 338 × 248 mm outside, **usable capture area 263 × 173 mm** ([Trace FAQs](https://support.shapertools.com/hc/en-us/articles/15978753527451-trace-faqs)). Each capture must fit inside the frame. [V]
- **Price:** $99 kit (frame, pen, app), $138 with carry case, one-time, no subscription ([Shaper](https://www.shapertools.com/en-us/trace-for-crafts)). The 2023 early-bird price was $79 ([Creative Bloq](https://www.creativebloq.com/reviews/shaper-trace)). [V]
- **Frame design:** a plastic frame with white blobs around the edge that the app uses to measure and capture accurately ([Creative Bloq](https://www.creativebloq.com/reviews/shaper-trace)). Every frame front is identical, and a unique QR code on the back registers the frame to an account ([RasterWeb](https://rasterweb.net/raster/2024/01/15/using-the-shaper-trace/)). [V]
- **Not published:** Shaper does not publish the dot layout, a numeric accuracy spec, or how it corrects lens distortion. Their claim is "removes distortion and preserves scale, regardless of how you hold your phone." Do not quote a Trace accuracy number. [V]
- **Outputs and tools:** outline or centerline mode, smoothing, select-and-delete parts, 1:1 SVG; works with any dark pen on light paper; also used to trace around objects ([Creative Bloq](https://www.creativebloq.com/reviews/shaper-trace), [Fine Woodworking](https://www.finewoodworking.com/2024/01/30/review-shaper-origins-trace)). [V]
- **Real-world limits found:**
  - Needs an internet connection (web app) ([RasterWeb](https://rasterweb.net/raster/2024/01/15/using-the-shaper-trace/)).
  - Fixed frame size; each capture must fit.
  - One reviewer was not pleased with object traces and still prefers calipers for CAD-grade measurement ([RasterWeb](https://rasterweb.net/raster/2024/01/15/using-the-shaper-trace/)).
  - Printed paper copies of the frame work in any size because the app only needs to see a Trace-like frame, proving the frame is a _known-size target_ ([RasterWeb](https://rasterweb.net/raster/2024/01/15/using-the-shaper-trace/)). [V]
  - Flat-plane only, plus shadow, glare, parallax on thick objects, and contrast problems are general physics of a single top-down photo. [E]

## 3. What 3D Anywhere has today

- **Draw Mode (`drawMode: true`):** unified Sketch + SVG + Trace on one `SketchNode` model; `2D` Outliner folder, layers, and `SvgDocumentNode` artboards.
- **Image Trace (`app/packages/features/svg-mode/src/trace/`):** worker-backed `traceImage.worker.ts` in pure TypeScript with marching squares, Zhang-Suen thinning, Sobel edges, RDP simplification, and line/arc fitting.
- **Shared Photo Calibration (`app/packages/features/photo-calibration/`):** shared `DICT_3DA_4X4` 4×4 fiducial marker dictionary, worker-backed marker detector (`markerWorker.ts`), homography solver, bilinear image rectification (`rectifyRgba`), two-point / preset / fiducial calibration, and printable A4/Letter calibration sheet SVG generator.
- **Constraints to respect:** offline-first precache; initial-load JS cap `768,000 B` gzipped and total precached JS cap `3,000,000 B` gzipped; heavy code lazy-loaded.

## 4. Plan: Photo Trace in Draw Mode

Feature flag `photoTrace` (enabled by default in Phase 2, `?flag-photoTrace=0` opt-out), implemented as a lazy module (`app/packages/features/photo-trace/`) mounted under Draw Mode (`Convert › Photo trace`), reusing `app/packages/features/photo-calibration/`.

**Workflow:** Capture or import photo → calibrate (`Markers` 4-corner `DICT_3DA_4X4`, manual `4 Corners` quad fallback, or `Scale bar` two-point known length) and optional `Face Z offset` + `Camera height` parallax scale → rectify perspective to `1:1` mm → opt-in on-demand Cache Storage AI foreground outline + shadow/glare cleanup (`+ Object` / `- Bg` seed pins) or threshold/contrast tuning (`Outside`, `Inside`, `All`, `Centerline`) → smart `CAD curves` (`circle`, `arc`, `line`, `spline`) or `Polyline` fit → export `1:1` mm SVG (`<circle>`, `<path A>`, `<path Q>`) or insert `1:1` CAD `SketchEntity` records into the active Draw sketch.

| Phase                                         | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Exit test                                                                                                       |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **1. MVP (built)** | Capture or import photo. Detect 4 corner fiducial markers (`DICT_3DA_4X4` via shared `photo-calibration`) or fall back to 4 manual corners on A4/Letter/Card/Custom or a known-length scale bar. Perspective rectify to `1:1` mm. Extract `Outside`, `Inside`, `All`, and `Centerline` contours with threshold/contrast/invert and simplification. Output `1:1` mm `SketchEntity` geometry and `1:1` mm SVG. Show reprojection RMS (`px`) and estimated `± mm` error. | Known `100 × 50 mm` gauge with hole rectifies and traces within `< 0.5 mm` offline on desktop and inner screen. |
| **2. AI + curve fitting (built, `photoTrace: true`)** | Opt-in AI foreground segmentation model pack cached on demand in Cache Storage (`3da-photo-trace-ai-pack-v1`, excluded from JS/Workbox precache caps) with `+ Object` / `- Bg` seed pins and chromaticity shadow/glare cleanup. Smart CAD primitive fitting (`circle`, `arc`, `line`, `spline`) emitting native Draw entities and `<circle>`/`A`/`Q` SVG elements. Radial parallax Z-offset compensation (`applyParallaxScale`). `photoTrace` enabled default-ON. | Messy photo of a tool with shadow traces cleanly; holes fit as true circles; parallax scales 1:1. |
| **3. Multi-shot + saved kits**                | Multi-shot stitching on overlapping fiducial markers for parts larger than one frame. Saved custom calibration kit profiles (caliper-verified scale bars or corner tile sets) and printable/STL kit export helper.                                                                                                                                                                                                                                                    | Stitched 2-shot trace of a part larger than one frame stays within tolerance.                                   |

**Offline-first design [R]:**

- Phase 1 uses pure TypeScript classical CV (shared homography, marker decoding, marching squares, Zhang-Suen thinning, RDP simplification) — zero OpenCV.js (~7.75 MB full build, [HN thread](https://news.ycombinator.com/item?id=23114653)).
- Phase 2 AI model weights are cached on demand in Cache Storage as data after user opt-in, leaving JS bundle budgets untouched.
- All Photo Trace code ships in its own lazy chunk loaded only when `Convert › Photo trace` is opened.

## 5. External hardware: can AI and new tech shrink or remove the frame?

**Honest answer:** AI can remove the need to _find the outline_; it cannot remove the need for _one known length_. Reduce the hardware to the smallest reliable known-size target, not to zero.

| Approach                                                        | Hardware                               | Max object size                        | Typical 2D accuracy                                                                                             | Offline in browser?                    | Best use                                      |
| --------------------------------------------------------------- | -------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------- |
| Shaper Trace frame (reference)                                  | $99 plastic frame                      | Frame opening: 263 × 173 mm usable [V] | No published spec                                                                                               | No, needs internet [V]                 | Sketches, small flat parts                    |
| Pure monocular AI depth (Depth Anything V2, Metric3D v2)        | None                                   | Any                                    | Several mm or worse at tabletop distance (1% of 400 mm = 4 mm) [E]                                              | Yes, if model cached; large            | Rough shape, 2.5D hints; not CAD-grade size   |
| Phone depth (ARCore via WebXR Depth Sensing)                    | Phone with ARCore                      | Any                                    | Low-mm drift at tabletop; ARCore best at 0.5–5 m ([ARCore](https://developers.google.com/ar/develop/depth)) [V] | Chrome Android only; Working Draft [V] | Occlusion and rough scale, not millimetre CAD |
| Everyday reference (card 85.60 × 53.98 mm; US quarter 24.26 mm) | Card or coin                           | Small to medium                        | About ±0.5 to 1.5 mm [E]                                                                                        | Yes                                    | Quick one-off, small parts                    |
| Paper sheet as reference (A4 / Letter)                          | Paper                                  | About 200 × 280 mm                     | About ±1 mm; trim tolerance varies [E]                                                                          | Yes                                    | Templates and drawings on paper               |
| AI segmentation + minimal fiducials (sweet spot)                | 4 tiles or 1 bar (3D printed or paper) | Table size, no frame limit             | About ±0.2 to 0.5 mm with calibrated kit [E]                                                                    | Yes, after opt-in download             | Real parts, gaskets, templates                |

Sources: ID-1 card size ([ISO/IEC 7810 summary](https://paper-sizes-chart.vercel.app/id-1.html)); US quarter 24.26 mm ([US Mint](https://www.usmint.gov/learn/coins-and-medals/circulating-coins/coin-specifications)); Depth Anything V2 licensing ([issue #245](https://github.com/DepthAnything/Depth-Anything-V2/issues/245)); WebGPU Android support ([summary](https://threejsresources.com/webgpu/browser-support)); MobileSAM + SAM ONNX (~60 MB, [Heliosoph/sam-onnx](https://huggingface.co/Heliosoph/sam-onnx)); browser WebGPU SAM ([WebSAM](https://github.com/Xevion/WebSAM)).

**Honest engineering details:**

- **Pixel math [E]:** a 4,000 px wide photo over a 250 mm view is ~0.06 mm/px; sub-pixel corner fits reach fractions of a pixel. Real error comes from printed marker size, lens distortion, flatness, and parallax.
- **Free-standing tiles vs rigid bar [E]:** four tiles placed arbitrarily need either a known camera lens profile or a rigid known-spacing layout (e.g. a printed sheet or rigid scale bar / L-square).
- **Tile size calibration [E]:** a 32 mm tag printed 0.1 mm off causes a 0.3% scale error (~0.6 mm over 200 mm). Measure printed targets with calipers when precision matters.
- **Parallax [E]:** a point at height `h` above the marker plane, camera height `H`, and radial distance `r` shifts by `r * h / (H - h)`. Raise markers to the traced face or shoot from higher up with zoom.

## 6. 3D-printed hardware options (256 × 256 × 256 mm build volume)

| Option                                       | What it is                                                                                                    | Why it helps                                                   | Watch out for                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **1. Corner fiducial tiles (×4)**            | ~40 mm square tiles with flush two-color inlay (`DICT_3DA_4X4` or AprilTag with quiet white margin, IDs 0–3). | No fixed frame size; place around any object up to table size. | White quiet margin ring + matte filament; caliper-check outer tag edge. |
| **2. Caliper-verified scale bar / L-square** | Rigid 150–200 mm bar (or L with 3 tags) at known center-to-center spacing.                                    | Calipered spacing cancels printer shrink (~0.03% over 150 mm). | Print flat, thick (>= 5 mm), ribbed; keep out of heat.                  |
| **3. Magnetic or weighted corner clips**     | Clips holding paper/templates flat with a top tag.                                                            | Prevents paper curl error.                                     | Keep lip thin (< 1.2 mm) or set parallax offset.                        |
| **4. Stand-off shim blocks**                 | Stackable 5, 10, 15, 20 mm blocks lifting tags to the traced face height.                                     | Eliminates parallax for raised faces.                          | Keep all 4 tags coplanar.                                               |
| **5. Overhead phone cradle / stand**         | Printable cradle holding the rear camera parallel to the table.                                               | Repeatable alignment, sharper edges, less perspective warp.    | Match rear camera cut-out cleanly.                                      |

**Zero-print fallback:** print the generated marker sheet (`Print sheet…` inside Photo Trace or Measure Mode) on paper at 100% scale and verify the 100 mm bar with a ruler or calipers.

**Filament and glare tips [R]:** matte black + matte white PLA (no gloss or silk), diffuse side lighting to avoid glare, and face-down printing at 0.12 mm layers for crisp marker edges.

## 7. Open questions and guesses

- **Resolved:** Phase 1 & Phase 2 reuse the shared `DICT_3DA_4X4` ArUco-style fiducial sheet from `packages/features/photo-calibration/` alongside manual 4-corner quad and scale-bar fallbacks (`photoTrace: true` default-ON, `?flag-photoTrace=0` opt-out).
- **Guess:** Phase 2 AI segmentation model pack is opt-in and cached in Cache Storage so startup and precached JS bundle caps stay untouched.
- **Open:** Evaluate AprilTag `tag36h11` WASM license/size if third-party pre-printed tags must be supported alongside `DICT_3DA_4X4`.
