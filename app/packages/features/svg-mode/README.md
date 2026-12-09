# `@3da/feature-svg-mode`

Lazy-loaded SVG Mode (`Alt+4`) feature module (`design/svg-mode/`, `design/trace/`, `design/svg-outputs/`):

- Hosts the SVG Mode left-rail tool actions (`Layers`, `Offset`, `Hatch`, `Outline`, `Combine`, `Trace`, `Extrude`, `Machine`).
- Hosts the worker-backed **Image Trace** (`traceImage.worker.ts` on `@3da/compute`) with marching-squares contours, Zhang-Suen centerline thinning, Sobel edge mode, RDP + line/arc fitting, Auto straighten (`H`/`V` constraints), Skip text, boundary & exclude masks, and single-step undoable sketch apply commands.
