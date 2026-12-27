import type { BaseNode, Vec3, Vec3Mm } from './types';

export type ScanSourceFormat = 'ply' | 'obj' | 'xyz' | 'stl';
export type ScanUnit = 'mm' | 'cm' | 'm' | 'in';

export type ScanBoundsMm = {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
};

export type ScanCropBoxMm = ScanBoundsMm;

export type ScanTransform = {
  readonly positionMm: Vec3Mm;
  readonly rotationDeg: Vec3;
  readonly scale: Vec3;
};

export type ScanSelectionSet = {
  readonly id: string;
  readonly scanId: string;
  readonly name: string;
  readonly meshRevision: number;
  readonly triangleIndices: readonly number[];
  readonly colorHex?: string | undefined;
};

export type ScanReFeatureRecord = {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly scanId: string;
  readonly suppressed: boolean;
  readonly params: Readonly<Record<string, unknown>>;
};

export type ScanReProjectData = {
  readonly selections?: readonly ScanSelectionSet[] | undefined;
  readonly features?: readonly ScanReFeatureRecord[] | undefined;
  readonly referenceVisibleInPart?: boolean | undefined;
};

export type ScanNode = BaseNode & {
  readonly kind: 'scan';
  readonly fileName: string;
  readonly format: ScanSourceFormat;
  readonly sourceUnits: ScanUnit;
  readonly pointCount: number;
  readonly displayedPointCount: number;
  readonly hasNormals: boolean;
  readonly hasColors: boolean;
  readonly triangleCount: number;
  readonly boundsMm: ScanBoundsMm;
  readonly cropBoxMm: ScanCropBoxMm | null;
  readonly outlierSigma: number | null;
  readonly decimationTargetFaces: number | null;
  readonly reconstructed: boolean;
  readonly byteLength: number;
  /** Additive Schema 19 fields (all optional for backward compatibility). */
  readonly scaleFactor?: number | undefined;
  readonly colorHex?: string | undefined;
  readonly opacity?: number | undefined;
  readonly transform?: ScanTransform | undefined;
  readonly originalPointCount?: number | undefined;
  readonly originalTriangleCount?: number | undefined;
  readonly originalAttachmentPath?: string | undefined;
  readonly workingAutoSimplified?: boolean | undefined;
};
