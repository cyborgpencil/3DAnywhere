# features/scan-mode

Lazy-loaded Scan Mode (`Alt+5`) for multi-scan import (`STL` binary/ASCII, `PLY`, `OBJ`, `XYZ`) with `meshoptimizer` auto-simplification, layer management, manual/PCA/3-2-1 datum alignment (`scanAlignment.ts`), BVH measurement and caliper calibration (`scanMeasure.ts`), bounding-box crop, statistical outlier removal, voxel/mesh decimation, isotropic remeshing, voxel SDF + Surface Nets surface reconstruction, transform-aware multi-scan/datum/2-point section slicing with closed loops, open chains, and linked `SketchNode` updates (`scanSlice.ts`), and standalone STL/3MF mesh conversion.

Heavy compute runs off the main thread in `scanEngine.worker.ts` on `@3da/compute` `JobManager`.
