# features/fillet

Part-mode Fillet (`Shift+F`) and Chamfer (`Shift+C`) lazy feature module.

- Design frame: `design/solid-tools/mockups/solid-07-fillet-panel.html` (Q19, Q20 in `design/DESIGN.md` §15)
- `src/manifest.ts` stays eager (tool ids, labels, shortcuts, default constants).
- `src/index.ts` and `FilletPanel` are loaded lazily via `app/src/fillet/filletLoader.ts`.
