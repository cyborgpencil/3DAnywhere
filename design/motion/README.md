# Motion Design (`design/motion/`)

Desktop frames (`1280 × 720`, `mockups/motion_v2.py`) specifying planned Motion playback, joints, and pose keyframes (`not built`).

## Frames

| Frame | Shows | Status |
| --- | --- | --- |
| `motion-01-timeline-playback.png` | Bottom Motion timeline playback panel (Play/Pause `Space`, step `0.1 s`, Loop, `0.5× / 1× / 2×`, scrub bar, per-joint keyframe tracks, and dashed first/last pose ghosts). | not built |
| `motion-02-joint-revolute.png` | Joint tool (`Fixed`, `Revolute`, `Slider`, Part A/B picks, hinge axis from edge, limits, and live `Pose now` preview). | not built |
| `motion-03-pose-and-keys.png` | Joints list with per-joint pose sliders, keyframe buttons (`◆`), and collapsed Motion transport strip (leaving the `Features` rebuild timeline untouched). | not built |

## Scheduling

Motion is scheduled after the **Mode Framework** (`CH0`, landed in Deploy 96) and **DisplayScene / TimeCursor** (`CH0-C2`) foundations, and will ship as its own lazy mode (`Alt+7`, preceded by a design refresh updating `motion-01..03` for the Mode drop-down).
