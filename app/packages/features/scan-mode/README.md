# features/scan-mode

Lazy-loaded Scan Mode (`Alt+5`) for 3D point-cloud import (`PLY`, `OBJ`, `XYZ`), bounding-box crop, statistical outlier removal, voxel/mesh decimation, isotropic remeshing, voxel SDF + Surface Nets surface reconstruction, planar section slicing to `SketchNode`, and standalone STL/3MF mesh conversion.

Heavy compute runs off the main thread in `scanEngine.worker.ts` on `@3da/compute` `JobManager`.
