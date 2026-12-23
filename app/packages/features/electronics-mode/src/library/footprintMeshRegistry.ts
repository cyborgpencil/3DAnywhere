/** Raw indexed triangle mesh stored in memory for imported per-footprint STEP/GLB 3D models. */
export type FootprintMeshPayload = {
  readonly positionsMm: readonly number[];
  readonly indices: readonly number[];
};

const MESH_REGISTRY = new Map<string, FootprintMeshPayload>();

/** Registers or replaces the in-memory triangle mesh for an imported footprint 3D model. */
export function registerFootprintMesh(modelId: string, mesh: FootprintMeshPayload): void {
  MESH_REGISTRY.set(modelId, mesh);
}

/** Looks up a registered imported 3D mesh by `modelId`. */
export function getFootprintMesh(modelId: string): FootprintMeshPayload | undefined {
  return MESH_REGISTRY.get(modelId);
}

/** Removes one registered footprint mesh (used when deleting or replacing a model). */
export function removeFootprintMesh(modelId: string): void {
  MESH_REGISTRY.delete(modelId);
}

/** Clears all registered custom footprint meshes (used in unit tests). */
export function clearFootprintMeshRegistry(): void {
  MESH_REGISTRY.clear();
}
