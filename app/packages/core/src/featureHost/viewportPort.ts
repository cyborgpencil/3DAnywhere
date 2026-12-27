import type {
  CamFixturePresetId,
  CamPlateGridKind,
  CamToolpathSegment,
} from '../document/camTypes';
import type { BasePlaneName, CameraState, Vec3, Vec3Mm } from '../document/types';
import type { BodyStyle } from '../document/materialTypes';
import type { ScanBoundsMm, ScanCropBoxMm, ScanTransform } from '../document/scanTypes';

export type WorldMeshFaceGroup = {
  readonly start: number;
  readonly count: number;
  readonly faceId: number;
};

export type WorldMeshEdgeGroup = {
  readonly start: number;
  readonly count: number;
  readonly edgeId: number;
};

export type WorldSolidMeshData = {
  readonly meshVersion?: string | undefined;
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
  readonly faceGroups?: readonly WorldMeshFaceGroup[] | undefined;
  /** Pre-split per-vertex face ids prepared in the worker (parallels `positionsMm` vertices). */
  readonly vertexFaceIds?: Float32Array | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?: readonly WorldMeshEdgeGroup[] | undefined;
  readonly faceCentersMm?: Float32Array | undefined;
};

export type WorldSolidMesh = {
  readonly handleId: string;
  readonly featureId: string | null;
  readonly mesh: WorldSolidMeshData;
  readonly preview?: boolean | undefined;
  /** Document body node this mesh draws (lets the mode view hide or ghost it). */
  readonly bodyId?: string | undefined;
  /** Drawn as a faint ghost (an other-mode body the user turned back on); pickable like any body. */
  readonly ghost?: boolean | undefined;
  /** Optional schema-9 material style applied in place to unhighlighted triangles and PBR surface. */
  readonly style?: BodyStyle | undefined;
};

export type ModelSelectionRef = {
  readonly kind: 'body' | 'face' | 'edge' | 'vertex' | 'sketch';
  readonly handleId: string;
  readonly sketchId?: string | undefined;
  readonly faceId?: number | undefined;
  readonly edgeId?: number | undefined;
  /** Index into the body's B-rep vertex list (edge polyline end points). */
  readonly vertexId?: number | undefined;
  /** World point of a picked vertex, so consumers need not rebuild the vertex list. */
  readonly pointMm?: Vec3 | undefined;
};

export type ToolPreviewTone = 'add' | 'remove';

export type ToolPreviewSpec = {
  readonly editingInstanceId?: string | null | undefined;
  readonly meshes: readonly WorldSolidMeshData[];
  /** Optional subtractive cut overlays (holes, bores, cavities, windows) drawn in coral over add ghosts. */
  readonly cutMeshes?: readonly WorldSolidMeshData[] | undefined;
  readonly tone: ToolPreviewTone;
  /** Optional world-space translation applied via Three.js object position without copying buffers. */
  readonly offsetMm?: Vec3Mm | undefined;
  /** Optional XYZ Euler rotation (degrees) around `pivotMm` for Move previews. */
  readonly rotationDeg?: Vec3 | undefined;
  /** Optional scale factor around `pivotMm` for Transform previews. */
  readonly scale?: Vec3 | undefined;
  readonly pivotMm?: Vec3Mm | undefined;
};

export type WorldPlanePreview = {
  readonly id?: string | undefined;
  readonly frame: {
    readonly origin: Vec3;
    readonly normal: Vec3;
    readonly xAxis: Vec3;
    readonly yAxis: Vec3;
  };
  /** True for the stationary original plane outline/sheet; false/omitted for the moved target. */
  readonly ghost?: boolean | undefined;
  readonly sizeMm?: number | undefined;
  readonly tintColor?: number | undefined;
  readonly hovered?: boolean | undefined;
  readonly fillOpacity?: number | undefined;
};

export type GhostEmphasis = 'hover' | 'selected' | 'selected-orange' | 'ghost-hidden-orange';

export type WorldLineSeg = {
  readonly start: Vec3;
  readonly end: Vec3;
  readonly preview?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly color?: number | undefined;
  /** Faint ghost line of an other-mode sketch the user turned back on. */
  readonly ghost?: boolean | undefined;
  /** Sketch this ghost line belongs to (lets hover and picking name it). */
  readonly sketchId?: string | undefined;
  /** Ghost line under the pointer (`hover`) or picked (`selected`): drawn brighter. */
  readonly emphasis?: GhostEmphasis | undefined;
};

export type WorldPolyline = {
  readonly points: readonly Vec3[];
  readonly preview?: boolean | undefined;
  readonly closed?: boolean | undefined;
  readonly ghost?: boolean | undefined;
  readonly sketchId?: string | undefined;
  readonly emphasis?: GhostEmphasis | undefined;
  /** Solid line color (sketch hover / selection in the 3D view); ghost lines use `emphasis`. */
  readonly color?: number | undefined;
};

export type WorldPointMark = {
  readonly position: Vec3;
  readonly selected?: boolean | undefined;
  readonly color?: number | undefined;
};

export type WorldScanSectionSlice = {
  readonly plane: BasePlaneName;
  readonly offsetMm: number;
  readonly boundsMm: ScanBoundsMm;
  readonly loops: readonly (readonly Vec3[])[];
};

export type WorldScanClipPlane = {
  readonly axis: 'X' | 'Y' | 'Z';
  readonly offsetMm: number;
  readonly flip?: boolean | undefined;
};

export type WorldScanZebraShader = {
  readonly stripeCount: number;
  readonly angleDeg: number;
};

export type WorldScanMesh = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly normals?: Float32Array | undefined;
  readonly vertexColors?: Float32Array | null | undefined;
  readonly clipPlane?: WorldScanClipPlane | null | undefined;
  readonly zebraShader?: WorldScanZebraShader | null | undefined;
};

export type WorldScanCloud = {
  readonly id: string;
  readonly revision: number;
  readonly positions: Float32Array;
  readonly colors?: Uint8Array | undefined;
  readonly pointSizePx?: number | undefined;
  readonly visible: boolean;
  readonly colorHex?: string | undefined;
  readonly opacity?: number | undefined;
  readonly transform?: ScanTransform | undefined;
  readonly cropBox?: ScanCropBoxMm | null | undefined;
  readonly trimmedPositions?: Float32Array | null | undefined;
  readonly sectionSlice?: WorldScanSectionSlice | null | undefined;
  readonly reconstructedMesh?: WorldScanMesh | null | undefined;
  readonly heatmapMesh?: WorldScanMesh | null | undefined;
  readonly selectedTriangleIndices?: readonly number[] | undefined;
  readonly hiddenTriangleIndices?: readonly number[] | undefined;
  readonly highlightColorHex?: string | undefined;
};

export type GizmoMode = 'move' | 'rotate' | 'scale';
export type GizmoAxis = 'x' | 'y' | 'z';
export type GizmoPlane = 'xy' | 'yz' | 'zx';
export type GizmoHandleId =
  | 'axis-x'
  | 'axis-y'
  | 'axis-z'
  | 'plane-xy'
  | 'plane-yz'
  | 'plane-zx'
  | 'rot-x'
  | 'rot-y'
  | 'rot-z'
  | 'scale-x'
  | 'scale-y'
  | 'scale-z'
  | 'scale-uniform'
  | 'center';
export type GizmoSnapMode = 'off' | '1mm' | 'grid';

export type GizmoModifiers = {
  readonly ctrl: boolean;
  readonly shift: boolean;
};

export type MoveGizmoRenderState = {
  readonly mode?: GizmoMode | undefined;
  readonly pivotMm: Vec3Mm;
  readonly customOrigin?: boolean | undefined;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg?: Vec3 | undefined;
  readonly scale?: Vec3 | undefined;
  readonly zLocked?: boolean | undefined;
  readonly movingHandleIds: readonly string[];
  readonly hoveredHandle: GizmoHandleId | null;
  readonly activeHandle: GizmoHandleId | null;
  readonly snapStepMm: number | null;
};

export type CamStockBoxVisual = {
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
  readonly wcsOriginMm: Vec3Mm;
};

export type CamStockMeshVisual = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

export type CamMachineVisual = {
  readonly toolDiameterMm: number;
  readonly toolLengthMm: number;
  readonly toolTipMm: Vec3Mm;
  readonly showStockBlock?: boolean | undefined;
  readonly rotaryFixture?: boolean | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly showMillHeadAndHolder?: boolean | undefined;
  readonly showInCleanView?: boolean | undefined;
  readonly toolKind?: string | undefined;
  readonly tipDiameterMm?: number | undefined;
  readonly tipAngleDeg?: number | undefined;
  readonly taperAngleDeg?: number | undefined;
};

export type CamGuideCurveVisual = {
  readonly points: readonly Vec3Mm[];
  readonly role: 'guide-a' | 'guide-b';
};

export type CamHeightfieldDirtyRect = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type CamHeightfieldVisualInput = {
  readonly stock: CamStockBoxVisual;
  readonly nx: number;
  readonly ny: number;
  readonly heights: Float32Array;
  readonly gougeMask?: Uint8Array | undefined;
  readonly dirtyRect?: CamHeightfieldDirtyRect | null | undefined;
  readonly materialTone?: 'metal' | 'wood' | undefined;
};

export type CamOverlaySpec = {
  readonly stock?: CamStockBoxVisual | null | undefined;
  readonly segments?: readonly CamToolpathSegment[] | undefined;
  readonly stockMesh?: CamStockMeshVisual | null | undefined;
  readonly heightfield?: CamHeightfieldVisualInput | null | undefined;
  readonly simBackend?: string | undefined;
  readonly guideCurves?: readonly CamGuideCurveVisual[] | undefined;
  readonly machine?: CamMachineVisual | null | undefined;
  readonly rotaryAngleDeg?: number | undefined;
  readonly cleanStockView?: boolean | undefined;
};

/** Host port for camera, viewport sizing, workspace mode, and external tool preview overlays. */
export type ViewportPort = {
  readonly getCamera: () => CameraState;
  readonly setCamera: (camera: CameraState) => void;
  readonly setIsoCamera: () => void;
  readonly getCanvasSize: () => { readonly width: number; readonly height: number };
  readonly setAppMode: (mode: 'sketch' | 'model') => void;
  readonly setExternalToolPreview: (spec: ToolPreviewSpec | null) => void;
  readonly clearExternalToolPreview: () => void;
};
