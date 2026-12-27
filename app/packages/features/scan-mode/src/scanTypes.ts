import type {
  BasePlaneName,
  NodeId,
  ScanBoundsMm,
  ScanCropBoxMm,
  ScanSourceFormat,
  ScanUnit,
  Vec2Mm,
  Vec3,
} from '@3da/core';
import type {
  ScanDefeatureExpandRings,
  ScanMergeLayerInput,
  ScanMergeMode,
  ScanMergePreset,
  ScanSegmentationResult,
} from './scanMeshOpsTypes';
import type {
  ScanFittedSurfaceResult,
  ScanSurfaceFitInput,
  ScanSurfaceKeepSide,
  ScanSurfaceTrimMode,
  ScanSurfaceTrimResult,
  ScanThickenOptions,
  ScanThickenResult,
} from './scanSurfaceTypes';

export type ScanMeshData = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly normals?: Float32Array | undefined;
};

export type ScanPointCloudData = {
  readonly positions: Float32Array;
  readonly normals?: Float32Array | undefined;
  readonly colors?: Uint8Array | undefined;
  readonly boundsMm: ScanBoundsMm;
  readonly pointCount: number;
  readonly displayedPositions: Float32Array;
  readonly displayedColors?: Uint8Array | undefined;
  readonly mesh?: ScanMeshData | undefined;
};

export type ScanParseResult = {
  readonly format: ScanSourceFormat;
  readonly sourceUnits: ScanUnit;
  readonly cloud: ScanPointCloudData;
  readonly scaleFactor?: number | undefined;
  readonly originalPointCount?: number | undefined;
  readonly originalTriangleCount?: number | undefined;
  readonly autoSimplified?: boolean | undefined;
};

export type ScanCropResult = {
  readonly cloud: ScanPointCloudData;
  readonly trimmedPositions: Float32Array;
  readonly trimmedCount: number;
};

export type ScanOutlierResult = {
  readonly cloud: ScanPointCloudData;
  readonly removedPositions: Float32Array;
  readonly removedCount: number;
};

export type ScanReconstructOptions = {
  readonly method: 'sdf' | 'decimate';
  readonly targetFaces: number;
  readonly depth: number;
};

export type ScanSliceSourceMode = 'world' | 'datum-plane' | 'picked-normal';

export type ScanSliceFrame = {
  readonly originMm: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type ScanSliceContourSet = {
  readonly scanId: NodeId;
  readonly colorHex?: string | undefined;
  readonly loops3D: readonly (readonly Vec3[])[];
  readonly openChains3D: readonly (readonly Vec3[])[];
};

export type ScanSliceOptions = {
  readonly plane: BasePlaneName;
  readonly offsetMm: number;
  readonly flip: boolean;
  readonly simplifyTolMm?: number | undefined;
  readonly sourceMode?: ScanSliceSourceMode | undefined;
  readonly datumPlaneId?: NodeId | null | undefined;
  readonly customOriginMm?: Vec3 | undefined;
  readonly customNormal?: Vec3 | undefined;
  readonly customXAxis?: Vec3 | undefined;
  readonly includeAllVisibleScans?: boolean | undefined;
  readonly selectionSetId?: string | null | undefined;
};

export type ScanSliceResult = {
  readonly plane: BasePlaneName;
  readonly offsetMm: number;
  readonly flip: boolean;
  readonly loops2D: readonly (readonly Vec2Mm[])[];
  readonly loops3D: readonly (readonly Vec3[])[];
  readonly openChains2D?: readonly (readonly Vec2Mm[])[] | undefined;
  readonly openChains3D?: readonly (readonly Vec3[])[] | undefined;
  readonly frame?: ScanSliceFrame | undefined;
  readonly scanContours?: readonly ScanSliceContourSet[] | undefined;
  readonly sourceMode?: ScanSliceSourceMode | undefined;
  readonly datumPlaneId?: NodeId | null | undefined;
  readonly includeAllVisibleScans?: boolean | undefined;
  readonly selectionSetId?: string | null | undefined;
};

export type ScanWorkerJobInput =
  | {
      readonly op: 'parse';
      readonly fileName: string;
      readonly bytes: Uint8Array;
      readonly units: ScanUnit;
      readonly scaleFactor?: number | undefined;
      readonly workingMaxPoints?: number | undefined;
      readonly workingMaxTriangles?: number | undefined;
    }
  | {
      readonly op: 'rescale';
      readonly positions: Float32Array;
      readonly normals?: Float32Array | undefined;
      readonly colors?: Uint8Array | undefined;
      readonly mesh?: ScanMeshData | undefined;
      readonly factor: number;
    }
  | {
      readonly op: 'crop';
      readonly positions: Float32Array;
      readonly normals?: Float32Array | undefined;
      readonly colors?: Uint8Array | undefined;
      readonly cropBoxMm: ScanCropBoxMm;
    }
  | {
      readonly op: 'clean';
      readonly positions: Float32Array;
      readonly normals?: Float32Array | undefined;
      readonly colors?: Uint8Array | undefined;
      readonly boundsMm: ScanBoundsMm;
      readonly sigma: number;
    }
  | {
      readonly op: 'decimate';
      readonly positions: Float32Array;
      readonly normals?: Float32Array | undefined;
      readonly colors?: Uint8Array | undefined;
      readonly mesh?: ScanMeshData | undefined;
      readonly targetCount: number;
      readonly toleranceMm?: number | undefined;
      readonly previewOnly?: boolean | undefined;
      readonly originalMesh?: ScanMeshData | undefined;
    }
  | {
      readonly op: 'remesh';
      readonly positions: Float32Array;
      readonly normals?: Float32Array | undefined;
      readonly colors?: Uint8Array | undefined;
      readonly mesh: ScanMeshData;
      readonly targetEdgeMm: number;
      readonly iterations: number;
    }
  | {
      readonly op: 'reconstruct';
      readonly positions: Float32Array;
      readonly normals?: Float32Array | undefined;
      readonly colors?: Uint8Array | undefined;
      readonly boundsMm: ScanBoundsMm;
      readonly options: ScanReconstructOptions;
    }
  | {
      readonly op: 'deleteSelection';
      readonly mesh: ScanMeshData;
      readonly selectedTriangles: readonly number[];
    }
  | {
      readonly op: 'clipPlane';
      readonly mesh: ScanMeshData;
      readonly axis: BasePlaneName;
      readonly offsetMm: number;
      readonly keepSide: 'positive' | 'negative';
    }
  | {
      readonly op: 'removeFragments';
      readonly mesh: ScanMeshData;
      readonly maxTriCount: number;
    }
  | {
      readonly op: 'analyzeRepair';
      readonly mesh: ScanMeshData;
    }
  | {
      readonly op: 'fillHoles';
      readonly mesh: ScanMeshData;
      readonly maxHoleEdges?: number | undefined;
      readonly holeIndex?: number | undefined;
    }
  | {
      readonly op: 'fixNormals';
      readonly mesh: ScanMeshData;
    }
  | {
      readonly op: 'smooth';
      readonly mesh: ScanMeshData;
      readonly iterations: number;
      readonly selectedTriangles?: readonly number[] | undefined;
    }
  | {
      readonly op: 'fitSurface';
      readonly fitInput: ScanSurfaceFitInput;
    }
  | {
      readonly op: 'trimSurface';
      readonly surface: ScanFittedSurfaceResult;
      readonly mode: ScanSurfaceTrimMode;
      readonly loop3D?: readonly Vec3[] | undefined;
      readonly planeOrigin?: Vec3 | undefined;
      readonly planeNormal?: Vec3 | undefined;
      readonly keepSide: ScanSurfaceKeepSide;
      readonly smoothBoundaryIters?: number | undefined;
      readonly anchorCornerIndices?: readonly number[] | undefined;
    }
  | {
      readonly op: 'thickenSurface';
      readonly mesh: ScanMeshData;
      readonly options: ScanThickenOptions;
    }
  | {
      readonly op: 'defeature';
      readonly mesh: ScanMeshData;
      readonly selectedTriangles: readonly number[];
      readonly expandRings: ScanDefeatureExpandRings;
      readonly fairingPasses: number;
    }
  | {
      readonly op: 'smoothBoundary';
      readonly mesh: ScanMeshData;
      readonly anchorVertexIndices: readonly number[];
      readonly iterations: number;
      readonly strength: number;
    }
  | {
      readonly op: 'mergeScans';
      readonly layers: readonly ScanMergeLayerInput[];
      readonly mode: ScanMergeMode;
      readonly preset: ScanMergePreset;
      readonly voxelMm?: number | undefined;
    }
  | {
      readonly op: 'segmentMesh';
      readonly mesh: ScanMeshData;
      readonly angleDeg: number;
    };

export type ScanWorkerDeviation = {
  readonly maxErrorMm: number;
  readonly rmsErrorMm: number;
  readonly pctWithinTolerance: number;
  readonly sampleCount: number;
};

export type ScanWorkerHoleInfo = {
  readonly id: number;
  readonly edgeCount: number;
  readonly perimeterMm: number;
  readonly centroidMm: Vec3;
};

export type ScanWorkerRepairReport = {
  readonly holes: readonly ScanWorkerHoleInfo[];
  readonly nonManifoldEdges: number;
  readonly flippedEdges: number;
  readonly componentCount: number;
  readonly isWatertight: boolean;
};

export type ScanWorkerJobOutput =
  | { readonly op: 'parse'; readonly result: ScanParseResult }
  | { readonly op: 'rescale'; readonly cloud: ScanPointCloudData }
  | { readonly op: 'crop'; readonly result: ScanCropResult }
  | { readonly op: 'clean'; readonly result: ScanOutlierResult }
  | {
      readonly op: 'decimate';
      readonly cloud: ScanPointCloudData;
      readonly previewOnly?: boolean | undefined;
      readonly deviation?: ScanWorkerDeviation | undefined;
    }
  | { readonly op: 'remesh'; readonly cloud: ScanPointCloudData }
  | { readonly op: 'reconstruct'; readonly cloud: ScanPointCloudData }
  | {
      readonly op: 'deleteSelection';
      readonly cloud: ScanPointCloudData;
      readonly removedTriangles: number;
    }
  | {
      readonly op: 'clipPlane';
      readonly cloud: ScanPointCloudData;
      readonly clippedTriangles: number;
    }
  | {
      readonly op: 'removeFragments';
      readonly cloud: ScanPointCloudData;
      readonly removedFragments: number;
      readonly removedTriangles: number;
    }
  | { readonly op: 'analyzeRepair'; readonly report: ScanWorkerRepairReport }
  | {
      readonly op: 'fillHoles';
      readonly cloud: ScanPointCloudData;
      readonly filledHoleCount: number;
      readonly addedTriangles: number;
    }
  | { readonly op: 'fixNormals'; readonly cloud: ScanPointCloudData; readonly flippedCount: number }
  | { readonly op: 'smooth'; readonly cloud: ScanPointCloudData }
  | { readonly op: 'fitSurface'; readonly fitted: ScanFittedSurfaceResult }
  | { readonly op: 'trimSurface'; readonly trimmed: ScanSurfaceTrimResult }
  | { readonly op: 'thickenSurface'; readonly thickened: ScanThickenResult }
  | {
      readonly op: 'defeature';
      readonly cloud: ScanPointCloudData;
      readonly removedTriangles: number;
      readonly filledHoles: number;
      readonly addedTriangles: number;
    }
  | {
      readonly op: 'smoothBoundary';
      readonly cloud: ScanPointCloudData;
      readonly smoothedVertices: number;
      readonly loopCount: number;
    }
  | {
      readonly op: 'mergeScans';
      readonly cloud: ScanPointCloudData;
      readonly mode: ScanMergeMode;
      readonly inputLayerCount: number;
      readonly triangleCount: number;
      readonly voxelMm?: number | undefined;
    }
  | { readonly op: 'segmentMesh'; readonly segmentation: ScanSegmentationResult };

export interface ScanComputeEngine {
  readonly run: (
    input: ScanWorkerJobInput,
    hooks?: {
      readonly onProgress?: ((done: number, total: number, message: string) => void) | undefined;
      readonly checkCancelled?: (() => void) | undefined;
    },
  ) => ScanWorkerJobOutput | Promise<ScanWorkerJobOutput>;
}

const MAGIC_HEADER = 0x33445343; // '3DSC'
const BINARY_VERSION = 1;

/** Encodes a ScanPointCloudData payload into a compact binary buffer for `.3da` `scans/<id>.bin`. */
export function encodeScanBinary(cloud: ScanPointCloudData): Uint8Array {
  const ptCount = cloud.pointCount;
  const hasNormals = Boolean(cloud.normals && cloud.normals.length === ptCount * 3);
  const hasColors = Boolean(cloud.colors && cloud.colors.length === ptCount * 3);
  const meshVertCount = cloud.mesh ? cloud.mesh.positions.length / 3 : 0;
  const meshIdxCount = cloud.mesh ? cloud.mesh.indices.length : 0;
  const totalBytes =
    24 +
    ptCount * 12 +
    (hasNormals ? ptCount * 12 : 0) +
    (hasColors ? ptCount * 3 : 0) +
    meshVertCount * 12 +
    meshIdxCount * 4;
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  let off = 0;
  view.setUint32(off, MAGIC_HEADER, true);
  off += 4;
  view.setUint32(off, BINARY_VERSION, true);
  off += 4;
  view.setUint32(off, ptCount, true);
  off += 4;
  view.setUint32(off, (hasNormals ? 1 : 0) | (hasColors ? 2 : 0), true);
  off += 4;
  view.setUint32(off, meshVertCount, true);
  off += 4;
  view.setUint32(off, meshIdxCount, true);
  off += 4;

  const out = new Uint8Array(buf);
  out.set(new Uint8Array(cloud.positions.buffer, cloud.positions.byteOffset, ptCount * 12), off);
  off += ptCount * 12;
  if (hasNormals && cloud.normals) {
    out.set(new Uint8Array(cloud.normals.buffer, cloud.normals.byteOffset, ptCount * 12), off);
    off += ptCount * 12;
  }
  if (hasColors && cloud.colors) {
    out.set(cloud.colors.subarray(0, ptCount * 3), off);
    off += ptCount * 3;
  }
  if (cloud.mesh && meshVertCount > 0 && meshIdxCount > 0) {
    const posBytes = meshVertCount * 12;
    out.set(
      new Uint8Array(cloud.mesh.positions.buffer, cloud.mesh.positions.byteOffset, posBytes),
      off,
    );
    off += posBytes;
    const idxBytes = meshIdxCount * 4;
    out.set(
      new Uint8Array(cloud.mesh.indices.buffer, cloud.mesh.indices.byteOffset, idxBytes),
      off,
    );
  }
  return out;
}

function readFloat32Copy(bytes: Uint8Array, offset: number, count: number): Float32Array {
  const sliced = bytes.slice(offset, offset + count * 4);
  return new Float32Array(sliced.buffer);
}

function readUint32Copy(bytes: Uint8Array, offset: number, count: number): Uint32Array {
  const sliced = bytes.slice(offset, offset + count * 4);
  return new Uint32Array(sliced.buffer);
}

/** Decodes a binary `scans/<id>.bin` payload back into raw arrays. */
export function decodeScanBinary(bytes: Uint8Array): {
  readonly positions: Float32Array;
  readonly normals?: Float32Array | undefined;
  readonly colors?: Uint8Array | undefined;
  readonly mesh?: ScanMeshData | undefined;
} {
  if (bytes.byteLength < 24) throw new Error('Corrupt scan binary payload.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MAGIC_HEADER || view.getUint32(4, true) !== BINARY_VERSION) {
    throw new Error('Unsupported scan binary payload header.');
  }
  const ptCount = view.getUint32(8, true);
  const flags = view.getUint32(12, true);
  const meshVertCount = view.getUint32(16, true);
  const meshIdxCount = view.getUint32(20, true);
  let off = 24;
  const positions = readFloat32Copy(bytes, off, ptCount * 3);
  off += ptCount * 12;
  let normals: Float32Array | undefined;
  if ((flags & 1) !== 0) {
    normals = readFloat32Copy(bytes, off, ptCount * 3);
    off += ptCount * 12;
  }
  let colors: Uint8Array | undefined;
  if ((flags & 2) !== 0) {
    colors = bytes.slice(off, off + ptCount * 3);
    off += ptCount * 3;
  }
  let mesh: ScanMeshData | undefined;
  if (meshVertCount > 0 && meshIdxCount > 0) {
    const meshPos = readFloat32Copy(bytes, off, meshVertCount * 3);
    off += meshVertCount * 12;
    const meshIdx = readUint32Copy(bytes, off, meshIdxCount);
    mesh = { positions: meshPos, indices: meshIdx };
  }
  return { positions, normals, colors, mesh };
}
