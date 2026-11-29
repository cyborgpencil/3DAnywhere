# design\\extrude

# design\extrude

Phase 1 Model step. No owner frames yet; the following are the defaults used in Step 4 (also listed in ARCHITECTURE.md §18 and design\DESIGN.md §15).

- Opening Extrude from a sketch with at least one closed profile looks at default iso so the solid preview is visible.
- Default distance is 10 mm; default direction is positive (along the sketch-plane normal). Direction can be positive, negative, or symmetric.
- Operation is Add (new body) or Cut (subtract from the selected body, or the previous body if none is selected).
- All closed profiles in the active sketch are extruded together as one feature (`profileId` is null).
- Preview uses the kernel `preview` lane (latest-wins). Apply uses `commit` and then tessellates at `standard` quality.
- Fillet, chamfer, hole, and combine are not part of this step.
