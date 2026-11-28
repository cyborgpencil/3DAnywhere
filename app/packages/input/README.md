# packages\input

The single input layer: Pointer Events only, the gesture recognizer, device profiles (mouse, touch, pen) and the keymap. The only place (with `ui\src\shell`) that may read `pointerType` or window size.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `pointer\`, `gestures\`, `profiles\`, `keymap\`.

_Pointer Events adapter (`attachCanvasInput`), device profiles (`mouse`, `touch`, `pen`), palm rejection, gesture normalizer (`createInputNormalizer`), and starter `keymap` stub (`resolveKeyAction`) are implemented. See `ARCHITECTURE.md` in the project / repo root._
