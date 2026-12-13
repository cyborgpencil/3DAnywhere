import type { DisplayUnit, NodeId, Vec3, Vec3Mm } from '@3da/core';

export type SnapSolidMeshData = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly faceGroups?:
    | readonly { readonly start: number; readonly count: number; readonly faceId: number }[]
    | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?:
    | readonly { readonly start: number; readonly count: number; readonly edgeId: number }[]
    | undefined;
  readonly faceCentersMm?: Float32Array | undefined;
};

export type SnapSolidInput = {
  readonly handleId: string;
  readonly featureId: string | null;
  readonly mesh: SnapSolidMeshData;
  readonly preview?: boolean | undefined;
};

export type UniversalSnapKind =
  | 'circle-center'
  | 'circle-quadrant'
  | 'rect-midpoint'
  | 'edge-midpoint'
  | 'face-center'
  | 'part-center';

export type QuadrantDirection = 'top' | 'right' | 'bottom' | 'left';

export type CrossSectionGuide = {
  readonly shape: 'circle' | 'rect';
  readonly centerMm: Vec3Mm;
  readonly axisU: Vec3;
  readonly axisV: Vec3;
  readonly halfU: number;
  readonly halfV: number;
};

export type UniversalSnapTarget = {
  readonly id: string;
  readonly kind: UniversalSnapKind;
  readonly label: string;
  readonly worldMm: Vec3Mm;
  readonly normal?: Vec3 | undefined;
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly edgeId?: number | undefined;
  readonly faceId?: number | undefined;
  readonly quadrant?: QuadrantDirection | undefined;
  readonly radiusMm?: number | undefined;
  readonly circleCenterMm?: Vec3Mm | undefined;
  readonly circleAxisU?: Vec3 | undefined;
  readonly circleAxisV?: Vec3 | undefined;
  readonly crossSection?: CrossSectionGuide | undefined;
};

export type UniversalSnapScreen = {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
};

export type UniversalSnapMatch = {
  readonly target: UniversalSnapTarget;
  readonly screen: { readonly x: number; readonly y: number };
  readonly distancePx: number;
  readonly unit?: DisplayUnit | undefined;
  readonly precision?: number | undefined;
};

export type UniversalSnapProjectFn = (pointMm: Vec3Mm) => UniversalSnapScreen;

export type UniversalSnapQueryArgs = {
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly solids: readonly SnapSolidInput[];
  readonly projectWorldToScreen: UniversalSnapProjectFn;
  readonly enabled: boolean;
  readonly radiusPx?: number | undefined;
  readonly includeKinds?: ReadonlySet<UniversalSnapKind> | undefined;
  readonly preferHandleIds?: ReadonlySet<string> | undefined;
  readonly preferFace?: { readonly handleId: string; readonly faceId: number } | undefined;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly precision?: number | undefined;
  readonly cameraPositionMm?: Vec3Mm | undefined;
  readonly cameraTargetMm?: Vec3Mm | undefined;
};

/** Overlap priority within the 4 px screen tie-band: Center > Quadrant/RectMid > Midpoint > Face > Part. */
export const UNIVERSAL_SNAP_PRIORITY: Readonly<Record<UniversalSnapKind, number>> = {
  'circle-center': 5,
  'circle-quadrant': 4,
  'rect-midpoint': 4,
  'edge-midpoint': 3,
  'face-center': 2,
  'part-center': 1,
};

export const DESKTOP_SNAP_RADIUS_PX = 14;
export const TOUCH_SNAP_RADIUS_PX = 18;
export const SNAP_PRIORITY_TIE_BAND_PX = 4;
