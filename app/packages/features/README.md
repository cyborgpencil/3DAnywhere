# packages/features

One folder per design area. Features never import each other. They may use `core`, `compute`, `mesh`, `sketch`, and `ui`, and they register in `packages/app` (the feature manifest and `MODE_REGISTRY`). A tool folder holds `tool.ts`, `params.ts`, `state.ts`, optional `ui.tsx`, `*.test.ts`, and a journey spec link. See `ARCHITECTURE.md` section 6.

`ARCHITECTURE.md` §6 says a feature folder uses the same name as `design/<name>/`. That holds for many folders (`sketch`, `dimensions`, `extrude`, `cam-mode`, and others). These built folders do not: `sketch-3d` (design `design/3d-sketch`), `motion-mode` (design `design/motion`), `fillet` (frames in `design/solid-tools`), plus `boolean`, `hole`, `materials`, `pattern`, `revolve`, `sketch-on-face`, `solid-tools-plus`, and `split`. `import-export` has no design folder and no source, only a README and a `.gitkeep`. A feature gets no code until its design folder exists.
