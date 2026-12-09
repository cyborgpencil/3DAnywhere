# SVG features and outputs

Technical reference for SVG authoring/export workflows: shared 2D path model, Clipper2 offsets, laser/CNC/drag-knife toolpaths, and 2.5D simulation.

## Status

- **Wider SVG, SVG outputs & SVG Mode (`svg-wider`, `svg-outputs`, `svg-mode`, `trace`):** built across layered SVG import/export, dedicated **SVG Mode** (`Alt+4`), artwork tools (`Offset`, hatch, stroke-to-outline, combine regions), worker-backed **Image Trace** (`traceImage.worker.ts` on `@3da/compute` using pure-TS marching squares, Zhang-Suen thinning, Sobel edge, and RDP/line-arc fitting), SVG-to-extrude, CNC toolpaths, and 2.5D simulation in `@3da/compute`.
- **Expansion path:** SVG mode authoring and Trace share the same `SketchNode` + 2D path model, while CNC router output converges with the unified CAM engine (`CAM-25D-B`) so both modes share one post/toolpath core.

## Design decisions (SV1–SV15)

- **One shared 2D path model:** units in mm, arcs preserved as long as possible before flattening, typed layer intents (`cut`, `engrave`, `score`, `draw`, `extrude`), and hole detection by nesting parity.
- **Offsets and 2D booleans:** Clipper2 (`clipper2-ts`) for fast 2D offsets/booleans; exact sketch offsets remain on OCCT.
- **License boundary:** ship only MIT, Apache-2.0, BSD, BSL, or isolated LGPL modules; GPL/AGPL tools remain study-only references.
- **Controllers & formats:** GRBL, Smoothieware, Marlin, LinuxCNC (G-code), HPGL for plotters/cutters, DXF and SVG for vinyl cutters (file export only, no direct machine streaming).
- **CAM behaviors:** CNC uses tool-center paths (`no G41/G42`), climb milling by default, and holding tabs on profiles; Laser uses `M4` dynamic power, kerf toward waste, inner holes before outer profiles; Drag knife generates swivel arcs at sharp corners (`0.25 mm` default blade offset).
- **Simulation:** 2.5D heightfield simulation runs in `cncSimulation.worker` reading exported G-code back.

## Sources

- [design/svg-outputs/README.md](../../../design/svg-outputs/README.md)
- [design/README.md](../../../design/README.md) (`svg-wider` frame registry & mockups)
