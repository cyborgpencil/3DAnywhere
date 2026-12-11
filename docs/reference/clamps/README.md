# Clamps (3D-Printed Parametric Reference)

Research summary across MakerWorld, Printables, Thingiverse, and Creality Cloud for popular 3D-printed clamp categories, design rules, and the six parametric variants implemented in `packages/features/param-addon`. All geometry is built natively in 3DAnywhere from engineering parameters; zero third-party meshes or proprietary CAD models are copied.

## Popular 3D-Printed Clamp Categories

| Variant | Primary Use | Key Community Design Patterns | Chosen Parametric Inputs |
| --- | --- | --- | --- |
| **C-clamp** (`c-clamp`) | General light/medium workholding, glue-ups, fixture clamping | Reinforced C-frame spine (chamfered/gusseted inner corners to avoid stress risers), printed or steel screw spindle (ISO/ASME bolt + nut), swivel/flat pressure pad | `jawOpening`, `throatDepth`, `jawWidth`, `wallThickness`, `screwSystem` + `metricScrewSize`/`saeScrewSize`, `clearance` |
| **Spring clamp** (`spring-clamp`) | Quick one-handed gripping, backdrops, small parts | Compliant flex-loop U-bridge or two-jaw pivoted body with serrated grip jaws and ergonomic finger handles | `jawOpening`, `throatDepth`, `jawWidth`, `wallThickness`, `clearance` |
| **Hose / Pipe clamp** (`hose-clamp`) | Dust collection hoses, PVC pipes, tubing retention | Split-ring band around nominal pipe/hose diameter with twin tightening ears and bolt + nut clamping channel | `jawOpening` (target OD), `jawWidth` (band width), `wallThickness`, `screwSystem` + `metricScrewSize`/`saeScrewSize`, `clearance` |
| **Corner clamp (90°)** (`corner-clamp`) | Woodworking frames, box assembly, orthogonal glue-ups | Right-angle outer L-cradle with inner alignment relief corner and dual screw/bolt clamping ears | `jawOpening` (stock capacity), `throatDepth` (arm reach), `jawWidth`, `wallThickness`, `screwSystem` + `metricScrewSize`/`saeScrewSize`, `clearance` |
| **Bar / Quick clamp jaw** (`bar-jaw`) | Long-span bar/F-clamp sliding jaw on flat or T-bar stock | Fixed/sliding jaw pair with rectangular bar slot, gusseted jaw arm, and locking bolt/nut | `jawOpening` (bar slot height), `throatDepth`, `jawWidth`, `wallThickness`, `screwSystem` + `metricScrewSize`/`saeScrewSize`, `clearance` |
| **Toggle hold-down** (`toggle-clamp`) | CNC spoilboard, router sleds, jig fixtures | Slotted baseplate with upright pivot clevis ears, clamping arm, and hold-down bolt + nut | `jawOpening` (clamp clearance height), `throatDepth` (arm reach), `jawWidth`, `wallThickness`, `screwSystem` + `metricScrewSize`/`saeScrewSize`, `clearance` |

## FDM Printability & Engineering Guidelines

1. **Print orientation:** Lay C-clamps, corner clamps, spring clamps, and bar jaws flat on their broad side (`XY` build plate) so extrusion layers run continuously around the C-spine/L-corner rather than across layer lines (`Z` shear).
2. **Material & walls:** PETG, ABS, ASA, or tough PLA+ with **4–6 perimeters** and **40%+ gyroid/rectilinear infill** around threaded bosses and pivot ears.
3. **Clearance & hardware integration:** Exposed hardware uses standard Metric ISO (`M4`–`M12`) or SAE ASME (`#8`–`1/2"`) bolts and matching hex nuts from the shared Nuts & Bolts fastener tables, with configurable fit clearance (`0.1–1.2 mm`, default `0.3 mm`).
