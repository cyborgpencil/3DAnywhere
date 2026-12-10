/** Geometry kind of a document body (`undefined` means a parametric B-rep solid). */
export type BodyGeometryKind = 'brep' | 'mesh';

/** How a mesh body came to exist. */
export type MeshSourceKind = 'primitive' | 'import' | 'converted';

/**
 * Pointer to one immutable version of a mesh payload stored outside the document.
 * Heavy typed arrays never enter Immer patches; they live in `meshes/<id>.bin` in a `.3da` file.
 */
export type MeshRef = {
  readonly id: string;
  readonly version: number;
};

/** Triangle count above which Mesh Mode warns. */
export const MESH_TRIANGLE_WARN = 500_000;
/** Triangle count no mesh operation may exceed (matches the import safety caps). */
export const MESH_TRIANGLE_CAP = 2_000_000;
/** Maximum number of mesh bodies in one project. */
export const MESH_MAX_COUNT = 64;
/** Maximum size of one encoded mesh payload. */
export const MESH_MAX_BYTES = 128 * 1024 * 1024;
