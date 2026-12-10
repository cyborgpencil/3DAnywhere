export type MeshBooleanOp = 'union' | 'subtract' | 'intersect';

export type MeshBooleanJobInput = {
  readonly op: MeshBooleanOp;
  readonly targetPositionsMm: Float32Array;
  readonly targetFaceOffsets: Uint32Array;
  readonly targetFaceIndices: Uint32Array;
  readonly toolPositionsMm: Float32Array;
  readonly toolFaceOffsets: Uint32Array;
  readonly toolFaceIndices: Uint32Array;
};

export type MeshBooleanJobOutput = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
};
