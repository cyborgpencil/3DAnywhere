# Motion Design (`design/motion/`)

Desktop (`1280 × 720`, `mockups/motion_v2.py` and `motion-01..03, 05`) and inner-screen (`752 × 835` at `3x`, `motion-06`) frames specifying Motion Mode (`Alt+7`, built behind `motionMode: true` and `displaySceneCursor: true`).

## Frames

| Frame | Shows | Status |
| --- | --- | --- |
| `motion-01-timeline-playback.png` | Bottom Motion timeline playback panel (Play/Pause `Space`, step `0.1 s`, Loop, `0.5× / 1× / 2×`, scrub bar, per-joint keyframe markers, and canonical `t = 0` rest vs posed state). | built (Mode drop-down chrome in `motion-05`) |
| `motion-02-joint-revolute.png` | Joint tool (`Fixed`, `Revolute`, `Slider`, Part A/B picks, axis/anchor, limits, and live `Pose now` preview). | built (Mode drop-down chrome in `motion-05`) |
| `motion-03-pose-and-keys.png` | Joints list with per-joint pose sliders, keyframe buttons (`◆`), and bottom Motion transport bar (leaving the `Features` rebuild timeline untouched). | built (Mode drop-down chrome in `motion-05`) |
| `motion-04-display-scene-cursor.png` | `DisplayScene` & `TimeCursorStore` foundation: per-body `meshRef` + `Float32Array(16)` `mat4` mutated in place on scrub (`0` geometry rebuilds, `0` React renders, `0` undo/autosave writes). | built (`displaySceneCursor: true`) |
| `motion-05-mode-desktop.png` | Mode drop-down with `Motion (Alt+7)`, Motion left rail (`Joint`, `Pose`, `Keyframe`, `Playback`, `Joints`), and bottom `DisplayScene` playback bar (`frame-check` `motion-05`). | built (`motionMode: true`) |
| `motion-06-inner-screen.png` | Inner screen (`752 × 835` at `3x`): Joint card and compact playback bar wholly left of the `x = 376` fold crease with `>= 44 px` touch targets. | built (`motion-mode.spec.ts` `inner-screen-touch`) |

## Decisions and open questions (v1 defaults)

1. **Kinematics scope for Motion v1 (default adopted):** open-chain tree forward kinematics (`Fixed`, `Revolute`, `Slider` — parent component/body moves child component/body rigidly) evaluated in `DisplayScene`; closed-loop 4-bar / multi-constraint iterative IK solvers remain deferred to Motion v2.
2. **Interpolation default for v1 (default adopted):** linear interpolation between sorted keyframes (`evaluateTrackValue`); cubic ease-in / ease-out curves remain deferred.
3. **Editing while posed (default adopted):** switching from `Motion` back to `Part` or `Sketch` always resets display transforms cleanly to the canonical `t = 0` pose (`useMotionDisplay`) so modeling and exports never run on a displaced animation frame.
