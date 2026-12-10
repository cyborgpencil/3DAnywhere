import type { BaseNode } from './types';

export type ScanSourceFormat = 'ply' | 'obj' | 'xyz';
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
};
