/** Compact indexed polygon mesh (quads and n-gons kept intact). Positions are always millimetres. */
export type PolygonMesh = {
  /** `3 * vertexCount` floats. */
  readonly positionsMm: Float32Array;
  /** `faceCount + 1` prefix sums into `faceIndices`. */
  readonly faceOffsets: Uint32Array;
  /** Vertex index of every face corner, faces stored one after another. */
  readonly faceIndices: Uint32Array;
};

/** Triangles derived from a polygon mesh, with a map back to the logical face of each triangle. */
export type TriangleIndex = {
  readonly indices: Uint32Array;
  readonly triToFace: Uint32Array;
};

export type MeshElementKind = 'vertex' | 'edge' | 'face';

/** A selection pointer that is only valid for one `meshVersion`. */
export type MeshElementRef = {
  readonly bodyId: string;
  readonly element: MeshElementKind;
  readonly index: number;
  readonly meshVersion: number;
};

/** Old index to new index tables of one edit; `-1` marks an element the edit deleted. */
export type MeshRemap = {
  readonly vertexMap: Int32Array;
  readonly edgeMap: Int32Array;
  readonly faceMap: Int32Array;
};

/** Result of every pure mesh edit: the next mesh and how old element indices map onto it. */
export type MeshEditResult = {
  readonly mesh: PolygonMesh;
  readonly remap: MeshRemap;
};

export type MeshErrorCode = 'invalid' | 'corrupt' | 'too-large';

export class MeshError extends Error {
  readonly code: MeshErrorCode;

  constructor(code: MeshErrorCode, message: string) {
    super(message);
    this.name = 'MeshError';
    this.code = code;
  }
}
